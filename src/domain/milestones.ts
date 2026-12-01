// Phase 04 (4E, 4C, 4A): stage milestone plan, baselines, schedule proposal for the creation wizard, and the
// programme roll-up. Pure; "today" is always passed in.
//
// Single source of truth: `project.stagePlan` is authoritative for stage milestones. The store keeps
// `project.nextMilestone` / `nextMilestoneDate` equal to the current stage's entry (syncStagePlan after every action).
// Seed projects without a stagePlan keep their stored milestone (Phase 02 behaviour).
//
// Date semantics per stage:
//   baseline  = latest approved Baseline version (v1 at publish; only an approved rebaseline adds a version)
//   committed = set at publish (max activity committedEnd); moved only by an approved rebaseline or a merge into the
//               stage. Activity-level extensions do not move a stage commitment (Phase 02: the committed milestone
//               never moves with operations).
//   forecast  = max forecastEnd of the stage's activities, recomputed on every action
//   actual    = gate Go date, else the last activity actual, only once the gate is approved; never on a skipped stage
import { addWorkingDays, daysBetween, fmtShort, nextWorkingDay, workingDaysBetween } from '../lib/dates';
import { isTrack } from './gate';
import { committedMilestone, milestoneImpact, projectHealth } from './health';
import { isRequestBlocking } from './requests';
import { scheduleTemplate } from './scheduler';
import { getTemplate } from './templates';
import {
  RAIL_STAGES, STAGE_LABEL, TRACK_STEPS, isDraftProject,
  type Decision, type DomainState, type PlanActivity, type Programme, type Project, type ProjectDraftInput, type Rag,
  type RailStage, type StageApplicability, type StageCode, type StagePlan, type Template,
} from './types';

const max = (xs: (string | undefined)[]) => xs.reduce<string>((m, x) => (x && x > m ? x : m), '');
const min = (xs: string[]) => xs.reduce<string>((m, x) => (!m || x < m ? x : m), '');

/** Stage plan from plan activities, in `stages` order. Gate status is filled in by syncStagePlan. */
export function deriveStagePlan(
  plan: PlanActivity[],
  stages: StageCode[],
  config: Partial<Record<StageCode, { applicability: StageApplicability; mergedInto?: StageCode }>> = {},
): StagePlan[] {
  return stages.map((stage) => {
    const acts = plan.filter((a) => a.stage === stage);
    const done = acts.length > 0 && acts.every((a) => a.status === 'DONE');
    const c = config[stage];
    return {
      stage,
      applicability: c?.applicability ?? 'INCLUDED',
      ...(c?.mergedInto ? { mergedInto: c.mergedInto } : {}),
      baselineStart: min(acts.map((a) => a.baselineStart)),
      baselineEnd: max(acts.map((a) => a.baselineEnd)),
      committedEnd: max(acts.map((a) => a.committedEnd)),
      forecastEnd: max(acts.map((a) => a.forecastEnd)),
      ...(done ? { actualEnd: max(acts.map((a) => a.actualEnd)) } : {}),
      gateStatus: c?.applicability === 'SKIPPED' ? 'SKIPPED' : 'NOT_STARTED',
    };
  });
}

/** Has the project passed its last gate? (advanceStage marks it so; existing convention.) */
const isClosed = (p: Pick<Project, 'nextMilestone'>) => p.nextMilestone === 'Project closed';

/**
 * Maintains a project's stagePlan (forecast, actual, gate status) and the mirrored nextMilestone / nextMilestoneDate.
 * Returns the same object when nothing changed. Projects without a stagePlan, and drafts, are returned unchanged.
 */
