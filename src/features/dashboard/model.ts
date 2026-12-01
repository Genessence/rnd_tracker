// Phase 05.1 Dashboard: pure analytical selectors over the shared state. No business state of its own; every figure
// is derived from the same rows, work items, requests and date changes the operational screens use, and every count
// that links somewhere links to a list with the same number. Definitions: docs/DASHBOARD_ANALYTICS.md.
import { isRootCause } from '../../domain/ledger';
import { isRequestBlocking, isRequestOpen, isRequestOverdue, requestPhase } from '../../domain/requests';
import { deliverableOf } from '../../domain/deliverables';
import { isGateItem } from '../../domain/gate';
import { isItemBlocked, isItemDueThisWeek, isItemOpen, isItemOverdue, isItemUnassigned, projectScope, type WorkItem } from '../../domain/workitems';
import type { DateChange, Decision, DeliverableStatus, Request, Task } from '../../domain/types';
import { addDays, daysBetween } from '../../lib/dates';
import { BOARD_GROUPS, BOARD_GROUP_LABEL, HEALTH_BUCKETS, healthBucket, type BoardGroup, type HealthBucket, type ProjectFilter, type ProjectRow } from '../project/views/rows';

// ---- Drill-down links ------------------------------------------------------------------------------------------
/** /projects with the dashboard's filters plus `patch`: the Projects page runs the same filterRows, so counts match. */
export function projectsLink(f: Partial<ProjectFilter>, patch: Partial<ProjectFilter> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...patch })) if (v) q.set(k, String(v));
  const s = q.toString();
  return `#/projects${s ? `?${s}` : ''}`;
}
/** The project filter keys that change the project set (search is part of it too). */
export const projectFiltered = (f: ProjectFilter) => !!(f.q || f.stage || f.customer || f.health || f.upcoming);

// ---- Overview ----------------------------------------------------------------------------------------------------
export const BUCKET_LABEL: Record<HealthBucket, string> = { green: 'On track', amber: 'At risk', red: 'Delayed', hold: 'On hold', unknown: 'Unknown', stopped: 'Stopped' };
export const BUCKET_TONE = { green: 'success', amber: 'warning', red: 'danger', hold: 'neutral', unknown: 'neutral', stopped: 'neutral' } as const;

export function healthCounts(rows: ProjectRow[]) {
  const counts = Object.fromEntries(HEALTH_BUCKETS.map((b) => [b, 0])) as Record<HealthBucket, number>;
  let override = 0;
  for (const r of rows) { counts[healthBucket(r)]++; if (r.health.source === 'override') override++; }
  return { total: rows.length, ...counts, override };
}

export function stageCounts(rows: ProjectRow[]) {
  return BOARD_GROUPS.map((g) => ({ key: g, label: BOARD_GROUP_LABEL[g], n: rows.filter((r) => r.group === g).length }));
}

export interface TeamHealthRow { teamId: string; team: string; total: number; counts: Record<HealthBucket, number> }
export function teamHealth(rows: ProjectRow[]): TeamHealthRow[] {
  const m = new Map<string, TeamHealthRow>();
  for (const r of rows) {
    const t = m.get(r.p.teamId) ?? { teamId: r.p.teamId, team: r.teamName, total: 0, counts: Object.fromEntries(HEALTH_BUCKETS.map((b) => [b, 0])) as Record<HealthBucket, number> };
    t.total++; t.counts[healthBucket(r)]++; m.set(r.p.teamId, t);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.team.localeCompare(b.team));
}

// ---- Delivery ----------------------------------------------------------------------------------------------------
/** Project scope only (plan activities where a project has a plan, else its tasks; execution child tasks never
 *  count as scope), so a parent activity and its child task are not counted twice. */
export function deliveryCounts(rows: ProjectRow[], items: WorkItem[], today: string) {
  const scope = rows.flatMap((r) => projectScope(items, r.p));
  return {
    scope: scope.length,
    open: scope.filter(isItemOpen).length,
    completed: scope.filter((w) => w.status === 'DONE').length,
    overdue: scope.filter((w) => isItemOverdue(w, today)).length,
    dueThisWeek: scope.filter((w) => isItemDueThisWeek(w, today)).length,
    blocked: scope.filter(isItemBlocked).length,
    unassigned: scope.filter(isItemUnassigned).length,
  };
}

