// My Day grouping and dependency wording. Pure (work items and requests in, display groups out).
//
// Group precedence: an item lands in the FIRST group that matches, so it appears once:
//   1 Completed today (DONE with actual = today)
//   2 Blocked         (isItemBlocked: status Blocked, or waiting on a team / department / the head; may also be overdue)
//   3 Overdue         (forecast before today)
//   4 Today           (forecast = today)
//   5 Upcoming        (forecast after today, within the view's horizon)
// Views set the horizon for open work: Today = forecast ≤ today, This week = ≤ end of week, All = everything open.
import { hasAcceptedCommitment, requestPhase, type RequestPhase } from '../../domain/requests';
import type { DateChange, Request, Team } from '../../domain/types';
import { isItemBlocked, isItemDueToday, isItemOpen, isItemOverdue, sortByPriorityThenDate, type WorkItem } from '../../domain/workitems';
import { fmtShort, weekEnd } from '../../lib/dates';
import { requestIdOf, waitingLabel } from './labels';

export type MyDayView = 'today' | 'week' | 'all';
export type GroupId = 'done' | 'blocked' | 'overdue' | 'today' | 'upcoming';
/** Display order (precedence is the order of the checks in groupMyDay). */
export const GROUP_ORDER: GroupId[] = ['blocked', 'overdue', 'today', 'upcoming', 'done'];
export const GROUP_LABEL: Record<GroupId, string> = { done: 'Completed today', blocked: 'Blocked', overdue: 'Overdue', today: 'Today', upcoming: 'Upcoming' };

export const horizonOf = (view: MyDayView, today: string) => (view === 'today' ? today : view === 'week' ? weekEnd(today) : '9999-12-31');

export function groupOf(w: WorkItem, today: string): GroupId {
  if (!isItemOpen(w)) return 'done';
  if (isItemBlocked(w)) return 'blocked';
  if (isItemOverdue(w, today)) return 'overdue';
  if (isItemDueToday(w, today)) return 'today';
  return 'upcoming';
}

/** My items grouped for a view; each group sorted Urgent → High → forecast date. */
export function groupMyDay(items: WorkItem[], today: string, view: MyDayView): Record<GroupId, WorkItem[]> {
  const out: Record<GroupId, WorkItem[]> = { done: [], blocked: [], overdue: [], today: [], upcoming: [] };
  const horizon = horizonOf(view, today);
  for (const w of items) {
    if (isItemOpen(w) ? w.forecast > horizon : w.actual !== today) continue;
    out[groupOf(w, today)].push(w);
  }
  for (const k of GROUP_ORDER) out[k] = sortByPriorityThenDate(out[k]);
  return out;
}

/** Where a request's date stands: an accepted (or revised) commitment, a proposed date, or only the date asked for. */
export function commitmentText(r: Request, dateChanges: DateChange[] = []): string | null {
  if (hasAcceptedCommitment(r)) {
    const revised = dateChanges.some((c) => c.entity === 'request' && c.entityId === r.id && c.field === 'committed');
    return `${revised ? 'Revised' : 'Accepted'} ${fmtShort(r.committedDate!)}`;
  }
  if (r.committedDate) return `Proposed ${fmtShort(r.committedDate)}, not accepted`;
  return r.requestedDate ? `Needed ${fmtShort(r.requestedDate)}` : null;
}

export interface Dependency { to: string; request?: Request; phase?: RequestPhase; commitment: string | null; awaitingReceipt: boolean }

/** What a blocked item waits for, or null. */
export function dependencyOf(w: WorkItem, requests: Request[], teams: Team[], dateChanges: DateChange[] = []): Dependency | null {
  if (!isItemBlocked(w)) return null;
  const rid = requestIdOf(w.waitingOn);
  const request = rid ? requests.find((r) => r.id === rid) : undefined;
  const phase = request && requestPhase(request);
  return {
    to: waitingLabel(teams, w.waitingOn) ?? 'Blocked',
    request, phase,
    commitment: request ? commitmentText(request, dateChanges) : null,
    awaitingReceipt: phase === 'AWAITING_RECEIPT',
  };
}