export function syncStagePlan(p: Project, decisions: Pick<Decision, 'kind' | 'status' | 'projectId' | 'stage'>[]): Project {
  if (!p.stagePlan || isDraftProject(p)) return p;
  const order = p.stagePlan.map((x) => x.stage);
  const closed = isClosed(p);
  const ci = order.indexOf(p.stage);
  const plan = p.plan ?? [];
  const stagePlan = p.stagePlan.map((e): StagePlan => {
    const acts = plan.filter((a) => a.stage === e.stage);
    const forecastEnd = max(acts.map((a) => a.forecastEnd)) || e.forecastEnd;
    if (e.applicability === 'SKIPPED') return { ...e, forecastEnd, actualEnd: undefined, gateStatus: 'SKIPPED' };
    const group = e.applicability === 'MERGED' && e.mergedInto ? e.mergedInto : e.stage;
    const gi = order.indexOf(group);
    const pending = decisions.some((d) => d.kind === 'GATE' && d.status === 'PENDING' && d.projectId === p.id && d.stage === group);
    const gateStatus = closed || (ci >= 0 && gi < ci) ? 'APPROVED' : gi === ci ? (pending ? 'REVIEW_REQUESTED' : 'IN_PROGRESS') : 'NOT_STARTED';
    const actualEnd = gateStatus === 'APPROVED' ? e.actualEnd ?? (max(acts.map((a) => a.actualEnd)) || undefined) : undefined;
    const out: StagePlan = { ...e, forecastEnd, gateStatus };
    if (actualEnd) out.actualEnd = actualEnd; else delete out.actualEnd;
    return out;
  });
  let nextMilestone = p.nextMilestone ?? null;
  let nextMilestoneDate = p.nextMilestoneDate ?? null;
  const cur = stagePlan.find((x) => x.stage === p.stage);
  if (!p.stopped && !closed && cur) {
    nextMilestone = isTrack(p.stage) ? `${TRACK_STEPS[p.stage][p.trackStep ?? 0]} complete` : `${STAGE_LABEL[p.stage]} closure`;
    nextMilestoneDate = cur.committedEnd || null;
  }
  const same = nextMilestone === (p.nextMilestone ?? null) && nextMilestoneDate === (p.nextMilestoneDate ?? null)
    && JSON.stringify(stagePlan) === JSON.stringify(p.stagePlan);
  return same ? p : { ...p, stagePlan, nextMilestone, nextMilestoneDate };
}

export type StageStatus = 'completed' | 'current' | 'upcoming' | 'skipped' | 'merged';
/** How a stage stands for rails and timelines. A skipped stage is never "completed". */
export function stageStatus(p: Pick<Project, 'stage' | 'stagePlan' | 'nextMilestone'>, stage: StageCode): StageStatus {
  const e = p.stagePlan?.find((x) => x.stage === stage);
  if (e?.applicability === 'SKIPPED') return 'skipped';
  if (e?.applicability === 'MERGED') return 'merged';
  const order: StageCode[] = p.stagePlan?.map((x) => x.stage) ?? [...RAIL_STAGES];
  const si = order.indexOf(stage), ci = order.indexOf(p.stage);
  if (si < 0 || ci < 0) return 'upcoming';
  return si < ci || (si === ci && isClosed(p)) ? 'completed' : si === ci ? 'current' : 'upcoming';
}

/** Variance of a stage: forecast − committed end in calendar days (null when either is missing). */
export const stageVarianceDays = (e: StagePlan) => (e.committedEnd && e.forecastEnd ? daysBetween(e.committedEnd, e.forecastEnd) : null);

// ---- Schedule proposal (creation wizard) ---------------------------------------------------------------------

export interface ScheduleProposal {
  templateId: string;
  stages: { stage: StageCode; applicability: StageApplicability; mergedInto?: StageCode; days: number; start: string; end: string }[];
  start: string;
  end: string;
  /** False when the target release is earlier than the schedule allows. Nothing is compressed automatically. */
  feasible: boolean;
  /** Working days the schedule ends after the target (0 when feasible). */
  gapWorkingDays: number;
  warnings: string[];
}

type ScheduleInput = Pick<ProjectDraftInput, 'templateId' | 'startDate' | 'targetReleaseDate' | 'stageDurations' | 'stageConfig'>;

