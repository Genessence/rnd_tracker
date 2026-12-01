// @vitest-environment jsdom
// Workstreams 3B / 3D: Team Lead and Supporting R&D Lead workspace read model (src/features/team/model.ts) on the store.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { findWorkItem, isItemBlocked, isItemOverdue, isItemUnassigned, itemsByTeam, workItems } from '../src/domain/workitems';
import { requestPhase } from '../src/domain/requests';
import {
  asView, dependencies, filterTeamTasks, incomingRequests, isCountered, leadIdsOf, matchesIncoming, needsAttention, NO_TASK_FILTER,
  recoveryActions, routedApprovals, teamLists, workloadRows,
} from '../src/features/team/model';

const s = () => useStore.getState();
const as = (id: string) => s().setPersona(id);
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', ELEC_LEAD = 'p-neeraj-kumar-electronics', DHIRAJ = 'p-dhiraj-gupta';
const ELEC_ENG = 'p-neha-pal';
const team = (id: string) => s().teams.find((t) => t.id === id)!;
const me = () => s().people.find((p) => p.id === s().currentPersonId);
const items = (teamId = 'rac') => itemsByTeam(workItems(s()), teamId);
const lists = (teamId = 'rac') => teamLists(s(), teamId, items(teamId), selectExceptions(s()), leadIdsOf(team(teamId), me()), s().demoToday);
const ALL = { ...NO_TASK_FILTER, win: 'all' as const };

beforeEach(() => { s().resetDemo(); as(TL); });

/** Clears the owner of one open RAC plan activity; returns its store id. */
function unassignOne(): string {
  const p = s().projects.find((x) => x.teamId === 'rac' && x.plan?.some((a) => a.status !== 'DONE'))!;
  const a = p.plan!.find((x) => x.status !== 'DONE')!;
  useStore.setState((st) => ({ projects: st.projects.map((x) => x.id !== p.id ? x : { ...x, plan: x.plan!.map((y) => (y.activityId === a.activityId ? { ...y, ownerId: undefined } : y)) }) }));
  return `${p.id}:${a.activityId}`;
}

describe('KPIs equal the lists they open', () => {
  it('projects, overdue, blocked, approvals, unassigned', () => {
    const base = items().filter(isItemUnassigned).length; // demo layer: two upcoming SAC PP activities need allocation
    unassignOne();
    const l = lists();
    const t = s().demoToday;
    expect(l.projects.length).toBe(s().projects.filter((p) => p.teamId === 'rac').length);
    expect(l.overdue.length).toBe(filterTeamTasks(items(), { ...NO_TASK_FILTER, win: 'overdue' }, t).length);
    expect(l.overdue.length).toBe(items().filter((w) => isItemOverdue(w, t)).length);
    expect(l.overdue.length).toBeGreaterThan(0);
    expect(l.blocked.length).toBe(items().filter(isItemBlocked).length);
    expect(l.unassigned.length).toBe(items().filter(isItemUnassigned).length);
    expect(l.unassigned.length).toBe(base + 1);
    expect(l.approvals).toEqual(routedApprovals(selectExceptions(s()), s().decisions, [TL]));
  });

  it('view param falls back to overview', () => {
    expect(asView('tasks')).toBe('tasks');
    expect(asView('approvals')).toBe('approvals');
    expect(asView('nope')).toBe('overview');
    expect(asView(null)).toBe('overview');
  });
});

describe('unassigned work and assignment', () => {
  it('is detected, listed in Needs attention once, and assigned / reassigned by the TL', () => {
    const before = lists().unassigned.map((w) => w.storeId);
    const id = unassignOne();
    const l = lists();
    expect(l.unassigned.map((w) => w.storeId)).toEqual(expect.arrayContaining([...before, id]));
    expect(l.unassigned).toHaveLength(before.length + 1);
    const q = needsAttention(s(), 'rac', l, selectExceptions(s()), [TL]);
    expect(q.filter((a) => 'item' in a && a.item.storeId === id)).toHaveLength(1);
    const [pid, aid] = id.split(':');
    s().assignActivity(pid, aid, ENG);
    expect(findWorkItem(s(), id)!.ownerIds).toEqual([ENG]);
    expect(lists().unassigned.map((w) => w.storeId)).toEqual(before);
    s().assignActivity(pid, aid, 'p-sashi');
    expect(findWorkItem(s(), id)!.ownerIds).toEqual(['p-sashi']);
  });

  it('task reassignment through updateTask; refused for an engineer', () => {
    const t = s().tasks.find((x) => x.teamId === 'rac' && x.status !== 'DONE')!;
    s().updateTask(t.id, { ownerIds: ['p-sashi'] });
    expect(findWorkItem(s(), t.id)!.ownerIds).toEqual(['p-sashi']);
    as(ENG);
    s().updateTask(t.id, { ownerIds: [ENG] });
    expect(findWorkItem(s(), t.id)!.ownerIds).toEqual(['p-sashi']);
  });
});

