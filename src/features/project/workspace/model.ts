// Project workspace read models (Phase 04, 4D). Pure: activity hierarchy and filters, the project's requests,
// and a structured project history derived only from existing state (never invented).
import { isGateItem } from '../../../domain/gate';
import { fmtShort } from '../../../lib/dates';
import { isRequestBlocking } from '../../../domain/requests';
import { isItemBlocked, isItemOverdue, isItemUnassigned, type WorkItem } from '../../../domain/workitems';
import {
  ASK_LABEL, GATE_OUTCOME_LABEL, PRIORITY_LABEL, STAGE_LABEL,
  type ActionLogEntry, type DateChange, type Decision, type PlanActivity, type Priority, type Project, type Request, type ReasonCode, type StageCode, type Task, type TaskStatus,
} from '../../../domain/types';

// ---- Activity hierarchy: stage → group (subStage) → activity -----------------------------------------------
export interface ActivityGroup { name: string; acts: PlanActivity[] }
export interface StageNode { stage: StageCode; groups: ActivityGroup[]; count: number }

/** Stages in `order` (stage plan order, else first appearance), groups in plan order. Empty stages are dropped. */
export function activityTree(plan: PlanActivity[], order?: StageCode[]): StageNode[] {
  const stages = order?.length ? order : [...new Set(plan.map((a) => a.stage))];
  return stages.map((stage) => {
    const groups: ActivityGroup[] = [];
    for (const a of plan.filter((x) => x.stage === stage)) {
      const g = groups.find((x) => x.name === a.subStage);
      if (g) g.acts.push(a); else groups.push({ name: a.subStage, acts: [a] });
    }
    return { stage, groups, count: groups.reduce((n, g) => n + g.acts.length, 0) };
  }).filter((n) => n.count > 0);
}

export type ActivityFlag = '' | 'blocked' | 'unassigned' | 'overdue';
export interface ActivityFilter { stage: StageCode | ''; owner: string; status: TaskStatus | ''; priority: Priority | ''; flag: ActivityFlag }
export const NO_ACTIVITY_FILTER: ActivityFilter = { stage: '', owner: '', status: '', priority: '', flag: '' };
/** URL param per filter field (stage is shared with the header's stage inspector). */
export const FILTER_PARAM: Record<keyof ActivityFilter, string> = { stage: 'stage', owner: 'owner', status: 'status', priority: 'priority', flag: 'flag' };

/** Does a work item (activity or task) pass the filter? owner '-' = unassigned. */
export function matchItem(w: WorkItem, f: ActivityFilter, today: string): boolean {
  return (!f.stage || w.stage === f.stage)
    && (!f.owner || (f.owner === '-' ? w.ownerIds.length === 0 : w.ownerIds.includes(f.owner)))
    && (!f.status || w.status === f.status)
    && (!f.priority || w.priority === f.priority)
    && (f.flag !== 'blocked' || isItemBlocked(w))
    && (f.flag !== 'unassigned' || isItemUnassigned(w))
    && (f.flag !== 'overdue' || isItemOverdue(w, today));
}

/** The tree filtered: an activity stays when it matches; groups and stages without matches are dropped. */
export function filterTree(tree: StageNode[], items: Map<string, WorkItem>, projectId: string, f: ActivityFilter, today: string): StageNode[] {
  return tree.map((n) => {
    const groups = n.groups.map((g) => ({ ...g, acts: g.acts.filter((a) => { const w = items.get(`${projectId}:${a.activityId}`); return !!w && matchItem(w, f, today); }) })).filter((g) => g.acts.length);
    return { ...n, groups, count: groups.reduce((k, g) => k + g.acts.length, 0) };
  }).filter((n) => n.count > 0);
}

export const isDeliverable = isGateItem;

