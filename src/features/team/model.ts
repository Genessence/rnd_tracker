// Team workspace read model (#/team/:teamId). Pure: store slices in, lists out. Every KPI is the length of the
// list it opens, so the numbers always reconcile with what the click shows.
import { gateChecklist } from '../../domain/gate';
import { hasAcceptedCommitment, isRequestBlocking, isRequestOpen, isRequestOverdue, requestPhase } from '../../domain/requests';
import type { Decision, Exception, Person, Priority, Project, Request, StageCode, Task, TaskStatus, Team } from '../../domain/types';
import {
  inWindow, isItemBlocked, isItemOpen, isItemOverdue, isItemUnassigned, itemLoad, sortByPriorityThenDate, type Window, type WorkItem,
} from '../../domain/workitems';
import { addDays, weekStart } from '../../lib/dates';

// ---- URL views --------------------------------------------------------------------------------------------------
export type TeamView = 'overview' | 'tasks' | 'workload' | 'requests' | 'approvals';
export const TEAM_VIEWS: TeamView[] = ['overview', 'tasks', 'workload', 'requests', 'approvals'];
export const asView = (v: string | null): TeamView => (TEAM_VIEWS.includes(v as TeamView) ? (v as TeamView) : 'overview');

/** People who act as lead on this team's page: the team's leader, plus the viewer when they are a team leader of it
 *  (Electronics has three coordinators with the TEAM_LEADER role). */
export function leadIdsOf(team: Team, me: Person | undefined): string[] {
  return [...new Set([team.leaderId, ...(me && me.teamId === team.id && me.role === 'TEAM_LEADER' ? [me.id] : [])])];
}

// ---- Team tasks -------------------------------------------------------------------------------------------------
/** status 'BLOCKED' means isItemBlocked (status Blocked, or held by a request), the same rule as the Blocked KPI. */
export interface TaskFilter { win: Window; project: string; stage: StageCode | ''; assignee: string; status: TaskStatus | ''; priority: Priority | ''; unassigned: boolean }
export const NO_TASK_FILTER: TaskFilter = { win: 'overdue', project: '', stage: '', assignee: '', status: '', priority: '', unassigned: false };

export function filterTeamTasks(items: WorkItem[], f: TaskFilter, today: string, ignoreWindow = false): WorkItem[] {
  return sortByPriorityThenDate(items.filter((w) => isItemOpen(w)
    && (ignoreWindow || inWindow(w, f.win, today))
    && (!f.project || (f.project === 'none' ? !w.projectId : w.projectId === f.project))
    && (!f.stage || w.stage === f.stage)
    && (!f.assignee || w.ownerIds.includes(f.assignee))
    && (!f.status || (f.status === 'BLOCKED' ? isItemBlocked(w) : w.status === f.status))
    && (!f.priority || w.priority === f.priority)
    && (!f.unassigned || isItemUnassigned(w))));
}

// ---- Workload ---------------------------------------------------------------------------------------------------
export interface WorkloadRow { person: Person; points: number; open: number; overdue: number; blocked: number; hasWork: boolean }

/** Points this week (itemLoad over all work, the R5 rule), and counts over the team's open items (the drill-down list). */
export function workloadRows(people: Person[], teamId: string, allItems: WorkItem[], teamItems: WorkItem[], today: string): WorkloadRow[] {
  const ws = weekStart(today);
  return people.filter((p) => p.teamId === teamId && p.role !== 'HEAD').map((person) => {
    const mine = teamItems.filter((w) => isItemOpen(w) && w.ownerIds.includes(person.id));
    return {
      person,
      points: itemLoad(allItems, person.id, ws),
      open: mine.length,
      overdue: mine.filter((w) => isItemOverdue(w, today)).length,
      blocked: mine.filter(isItemBlocked).length,
      hasWork: allItems.some((w) => w.ownerIds.includes(person.id)),
    };
  }).sort((a, b) => Number(b.hasWork) - Number(a.hasWork) || b.points - a.points || a.person.name.localeCompare(b.person.name));
}

// ---- Requests ---------------------------------------------------------------------------------------------------
/** Countered: back with the receiver after the requester asked for a different date. */
export const isCountered = (r: Request) => r.status === 'ACKNOWLEDGED' && r.history.some((h) => h.type === 'COUNTERED');
/** The requester said "not received" and the request is back with the receiver. */
export const deliveryRejected = (r: Request) => isRequestBlocking(r) && r.history.at(-1)?.type === 'DELIVERY_REJECTED';

