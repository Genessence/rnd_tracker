// @vitest-environment jsdom
// Phase 03 / 3H: priority, prev→new history, activity commitment change, persona recovery, supporting work link.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { findWorkItem, hasPriority, projectScope, sortByPriorityThenDate, supportWorkForRequest, workItems } from '../src/domain/workitems';
import { isRequestBlocking, requestPhase } from '../src/domain/requests';
import { dateChangeApprover, headId, leaderOf } from '../src/domain/rules';
import { itemHistory } from '../src/features/workitem/history';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', PID = 'prj-rac-01';
const name = (id: string) => id;
const hist = (id: string) => itemHistory(findWorkItem(s(), id)!, s(), name);
const hero = () => s().projects.find((p) => p.id === PID)!;
/** An open current-stage activity of the hero project with no linked request. */
const openActivity = () => {
  const a = hero().plan!.find((x) => x.stage === hero().stage && x.status !== 'DONE' && !x.requestId)!;
  return { a, id: `${PID}:${a.activityId}` };
};

beforeEach(() => s().resetDemo());

describe('priority', () => {
  it('defaults to Normal; team lead sets it with prev → new in history; engineer is refused and nothing changes', () => {
    const t = s().tasks.find((x) => x.teamId === 'rac' && x.status !== 'DONE')!;
    expect(findWorkItem(s(), t.id)!.priority).toBe('NORMAL');
    s().setPersona(ENG);
    expect(s().setPriority(t.id, 'URGENT')).toBe(false);
    expect(findWorkItem(s(), t.id)!.priority).toBe('NORMAL');
    s().setPersona(TL);
    expect(s().setPriority(t.id, 'HIGH', 'Customer demo')).toBe(true);
    expect(findWorkItem(s(), t.id)!.priority).toBe('HIGH');
    expect(hist(t.id)[0]).toMatchObject({ text: 'Priority: Normal → High', detail: 'Customer demo', byId: TL });
    const { id } = openActivity();
    expect(s().setPriority(id, 'URGENT')).toBe(true);
    expect(findWorkItem(s(), id)!.priority).toBe('URGENT');
  });

  it('filter and stable sort: Urgent, High, then by forecast', () => {
    s().setPersona(HEAD);
    const items = workItems(s()).filter((w) => w.status !== 'DONE').slice(0, 6);
    s().setPriority(items[5].storeId, 'URGENT');
    s().setPriority(items[4].storeId, 'HIGH');
    const fresh = workItems(s()).filter((w) => items.some((i) => i.storeId === w.storeId));
    const sorted = sortByPriorityThenDate(fresh);
    expect(sorted.slice(0, 2).map((w) => w.storeId)).toEqual([items[5].storeId, items[4].storeId]);
    const rest = sorted.slice(2).map((w) => w.forecast);
    expect(rest).toEqual([...rest].sort());
    expect(fresh.filter((w) => hasPriority(w, 'URGENT', 'HIGH'))).toHaveLength(2);
  });
});

describe('transition history', () => {
  it('status and reassignment show previous → new', () => {
    s().setPersona(HEAD);
    const t = s().tasks.find((x) => x.status === 'OPEN' && x.ownerIds.length === 1 && x.teamId === 'rac')!;
    s().updateTask(t.id, { status: 'IN_PROGRESS' });
    expect(hist(t.id)[0]).toMatchObject({ text: 'Status: To do → In progress', byId: HEAD });
    s().updateTask(t.id, { ownerIds: [TL] });
    expect(hist(t.id)[0]).toMatchObject({ text: 'Reassigned', detail: `${t.ownerIds[0]} → ${TL}` });
  });
});

