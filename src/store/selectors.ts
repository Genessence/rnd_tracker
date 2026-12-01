// Selectors: thin wrappers over src/domain so every screen counts the same way.
// They return fresh arrays/objects, so in components use the hooks below (memoised) or useShallow,
// never `useStore(selectX)` directly with a derived value.
import { useMemo } from 'react';
import { countTasks, isDueThisWeek, isOpen, isOverdue, isWaitingOnOthers, needsHead, personLoad, type Counts } from '../domain/metrics';
import { healthMap, projectSchedule, projectsRedNow, type ProjectHealth, type ProjectSchedule } from '../domain/health';
import { daysBetween, weekStart } from '../lib/dates';
import { evaluate, headId, splitInbox } from '../domain/rules';
import type { Exception, Request, Task } from '../domain/types';
import { isRequestBlocking, requestPhase } from '../domain/requests';
import { workItems, type WorkItem } from '../domain/workitems';
import { useStore, type AppData } from './store';

export type TaskBucket = 'open' | 'overdue' | 'dueThisWeek' | 'waiting';

const BUCKET: Record<TaskBucket, (t: Task, today: string) => boolean> = {
  open: (t) => isOpen(t),
  overdue: isOverdue,
  dueThisWeek: isDueThisWeek,
  waiting: (t) => isWaitingOnOthers(t),
};

/** Tasks in a bucket, for one team or all teams. */
export const selectTasks = (s: AppData, bucket: TaskBucket, teamId?: string): Task[] =>
  s.tasks.filter((t) => (!teamId || t.teamId === teamId) && BUCKET[bucket](t, s.demoToday));

export const selectCounts = (s: AppData, teamId?: string): Counts => countTasks(s.tasks, s.demoToday, teamId);

export interface Kpis extends Counts {
  needsHead: number;
  projectsAtRed: number;
}
export const selectKpis = (s: AppData, teamId?: string): Kpis => ({
  ...selectCounts(s, teamId),
  needsHead: needsHead(s.tasks, s.decisions, teamId),
  projectsAtRed: projectsRedNow(s, teamId), // live health; the deck's own count is metrics.projectsAtRed
});

/** Live exceptions minus the ones cleared by an action. */
export const selectExceptions = (s: AppData): Exception[] =>
  evaluate(s, s.demoToday).filter((e) => !s.clearedExceptions[e.id]);

/** Exceptions with a decision recorded in 'monitor' mode whose rule still fires ("Following up"). */
export const selectFollowUps = (s: AppData): Exception[] => splitInbox(evaluate(s, s.demoToday), s.clearedExceptions).following;

export const selectHeadInbox = (s: AppData) => {
  const head = headId(s);
  return selectExceptions(s).filter((e) => e.routedToId === head);
};

export const selectMyTasks = (s: AppData, personId = s.currentPersonId) =>
  s.tasks.filter((t) => isOpen(t) && t.ownerIds.includes(personId));

/** Stage-gate plan activities a person owns, shaped as tasks (id `${projectId}:${activityId}`) for My Day. */
export const selectMyActivities = (s: AppData, personId = s.currentPersonId, includeDone = false): Task[] =>
  s.projects.flatMap((p) => (p.plan ?? [])
    .filter((a) => a.ownerId === personId && (includeDone || a.status !== 'DONE'))
    .map((a) => {
      const req = a.requestId ? s.requests.find((r) => r.id === a.requestId) : undefined;
      const awaiting = req && requestPhase(req) === 'AWAITING_RECEIPT';
      return {
        id: `${p.id}:${a.activityId}`, title: `${a.sNo} ${a.name}`, teamId: p.teamId, projectId: p.id, stage: a.stage,
        ownerIds: [personId], size: 'M', status: a.status,
        waitingOn: req && (isRequestBlocking(req) || awaiting) ? { kind: req.toKind, id: req.toId, requestId: req.id, ...(awaiting ? { note: 'Delivered, awaiting receipt' } : {}) } : null,
        baselineDate: a.baselineEnd, committedDate: a.committedEnd, forecastDate: a.forecastEnd, doneDate: a.actualEnd,
        lastUpdatedAt: s.demoToday, source: 'generated',
      } satisfies Task;
    }));

// ---- hooks -----------------------------------------------------------------------------------------------

export function useKpis(teamId?: string): Kpis {
  const tasks = useStore((s) => s.tasks);
  const decisions = useStore((s) => s.decisions);
  const projects = useStore((s) => s.projects);
  const demoToday = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  return useMemo(
    () => ({
      ...countTasks(tasks, demoToday, teamId),
      needsHead: needsHead(tasks, decisions, teamId),
      projectsAtRed: projectsRedNow({ projects, tasks, demoToday, settings }, teamId),
    }),
    [tasks, decisions, projects, demoToday, settings, teamId],
  );
}