export type IncomingFilter = 'open' | 'new' | 'commitment' | 'countered' | 'proposed' | 'accepted' | 'overdue' | 'receipt' | 'closed';
export const INCOMING_FILTERS: { value: IncomingFilter; label: string }[] = [
  { value: 'open', label: 'Open' }, { value: 'new', label: 'New' }, { value: 'commitment', label: 'Awaiting commitment' },
  { value: 'countered', label: 'Countered' }, { value: 'proposed', label: 'Proposed' }, { value: 'accepted', label: 'Accepted' },
  { value: 'overdue', label: 'Overdue' }, { value: 'receipt', label: 'Awaiting receipt' }, { value: 'closed', label: 'Closed' },
];
export function matchesIncoming(r: Request, f: IncomingFilter, today: string): boolean {
  const ph = requestPhase(r);
  switch (f) {
    case 'open': return isRequestOpen(r);
    case 'new': return ph === 'AWAITING_ACK';
    case 'commitment': return ph === 'AWAITING_COMMITMENT';
    case 'countered': return isCountered(r);
    case 'proposed': return ph === 'AWAITING_ACCEPTANCE';
    case 'accepted': return ph === 'ACCEPTED';
    case 'overdue': return isRequestOverdue(r, today);
    case 'receipt': return ph === 'AWAITING_RECEIPT';
    case 'closed': return ph === 'CLOSED' || ph === 'CANCELLED';
  }
}
const PHASE_RANK = ['AWAITING_ACK', 'AWAITING_COMMITMENT', 'ACCEPTED', 'AWAITING_ACCEPTANCE', 'AWAITING_RECEIPT', 'CLOSED', 'CANCELLED'];
/** Requests to this team, the receiver's next move first, then oldest. */
export const incomingRequests = (requests: Request[], teamId: string) => requests.filter((r) => r.toId === teamId)
  .sort((a, b) => PHASE_RANK.indexOf(requestPhase(a)) - PHASE_RANK.indexOf(requestPhase(b)) || a.raisedAt.localeCompare(b.raisedAt));

export type DependencyFilter = 'waiting' | 'incoming' | 'due' | 'overdue' | 'receipt';
export const DEPENDENCY_FILTERS: { value: DependencyFilter; label: string }[] = [
  { value: 'waiting', label: 'Waiting on others' }, { value: 'incoming', label: 'Incoming' }, { value: 'due', label: 'Due this week' },
  { value: 'overdue', label: 'Overdue' }, { value: 'receipt', label: 'Awaiting receipt' },
];
/** Dependencies of a team. waiting = blocking requests it raised; incoming = open requests to it; due = accepted
 *  commitments either way due within 7 days; overdue = past the commitment either way; receipt = delivered to it, to confirm. */
export function dependencies(requests: Request[], teamId: string, f: DependencyFilter, today: string): Request[] {
  const mine = (r: Request) => r.fromTeamId === teamId || r.toId === teamId;
  const pick = (r: Request): boolean => {
    switch (f) {
      case 'waiting': return r.fromTeamId === teamId && isRequestBlocking(r);
      case 'incoming': return r.toId === teamId && isRequestOpen(r);
      case 'due': return mine(r) && isRequestBlocking(r) && hasAcceptedCommitment(r) && r.committedDate! >= today && r.committedDate! <= addDays(today, 7);
      case 'overdue': return mine(r) && isRequestOverdue(r, today);
      case 'receipt': return r.fromTeamId === teamId && requestPhase(r) === 'AWAITING_RECEIPT';
    }
  };
  return requests.filter(pick).sort((a, b) => (a.committedDate ?? a.requestedDate ?? '9').localeCompare(b.committedDate ?? b.requestedDate ?? '9'));
}

// ---- Approvals --------------------------------------------------------------------------------------------------
/** Asks routed to the lead: commitment changes, gate co-approvals, escalations (R3 with a decision behind it). */
export const routedApprovals = (exceptions: Exception[], decisions: Decision[], leadIds: string[]) =>
  exceptions.filter((e) => e.ruleId === 'R3' && leadIds.includes(e.routedToId) && decisions.some((d) => d.id === e.entityId));
/** Recovery plans and other head follow-ups (Task.followUpOf) still open on this team. Corrective tasks from a returned
 *  deliverable (followUpOf = its own parent activity) are ordinary work for the owner, not a recovery action. */