describe('team task filters', () => {
  it('project / stage / assignee / status / priority / unassigned', () => {
    const t = s().demoToday;
    const its = items();
    const w = its.find((x) => x.status !== 'DONE' && x.projectId && x.stage && x.ownerIds.length)!;
    const byProject = filterTeamTasks(its, { ...ALL, project: w.projectId! }, t);
    expect(byProject.length).toBeGreaterThan(0);
    expect(byProject.every((x) => x.projectId === w.projectId)).toBe(true);
    expect(filterTeamTasks(its, { ...ALL, project: 'none' }, t).every((x) => !x.projectId)).toBe(true);
    expect(filterTeamTasks(its, { ...ALL, stage: w.stage! }, t).every((x) => x.stage === w.stage)).toBe(true);
    expect(filterTeamTasks(its, { ...ALL, assignee: w.ownerIds[0] }, t).every((x) => x.ownerIds.includes(w.ownerIds[0]))).toBe(true);
    expect(filterTeamTasks(its, { ...ALL, status: 'IN_PROGRESS' }, t).every((x) => x.status === 'IN_PROGRESS')).toBe(true);
    expect(filterTeamTasks(its, { ...ALL, status: 'BLOCKED' }, t).every(isItemBlocked)).toBe(true);
    expect(filterTeamTasks(its, { ...ALL, priority: 'URGENT' }, t)).toHaveLength(0);
    expect(s().setPriority(w.storeId, 'URGENT')).toBe(true);
    expect(filterTeamTasks(items(), { ...ALL, priority: 'URGENT' }, t).map((x) => x.storeId)).toEqual([w.storeId]);
    expect(filterTeamTasks(its, { ...ALL, unassigned: true }, t).every(isItemUnassigned)).toBe(true);
    // Urgent first in every list.
    expect(filterTeamTasks(items(), ALL, t)[0].storeId).toBe(w.storeId);
  });
});

describe('workload', () => {
  it('drill-down to a member shows exactly their open count; members with no work say so', () => {
    const rows = workloadRows(s().people, 'rac', workItems(s()), items(), s().demoToday);
    const busy = rows.find((r) => r.open > 0)!;
    expect(filterTeamTasks(items(), { ...ALL, assignee: busy.person.id }, s().demoToday)).toHaveLength(busy.open);
    expect(rows.some((r) => !r.hasWork)).toBe(true);
    expect(rows.every((r) => r.person.teamId === 'rac')).toBe(true);
  });
});

describe('approvals routed to the team lead', () => {
  it('a commitment change inside the milestone is visible and approvable by the TL', () => {
    const t = s().tasks.find((x) => x.teamId === 'rac' && x.ownerIds.includes(ENG) && x.status !== 'DONE')!;
    as(ENG);
    const id = s().raiseAsk({ kind: 'DATE_EXTENSION', title: 'More time', ask: 'Fixture rework', taskId: t.id, proposedDate: t.committedDate });
    expect(id).toBeTruthy();
    as(TL);
    const ap = lists().approvals;
    const ex = ap.find((e) => e.entityId === id);
    expect(ex).toBeTruthy(); // inside the milestone: routed to the TL, not the head
    if (!ex) return;
    const q = needsAttention(s(), 'rac', lists(), selectExceptions(s()), [TL]);
    expect(q.some((a) => a.kind === 'approval' && a.exception.id === ex.id)).toBe(true);
    expect(s().decideException(ex, 'DECIDE', '')).toBe(true);
    expect(s().decisions.find((d) => d.id === id)!.status).toBe('DECIDED');
    expect(lists().approvals.find((e) => e.entityId === id)).toBeUndefined();
  });

  it('a recovery plan from the head shows on the team as a recovery action', () => {
    as(ENG); s().moveForecast('task', 'tsk-011', '2026-11-20', 'SUPPLIER');
    as(HEAD);
    const ex = selectExceptions(s()).find((e) => e.ruleId === 'R2' && e.entityId === 'tsk-011' && e.routedToId === HEAD)!;
    expect(s().decideException(ex, 'RECOVERY_PLAN', 'Plan by Friday')).toBe(true);
    as(TL);
    const rec = recoveryActions(s().tasks, 'rac').filter((t) => t.followUpOf === 'tsk-011'); // the demo layer has one already
    expect(rec.length).toBe(1);
    expect(rec[0].ownerIds).toEqual([TL]);
    expect(needsAttention(s(), 'rac', lists(), selectExceptions(s()), [TL]).some((a) => a.kind === 'recovery' && a.task.id === rec[0].id)).toBe(true);
  });
});