// ---- Requests on the project --------------------------------------------------------------------------------
/** Requests linked to the project: its own (projectId), shared ones that list it in `affects`, and those on its tasks. */
export function projectRequests(p: Pick<Project, 'id'>, requests: Request[], tasks: Pick<Task, 'id' | 'projectId'>[]): Request[] {
  const mine = new Set(tasks.filter((t) => t.projectId === p.id).map((t) => t.id));
  return requests.filter((r) => r.projectId === p.id || r.affects?.some((x) => x.projectId === p.id) || (!!r.taskId && mine.has(r.taskId)));
}
/** Requests of the other models in the same programme that are not already linked to this project. */
export function relatedModelRequests(p: Pick<Project, 'id' | 'programmeId'>, projects: Pick<Project, 'id' | 'programmeId'>[], requests: Request[], tasks: Pick<Task, 'id' | 'projectId'>[]): Request[] {
  if (!p.programmeId) return [];
  const own = new Set(projectRequests(p, requests, tasks).map((r) => r.id));
  const siblings = projects.filter((x) => x.programmeId === p.programmeId && x.id !== p.id);
  return siblings.flatMap((x) => projectRequests(x, requests, tasks)).filter((r, i, a) => !own.has(r.id) && a.findIndex((y) => y.id === r.id) === i);
}
/** Blocking requests on the project (open and not delivered). */
export const projectBlockers = (p: Pick<Project, 'id'>, requests: Request[], tasks: Pick<Task, 'id' | 'projectId'>[]) =>
  projectRequests(p, requests, tasks).filter(isRequestBlocking);

// ---- History ----------------------------------------------------------------------------------------------------
export type HistoryKind = 'publication' | 'baseline' | 'stage' | 'hold' | 'gate' | 'date' | 'ownership' | 'health';
export const HISTORY_KIND_LABEL: Record<HistoryKind, string> = {
  publication: 'Publication', baseline: 'Baseline', stage: 'Stage change', hold: 'Hold / resume', gate: 'Gate', date: 'Dates', ownership: 'Ownership', health: 'Health',
};
export interface ProjectEvent { at: string; byId?: string; kind: HistoryKind; text: string; detail?: string; tone?: 'success' | 'warning' | 'danger' | 'neutral'; source: string }

type HState = {
  actionLog: ActionLogEntry[]; decisions: Decision[]; dateChanges: DateChange[]; tasks: Pick<Task, 'id' | 'projectId' | 'title'>[];
  clearedExceptions?: Record<string, { at: string; byId: string }>; reasonCodes?: ReasonCode[];
};

const LOG: Record<string, [HistoryKind, string]> = {
  PROJECT_CREATE: ['publication', 'Project created'], PROJECT_DRAFT: ['publication', 'Draft saved'], PROJECT_DRAFT_EDIT: ['publication', 'Draft edited'],
  PROJECT_PUBLISH: ['publication', 'Published'], PLAN_INSTANTIATE: ['publication', 'Plan built from template'],
  PROJECT_HOLD: ['hold', 'Put on hold'], PROJECT_RESUME: ['hold', 'Resumed'],
  STAGE_SKIP: ['stage', 'Stage skipped (R&D head)'], STAGE_MERGE: ['stage', 'Stages merged (R&D head)'],
  RAG_OVERRIDE: ['health', 'Health override'], RAG_OVERRIDE_CLEARED: ['health', 'Health back to automatic'],
  ACTIVITY_ASSIGN: ['ownership', 'Activity assigned'],
};

