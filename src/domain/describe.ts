// Decision inbox in business language (Control Tower). Pure: an exception plus state in, structured facts out.
// Titles come only from structured data (milestone, dates, kinds, names); rule IDs stay in technical details.
import { daysBetween, fmtShort, workingDaysBetween } from '../lib/dates';
import { projectHealth } from './health';
import { leaderOf } from './rules';
import { findWorkItem, WORK_STATUS_LABEL, type WorkItem } from './workitems';
import { PHASE_LABEL, requestPhase } from './requests';
import { STAGE_LABEL, type Decision, type DomainState, type Exception, type ExceptionAction, type Project, type Request } from './types';

export type DescribeState = Pick<DomainState, 'tasks' | 'projects' | 'requests' | 'decisions' | 'people' | 'teams' | 'demoToday' | 'settings'>;

// ---- Filters ------------------------------------------------------------------------------------------------

export type InboxCategory = 'MILESTONE' | 'DATES' | 'GATES' | 'RESOURCE' | 'OTHER';
export type InboxFilter = 'ALL' | InboxCategory;
export const INBOX_FILTERS: InboxFilter[] = ['ALL', 'MILESTONE', 'DATES', 'GATES', 'RESOURCE', 'OTHER'];
export const INBOX_FILTER_LABEL: Record<InboxFilter, string> = {
  ALL: 'All', MILESTONE: 'Milestone risk', DATES: 'Date approvals', GATES: 'Gate reviews', RESOURCE: 'Resource intervention', OTHER: 'Other decisions',
};

/**
 * R1 / R2 (slips against the commitment or the milestone) -> Milestone risk. Asks by kind: DATE_EXTENSION -> Date
 * approvals, GATE -> Gate reviews, INVOLVE / SUPPORT -> Resource intervention. R5 (overload) -> Resource intervention.
 * Everything else (other asks, disputes, waiting-on-head tasks, R4 stale, R6 unacknowledged, R7 overdue) -> Other.
 */
export function categoryOf(e: Exception, decisions: Decision[]): InboxCategory {
  if (e.ruleId === 'R1' || e.ruleId === 'R2') return 'MILESTONE';
  if (e.ruleId === 'R5') return 'RESOURCE';
  if (e.ruleId !== 'R3') return 'OTHER';
  const d = decisions.find((x) => x.id === e.entityId);
  if (!d || d.changeId) return 'OTHER';
  return d.kind === 'DATE_EXTENSION' ? 'DATES' : d.kind === 'GATE' ? 'GATES' : d.kind === 'INVOLVE' || d.kind === 'SUPPORT' ? 'RESOURCE' : 'OTHER';
}

// ---- Facts ----------------------------------------------------------------------------------------------------

export interface DecisionFacts {
  title: string;
  category: InboxCategory;
  /** What the head is asked to decide. */
  ask: string;
  decision?: Decision;
  item?: WorkItem;
  request?: Request;
  project?: Project;
  /** Responsible team (receiving team for an unacknowledged request). */
  teamId: string;
  /** Accountable person. */
  ownerId?: string;
  milestone?: string;
  milestoneDate?: string;
  /** Days late against the milestone (R2), the commitment (R1, date extension) or the due date (R7). */
  delayDays: number | null;
  ageDays: number;
  /** Milestone breach or red project. */
  critical: boolean;
  status: string;
}

const short = (name: string) => name.replace(/\s*\(.*\)\s*$/, '');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** Work item name without the " · project" suffix the rules engine adds to activities. */
const itemName = (w: WorkItem | undefined, e: Exception) => w?.title ?? e.title.split(' · ')[0];

