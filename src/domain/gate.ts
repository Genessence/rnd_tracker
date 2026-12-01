// Stage gate: the checklist for a project's current stage and what "Go" moves it to. Pure.
import { fmtShort } from '../lib/dates';
import { deliverableOf } from './deliverables';
import { isRequestBlocking, requestPhase, PHASE_LABEL } from './requests';
import {
  RAIL_STAGES, STAGE_LABEL, TRACK_STEPS,
  type Decision, type Deliverable, type DomainState, type PlanActivity, type Project, type RailStage, type Request, type StageCode, type StagePlan,
} from './types';

/** Gate deliverables = the stage's sign-off and documentation activities in the template (CE signoff, FFR, DV signed off, ...). */
export const isGateItem = (a: PlanActivity) => a.kind === 'approval' || a.kind === 'documentation';

export const isTrack = (stage: StageCode): stage is 'TOOLING' | 'INFRA' => stage === 'TOOLING' || stage === 'INFRA';

/** Stages whose work the gate of `stage` covers: the stage itself plus any stage MERGED into it (Phase 04 stagePlan).
 *  POC configuration: merging is a lightweight head-approved setting, not a client-approved rule. */
export const stageGroup = (p: Pick<Project, 'stagePlan'>, stage: StageCode): StageCode[] =>
  [stage, ...(p.stagePlan ?? []).filter((x) => x.applicability === 'MERGED' && x.mergedInto === stage).map((x) => x.stage)];

/** Activities in a project's current gate scope: current stage (+ merged stages); for a templated tooling / infra
 *  plan, the activities of the current track step (sub-stage named after the step). */
export function currentStageActivities(p: Pick<Project, 'plan' | 'stage' | 'stagePlan' | 'trackStep'>): PlanActivity[] {
  const group = stageGroup(p, p.stage);
  const step = isTrack(p.stage) ? TRACK_STEPS[p.stage][p.trackStep ?? 0] : null;
  return (p.plan ?? []).filter((a) => group.includes(a.stage) && (!step || a.subStage === step || !TRACK_STEPS[p.stage as 'TOOLING' | 'INFRA'].includes(a.subStage)));
}

/** Tooling / infra projects without a plan have simpler gates with no checklist to complete.
 *  `ready` = every gate item executed (DONE) and its deliverable APPROVED; blockers are in gateReadiness. */
export function gateChecklist(p: Project) {
  const items = currentStageActivities(p).filter(isGateItem);
  const done = items.filter((a) => a.status === 'DONE').length;
  const approved = items.filter((a) => deliverableOf(a)?.status === 'APPROVED').length;
  const ready = items.length > 0 ? done === items.length && approved === items.length : isTrack(p.stage);
  return { items, done, approved, total: items.length, ready };
}

/** Human label of where a project is: "DV", "Proto", "Tooling · Trial". */
export function stageLabel(p: Pick<Project, 'stage' | 'trackStep'>): string {
  if (isTrack(p.stage)) return `${p.stage === 'TOOLING' ? 'Tooling' : 'Infra'} · ${TRACK_STEPS[p.stage][p.trackStep ?? 0]}`;
  return p.stage === 'PROTO' ? 'Proto' : p.stage === 'ON_HOLD' ? 'On hold' : p.stage;
}

/** Who approves a gate with the head (client Q8): team lead in CE / Proto / tooling, DQA in DV / PP / MP. */
export const gateCoApproverTeam = (stage: StageCode): 'TEAM_LEAD' | 'dqa' | null =>
  stage === 'CE' || stage === 'PROTO' || stage === 'TOOLING' ? 'TEAM_LEAD' : stage === 'DV' || stage === 'PP' || stage === 'MP' ? 'dqa' : null;

/** A stage can be skipped (client Q9) when there is a stage after the next one. */
export const canSkip = (p: Project) => !isTrack(p.stage) && !!nextStage(nextStage(p.stage, p.stagePlan) ?? '', p.stagePlan);

/** Next rail stage. With a stagePlan, SKIPPED stages and stages MERGED into another are jumped over. */
export const nextStage = (stage: string, stagePlan?: StagePlan[]): RailStage | null => {
  const out = (s: RailStage) => stagePlan?.some((x) => x.stage === s && (x.applicability === 'SKIPPED' || x.applicability === 'MERGED'));
  for (let i = RAIL_STAGES.indexOf(stage as RailStage) + 1; i > 0 && i < RAIL_STAGES.length; i++) if (!out(RAIL_STAGES[i])) return RAIL_STAGES[i];
  return null;
};

