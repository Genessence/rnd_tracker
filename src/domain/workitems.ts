// Unified work items: one read model over the two authoritative entities, Task and PlanActivity. Pure.
// Nothing here is stored: every WorkItem is derived on read, so the store never holds a duplicate copy.
//
// Identity: a WorkItemRef is discriminated, so a task and an activity can never collide.
//   task      -> key "task:<taskId>",                 storeId "<taskId>"
//   activity  -> key "act:<projectId>:<activityId>",   storeId "<projectId>:<activityId>" (the store's existing convention)
// Counting rule (no double counting):
//   - Project scope and progress = plan activities when the project has a plan; otherwise its tasks.
//   - A task created from an activity ("+ Task", Task.activityId set) is a child execution item: it appears in work
//     lists and counts towards personal workload, but never counts as project scope or project progress.
//   - Headline "deck" KPIs (open / overdue / due this week / waiting) stay task-based because they are compared with
//     the client's 13 Oct deck, which counted tasks. Screens label them as tasks.
import { isOpen as isTaskOpen } from './metrics';
import { isRequestBlocking } from './requests';
import { isDraftProject, SIZE_POINTS, type DateChange, type Priority, type PlanActivity, type Project, type Request, type Size, type StageCode, type Task, type TaskStatus, type WaitingOn } from './types';
import { addDays, weekEnd } from '../lib/dates';

export type WorkItemRef = { kind: 'task'; id: string } | { kind: 'activity'; projectId: string; activityId: string };
export type WorkItemSource = WorkItemRef['kind'];
export type WorkItemOrigin = 'template' | 'manual' | 'meeting' | 'seed';

/** Execution status labels shown to people. "Overdue" is not a status: it is derived from dates (see isItemOverdue). */
export const WORK_STATUS_LABEL: Record<TaskStatus, string> = { OPEN: 'To do', IN_PROGRESS: 'In progress', BLOCKED: 'Blocked', DONE: 'Completed' };

export interface WorkItem {
  key: string;
  ref: WorkItemRef;
  /** Id the store actions take (completeTask, moveForecast, updateTask ...). */
  storeId: string;
  source: WorkItemSource;
  origin: WorkItemOrigin;
  title: string;
  projectId: string | null;
  projectName: string | null;
  stage: StageCode | null;
  subStage: string | null;
  teamId: string;
  ownerIds: string[];
  status: TaskStatus;
  size: Size;
  points: number;
  baseline: string;
  committed: string;
  forecast: string;
  actual: string | null;
  lastUpdated: string | null;
  waitingOn: WaitingOn | null;
  /** Requests linked to this item (any state). */
  requestIds: string[];
  /** Activity kind from the template (approval, documentation, testing ...): deliverable type. Tasks: null. */
  deliverableKind: string | null;
  /** storeId of the parent activity for a child task. */
  parentStoreId: string | null;
  /** True for child tasks of an activity: excluded from project scope. */
  childOfActivity: boolean;
  /** Manual importance (NORMAL when unset). Not calculated risk. */
  priority: Priority;
  /** Supporting team's task that fulfils this incoming request (Task.supportsRequestId). */
  supportsRequestId: string | null;
}

export const refKey = (r: WorkItemRef) => (r.kind === 'task' ? `task:${r.id}` : `act:${r.projectId}:${r.activityId}`);
export const refStoreId = (r: WorkItemRef) => (r.kind === 'task' ? r.id : `${r.projectId}:${r.activityId}`);
/** Parses a store id back into a reference ("prj-rac-01:A3_7_9" is an activity, anything else a task). */
export const refFromStoreId = (id: string): WorkItemRef => {
  const i = id.indexOf(':');
  return i > 0 ? { kind: 'activity', projectId: id.slice(0, i), activityId: id.slice(i + 1) } : { kind: 'task', id };
};

type WS = { tasks: Task[]; projects: Project[]; requests: Request[] };

const ORIGIN: Record<Task['source'], WorkItemOrigin> = { 'deck-13-oct': 'seed', generated: 'seed', mom: 'meeting', user: 'manual' };