export interface MilestoneRow { row: ProjectRow; milestone: string; baseline?: string; committed?: string; forecast?: string; variance: number | null; scheduled: boolean }
/** Active projects with a committed next milestone. Baseline and forecast only where a stage plan / schedule exists
 *  (never shown as on track without one). Sorted: largest forecast slip first, then the nearest committed date. */
export function milestoneRows(rows: ProjectRow[]): MilestoneRow[] {
  return rows.filter((r) => r.group !== 'ON_HOLD' && r.group !== 'STOPPED' && r.p.nextMilestoneDate).map((r) => {
    const e = r.p.stagePlan?.find((x) => x.stage === r.p.stage);
    const scheduled = !!e || r.impact.forecast != null;
    return { row: r, milestone: r.p.nextMilestone ?? 'Next milestone', baseline: e?.baselineEnd, committed: r.p.nextMilestoneDate ?? undefined,
      forecast: r.impact.forecast ?? undefined, variance: scheduled ? r.impact.varianceDays ?? null : null, scheduled };
  }).sort((a, b) => (b.variance ?? -1e9) - (a.variance ?? -1e9) || (a.committed ?? '').localeCompare(b.committed ?? ''));
}

/** On-time stage closure recorded in the app: gates closed by Go / Conditional go through the gate engine, Go date vs
 *  the stage's committed end. Stage dates generated for demo schedules before the demo date are not history. */
export function recordedGateClosures(rows: ProjectRow[], decisions: Decision[], cleared: Record<string, { at: string }>) {
  const ids = new Set(rows.map((r) => r.p.id));
  const out: { projectId: string; stage: string; committed?: string; closed: string; onTime: boolean | null }[] = [];
  for (const d of decisions) {
    if (d.kind !== 'GATE' || !d.projectId || !ids.has(d.projectId) || (d.outcomeKind !== 'GO' && d.outcomeKind !== 'CONDITIONAL_GO')) continue;
    const at = cleared[`R3:${d.id}`]?.at;
    if (!at) continue;
    const committed = rows.find((r) => r.p.id === d.projectId)?.p.stagePlan?.find((e) => e.stage === d.stage)?.committedEnd;
    out.push({ projectId: d.projectId, stage: d.stage ?? '', committed, closed: at, onTime: committed ? at <= committed : null });
  }
  return out;
}

// ---- Dependencies ------------------------------------------------------------------------------------------------
/** Requests in scope: those on the shown projects; with a team filter also that team's requests without a project;
 *  with no project filter at all, every request. */
export function scopeRequests(requests: Request[], rows: ProjectRow[], f: ProjectFilter): Request[] {
  const ids = new Set(rows.map((r) => r.p.id));
  if (!f.team && !projectFiltered(f)) return requests;
  return requests.filter((r) => (r.projectId && ids.has(r.projectId)) || (!!f.team && !projectFiltered(f) && !r.projectId && (r.fromTeamId === f.team || r.toId === f.team)));
}

export const AGEING = [{ label: '0–2 days', max: 2 }, { label: '3–7 days', max: 7 }, { label: '8–14 days', max: 14 }, { label: '15+ days', max: Infinity }] as const;

export function dependencyKpis(requests: Request[], today: string) {
  const live = requests.filter(isRequestBlocking);
  const ages = live.map((r) => daysBetween(r.raisedAt, today));
  return {
    open: requests.filter(isRequestOpen).length,
    awaitingAck: requests.filter((r) => requestPhase(r) === 'AWAITING_ACK').length,
    accepted: requests.filter((r) => requestPhase(r) === 'ACCEPTED').length,
    overdue: requests.filter((r) => isRequestOverdue(r, today)).length,
    awaitingReceipt: requests.filter((r) => requestPhase(r) === 'AWAITING_RECEIPT').length,
    blocking: live.length,
    avgAge: ages.length ? Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10 : null,
  };
}

/** Blocking requests (isRequestBlocking) by calendar days since raised, as of the demo date. */
export function blockerAgeing(requests: Request[], today: string) {
  const live = requests.filter(isRequestBlocking).map((r) => ({ r, age: daysBetween(r.raisedAt, today) }));
  return AGEING.map((b, i) => ({ label: b.label, n: live.filter(({ age }) => age <= b.max && (i === 0 || age > AGEING[i - 1].max)).length }));
}

/** Commitment reliability over delivered requests that had an accepted commitment. Two comparisons, reported side by
 *  side so repeated revisions are not hidden: against the FIRST accepted date and against the LATEST accepted date. */