export function describeException(e: Exception, s: DescribeState): DecisionFacts {
  const d = s.decisions.find((x) => x.id === e.entityId);
  const item = findWorkItem(s, d?.taskId ?? e.entityId);
  const request = s.requests.find((r) => r.id === e.entityId)
    ?? (item ? s.requests.find((r) => item.requestIds.includes(r.id) && requestPhase(r) !== 'CLOSED' && requestPhase(r) !== 'CANCELLED') : undefined);
  const pid = item?.projectId ?? d?.projectId ?? request?.projectId ?? undefined;
  const project = pid ? s.projects.find((p) => p.id === pid) : undefined;
  const person = e.ruleId === 'R5' ? s.people.find((p) => p.id === e.entityId) : undefined;
  const ms = project?.nextMilestone ?? undefined;
  const msDate = project?.nextMilestoneDate ?? undefined;
  const ageDays = Math.max(0, daysBetween(e.since, s.demoToday));
  const name = itemName(item, e);
  const team = (id: string) => short(s.teams.find((t) => t.id === id)?.name ?? id);

  let title = e.title;
  let ask = d?.ask || e.detail;
  let delayDays: number | null = null;
  let teamId = d?.teamId ?? e.teamId;
  let ownerId: string | undefined = item?.ownerIds[0] ?? (d ? project?.ownerId ?? d.raisedById : project?.ownerId);
  let status = item ? WORK_STATUS_LABEL[item.status] : '';

  switch (e.ruleId) {
    case 'R2':
      if (item && msDate) delayDays = daysBetween(msDate, item.forecast);
      title = ms && delayDays !== null ? `${ms} delayed by ${plural(delayDays, 'day')}` : `${name} past the milestone`;
      ask = 'Approve the revised date or request recovery';
      break;
    case 'R1':
      if (item) delayDays = daysBetween(item.committed, item.forecast);
      title = delayDays !== null ? `${name} ${plural(delayDays, 'day')} past commitment` : `${name} past commitment`;
      ask = 'Approve the revised date or request recovery';
      break;
    case 'R7':
      if (item) delayDays = daysBetween(item.forecast, s.demoToday);
      title = delayDays !== null ? `${name} overdue by ${plural(delayDays, 'day')}` : `${name} overdue`;
      ask = 'Ask the owner to close or re-forecast';
      break;
    case 'R4': {
      const n = item?.lastUpdated ? daysBetween(item.lastUpdated, s.demoToday) : null;
      title = n !== null ? `${name} not updated for ${plural(n, 'day')}` : `${name} not updated`;
      ask = 'Ask for a status update or reassign';
      break;
    }
    case 'R5':
      // Only leaders' own overload reaches the head, so the team reads better than the person.
      title = person && leaderOf(s, person.teamId) === person.id ? `${team(person.teamId)} workload above capacity` : `${person?.name ?? 'Workload'} above capacity`;
      teamId = person?.teamId ?? e.teamId;
      ownerId = person?.id;
      status = 'Overloaded';
      ask = 'Ask the team lead to rebalance, or prioritise the work';
      break;
    case 'R6': {
      const r = s.requests.find((x) => x.id === e.entityId);
      const n = r ? workingDaysBetween(r.raisedAt, s.demoToday) : 0;
      title = r ? `Request to ${team(r.toId)} not acknowledged for ${plural(n, 'working day')}` : e.title;
      if (r) { teamId = r.toId; ownerId = leaderOf(s, r.toId) || undefined; status = PHASE_LABEL[requestPhase(r)]; }
      ask = 'Ask the receiving team to acknowledge';
      break;
    }
    case 'R3':
      if (!d) { title = `Waiting on your input: ${name}`; ask = 'Give the input the owner is waiting for'; break; }
      status = 'Pending';
      if (d.kind === 'GATE') {
        const p = s.projects.find((x) => x.id === d.projectId);
        title = `Gate review: ${p?.name ?? d.title}${d.stage ? ` · ${STAGE_LABEL[d.stage]}` : ''}`;
      } else if (d.kind === 'DATE_EXTENSION') {
        title = `Date extension: ${item ? item.title : d.title}${d.proposedDate ? ` to ${fmtShort(d.proposedDate)}` : ''}`;
        if (item && d.proposedDate) delayDays = daysBetween(item.committed, d.proposedDate);
      } else if (d.changeId) title = `Delay booking disputed: ${d.title}`;
      else title = d.title;
      break;
  }
  const red = !!project && projectHealth(project, s).effective === 'red';
  return {
    title, category: categoryOf(e, s.decisions), ask, decision: d, item, request, project, teamId, ownerId,
    milestone: ms, milestoneDate: msDate, delayDays, ageDays, critical: e.ruleId === 'R2' || red, status,
  };
}

/** Title of a grouped inbox row (rules.groupInbox): one milestone with several late items, or items held by one request. */
export function describeGroup(g: { kind: string; items: Exception[]; projectId?: string; requestId?: string }, s: DescribeState): string {
  const n = new Set(g.items.map((e) => e.entityId)).size;
  if (g.kind === 'request') {
    const r = s.requests.find((x) => x.id === g.requestId);
    return r ? `${plural(n, 'item')} held by request to ${short(s.teams.find((t) => t.id === r.toId)?.name ?? r.toId)}` : `${plural(n, 'item')} held by one request`;
  }
  if (g.kind === 'project') {
    const p = s.projects.find((x) => x.id === g.projectId);
    const worst = Math.max(...g.items.map((e) => describeException(e, s).delayDays ?? 0));
    if (p?.nextMilestone && g.items.some((e) => e.ruleId === 'R2')) return `${p.nextMilestone} delayed by ${plural(worst, 'day')} · ${plural(n, 'item')}`;
    return `${plural(n, 'item')} slipping on ${p?.name ?? 'one project'}`;
  }
  return describeException(g.items[0], s).title;
}