export function taskItem(t: Task, s: WS): WorkItem {
  const p = t.projectId ? s.projects.find((x) => x.id === t.projectId) : undefined;
  const reqIds = s.requests.filter((r) => r.taskId === t.id || r.affects?.some((x) => x.taskId === t.id)).map((r) => r.id);
  if (t.waitingOn && 'requestId' in t.waitingOn && t.waitingOn.requestId && !reqIds.includes(t.waitingOn.requestId)) reqIds.push(t.waitingOn.requestId);
  return {
    key: `task:${t.id}`, ref: { kind: 'task', id: t.id }, storeId: t.id, source: 'task', origin: ORIGIN[t.source],
    title: t.title, projectId: t.projectId ?? null, projectName: p?.name ?? null, stage: t.stage ?? null, subStage: null,
    teamId: t.teamId, ownerIds: t.ownerIds, status: t.status, size: t.size, points: SIZE_POINTS[t.size],
    baseline: t.baselineDate, committed: t.committedDate, forecast: t.forecastDate, actual: t.doneDate ?? null, lastUpdated: t.lastUpdatedAt,
    waitingOn: t.waitingOn ?? null, requestIds: reqIds, deliverableKind: null,
    parentStoreId: t.activityId ?? null, childOfActivity: !!t.activityId,
    priority: t.priority ?? 'NORMAL', supportsRequestId: t.supportsRequestId ?? null,
  };
}

export function activityItem(p: Project, a: PlanActivity, s: WS): WorkItem {
  const storeId = `${p.id}:${a.activityId}`;
  // Shared support (Request.affects): one request linked to every consumer activity.
  const reqs = s.requests.filter((r) => r.id === a.requestId || (r.projectId === p.id && r.activityId === a.activityId)
    || r.affects?.some((x) => x.projectId === p.id && x.activityId === a.activityId));
  // Blocking request, or a delivered one the requester has not confirmed yet ("awaiting verification").
  const live = reqs.find(isRequestBlocking) ?? reqs.find((r) => r.status === 'DONE' && !r.receivedAt);
  return {
    key: `act:${storeId}`, ref: { kind: 'activity', projectId: p.id, activityId: a.activityId }, storeId, source: 'activity', origin: 'template',
    title: `${a.sNo} ${a.name}`, projectId: p.id, projectName: p.name, stage: a.stage, subStage: a.subStage,
    teamId: p.teamId, ownerIds: a.ownerId ? [a.ownerId] : [], status: a.status, size: 'S', points: SIZE_POINTS.S,
    baseline: a.baselineEnd, committed: a.committedEnd, forecast: a.forecastEnd, actual: a.actualEnd ?? null, lastUpdated: null,
    waitingOn: live ? { kind: live.toKind, id: live.toId, requestId: live.id, ...(live.status === 'DONE' ? { note: 'Delivered, awaiting receipt' } : {}) } : null, requestIds: reqs.map((r) => r.id),
    deliverableKind: a.kind, parentStoreId: null, childOfActivity: false,
    priority: a.priority ?? 'NORMAL', supportsRequestId: null,
  };
}

/** Every work item: all tasks plus every activity of every instantiated plan. Draft projects are not work yet. */
export function workItems(s: WS): WorkItem[] {
  return [
    ...s.tasks.map((t) => taskItem(t, s)),
    ...s.projects.filter((p) => !isDraftProject(p)).flatMap((p) => (p.plan ?? []).map((a) => activityItem(p, a, s))),
  ];
}

export function findWorkItem(s: WS, ref: WorkItemRef | string): WorkItem | undefined {
  const r = typeof ref === 'string' ? refFromStoreId(ref) : ref;
  if (r.kind === 'task') { const t = s.tasks.find((x) => x.id === r.id); return t && taskItem(t, s); }
  const p = s.projects.find((x) => x.id === r.projectId);
  const a = p?.plan?.find((x) => x.activityId === r.activityId);
  return p && a ? activityItem(p, a, s) : undefined;
}

// ---- Filters ------------------------------------------------------------------------------------------------
export const isItemOpen = (w: WorkItem) => w.status !== 'DONE';
export const isItemOverdue = (w: WorkItem, today: string) => isItemOpen(w) && w.forecast < today;
export const isItemBlocked = (w: WorkItem) => isItemOpen(w) && (w.status === 'BLOCKED' || (!!w.waitingOn && w.waitingOn.kind !== 'NOTE'));
export const isItemDueToday = (w: WorkItem, today: string) => isItemOpen(w) && w.forecast === today;
export const isItemDueThisWeek = (w: WorkItem, today: string) => isItemOpen(w) && w.forecast >= today && w.forecast <= weekEnd(today);
/** Calendar month of `today`, from today on (overdue items are their own bucket). */
export const isItemDueThisMonth = (w: WorkItem, today: string) => isItemOpen(w) && w.forecast >= today && w.forecast.slice(0, 7) === today.slice(0, 7);
export const isItemUnassigned = (w: WorkItem) => isItemOpen(w) && w.ownerIds.length === 0;
/** Priority filter; pass several to match any (e.g. ['URGENT', 'HIGH']). */
export const hasPriority = (w: WorkItem, ...p: Priority[]) => p.includes(w.priority);