/** Project after a "Go": next stage, its closure as the next milestone (from the plan), off hold. Last stage closes the project. */
export function advanceStage(p: Project): Project {
  if (isTrack(p.stage)) {
    const step = (p.trackStep ?? 0) + 1;
    const steps = TRACK_STEPS[p.stage];
    return step >= steps.length
      ? { ...p, onHold: false, nextMilestone: 'Project closed', nextMilestoneDate: null }
      : { ...p, onHold: false, trackStep: step, nextMilestone: `${steps[step]} complete` };
  }
  const next = nextStage(p.stage, p.stagePlan);
  if (!next) return { ...p, onHold: false, nextMilestone: 'Project closed', nextMilestoneDate: null };
  const group = stageGroup(p, next);
  const end = p.stagePlan?.find((x) => x.stage === next)?.committedEnd
    ?? (p.plan ?? []).filter((a) => group.includes(a.stage)).reduce((m, a) => (a.committedEnd > m ? a.committedEnd : m), '');
  const label = next === 'PROTO' ? 'Proto' : next;
  return { ...p, stage: next, onHold: false, nextMilestone: `${label} closure`, nextMilestoneDate: end || p.nextMilestoneDate };
}

/** Readiness chips from plan activities that already exist (no separate module): samples, parts, BOM, customer approval. */
const READY: { key: string; match: (a: PlanActivity) => boolean }[] = [
  { key: 'Samples', match: (a) => /sample/i.test(a.name) },
  { key: 'Parts & material', match: (a) => a.kind === 'material' && !/sample/i.test(a.name) },
  { key: 'BOM', match: (a) => /\bBOM\b/i.test(a.name) },
  { key: 'Customer approval', match: (a) => /customer/i.test(a.name) },
];
export type Readiness = { key: string; done: number; total: number; status: 'ready' | 'late' | 'pending'; next?: PlanActivity };
export function readiness(p: Project, today: string): Readiness[] {
  return READY.map(({ key, match }) => {
    const items = (p.plan ?? []).filter(match);
    const open = items.filter((a) => a.status !== 'DONE').sort((a, b) => a.forecastEnd.localeCompare(b.forecastEnd));
    const status: Readiness['status'] = !open.length ? 'ready' : open.some((a) => a.forecastEnd < today) ? 'late' : 'pending';
    return { key, done: items.length - open.length, total: items.length, status, next: open[0] };
  }).filter((r) => r.total > 0);
}

/** Stages a held project may resume into. Never ON_HOLD. */
export const RESUMABLE: StageCode[] = ['CE', 'PROTO', 'DV', 'PP', 'MP', 'TOOLING', 'INFRA'];

/** Where a held project should resume: the stage it was held from, else a guess from the milestone text or the plan.
 *  Null when nothing says (seed ON_HOLD projects with no history): the resumer must choose. Never defaults to CE. */
export function suggestResumeStage(p: Pick<Project, 'stage' | 'heldFromStage' | 'nextMilestone' | 'plan'>): StageCode | null {
  if (p.heldFromStage && p.heldFromStage !== 'ON_HOLD') return p.heldFromStage;
  if (p.stage !== 'ON_HOLD') return p.stage;
  const m = p.nextMilestone ?? '';
  const guess: [RegExp, StageCode][] = [[/\bproto/i, 'PROTO'], [/\bDV\b/, 'DV'], [/\bPP\b|pilot/i, 'PP'], [/\bMP\b|mass prod/i, 'MP'], [/\bCE\b|concept/i, 'CE'], [/tool|trial/i, 'TOOLING']];
  const hit = guess.find(([re]) => re.test(m));
  if (hit) return hit[1];
  return p.plan?.find((a) => a.status !== 'DONE')?.stage ?? null;
}

// ---- Phase 04 (4I): gate readiness and history ----------------------------------------------------------------
//
// Readiness rules (POC; documented, not client-approved):
// - Ready = every mandatory deliverable (gate item) of the stage is executed (DONE) AND technically APPROVED, and no
//   critical blocker is open. 100% activity progress alone is never ready.
// - Other (non-gate) activities of the stage are reported as completion and as a warning, not as a blocker: the
//   template does not say which of them are gate-critical, and the reviewer sees the open count.
// - Critical blocker = a blocking request (requests.ts isRequestBlocking) on a mandatory deliverable or on a child task
//   of one. Blocking requests on other stage activities are warnings.
// - Approvers: the stage co-approver (gateCoApproverTeam, client Q8) then the R&D head.