/** Health of every project (projectHealth), keyed by id. Recomputed when tasks, projects, the clock or settings change. */
export function useHealthMap(): Map<string, ProjectHealth> {
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const demoToday = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  return useMemo(() => healthMap({ tasks, requests, projects, demoToday, settings }), [tasks, requests, projects, demoToday, settings]);
}

/** Phase 04 schedule read model for timelines / Gantt (domain/health.projectSchedule; memoised, never mutates).
 *  Bars: stored plan dates. Rows (`result.rows`): float, critical, driver only — the engine lifts overdue open work to today. */
export { projectSchedule, type ProjectSchedule };
export function useProjectSchedule(projectId: string): ProjectSchedule | null {
  const project = useStore((s) => s.projects.find((p) => p.id === projectId));
  const requests = useStore((s) => s.requests);
  const demoToday = useStore((s) => s.demoToday);
  return useMemo(() => (project ? projectSchedule(project, { requests, demoToday }) : null), [project, requests, demoToday]);
}
/** Every work item (tasks + plan activities), recomputed when tasks, projects or requests change. */
export function useWorkItems(): WorkItem[] {
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  return useMemo(() => workItems({ tasks, projects, requests }), [tasks, projects, requests]);
}
/** One project's health; `undefined` for an unknown id. */
export function useProjectHealth(projectId: string): ProjectHealth | undefined {
  return useHealthMap().get(projectId);
}

/** Open exceptions and the ones under follow-up, from one evaluate() pass. */
export function useInbox(): { open: Exception[]; following: Exception[] } {
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const settings = useStore((s) => s.settings);
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const demoToday = useStore((s) => s.demoToday);
  const cleared = useStore((s) => s.clearedExceptions);
  return useMemo(() => splitInbox(evaluate({ tasks, projects, requests, decisions, settings, people, teams }, demoToday), cleared),
    [tasks, projects, requests, decisions, settings, people, teams, demoToday, cleared]);
}

export function useExceptions(): Exception[] {
  const s = useStore();
  const { tasks, projects, requests, decisions, settings, people, teams, demoToday, clearedExceptions } = s;
  return useMemo(() => selectExceptions(s), [tasks, projects, requests, decisions, settings, people, teams, demoToday, clearedExceptions]);
}

// ---- blockers and load (tower, team pages) -----------------------------------------------------------------

export const AGE_BUCKETS = ['0–7', '8–14', '15–30', '30+'] as const;
const ageBucket = (days: number) => (days <= 7 ? 0 : days <= 14 ? 1 : days <= 30 ? 2 : 3);
/** Alias of `isRequestBlocking` (src/domain/requests.ts): the request still holds the linked work up, i.e. it is open
 *  and not delivered yet. Accepted-but-undelivered counts; delivered-awaiting-receipt does not (use `isRequestOpen`). */
export const isRequestLive = isRequestBlocking;

export interface HeatRow { toId: string; cells: number[]; total: number }
/** Blocking requests (isRequestBlocking: open and undelivered, accepted included) by receiving team/department ×
 *  age bucket, busiest first. Delivered-awaiting-receipt is the requester's move, so it is not counted against the receiver. */
export function blockerHeatmap(requests: Request[], today: string, fromTeamId?: string): HeatRow[] {
  const rows = new Map<string, HeatRow>();
  for (const r of requests) {
    if (!isRequestLive(r) || (fromTeamId && r.fromTeamId !== fromTeamId)) continue;
    const row = rows.get(r.toId) ?? { toId: r.toId, cells: [0, 0, 0, 0], total: 0 };
    row.cells[ageBucket(daysBetween(r.raisedAt, today))]++;
    row.total++;
    rows.set(r.toId, row);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

/** This week's load points per person (capacity in settings), highest first. */
export function topLoad(s: Pick<AppData, 'tasks' | 'people' | 'demoToday' | 'projects'>, limit = 10, teamId?: string) {
  const ws = weekStart(s.demoToday);
  return s.people
    .filter((p) => p.role !== 'HEAD' && (!teamId || p.teamId === teamId))
    .map((p) => ({ person: p, load: personLoad(s.tasks, p.id, ws, s.projects) }))
    .filter((x) => x.load > 0)
    .sort((a, b) => b.load - a.load)
    .slice(0, limit);
}

/** Short team label: "RAC (SAC / WAC)" -> "RAC". */
export const shortTeam = (name: string) => name.replace(/\s*\(.*\)\s*$/, '');
