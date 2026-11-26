// The ONE definition of the headline counts (plan section 6.2). Use these everywhere: tower, team, tests, generator.
import { addWorkingDays, daysBetween, weekEnd } from '../lib/dates';
import { SIZE_POINTS, type Decision, type Project, type Task } from './types';

export const isOpen = (t: Task) => t.status !== 'DONE';
export const isOverdue = (t: Task, today: string) => isOpen(t) && t.forecastDate < today;
export const isDueThisWeek = (t: Task, today: string) =>
  isOpen(t) && t.forecastDate >= today && t.forecastDate <= weekEnd(today);
export const isWaitingOnOthers = (t: Task) =>
  isOpen(t) && (t.waitingOn?.kind === 'TEAM' || t.waitingOn?.kind === 'DEPT');
export const isWaitingOnHead = (t: Task) => isOpen(t) && t.waitingOn?.kind === 'HEAD';

export interface Counts {
  open: number;
  overdue: number;
  dueThisWeek: number;
  waiting: number;
}

/** Counts for one team (teamId) or all tasks (no teamId). */
export function countTasks(tasks: Task[], today: string, teamId?: string): Counts {
  const c: Counts = { open: 0, overdue: 0, dueThisWeek: 0, waiting: 0 };
  for (const t of tasks) {
    if (teamId && t.teamId !== teamId) continue;
    if (!isOpen(t)) continue;
    c.open++;
    if (isOverdue(t, today)) c.overdue++;
    if (isDueThisWeek(t, today)) c.dueThisWeek++;
    if (isWaitingOnOthers(t)) c.waiting++;
  }
  return c;
}

export const projectsAtRed = (projects: Project[], teamId?: string) =>
  projects.filter((p) => p.rag === 'red' && (!teamId || p.teamId === teamId)).length;

/** Derived "needs head": pending decisions routed to the head + open tasks waiting on the head. */
export const needsHead = (tasks: Task[], decisions: Decision[], teamId?: string) =>
  decisions.filter((d) => d.status === 'PENDING' && !d.approverId && (!teamId || d.teamId === teamId)).length +
  tasks.filter((t) => isWaitingOnHead(t) && (!teamId || t.teamId === teamId)).length;

/**
 * Load points a person carried in the week starting weekStartIso: tasks they own that were due by
 * that Sunday and not done by then (overdue work carries over). Capacity is 10 points a week.
 */
export function personLoad(tasks: Task[], personId: string, weekStartIso: string, projects: Project[] = []): number {
  const end = weekEnd(weekStartIso);
  let load = 0;
  // Plan activities the person owns count 1 pt each (S), on the same "due by week end, not done" basis as tasks.
  for (const p of projects) for (const a of p.plan ?? []) {
    if (a.ownerId !== personId || a.forecastEnd > end) continue;
    if (a.status === 'DONE' && (!a.actualEnd || a.actualEnd <= end)) continue;
    load += SIZE_POINTS.S;
  }
  for (const t of tasks) {
    if (!t.ownerIds.includes(personId) || t.forecastDate > end) continue;
    if (t.status === 'DONE' && (!t.doneDate || t.doneDate <= end)) continue;
    load += SIZE_POINTS[t.size];
  }
  return load;
}

/** Live RAG (client Q11): red if open work lands after the next milestone; amber if it lands within `amberDays`
 *  working days of it, or anything is overdue; else green. An approved team-lead override wins.
 *  ponytail: applied only to projects touched in the app; untouched ones keep the deck's judgement RAG. */
export function liveRag(p: Project, tasks: Task[], today: string, amberDays = 5): Project['rag'] {
  if (p.ragOverride) return p.ragOverride.rag;
  if (p.onHold) return p.rag;
  const dates = [
    ...tasks.filter((t) => t.projectId === p.id && isOpen(t)).map((t) => t.forecastDate),
    ...(p.plan ?? []).filter((a) => a.stage === p.stage && a.status !== 'DONE').map((a) => a.forecastEnd),
  ];
  const ms = p.nextMilestoneDate;
  if (ms && dates.some((d) => d > ms)) return 'red';
  const tight = !!ms && dates.some((d) => d > addWorkingDays(ms, -amberDays));
  return tight || dates.some((d) => d < today) ? 'amber' : 'green';
}

// ---- Tower tiles (client Q3) -------------------------------------------------------------------------------

/** Gate reviews coming up: next milestone 15 to 30 days out. */
export const reviewsDue = (projects: Project[], today: string) =>
  projects.filter((p) => !p.onHold && !p.stopped && p.nextMilestoneDate && daysBetween(today, p.nextMilestoneDate) >= 15 && daysBetween(today, p.nextMilestoneDate) <= 30)
    .sort((a, b) => a.nextMilestoneDate!.localeCompare(b.nextMilestoneDate!));

/** Actions from published meeting minutes: the tasks they created, open and overdue. */
export function momActions(moms: { status: string; actions: { taskId?: string }[] }[], tasks: Task[], today: string) {
  const ids = new Set(moms.filter((m) => m.status === 'PUBLISHED').flatMap((m) => m.actions.map((a) => a.taskId)).filter(Boolean));
  const open = tasks.filter((t) => ids.has(t.id) && isOpen(t));
  return { open, overdue: open.filter((t) => t.forecastDate < today) };
}

/** Date changes per project, most first. Tasks via projectId, activities via their `${projectId}:` id. */
export function dateChangesByProject(changes: { entity: string; entityId: string }[], tasks: Task[], requests: { id: string; projectId?: string | null }[]) {
  const count = new Map<string, number>();
  for (const c of changes) {
    const pid = c.entity === 'activity' ? c.entityId.split(':')[0]
      : c.entity === 'task' ? tasks.find((t) => t.id === c.entityId)?.projectId
      : requests.find((r) => r.id === c.entityId)?.projectId;
    if (pid) count.set(pid, (count.get(pid) ?? 0) + 1);
  }
  return [...count].map(([projectId, n]) => ({ projectId, n })).sort((a, b) => b.n - a.n);
}

/** Oldest live requests: what blocks the most for the longest. */
export const topBlockers = <R extends { status: string; raisedAt: string }>(requests: R[], today: string, n = 5) =>
  requests.filter((r) => r.status === 'OPEN' || r.status === 'ACKNOWLEDGED' || r.status === 'COMMITTED')
    .map((r) => ({ r, age: daysBetween(r.raisedAt, today) })).sort((a, b) => b.age - a.age).slice(0, n);