/** Requested applicability → what creation may store: SKIPPED / MERGED become proposals for the R&D head. */
export function proposedConfig(input: Pick<ProjectDraftInput, 'templateId' | 'stageConfig'>) {
  const t = getTemplate(input.templateId);
  const out: Partial<Record<StageCode, { applicability: StageApplicability; mergedInto?: StageCode }>> = {};
  for (const s of t?.stages ?? []) if (s.defaultApplicability !== 'INCLUDED') out[s.code] = { applicability: s.defaultApplicability };
  for (const c of input.stageConfig ?? []) {
    const a = c.applicability === 'SKIPPED' ? 'SKIP_PROPOSED' : c.applicability === 'MERGED' ? 'MERGE_PROPOSED' : c.applicability;
    out[c.stage] = a === 'MERGE_PROPOSED' ? { applicability: a, mergedInto: c.mergeInto } : { applicability: a };
  }
  return out;
}

/** Sequential stage windows from the start date using the template's (or overridden) working days per stage.
 *  Proposed skips / merges stay scheduled until the head approves them. */
export function proposeSchedule(input: ScheduleInput): ScheduleProposal {
  const t = getTemplate(input.templateId);
  const start = nextWorkingDay(input.startDate);
  if (!t) return { templateId: input.templateId, stages: [], start, end: start, feasible: false, gapWorkingDays: 0, warnings: ['Unknown template'] };
  const cfg = proposedConfig(input);
  const warnings: string[] = [];
  let cursor = start;
  const stages = t.stages.map((s) => {
    const requested = input.stageDurations?.[s.code];
    const days = Math.max(1, Math.round(requested ?? s.plannedDays));
    if (requested !== undefined && requested < 1) warnings.push(`${STAGE_LABEL[s.code]} needs at least 1 working day`);
    const end = addWorkingDays(cursor, days - 1);
    const c = cfg[s.code];
    const row = { stage: s.code, applicability: c?.applicability ?? 'INCLUDED', ...(c?.mergedInto ? { mergedInto: c.mergedInto } : {}), days, start: cursor, end };
    if (c?.applicability === 'SKIP_PROPOSED') warnings.push(`${STAGE_LABEL[s.code]} stays in the schedule until the R&D head approves skipping it`);
    if (c?.applicability === 'MERGE_PROPOSED') warnings.push(`${STAGE_LABEL[s.code]} merge into ${c.mergedInto ? STAGE_LABEL[c.mergedInto] : '?'} needs the R&D head's approval`);
    cursor = addWorkingDays(end, 1);
    return row;
  });
  const end = stages.at(-1)?.end ?? start;
  const target = input.targetReleaseDate;
  const gap = target && end > target ? workingDaysBetween(target, end) : 0;
  if (gap > 0) warnings.push(`Target release ${fmtShort(target!)} is ${gap} working days earlier than the planned schedule allows (${fmtShort(end)}). Shorten stage durations or move the target; nothing is compressed automatically.`);
  return { templateId: t.id, stages, start, end, feasible: gap === 0, gapWorkingDays: gap, warnings };
}

/** Dated plan for a draft at publish. Owners: `assignments` (null = unassigned on purpose); without one, team-leader
 *  activities go to the project owner and everything else stays unassigned (never pretends every activity has an owner). */
export function buildDraftPlan(input: ProjectDraftInput, ownerId: string): PlanActivity[] {
  const t = getTemplate(input.templateId)!;
  const proposal = proposeSchedule(input);
  const days = new Map(proposal.stages.map((s) => [s.stage, s.days]));
  const tpl: Template = { ...t.template, stages: t.template.stages.map((s) => ({ ...s, plannedDays: days.get(s.code) ?? s.plannedDays })) };
  const first = proposal.stages[0];
  const plan = scheduleTemplate(tpl, { stage: first.stage as RailStage, endDate: first.end }, { leaderId: ownerId, inchargeId: '', memberIds: [] });
  return plan.map((a) => {
    const assigned = input.assignments && a.activityId in input.assignments ? input.assignments[a.activityId] : undefined;
    const ownerIdOut = assigned !== undefined ? assigned ?? undefined : a.ownerId || undefined;
    const { ownerId: _o, ...rest } = a;
    void _o;
    return ownerIdOut ? { ...rest, ownerId: ownerIdOut } : rest;
  });
}

