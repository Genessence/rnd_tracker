// Gate approval queues. Pure: decisions in, queues out. Persona-aware:
//   'co'    (DQA for DV / PP / MP, a team lead for CE / Proto / Tooling): gates routed to me before the head.
//           Pending  = PENDING, approverId === me
//           Returned = PUSHED_BACK while still routed to me (I returned it; the head never saw it)
//           Approved = coApprovedBy === me (whatever the head decided afterwards)
//   'final' (R&D head): Awaiting decision = PENDING with no co-approver step left; With co-approver = PENDING, approverId
//           set; Decided = every gate decision that is no longer pending.
//   Both:   Deliverables = submitted gate deliverables I may review (access.ts reviewDeliverable: the stage co-approver
//           or the head), Phase 04.
import { check } from '../../domain/access';
import { gateReadiness as domainReadiness, isGateItem, type DeliverableRow } from '../../domain/gate';
import { deliverableOf } from '../../domain/deliverables';
import { activityItem } from '../../domain/workitems';
import type { Decision, DomainState, Project } from '../../domain/types';

export type ApprovalMode = 'co' | 'final';
export type QueueView = 'pending' | 'returned' | 'approved' | 'awaiting' | 'withCo' | 'decided' | 'deliverables';
export const VIEWS: Record<ApprovalMode, { value: QueueView; label: string }[]> = {
  co: [{ value: 'pending', label: 'Pending' }, { value: 'returned', label: 'Returned' }, { value: 'approved', label: 'Approved' }, { value: 'deliverables', label: 'Deliverables' }],
  final: [{ value: 'awaiting', label: 'Awaiting decision' }, { value: 'withCo', label: 'With co-approver' }, { value: 'decided', label: 'Decided' }, { value: 'deliverables', label: 'Deliverables' }],
};

type DS = Pick<DomainState, 'people' | 'teams' | 'tasks' | 'projects' | 'requests'>;
/** Submitted deliverables this person may review, oldest submission first. */
export function deliverableQueue(s: DS, me: string): { project: Project; row: DeliverableRow }[] {
  const out: { project: Project; row: DeliverableRow; at: string }[] = [];
  for (const p of s.projects) for (const a of p.plan ?? []) {
    const d = isGateItem(a) ? deliverableOf(a) : undefined;
    if (d?.status !== 'SUBMITTED' || p.stopped) continue;
    if (!check(s, me, 'reviewDeliverable', { item: activityItem(p, a, s), project: p }).ok) continue;
    out.push({ project: p, row: { a, d, storeId: `${p.id}:${a.activityId}` }, at: d.submittedAt ?? '' });
  }
  return out.sort((x, y) => x.at.localeCompare(y.at) || x.row.storeId.localeCompare(y.row.storeId)).map(({ project, row }) => ({ project, row }));
}

type QS = { decisions: Decision[] };
const gates = (s: QS) => s.decisions.filter((d) => d.kind === 'GATE' && !!d.projectId);
const latestFirst = (a: Decision, b: Decision) => b.raisedOn.localeCompare(a.raisedOn) || b.id.localeCompare(a.id);

export function approvalQueues(s: QS, me: string, mode: ApprovalMode): Partial<Record<QueueView, Decision[]>> {
  const g = gates(s);
  const q: Partial<Record<QueueView, Decision[]>> = mode === 'co'
    ? {
      pending: g.filter((d) => d.status === 'PENDING' && d.approverId === me),
      returned: g.filter((d) => d.status === 'PUSHED_BACK' && d.approverId === me),
      approved: g.filter((d) => d.coApprovedBy === me),
    }
    : {
      awaiting: g.filter((d) => d.status === 'PENDING' && !d.approverId),
      withCo: g.filter((d) => d.status === 'PENDING' && !!d.approverId),
      decided: g.filter((d) => d.status !== 'PENDING'),
    };
  for (const k of Object.keys(q) as QueueView[]) q[k] = [...q[k]!].sort(latestFirst);
  return q;
}

/** Where a gate decision stands, as a label + which status map entry carries its tone. */
export type GateState = { label: string; decision?: Decision['status']; outcome?: NonNullable<Decision['outcomeKind']> };
export function gateState(d: Decision): GateState {
  if (d.status === 'PENDING') return { label: d.approverId ? 'Pending co-approval' : 'Awaiting final decision', decision: 'PENDING' };
  if (d.outcomeKind && !(d.status === 'PUSHED_BACK' && d.approverId)) return { label: '', outcome: d.outcomeKind };
  return d.status === 'PUSHED_BACK' ? { label: 'Returned', decision: 'PUSHED_BACK' } : { label: 'Decided', decision: 'DECIDED' };
}

/** Co-approver review date and final decision date, from the recorded exception decisions (R3 ids, see rules.ts). */
export function reviewDates(d: Decision, cleared: Record<string, { at: string }>) {
  const co = d.coApprovedBy ?? d.approverId;
  return { co: co ? cleared[`R3:${d.id}:${co}`]?.at : undefined, final: cleared[`R3:${d.id}`]?.at };
}

type RS = Pick<DomainState, 'requests' | 'decisions' | 'tasks' | 'teams' | 'people'>;
/** Readiness of the stage under review (domain gateReadiness). `outstanding` = mandatory deliverables not yet approved. */
export function gateReadiness(d: Decision, p: Project, s: RS = { requests: [], decisions: [], tasks: [], teams: [], people: [] }) {
  const r = domainReadiness(p, d.stage ?? p.stage, s);
  return { ...r, items: r.deliverables.map((x) => x.a), done: r.mandatory.done, approved: r.mandatory.approved, total: r.mandatory.total, outstanding: r.mandatory.total - r.mandatory.approved };
}

/** Validation and testing activities of the stage: context for the reviewer, not gate deliverables. */
export const validationContext = (d: Decision, p: Project) =>
  (p.plan ?? []).filter((a) => a.stage === (d.stage ?? p.stage) && (a.kind === 'testing' || a.kind === 'witness'));