/** Project-level events, newest first, from actionLog, decisions, dateChanges and baselines only. */
export function projectHistory(p: Project, s: HState): ProjectEvent[] {
  const out: ProjectEvent[] = [];
  const pre = `${p.id}:`;
  const act = (id: string) => { const a = p.plan?.find((x) => `${p.id}:${x.activityId}` === id); return a ? `${a.sNo} ${a.name}` : undefined; };
  const taskIds = new Set(s.tasks.filter((t) => t.projectId === p.id).map((t) => t.id));
  const reason = (c: string) => s.reasonCodes?.find((r) => r.code === c)?.label ?? c;
  const cleared = s.clearedExceptions ?? {};

  for (const l of s.actionLog) {
    const m = LOG[l.action];
    if (!m || !(l.entityId === p.id || l.entityId.startsWith(pre))) continue;
    out.push({ at: l.at, byId: l.byId, kind: m[0], text: l.entityId.startsWith(pre) ? `${m[1]}: ${act(l.entityId) ?? l.entityId}` : m[1], detail: l.note, source: `log:${l.id}` });
  }
  for (const b of p.baselines ?? []) {
    out.push({ at: b.at, byId: b.byId, kind: 'baseline', text: `Baseline v${b.version}`, detail: b.reason, source: `baseline:${b.version}` });
  }
  for (const d of s.decisions.filter((x) => x.projectId === p.id)) {
    const fin = cleared[`R3:${d.id}`];
    const decidedAt = fin?.at ?? d.raisedOn;
    if (d.kind === 'GATE') {
      const st = d.stage ? STAGE_LABEL[d.stage] : '';
      out.push({ at: d.raisedOn, byId: d.raisedById, kind: 'gate', text: `${st} gate review requested${d.skipStage ? ' (skip next stage)' : ''}`, source: `dec:${d.id}` });
      if (d.outcomeKind) {
        const k = d.outcomeKind;
        out.push({ at: decidedAt, byId: fin?.byId, kind: 'gate', text: `${st} gate decision: ${GATE_OUTCOME_LABEL[k]}${d.advancedTo ? ` · moved to ${d.advancedTo}` : ''}`, detail: d.outcome || undefined,
          tone: k === 'GO' || k === 'CONDITIONAL_GO' ? 'success' : k === 'STOP' ? 'danger' : k === 'RECYCLE' ? 'warning' : 'neutral', source: `dec:${d.id}:out` });
      } else if (d.status === 'PUSHED_BACK') {
        out.push({ at: decidedAt, byId: fin?.byId ?? d.approverId, kind: 'gate', text: `${st} gate returned for correction`, detail: d.outcome || undefined, tone: 'warning', source: `dec:${d.id}:out` });
      } else if (d.status === 'DECIDED') {
        out.push({ at: decidedAt, byId: fin?.byId, kind: 'gate', text: `${st} gate decided`, detail: d.outcome || undefined, source: `dec:${d.id}:out` });
      }
    } else if (d.kind === 'STAGE_CONFIG' || d.kind === 'REBASELINE' || (d.kind === 'APPROVAL' && d.rag)) {
      const kind: HistoryKind = d.kind === 'STAGE_CONFIG' ? 'stage' : d.kind === 'REBASELINE' ? 'baseline' : 'health';
      out.push({ at: d.raisedOn, byId: d.raisedById, kind, text: `${ASK_LABEL[d.kind]} asked: ${d.title}`, detail: d.ask || undefined, source: `dec:${d.id}` });
      if (d.status !== 'PENDING') out.push({ at: decidedAt, byId: fin?.byId, kind, text: `${ASK_LABEL[d.kind]} ${d.status === 'DECIDED' ? 'approved' : 'not approved'}`, detail: d.outcome || undefined, tone: d.status === 'DECIDED' ? 'success' : 'neutral', source: `dec:${d.id}:out` });
    }
  }
  for (const c of s.dateChanges) {
    const isMine = (c.entity === 'activity' && c.entityId.startsWith(pre)) || (c.entity === 'task' && taskIds.has(c.entityId));
    if (!isMine) continue;
    const what = c.entity === 'activity' ? act(c.entityId) ?? c.entityId : s.tasks.find((t) => t.id === c.entityId)?.title ?? c.entityId;
    out.push({ at: c.at, byId: c.byId, kind: 'date', text: `${c.field === 'committed' ? 'Committed' : 'Forecast'} date: ${what}`, detail: `${fmtShort(c.from)} → ${fmtShort(c.to)} · ${reason(c.reasonCode)}${c.originId ? ' · knock-on' : ''}${c.note ? ` · ${c.note}` : ''}`, source: `dc:${c.id}` });
  }
  return out.map((e, i) => [e, i] as const).sort((a, b) => b[0].at.localeCompare(a[0].at) || b[1] - a[1]).map(([e]) => e);
}

export const PRIORITY_OPTIONS = (['URGENT', 'HIGH', 'NORMAL', 'LOW'] as Priority[]).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }));