const PRIORITY_RANK: Record<Priority, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
/** Comparator: Urgent first, then by forecast date, then title. Stable with Array.prototype.sort. */
export const byPriorityThenDate = (a: WorkItem, b: WorkItem) =>
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.forecast.localeCompare(b.forecast) || a.title.localeCompare(b.title);
/** Returns a new array sorted by byPriorityThenDate. */
export const sortByPriorityThenDate = (items: WorkItem[]) => [...items].sort(byPriorityThenDate);

/** Time windows used by every work list (Team to-do, My Day). Overdue is its own window and is not repeated in the others. */
export type Window = 'overdue' | 'today' | 'week' | 'month' | 'all';
export function inWindow(w: WorkItem, win: Window, today: string): boolean {
  if (!isItemOpen(w)) return false;
  if (win === 'all') return true;
  if (win === 'overdue') return isItemOverdue(w, today);
  if (win === 'today') return isItemDueToday(w, today);
  if (win === 'week') return isItemDueThisWeek(w, today);
  return isItemDueThisMonth(w, today);
}

export const itemsByProject = (items: WorkItem[], projectId: string) => items.filter((w) => w.projectId === projectId);
export const itemsByTeam = (items: WorkItem[], teamId: string) => items.filter((w) => w.teamId === teamId);
export const itemsByOwner = (items: WorkItem[], personId: string) => items.filter((w) => w.ownerIds.includes(personId));

/** Load points due by the end of the week starting `weekStartIso` and not done by then (overdue carries over).
 *  Tasks by size (S1 M2 L4), activities 1 point. Same rule as metrics.personLoad, over work items. */
export function itemLoad(items: WorkItem[], personId: string, weekStartIso: string): number {
  const end = addDays(weekStartIso, 6);
  let load = 0;
  for (const w of items) {
    if (!w.ownerIds.includes(personId) || w.forecast > end) continue;
    if (w.status === 'DONE' && (!w.actual || w.actual <= end)) continue;
    load += w.points;
  }
  return load;
}

/** Project scope: activities when there is a plan, else tasks; child tasks never count as scope. */
export function projectScope(items: WorkItem[], p: Project): WorkItem[] {
  const mine = itemsByProject(items, p.id).filter((w) => !w.childOfActivity);
  return p.plan?.length ? mine.filter((w) => w.source === 'activity') : mine.filter((w) => w.source === 'task');
}

export interface Progress { done: number; total: number; pct: number | null; basis: 'plan' | 'tasks' | 'none' }
export function projectProgress(items: WorkItem[], p: Project): Progress {
  const scope = projectScope(items, p);
  const done = scope.filter((w) => w.status === 'DONE').length;
  return { done, total: scope.length, pct: scope.length ? Math.round((100 * done) / scope.length) : null, basis: p.plan?.length ? 'plan' : scope.length ? 'tasks' : 'none' };
}

/** Requests linked to a work item. */
export const requestsForItem = (w: WorkItem, requests: Request[]) => requests.filter((r) => w.requestIds.includes(r.id));

/** Date changes recorded against a work item (forecast and committed). */
export const dateChangesForItem = (w: WorkItem, changes: DateChange[]) =>
  changes.filter((c) => c.entityId === w.storeId && (c.entity === w.source || (w.source === 'activity' && c.entity === 'activity')));

// ---- Status transitions -------------------------------------------------------------------------------------
export interface Transition { to: TaskStatus; label: string; allowed: boolean; reason?: string }

/** Valid next statuses. Completing or unblocking is refused while a request still blocks the item. */
export function transitions(w: WorkItem, requests: Request[]): Transition[] {
  const blocking = requestsForItem(w, requests).some(isRequestBlocking);
  const why = blocking ? 'A linked request is still open' : undefined;
  switch (w.status) {
    case 'OPEN': return [{ to: 'IN_PROGRESS', label: 'Start', allowed: true }, { to: 'DONE', label: 'Complete', allowed: !blocking, reason: why }];
    case 'IN_PROGRESS': return [{ to: 'DONE', label: 'Complete', allowed: !blocking, reason: why }, { to: 'OPEN', label: 'Back to to do', allowed: true }];
    case 'BLOCKED': return [{ to: 'IN_PROGRESS', label: 'Resume', allowed: !blocking, reason: why }, { to: 'DONE', label: 'Complete', allowed: !blocking, reason: why }];
    case 'DONE': return [{ to: 'IN_PROGRESS', label: 'Reopen', allowed: true }];
  }
}

/** Supporting team's internal tasks that fulfil an incoming request (Task.supportsRequestId). */
export const supportWorkForRequest = (s: WS, requestId: string) =>
  s.tasks.filter((t) => t.supportsRequestId === requestId).map((t) => taskItem(t, s));

export { isTaskOpen };