type GS = Pick<DomainState, 'requests' | 'decisions' | 'tasks' | 'teams' | 'people'>;
export interface DeliverableRow { a: PlanActivity; d: Deliverable; storeId: string }
export interface GateReadiness {
  stage: StageCode;
  label: string;
  /** Stage and any stage merged into it. */
  group: StageCode[];
  activities: { done: number; total: number };
  deliverables: DeliverableRow[];
  mandatory: { total: number; done: number; submitted: number; approved: number };
  blockers: Request[];
  otherBlockers: Request[];
  approvers: { coApprover: 'TEAM_LEAD' | 'dqa' | null; coApproverId?: string; headId: string };
  /** Returned deliverables with the reviewer's observation. */
  observations: DeliverableRow[];
  /** Gate reviews of this stage, oldest first. */
  decisions: Decision[];
  closure: { planned?: string; committed?: string; forecast?: string; actual?: string };
  /** Exact human-readable reasons the gate is not ready (empty when ready). */
  missing: string[];
  /** The deliverable part of `missing` (Go and Conditional go are refused while any remain). */
  missingDeliverables: string[];
  warnings: string[];
  ready: boolean;
}

const headOf = (s: Pick<DomainState, 'people'>) => s.people.find((p) => p.role === 'HEAD')?.id ?? '';
const leadOf = (s: Pick<DomainState, 'teams'>, teamId: string) => s.teams.find((t) => t.id === teamId)?.leaderId ?? '';

/** The person who co-approves a stage's gate and reviews its deliverables (undefined: the head alone). */
export function coApproverId(s: Pick<DomainState, 'teams'>, p: Pick<Project, 'teamId' | 'dqaApproverId'>, stage: StageCode): string | undefined {
  const co = gateCoApproverTeam(stage);
  return (co === 'TEAM_LEAD' ? leadOf(s, p.teamId) : co === 'dqa' ? p.dqaApproverId ?? leadOf(s, 'dqa') : '') || undefined;
}

/** Activities whose work the gate of `stage` covers. The current stage of a tooling / infra project: its track step. */
export const gateActivities = (p: Project, stage: StageCode): PlanActivity[] =>
  stage === p.stage ? currentStageActivities(p) : (p.plan ?? []).filter((a) => stageGroup(p, stage).includes(a.stage));

const maxOf = (xs: (string | undefined)[]) => xs.reduce<string>((m, x) => (x && x > m ? x : m), '') || undefined;

/** Requests linked to a plan activity (as workitems.activityItem links them) or to a child task of it. */
export function requestsOn(p: Project, a: PlanActivity, s: Pick<DomainState, 'requests' | 'tasks'>): Request[] {
  const storeId = `${p.id}:${a.activityId}`;
  const children = new Set(s.tasks.filter((t) => t.activityId === storeId).map((t) => t.id));
  return s.requests.filter((r) => r.id === a.requestId || (r.projectId === p.id && r.activityId === a.activityId)
    || r.affects?.some((x) => x.projectId === p.id && x.activityId === a.activityId) || (!!r.taskId && children.has(r.taskId)));
}

const REVIEWER_LABEL = { dqa: 'DQA', TEAM_LEAD: 'the team lead' } as const;