describe('activity commitment change', () => {
  it('engineer asks → routed to the team lead → approval moves committed (and forecast), baseline untouched', () => {
    const { a, id } = openActivity();
    const proposed = a.committedEnd === '2026-10-20' ? '2026-10-21' : '2026-10-20'; // inside the 30 Oct milestone
    expect(dateChangeApprover(s(), findWorkItem(s(), id)!, proposed)).toBe(TL);
    s().setPersona(ENG);
    const ask = s().raiseAsk({ kind: 'DATE_EXTENSION', title: a.name, ask: 'Lab slot moved', itemId: id, proposedDate: proposed });
    expect(s().decisions.find((d) => d.id === ask)).toMatchObject({ itemId: id, taskId: undefined, approverId: TL, status: 'PENDING' });
    expect(findWorkItem(s(), id)!.committed).toBe(a.committedEnd); // nothing moves before approval
    expect(hist(id)[0]).toMatchObject({ text: 'Commitment change asked' });

    s().setPersona(TL);
    const ex = selectExceptions(s()).find((e) => e.entityId === ask)!;
    expect(ex.routedToId).toBe(TL);
    expect(s().decideException(ex, 'DECIDE', 'ok')).toBe(true);
    const after = hero().plan!.find((x) => x.activityId === a.activityId)!;
    expect(after).toMatchObject({ committedEnd: proposed, forecastEnd: proposed, baselineEnd: a.baselineEnd, baselineStart: a.baselineStart });
    const dcs = s().dateChanges.filter((c) => c.entityId === id);
    expect(dcs.find((c) => c.field === 'committed')).toMatchObject({ entity: 'activity', from: a.committedEnd, to: proposed, reasonCode: 'TL_APPROVED_EXTENSION', byId: TL });
  });

  it('past the milestone it goes to the head; the team lead cannot approve it', () => {
    const { a, id } = openActivity();
    const late = '2026-12-15';
    expect(dateChangeApprover(s(), findWorkItem(s(), id)!, late)).toBe(HEAD);
    s().setPersona(TL);
    const ask = s().raiseAsk({ kind: 'DATE_EXTENSION', title: a.name, ask: 'Tooling', itemId: id, proposedDate: late });
    expect(s().decisions.find((d) => d.id === ask)!.approverId).toBeUndefined(); // head
    expect(findWorkItem(s(), id)!.committed).toBe(a.committedEnd);
    const ex = selectExceptions(s()).find((e) => e.entityId === ask)!;
    expect(s().decideException(ex, 'DECIDE', '')).toBe(false); // routed to the head
    s().setPersona(HEAD);
    expect(s().decideException(ex, 'DECIDE', '')).toBe(true);
    expect(hero().plan!.find((x) => x.activityId === a.activityId)).toMatchObject({ committedEnd: late, baselineEnd: a.baselineEnd });
    expect(s().dateChanges.some((c) => c.entityId === id && c.field === 'committed' && c.reasonCode === 'HEAD_APPROVED_EXTENSION')).toBe(true);
  });

  it('the approver raising it applies at once (task and activity)', () => {
    const { a, id } = openActivity();
    s().setPersona(TL);
    s().raiseAsk({ kind: 'DATE_EXTENSION', title: a.name, ask: 'x', itemId: id, proposedDate: '2026-10-21' });
    expect(hero().plan!.find((x) => x.activityId === a.activityId)).toMatchObject({ committedEnd: '2026-10-21', baselineEnd: a.baselineEnd });
    s().raiseAsk({ kind: 'DATE_EXTENSION', title: 'Grill lock', ask: 'x', taskId: 'tsk-004', proposedDate: '2026-10-20' });
    expect(s().tasks.find((t) => t.id === 'tsk-004')).toMatchObject({ committedDate: '2026-10-20' });
  });
});

describe('unknown persona recovery', () => {
  it('a stale saved persona falls back to the head without touching business data', async () => {
    s().setPersona(TL);
    s().setPriority(s().tasks.find((t) => t.teamId === 'rac' && t.status !== 'DONE')!.id, 'HIGH');
    const { currentPersonId: _p, ...data } = Object.fromEntries(Object.entries(s()).filter(([, v]) => typeof v !== 'function')) as Record<string, unknown>;
    void _p;
    localStorage.setItem('rd-control-tower', JSON.stringify({ state: { ...data, currentPersonId: 'p-ghost' }, version: 2 }));
    const tasks = JSON.stringify(s().tasks);
    await useStore.persist.rehydrate();
    expect(s().currentPersonId).toBe(headId(s()));
    expect(JSON.stringify(s().tasks)).toBe(tasks);
  });
});

describe('supporting work', () => {
  it('receiving lead allocates an internal task; it is not requesting-project scope; completing it does not deliver', () => {
    const r = s().requests.find((x) => isRequestBlocking(x) && x.toKind === 'TEAM' && leaderOf(s(), x.toId) && s().people.some((p) => p.teamId === x.toId && p.role === 'ENGINEER'))!;
    const lead = leaderOf(s(), r.toId);
    const eng = s().people.find((p) => p.teamId === r.toId && p.role === 'ENGINEER')!.id;
    const scopeBefore = r.projectId ? projectScope(workItems(s()), s().projects.find((p) => p.id === r.projectId)!).length : 0;

    s().setPersona(r.raisedById === lead ? HEAD : r.raisedById);
    if (s().currentPersonId !== HEAD) expect(s().allocateSupportWork(r.id, eng)).toBe(false); // requester is refused
    expect(supportWorkForRequest(s(), r.id)).toHaveLength(0);

    s().setPersona(lead);
    expect(s().allocateSupportWork(r.id, ENG === eng ? TL : 'p-ghost')).toBe(''); // outside the receiving team
    const id = s().allocateSupportWork(r.id, eng, undefined, '2026-10-30');
    expect(id).toBeTruthy();
    expect(s().tasks.find((t) => t.id === id)).toMatchObject({ teamId: r.toId, ownerIds: [eng], projectId: null, supportsRequestId: r.id, forecastDate: '2026-10-30' });
    expect(supportWorkForRequest(s(), r.id).map((w) => w.storeId)).toEqual([id]);
    expect(s().notifications.some((n) => n.toId === eng && n.relatedId === id)).toBe(true);
    if (r.projectId) expect(projectScope(workItems(s()), s().projects.find((p) => p.id === r.projectId)!).length).toBe(scopeBefore);

    const phase = requestPhase(r);
    s().setPersona(eng);
    s().completeTask(id);
    expect(findWorkItem(s(), id)!.status).toBe('DONE');
    expect(requestPhase(s().requests.find((x) => x.id === r.id)!)).toBe(phase); // not delivered
    expect(s().notifications.some((n) => n.toId === lead && n.text.startsWith('Ready for delivery review'))).toBe(true);
  });
});