export function commitmentReliability(requests: Request[]) {
  const done = requests.filter((r) => r.deliveredAt && r.history.some((h) => h.type === 'ACCEPTED'));
  const first = (r: Request) => r.history.find((h) => h.type === 'ACCEPTED')?.to ?? r.committedDate ?? undefined;
  const onFirst = done.filter((r) => { const d = first(r); return !!d && r.deliveredAt! <= d; }).length;
  const onLatest = done.filter((r) => !!r.committedDate && r.deliveredAt! <= r.committedDate).length;
  const revised = done.filter((r) => r.history.some((h) => h.type === 'COMMITTED' && !!h.reasonCode)).length;
  return { delivered: done.length, onFirst, onLatest, revised };
}

/** Project id a date change belongs to (activities by id prefix, tasks and requests by their projectId). */
export function changeProject(c: DateChange, tasks: Task[], requests: Request[]): string | null {
  if (c.entity === 'activity') return c.entityId.split(':')[0];
  if (c.entity === 'task') return tasks.find((t) => t.id === c.entityId)?.projectId ?? null;
  return requests.find((r) => r.id === c.entityId)?.projectId ?? null;
}
export function scopeChanges(changes: DateChange[], rows: ProjectRow[], f: ProjectFilter, tasks: Task[], requests: Request[]) {
  if (!f.team && !projectFiltered(f)) return changes;
  const ids = new Set(rows.map((r) => r.p.id));
  return changes.filter((c) => { const pid = changeProject(c, tasks, requests); return !!pid && ids.has(pid); });
}

/** Delay by responsible department: root cause (cascades counted once on their origin), gross activity-day slippage
 *  (every later forecast move) and the number of revisions. */
export function delayByDepartment(changes: DateChange[], all: DateChange[]) {
  const byId = new Map(all.map((c) => [c.id, c]));
  const m = new Map<string, { key: string; root: number; gross: number; count: number }>();
  for (const c of changes) {
    if (c.field !== 'forecast' && c.entity !== 'request') continue;
    const d = Math.max(0, daysBetween(c.from, c.to));
    if (!d) continue;
    const key = c.attributedTo ?? 'unattributed';
    const row = m.get(key) ?? { key, root: 0, gross: 0, count: 0 };
    row.gross += c.entity === 'request' ? 0 : d;
    if (isRootCause(c, byId)) { row.root += d; row.count++; }
    m.set(key, row);
  }
  return [...m.values()].filter((r) => r.root || r.gross).sort((a, b) => b.root - a.root || b.gross - a.gross);
}

// ---- Governance --------------------------------------------------------------------------------------------------
export function deliverableStatus(rows: ProjectRow[]) {
  const out: Record<DeliverableStatus, number> = { PENDING: 0, SUBMITTED: 0, APPROVED: 0, RETURNED: 0 };
  for (const r of rows) for (const a of r.p.plan ?? []) if (isGateItem(a) && a.stage === r.p.stage) out[deliverableOf(a)!.status]++;
  return out;
}

export function gateStats(rows: ProjectRow[], decisions: Decision[]) {
  const ids = new Set(rows.map((r) => r.p.id));
  const gates = decisions.filter((d) => d.kind === 'GATE' && d.projectId && ids.has(d.projectId));
  return {
    pending: gates.filter((d) => d.status === 'PENDING').length,
    withCo: gates.filter((d) => d.status === 'PENDING' && !!d.approverId).length,
    approved: gates.filter((d) => d.outcomeKind === 'GO' || d.outcomeKind === 'CONDITIONAL_GO').length,
    returned: gates.filter((d) => d.status === 'PUSHED_BACK' && !d.outcomeKind).length,
  };
}

/** Days from an ask being raised to the head's recorded decision (cleared exception), for decided asks only. */
export function decisionTurnaround(decisions: Decision[], cleared: Record<string, { at: string; byId?: string }>, headId: string) {
  const days: number[] = [];
  for (const d of decisions) {
    if (d.status === 'PENDING') continue;
    const c = cleared[`R3:${d.id}`];
    if (c && c.byId === headId) days.push(Math.max(0, daysBetween(d.raisedOn, c.at)));
  }
  return { n: days.length, avg: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null };
}

/** Upcoming reviews: committed milestones in the next 30 days (active projects). */
export const upcomingMilestones = (rows: ProjectRow[], today: string, days = 30) =>
  rows.filter((r) => r.group !== 'ON_HOLD' && r.group !== 'STOPPED' && r.p.nextMilestoneDate && r.p.nextMilestoneDate >= today && r.p.nextMilestoneDate <= addDays(today, days));

export type { BoardGroup };
