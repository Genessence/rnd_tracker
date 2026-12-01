// Phase 05.1: one contextual ActionBanner per operational page, derived only from the queue the page already shows.
// Pure (counts in, wording out); null means no banner. The Control Tower's model is tower/TowerPage.tsx bannerModel.
import type { AttentionKind } from './team/model';

export interface BannerModel { tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; title: string; detail?: string; action: string }
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const join = (parts: [number, string, string][]) => parts.filter(([n]) => n > 0).map(([n, a, b]) => plural(n, a, b)).join(' · ');

/** Team lead: the Needs attention queue of their own team. Support teams lead with incoming requests. */
export function teamBanner(kinds: AttentionKind[], support: boolean): BannerModel | null {
  const n = (k: AttentionKind) => kinds.filter((x) => x === k).length;
  if (support && n('incoming')) return {
    tone: 'warning', title: `${plural(n('incoming'), 'request', 'requests')} awaiting your response`,
    detail: join([[n('approval'), 'approval', 'approvals'], [n('receipt'), 'delivery to confirm', 'deliveries to confirm'], [n('overdue'), 'overdue item', 'overdue items']]) || undefined,
    action: 'Review incoming requests',
  };
  if (!kinds.length) return null;
  return {
    tone: n('overdue') || n('overload') ? 'danger' : 'warning',
    title: `${plural(kinds.length, 'item requires', 'items require')} your intervention`,
    detail: join([[n('unassigned'), 'unassigned activity', 'unassigned activities'], [n('approval'), 'approval', 'approvals'], [n('recovery'), 'recovery action', 'recovery actions'],
      [n('overdue'), 'overdue item', 'overdue items'], [n('accept'), 'date proposed', 'dates proposed'], [n('receipt'), 'delivery to confirm', 'deliveries to confirm'],
      [n('incoming'), 'incoming request', 'incoming requests'], [n('overload'), 'overload', 'overloads'], [n('gate'), 'gate ready', 'gates ready']]),
    action: 'Review items',
  };
}

/** Engineer: overdue first, else what is due today. Blocked work is visible in the list itself. */
export function myDayBanner(c: { overdue: number; dueToday: number }): BannerModel | null {
  if (c.overdue) return { tone: 'danger', title: `${plural(c.overdue, 'overdue activity', 'overdue activities')}`, detail: c.dueToday ? `${c.dueToday} more due today` : undefined, action: 'Show overdue work' };
  if (c.dueToday) return { tone: 'info', title: `${plural(c.dueToday, 'activity', 'activities')} due today`, action: 'Show today' };
  return null;
}

/** DQA (and other co-approvers): deliverable reviews and gate co-approvals waiting for them. */
export function approvalsBanner(c: { deliverables: number; gates: number }): BannerModel | null {
  const total = c.deliverables + c.gates;
  if (!total) return null;
  return { tone: 'warning', title: `${plural(total, 'approval', 'approvals')} pending`,
    detail: join([[c.deliverables, 'deliverable review', 'deliverable reviews'], [c.gates, 'gate approval', 'gate approvals']]), action: 'Review approvals' };
}

/** Lab coordinator: requested slots that overlap an existing booking. */
export function labBanner(conflicts: number): BannerModel | null {
  return conflicts ? { tone: 'danger', title: `${plural(conflicts, 'booking conflict requires', 'booking conflicts require')} resolution`, action: 'Review bookings' } : null;
}