// ---- Programme roll-up (4A) ------------------------------------------------------------------------------------

export interface ModelRollup {
  projectId: string;
  name: string;
  modelName?: string;
  stage: StageCode;
  health: Rag;
  healthSource: string;
  milestone: string | null;
  committed: string | null;
  forecast: string | null;
  varianceDays: number | null;
}
export interface ProgrammeRollup {
  programme: Programme;
  models: ModelRollup[];
  /** Live requests that hold up more than one model of the programme (one root cause, several consumers). */
  sharedBlockers: { requestId: string; title: string; toId: string; projectIds: string[] }[];
  overall: {
    health: Rag | 'unknown';
    reason: string;
    /** Earliest committed milestone (across models) whose forecast lands after it. */
    earliestSlip: { projectId: string; milestone: string | null; committed: string; forecast: string; varianceDays: number } | null;
  };
}

const RANK: Record<Rag, number> = { green: 0, amber: 1, red: 2 };

/**
 * Overall programme status, by an explicit rule (not an unweighted average):
 *   health = the WORST effective health of its active (non-draft, non-stopped) models: one red model makes the
 *            programme red, because a programme ships when all its models do;
 *   earliestSlip = the model milestone with the earliest committed date among those forecast late, i.e. the first
 *            date the programme will miss.
 */
export function programmeRollup(
  programme: Programme,
  s: Pick<DomainState, 'projects' | 'tasks' | 'requests' | 'demoToday' | 'settings'>,
): ProgrammeRollup {
  const projects = s.projects.filter((p) => p.programmeId === programme.id && !isDraftProject(p));
  const models = projects.map((p): ModelRollup => {
    const h = projectHealth(p, s);
    const m = milestoneImpact(p, s);
    return { projectId: p.id, name: p.name, modelName: p.modelName, stage: p.stage, health: h.effective, healthSource: h.source,
      milestone: m.milestone, committed: committedMilestone(p), forecast: m.forecast, varianceDays: m.varianceDays };
  });
  const ids = new Set(projects.map((p) => p.id));
  const sharedBlockers = s.requests.filter(isRequestBlocking).map((r) => ({
    requestId: r.id, title: r.title, toId: r.toId,
    projectIds: [...new Set([r.projectId, ...(r.affects ?? []).map((x) => x.projectId)].filter((x): x is string => !!x && ids.has(x)))],
  })).filter((b) => b.projectIds.length > 1);
  const live = models.filter((m) => !projects.find((p) => p.id === m.projectId)!.stopped);
  const worst = live.reduce<ModelRollup | null>((w, m) => (!w || RANK[m.health] > RANK[w.health] ? m : w), null);
  const slips = models.filter((m) => m.committed && m.forecast && (m.varianceDays ?? 0) > 0).sort((a, b) => a.committed!.localeCompare(b.committed!));
  const e = slips[0];
  const earliestSlip = e ? { projectId: e.projectId, milestone: e.milestone, committed: e.committed!, forecast: e.forecast!, varianceDays: e.varianceDays! } : null;
  const reason = !worst ? 'No active models'
    : `Worst model: ${worst.modelName ?? worst.name} (${worst.health})${earliestSlip ? `; first slip ${earliestSlip.milestone ?? 'milestone'} ${fmtShort(earliestSlip.committed)} → ${fmtShort(earliestSlip.forecast)}` : ''}`;
  return { programme, models, sharedBlockers, overall: { health: worst?.health ?? 'unknown', reason, earliestSlip } };
}