/** Is the gate of `stage` ready to request? Pure; the store's requestGate refuses with `missing`. */
export function gateReadiness(p: Project, stage: StageCode, s: GS): GateReadiness {
  const label = isTrack(stage) && stage === p.stage ? stageLabel(p) : STAGE_LABEL[stage];
  const acts = gateActivities(p, stage);
  const rows: DeliverableRow[] = acts.filter(isGateItem).map((a) => ({ a, d: deliverableOf(a)!, storeId: `${p.id}:${a.activityId}` }));
  const co = gateCoApproverTeam(stage);
  const reviewer = co ? REVIEWER_LABEL[co] : 'the R&D head';
  const missingDeliverables: string[] = [];
  for (const { a, d } of rows) {
    const n = `${a.sNo} ${a.name}`;
    if (a.status !== 'DONE') missingDeliverables.push(`${n}: activity not done`);
    if (d.status === 'PENDING') missingDeliverables.push(`${n}: deliverable not submitted`);
    else if (d.status === 'SUBMITTED') missingDeliverables.push(`${n}: awaiting review by ${reviewer} (rev ${d.revision})`);
    else if (d.status === 'RETURNED') missingDeliverables.push(`${n}: returned for correction${d.observation ? ` (${d.observation})` : ''}`);
  }
  const gateIds = new Set(rows.map((r) => r.a.activityId));
  const blockers: Request[] = [];
  const otherBlockers: Request[] = [];
  for (const a of acts) for (const r of requestsOn(p, a, s).filter(isRequestBlocking)) {
    const list = gateIds.has(a.activityId) ? blockers : otherBlockers;
    if (!blockers.includes(r) && !list.includes(r)) list.push(r);
  }
  const team = (id: string) => s.teams.find((t) => t.id === id)?.name ?? id;
  const noPlan = !p.plan?.length && !isTrack(stage);
  const missing = [
    ...(noPlan ? ['No stage-gate plan yet'] : []),
    ...missingDeliverables,
    ...blockers.map((r) => `Blocked by request "${r.title}" to ${team(r.toId)} (${PHASE_LABEL[requestPhase(r)].toLowerCase()})`),
  ];
  const openOther = acts.filter((a) => !isGateItem(a) && a.status !== 'DONE').length;
  const warnings = [
    ...(openOther ? [`${openOther} other ${label} ${openOther === 1 ? 'activity' : 'activities'} still open`] : []),
    ...(otherBlockers.length ? [`${otherBlockers.length} blocking ${otherBlockers.length === 1 ? 'request' : 'requests'} on other ${label} activities`] : []),
  ];
  const sp = p.stagePlan?.find((x) => x.stage === stage);
  const allDone = acts.length > 0 && acts.every((a) => a.status === 'DONE');
  const closure = sp
    ? { planned: sp.baselineEnd || undefined, committed: sp.committedEnd || undefined, forecast: sp.forecastEnd || undefined, actual: sp.actualEnd }
    : acts.length
      ? { planned: maxOf(acts.map((a) => a.baselineEnd)), committed: maxOf(acts.map((a) => a.committedEnd)), forecast: maxOf(acts.map((a) => a.forecastEnd)), actual: allDone ? maxOf(acts.map((a) => a.actualEnd)) : undefined }
      : { committed: stage === p.stage ? p.nextMilestoneDate ?? undefined : undefined };
  return {
    stage, label, group: stageGroup(p, stage),
    activities: { done: acts.filter((a) => a.status === 'DONE').length, total: acts.length },
    deliverables: rows,
    mandatory: {
      total: rows.length, done: rows.filter((r) => r.a.status === 'DONE').length,
      submitted: rows.filter((r) => r.d.status === 'SUBMITTED' || r.d.status === 'APPROVED').length,
      approved: rows.filter((r) => r.d.status === 'APPROVED').length,
    },
    blockers, otherBlockers,
    approvers: { coApprover: co, coApproverId: coApproverId(s, p, stage), headId: headOf(s) },
    observations: rows.filter((r) => r.d.status === 'RETURNED'),
    decisions: s.decisions.filter((d) => d.kind === 'GATE' && d.projectId === p.id && d.stage === stage),
    closure, missing, missingDeliverables, warnings,
    ready: missing.length === 0 && (rows.length > 0 || isTrack(stage)),
  };
}

export interface GateEvent { at: string; byId?: string; text: string; detail?: string; tone?: 'success' | 'warning' | 'danger' | 'neutral' }
const OUTCOME_TEXT = { GO: 'Go', CONDITIONAL_GO: 'Conditional go', HOLD: 'Hold', RECYCLE: 'Recycle', STOP: 'Stopped' } as const;

/** Approval history of a stage's gate, oldest first: deliverable submissions / reviews, gate requests, co-approval or
 *  return, the head's decision (true outcome), conditions, stage progression, and stage skip / merge proposals.
 *  `cleared`: recorded exception decisions (store clearedExceptions; R3 ids give the review dates). */
