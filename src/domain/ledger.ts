// Delay ledger aggregations (plan sections 8-9). Pure.
import { addDays, daysBetween, weekStart, workingDaysBetween } from '../lib/dates';
import type { DateChange, Project, Request, Task } from './types';

export interface Bucket {
  key: string;
  days: number;
  count: number;
}

/** Counted in totals: a forecast move on a task or activity. Request-date changes are excluded: their effect is booked
 *  on the items they moved, so counting both would double-count. */
const isItemMove = (c: DateChange) => c.entity !== 'request' && c.field === 'forecast';

/** A root cause: not caused by another task/activity change. A knock-on of a request-date change is still a root
 *  cause for the ledger (the request change itself is not counted); a plan cascade is not. */
export function isRootCause(c: DateChange, byId: Map<string, DateChange>): boolean {
  if (!c.originId) return true;
  const origin = byId.get(c.originId);
  return !origin || origin.entity === 'request'; // origin outside the list given: count it (pass `all` to resolve)
}

/**
 * Calendar days lost (forecast moved later) on tasks and activities, grouped by reason code or by the team/department
 * the change was attributed to. Root causes only by default: a cascade that pushed ten later activities counts once,
 * on the change that started it. `all` resolves origins when `changes` is a filtered subset.
 */
export function daysLost(changes: DateChange[], by: 'reasonCode' | 'attributedTo', opts: { gross?: boolean; all?: DateChange[] } = {}): Bucket[] {
  const byId = new Map((opts.all ?? changes).map((c) => [c.id, c]));
  const m = new Map<string, Bucket>();
  for (const c of changes) {
    if (!isItemMove(c) || (!opts.gross && !isRootCause(c, byId))) continue;
    const days = daysBetween(c.from, c.to);
    if (days <= 0) continue;
    const key = (by === 'reasonCode' ? c.reasonCode : c.attributedTo) ?? 'unattributed';
    const b = m.get(key) ?? { key, days: 0, count: 0 };
    b.days += days;
    b.count++;
    m.set(key, b);
  }
  return [...m.values()].sort((a, b) => b.days - a.days || a.key.localeCompare(b.key));
}

export const daysLostByReason = (changes: DateChange[], all?: DateChange[]) => daysLost(changes, 'reasonCode', { all });
export const daysLostByDepartment = (changes: DateChange[], all?: DateChange[]) => daysLost(changes, 'attributedTo', { all });

export interface LedgerSummary {
  /** (1) Every recorded revision, any entity or field. */
  revisions: number;
  /** (2) Gross activity-days lost: every later forecast move on tasks / activities, cascades included. */
  grossDays: number;
  /** Root-cause days: what attribution totals add up to (cascades counted once, on their origin). */
  rootDays: number;
  followOns: number;
}
export function ledgerSummary(changes: DateChange[], all: DateChange[] = changes): LedgerSummary {
  const byId = new Map(all.map((c) => [c.id, c]));
  let grossDays = 0, rootDays = 0, followOns = 0;
  for (const c of changes) {
    if (!isItemMove(c)) continue;
    const d = Math.max(0, daysBetween(c.from, c.to));
    grossDays += d;
    if (isRootCause(c, byId)) rootDays += d; else followOns++;
  }
  return { revisions: changes.length, grossDays, rootDays, followOns };
}

/** Ledger periods relative to the demo clock (never a fixed date). */
export type LedgerPeriod = 'all' | '7d' | '30d';
export const PERIOD_DAYS: Record<Exclude<LedgerPeriod, 'all'>, number> = { '7d': 7, '30d': 30 };
/** First demo date inside the period (inclusive), or null for all history. */
export const periodStart = (period: LedgerPeriod, demoToday: string) => (period === 'all' ? null : addDays(demoToday, -(PERIOD_DAYS[period] - 1)));
export const inPeriod = (changes: DateChange[], period: LedgerPeriod, demoToday: string) => {
  const from = periodStart(period, demoToday);
  return from ? changes.filter((c) => c.at >= from && c.at <= demoToday) : changes;
};

export interface TatRow {
  dept: string; // dependency team id, or 'internal'
  activities: number;
  plannedDays: number;
  actualDays: number;
}

/** Planned vs actual TAT (working days) per dependency department, over completed plan activities. */
export function plannedVsActualTat(projects: Project[]): TatRow[] {
  const m = new Map<string, TatRow>();
  for (const p of projects)
    for (const a of p.plan ?? []) {
      if (a.status !== 'DONE' || !a.actualEnd) continue;
      const dept = a.dependencyTeam ?? 'internal';
      const r = m.get(dept) ?? { dept, activities: 0, plannedDays: 0, actualDays: 0 };
      r.activities++;
      r.plannedDays += a.plannedDays ?? 1;
      r.actualDays += Math.max(1, workingDaysBetween(a.baselineStart, a.actualEnd) + 1);
      m.set(dept, r);
    }
  return [...m.values()].sort((a, b) => b.actualDays - b.plannedDays - (a.actualDays - a.plannedDays));
}

export interface TrendPoint {
  weekStart: string;
  done: number;
  onTime: number;
  pct: number | null; // null when nothing was done that week
}

/** On-time completion per week (done on or before committed date) for the last `weeks` weeks. */
export function onTimeTrend(tasks: Task[], today: string, weeks = 8, teamId?: string): TrendPoint[] {
  const first = addDays(weekStart(today), -7 * (weeks - 1));
  const pts: TrendPoint[] = Array.from({ length: weeks }, (_, i) => ({
    weekStart: addDays(first, 7 * i), done: 0, onTime: 0, pct: null,
  }));
  for (const t of tasks) {
    if (t.status !== 'DONE' || !t.doneDate || (teamId && t.teamId !== teamId)) continue;
    const i = Math.floor(daysBetween(first, t.doneDate) / 7);
    if (i < 0 || i >= weeks) continue;
    pts[i].done++;
    if (t.doneDate <= t.committedDate) pts[i].onTime++;
  }
  for (const p of pts) p.pct = p.done ? Math.round((100 * p.onTime) / p.done) : null;
  return pts;
}

export interface DeliveryRow { dept: string; delivered: number; onTime: number; avgDaysLate: number; open: number }

/** Per receiving department: delivered requests, how many by the committed date, average days late; plus still open. */
export function deliveryScorecard(requests: Request[]): DeliveryRow[] {
  const m = new Map<string, DeliveryRow & { lateDays: number }>();
  for (const r of requests) {
    if (r.status === 'REJECTED') continue;
    const row = m.get(r.toId) ?? { dept: r.toId, delivered: 0, onTime: 0, avgDaysLate: 0, open: 0, lateDays: 0 };
    if (r.status === 'DONE' && r.deliveredAt) {
      row.delivered++;
      const late = r.committedDate ? Math.max(0, daysBetween(r.committedDate, r.deliveredAt)) : 0;
      if (!late) row.onTime++;
      row.lateDays += late;
    } else if (r.status !== 'ACCEPTED' && r.status !== 'DONE') row.open++;
    m.set(r.toId, row);
  }
  return [...m.values()].map(({ lateDays, ...r }) => ({ ...r, avgDaysLate: r.delivered ? Math.round((lateDays / r.delivered) * 10) / 10 : 0 }))
    .sort((a, b) => b.open + b.delivered - (a.open + a.delivered));
}