// ---- Actions --------------------------------------------------------------------------------------------------

export interface ActionSpec {
  action: ExceptionAction;
  label: string;
  /** Required where the store requires it (and for a reply, conditions of a conditional go). */
  note: 'required' | 'optional' | 'none';
  /** REASSIGN / PRIORITISE need a person. */
  person?: boolean;
  conditional?: boolean;
  /** Only the R&D head (gate Stop). */
  headOnly?: boolean;
  tone?: 'primary' | 'danger';
}

const A = (action: ExceptionAction, label: string, note: ActionSpec['note'] = 'none', extra: Partial<ActionSpec> = {}): ActionSpec => ({ action, label, note, ...extra });
const INFO = A('REQUEST_INFO', 'Request information', 'required');

/** The decisions that make sense for this issue, primary first. Every one maps to store.decideException. */
export function actionsFor(e: Exception, decisions: Decision[]): ActionSpec[] {
  const d = decisions.find((x) => x.id === e.entityId);
  switch (e.ruleId) {
    case 'R1': case 'R2':
      return [A('ACCEPT_DATE', 'Approve revised date', 'optional', { tone: 'primary' }), A('RECOVERY_PLAN', 'Request recovery plan', 'optional'), INFO,
        A('REASSIGN', 'Reassign', 'optional', { person: true }), A('PUSH_BACK', 'Push back', 'required')];
    // No bulk Reassign for R5: the entity is a person. Rebalance asks the team lead for a resource review; work then moves
    // item by item in the Team workspace (Workload).
    case 'R5': return [A('REBALANCE', 'Ask lead to rebalance', 'optional', { tone: 'primary' }), A('PRIORITISE', 'Prioritise', 'optional', { person: true }), INFO, A('PUSH_BACK', 'Push back', 'required')];
    case 'R6': return [{ ...INFO, tone: 'primary' }, A('PUSH_BACK', 'Push back', 'required')];
    case 'R4': return [{ ...INFO, tone: 'primary' }, A('REASSIGN', 'Reassign', 'optional', { person: true })];
    case 'R7': return [A('DECIDE', 'Nudge owner', 'optional', { tone: 'primary' }), INFO, A('REASSIGN', 'Reassign', 'optional', { person: true })];
  }
  if (!d) return [A('DECIDE', 'Mark answered', 'optional', { tone: 'primary' }), INFO, A('PUSH_BACK', 'Push back', 'required')];
  if (d.kind === 'GATE') return [A('DECIDE', 'Go', 'optional', { tone: 'primary' }), A('DECIDE', 'Conditional go', 'required', { conditional: true }),
    A('HOLD', 'Hold', 'required'), A('RECYCLE', 'Recycle', 'required'), A('STOP', 'Stop', 'required', { headOnly: true, tone: 'danger' })];
  if (d.changeId) return [A('DECIDE', 'Uphold dispute', 'optional', { tone: 'primary' }), A('REJECT', 'Keep booking', 'required'), INFO];
  if (d.kind === 'DATE_EXTENSION') return [A('DECIDE', d.proposedDate ? `Approve ${fmtShort(d.proposedDate)}` : 'Approve', 'optional', { tone: 'primary' }), A('REJECT', 'Reject', 'required'), INFO];
  if (d.kind === 'APPROVAL') return [A('DECIDE', 'Approve', 'optional', { tone: 'primary' }), A('REJECT', 'Reject', 'required'), INFO];
  if (d.kind === 'INPUT') return [A('DECIDE', 'Reply', 'required', { tone: 'primary' }), INFO, A('PUSH_BACK', 'Push back', 'required')];
  if (d.kind === 'INVOLVE' || d.kind === 'SUPPORT') return [A('REASSIGN', 'Bring someone in', 'optional', { person: true, tone: 'primary' }), A('DECIDE', 'Decide', 'optional'), INFO, A('PUSH_BACK', 'Push back', 'required')];
  return [A('DECIDE', 'Decide', 'optional', { tone: 'primary' }), A('REASSIGN', 'Bring someone in', 'optional', { person: true }), INFO, A('REJECT', 'Reject', 'required')];
}