describe('supporting R&D lead (Electronics)', () => {
  const raise = () => {
    as(TL);
    const rid = s().raiseRequest({ toId: 'electronics', toKind: 'TEAM', title: 'Controller firmware for DV build', teamId: 'rac', neededBy: '2026-10-20', ownerId: ENG, projectId: 'prj-rac-01' });
    expect(rid).toBeTruthy();
    return rid;
  };
  const req = (id: string) => s().requests.find((r) => r.id === id)!;

  it('incoming visibility and the negotiation filters', () => {
    const rid = raise();
    as(DHIRAJ);
    const t = s().demoToday;
    expect(incomingRequests(s().requests, 'electronics').some((r) => r.id === rid)).toBe(true);
    expect(matchesIncoming(req(rid), 'new', t)).toBe(true);
    expect(needsAttention(s(), 'electronics', lists('electronics'), selectExceptions(s()), leadIdsOf(team('electronics'), me())).some((a) => a.kind === 'incoming' && a.request.id === rid)).toBe(true);
    expect(s().acknowledgeRequest(rid)).toBe(true);
    expect(matchesIncoming(req(rid), 'commitment', t)).toBe(true);
    expect(s().commitRequest(rid, '2026-10-22')).toBe(true);
    expect(matchesIncoming(req(rid), 'proposed', t)).toBe(true);
    // Requester sees it as a date to accept, and counters.
    as(TL);
    expect(needsAttention(s(), 'rac', lists(), selectExceptions(s()), [TL]).some((a) => a.kind === 'accept' && a.request.id === rid)).toBe(true);
    expect(s().counterRequest(rid, '2026-10-20', 'DV build starts 21 Oct')).toBe(true);
    expect(isCountered(req(rid))).toBe(true);
    expect(matchesIncoming(req(rid), 'countered', t)).toBe(true);
    as(DHIRAJ);
    expect(s().commitRequest(rid, '2026-10-21')).toBe(true);
    as(TL);
    expect(s().acceptRequest(rid)).toBe(true);
    expect(matchesIncoming(req(rid), 'accepted', t)).toBe(true);
    expect(dependencies(s().requests, 'rac', 'waiting', t).some((r) => r.id === rid)).toBe(true);
    // Revising an accepted commitment needs a reason.
    as(DHIRAJ);
    expect(s().commitRequest(rid, '2026-10-23')).toBe(false);
    expect(s().commitRequest(rid, '2026-10-23', 'FIRMWARE', 'SDK late', 'electronics')).toBe(true);
    expect(req(rid).committedDate).toBe('2026-10-23');
  });

  it('allocateSupportWork puts the task in the supporting team workload; delivery then receipt', () => {
    const rid = raise();
    as(ELEC_LEAD);
    s().acknowledgeRequest(rid);
    const tid = s().allocateSupportWork(rid, ELEC_ENG);
    expect(tid).toBeTruthy();
    const its = items('electronics');
    expect(its.some((w) => w.storeId === tid && w.supportsRequestId === rid)).toBe(true);
    const before = workloadRows(s().people, 'electronics', workItems(s()), its, s().demoToday).find((r) => r.person.id === ELEC_ENG)!;
    expect(before.open).toBe(filterTeamTasks(its, { ...ALL, assignee: ELEC_ENG }, s().demoToday).length);
    expect(filterTeamTasks(its, { ...ALL, assignee: ELEC_ENG }, s().demoToday).some((w) => w.storeId === tid)).toBe(true);
    // Not the requesting project's scope.
    expect(findWorkItem(s(), tid)!.projectId).toBeNull();
    // Completing support work does not deliver the request.
    s().completeTask(tid);
    expect(requestPhase(req(rid))).toBe('AWAITING_COMMITMENT');
    expect(s().deliverRequest(rid)).toBe(true);
    expect(matchesIncoming(req(rid), 'receipt', s().demoToday)).toBe(true);
    as(TL);
    expect(dependencies(s().requests, 'rac', 'receipt', s().demoToday).some((r) => r.id === rid)).toBe(true);
    expect(needsAttention(s(), 'rac', lists(), selectExceptions(s()), [TL]).some((a) => a.kind === 'receipt' && a.request.id === rid)).toBe(true);
    expect(s().confirmDelivery(rid, true)).toBe(true);
    expect(matchesIncoming(req(rid), 'closed', s().demoToday)).toBe(true);
  });

  it('receiving team leads allocate (incl. coordinator Dhiraj); an engineer of that team cannot', () => {
    const rid = raise();
    as(ELEC_ENG);
    expect(s().allocateSupportWork(rid, ELEC_ENG)).toBeFalsy(); // engineers cannot allocate; the guard returns false
    as(DHIRAJ); // TEAM_LEADER in Electronics (one of several coordinators): counts as a lead of that team
    expect(s().allocateSupportWork(rid, ELEC_ENG)).toBeTruthy();
  });
});