export function gateTimeline(
  p: Project, stage: StageCode, s: Pick<DomainState, 'decisions' | 'tasks'>,
  cleared: Record<string, { at: string; byId: string }> = {},
): GateEvent[] {
  const out: GateEvent[] = [];
  const group = stageGroup(p, stage);
  for (const a of (p.plan ?? []).filter((x) => group.includes(x.stage) && isGateItem(x))) {
    for (const h of a.deliverable?.history ?? []) {
      const n = `${a.sNo} ${a.name}`;
      out.push(h.action === 'SUBMITTED' ? { at: h.at, byId: h.byId, text: `${h.revision > 1 ? 'Resubmitted' : 'Submitted'}: ${n} (rev ${h.revision})`, detail: h.note }
        : h.action === 'APPROVED' ? { at: h.at, byId: h.byId, text: `Deliverable approved: ${n} (rev ${h.revision})`, detail: h.note, tone: 'success' }
        : h.action === 'RETURNED' ? { at: h.at, byId: h.byId, text: `Deliverable returned: ${n} (rev ${h.revision})`, detail: h.note, tone: 'warning' }
        : { at: h.at, byId: h.byId, text: `Evidence added: ${n}`, detail: h.note });
    }
  }
  for (const d of s.decisions.filter((x) => x.projectId === p.id && ((x.kind === 'GATE' && x.stage && group.includes(x.stage)) || (x.kind === 'STAGE_CONFIG' && x.stageConfig)))) {
    if (d.kind === 'STAGE_CONFIG') {
      const c = d.stageConfig!;
      const what = c.change === 'SKIP' ? `skip ${STAGE_LABEL[c.stage]}` : `merge ${STAGE_LABEL[c.stage]} into ${STAGE_LABEL[c.mergeInto ?? c.stage]}`;
      out.push({ at: d.raisedOn, byId: d.raisedById, text: `Stage change proposed: ${what}`, detail: d.ask || undefined });
      const r = cleared[`R3:${d.id}`];
      if (d.status !== 'PENDING') out.push({ at: r?.at ?? d.raisedOn, byId: r?.byId, text: `Stage change ${d.status === 'DECIDED' ? 'approved' : 'not approved'}: ${what}`, detail: d.outcome, tone: d.status === 'DECIDED' ? 'success' : 'neutral' });
      continue;
    }
    out.push({ at: d.raisedOn, byId: d.raisedById, text: `Gate review requested${d.skipStage ? ' (skip next stage)' : ''}`, detail: d.lessons });
    const coId = d.coApprovedBy ?? (d.status === 'PUSHED_BACK' && d.approverId ? d.approverId : undefined);
    const coAt = coId ? cleared[`R3:${d.id}:${coId}`]?.at : undefined;
    if (d.coApprovedBy) out.push({ at: coAt ?? d.raisedOn, byId: d.coApprovedBy, text: 'Co-approved', tone: 'success' });
    if (d.status === 'PUSHED_BACK' && d.approverId) out.push({ at: coAt ?? d.raisedOn, byId: d.approverId, text: 'Returned for correction', detail: d.outcome?.replace(/^Returned for correction: /, ''), tone: 'warning' });
    const fin = cleared[`R3:${d.id}`];
    if (d.outcomeKind) {
      const k = d.outcomeKind;
      out.push({ at: fin?.at ?? d.raisedOn, byId: fin?.byId, text: `Head decision: ${OUTCOME_TEXT[k]}`, detail: d.outcome || undefined,
        tone: k === 'GO' || k === 'CONDITIONAL_GO' ? 'success' : k === 'STOP' ? 'danger' : k === 'RECYCLE' ? 'warning' : 'neutral' });
      for (const t of s.tasks.filter((x) => x.followUpOf === d.id))
        out.push({ at: fin?.at ?? d.raisedOn, byId: t.ownerIds[0], text: `${k === 'RECYCLE' ? 'Rework' : 'Condition'}: ${t.title}`, detail: `Due ${fmtShort(t.forecastDate)}${t.status === 'DONE' ? ' · done' : ''}` });
      if (d.advancedTo) out.push({ at: fin?.at ?? d.raisedOn, byId: fin?.byId, text: `Moved to ${d.advancedTo}`, tone: 'success' });
    } else if (d.status !== 'PENDING' && !d.approverId) {
      // Decided before outcomes were recorded: only Go vs not-Go is known.
      const go = d.status === 'DECIDED';
      out.push({ at: fin?.at ?? d.raisedOn, byId: fin?.byId, text: go ? 'Head decision: Go' : 'Head decision: not approved', detail: d.outcome || undefined, tone: go ? 'success' : 'neutral' });
    }
  }
  return out.map((e, i) => [e, i] as const).sort((x, y) => x[0].at.localeCompare(y[0].at) || x[1] - y[1]).map(([e]) => e);
}

/** Stages a gate workspace can inspect: the stage plan, else the rail stages present in the plan, else the current stage. */
export function inspectableStages(p: Project): StageCode[] {
  if (p.stagePlan?.length) return p.stagePlan.map((x) => x.stage);
  const inPlan = RAIL_STAGES.filter((st) => p.plan?.some((a) => a.stage === st));
  return inPlan.length ? inPlan : p.stage === 'ON_HOLD' ? [] : [p.stage];
}