export const recoveryActions = (tasks: Task[], teamId: string) =>
  tasks.filter((t) => t.followUpOf && t.followUpOf !== t.activityId && t.status !== 'DONE' && t.teamId === teamId);

// ---- KPIs -------------------------------------------------------------------------------------------------------
export interface TeamLists { projects: Project[]; overdue: WorkItem[]; blocked: WorkItem[]; approvals: Exception[]; unassigned: WorkItem[] }
export function teamLists(s: { projects: Project[]; decisions: Decision[] }, teamId: string, teamItems: WorkItem[], exceptions: Exception[], leadIds: string[], today: string): TeamLists {
  const all = { ...NO_TASK_FILTER, win: 'all' as const };
  return {
    projects: s.projects.filter((p) => p.teamId === teamId),
    overdue: filterTeamTasks(teamItems, { ...NO_TASK_FILTER, win: 'overdue' }, today),
    blocked: filterTeamTasks(teamItems, { ...all, status: 'BLOCKED' }, today),
    approvals: routedApprovals(exceptions, s.decisions, leadIds),
    unassigned: filterTeamTasks(teamItems, { ...all, unassigned: true }, today),
  };
}

// ---- Needs attention --------------------------------------------------------------------------------------------
export type AttentionKind = 'approval' | 'recovery' | 'incoming' | 'accept' | 'receipt' | 'gate' | 'overload' | 'overdue' | 'unassigned';
export type Attention =
  | { kind: 'approval'; key: string; exception: Exception; decision: Decision }
  | { kind: 'recovery'; key: string; task: Task }
  | { kind: 'incoming' | 'accept' | 'receipt'; key: string; request: Request }
  | { kind: 'gate'; key: string; project: Project }
  | { kind: 'overload'; key: string; exception: Exception }
  | { kind: 'overdue' | 'unassigned'; key: string; item: WorkItem };
const ORDER: AttentionKind[] = ['approval', 'recovery', 'incoming', 'accept', 'receipt', 'gate', 'overload', 'overdue', 'unassigned'];

type NS = { projects: Project[]; tasks: Task[]; requests: Request[]; decisions: Decision[] };
/** The lead's queue, most urgent kind first. Each entry has one direct resolution in the UI. */
export function needsAttention(s: NS, teamId: string, lists: TeamLists, exceptions: Exception[], leadIds: string[]): Attention[] {
  const out: Attention[] = [];
  for (const e of lists.approvals) out.push({ kind: 'approval', key: e.id, exception: e, decision: s.decisions.find((d) => d.id === e.entityId)! });
  for (const t of recoveryActions(s.tasks, teamId)) out.push({ kind: 'recovery', key: `rec:${t.id}`, task: t });
  for (const r of s.requests) {
    const ph = requestPhase(r);
    if (r.toId === teamId && (ph === 'AWAITING_ACK' || ph === 'AWAITING_COMMITMENT' || deliveryRejected(r))) out.push({ kind: 'incoming', key: `in:${r.id}`, request: r });
    if (r.fromTeamId === teamId && ph === 'AWAITING_ACCEPTANCE') out.push({ kind: 'accept', key: `acc:${r.id}`, request: r });
    if (r.fromTeamId === teamId && ph === 'AWAITING_RECEIPT') out.push({ kind: 'receipt', key: `rcv:${r.id}`, request: r });
  }
  // ponytail: planned projects only; tooling / infra tracks have no checklist and are always "ready" (their gate is on the project page).
  for (const p of lists.projects) {
    if (p.stopped || !p.plan?.length || p.nextMilestone === 'Project closed' || !gateChecklist(p).ready) continue;
    if (s.decisions.some((d) => d.kind === 'GATE' && d.projectId === p.id && d.status === 'PENDING')) continue;
    out.push({ kind: 'gate', key: `gate:${p.id}`, project: p });
  }
  for (const e of exceptions) if (e.ruleId === 'R5' && e.teamId === teamId && leadIds.includes(e.routedToId)) out.push({ kind: 'overload', key: e.id, exception: e });
  // An overdue item with no owner is listed once, as unassigned: assigning it is the first step.
  for (const w of lists.overdue) if (!isItemUnassigned(w)) out.push({ kind: 'overdue', key: `od:${w.key}`, item: w });
  for (const w of lists.unassigned) out.push({ kind: 'unassigned', key: `un:${w.key}`, item: w });
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
