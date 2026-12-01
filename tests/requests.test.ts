// @vitest-environment jsdom
// Workstream 2C: the cross-department request lifecycle, run through the store across personas.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { blockerHeatmap, isRequestLive } from '../src/store/selectors';
import { isRequestBlocking, isRequestOpen, requestPhase } from '../src/domain/requests';

const s = () => useStore.getState();
const req = (id: string) => s().requests.find((r) => r.id === id)!;
const act = (aid: string) => s().projects.find((p) => p.id === 'prj-rac-01')!.plan!.find((a) => a.activityId === aid)!;
const task = (id: string) => s().tasks.find((t) => t.id === id)!;
const as = (id: string) => s().setPersona(id);
const ENGINEER = 'p-jatin-sharma';
const REQ_LEAD = 'p-satbir-singh'; // RAC lead (requesting team)
const ELEC = 'p-dhiraj-gupta'; // Electronics team lead (receiving)
const ELEC_LEADER = 'p-neeraj-kumar-electronics'; // the team record's leader: gets the receiver mail
const snapshot = () => JSON.stringify({ r: s().requests, t: s().tasks, p: s().projects, d: s().dateChanges, e: s().emails.length, n: s().notifications.length, a: s().actionLog.length });

const raiseToElectronics = (link: { activityId?: string } = {}) => {
  as(ENGINEER);
  return s().raiseRequest({ toId: 'electronics', toKind: 'TEAM', title: 'EMI fix build', teamId: 'rac', neededBy: '2026-10-15', projectId: 'prj-rac-01', description: 'Build with the <b>EMI</b> fix', ...link });
};

beforeEach(() => s().resetDemo());

describe('request lifecycle (2C)', () => {
  it('raise → acknowledge → propose → counter → re-propose (no reason) → accept → revise (reason) → deliver → confirm', () => {
    const rid = raiseToElectronics({ activityId: 'A3_7_4' });
    expect(req(rid)).toMatchObject({ status: 'OPEN', fromTeamId: 'rac', toId: 'electronics', raisedById: ENGINEER, description: 'Build with the <b>EMI</b> fix' });
    expect(act('A3_7_4')).toMatchObject({ status: 'BLOCKED', requestId: rid });
    const mail = s().emails.at(-1)!;
    expect(mail.toIds).toEqual([ELEC_LEADER]);
    expect(mail.html).toContain('&lt;b&gt;EMI&lt;/b&gt;'); // escaped

    as(ELEC);
    expect(s().acknowledgeRequest(rid)).toBe(true);
    expect(requestPhase(req(rid))).toBe('AWAITING_COMMITMENT');
    expect(s().notifications.at(-1)).toMatchObject({ toId: ENGINEER, relatedId: rid });

    const dcBefore = s().dateChanges.length;
    expect(s().commitRequest(rid, '2026-10-20')).toBe(true);
    expect(requestPhase(req(rid))).toBe('AWAITING_ACCEPTANCE');
    expect(act('A3_7_4').forecastEnd).toBe('2026-10-15'); // a proposal is not propagated

    as(REQ_LEAD);
    expect(s().counterRequest(rid, '2026-10-16', 'Needed for DV closure')).toBe(true);
    expect(req(rid)).toMatchObject({ status: 'ACKNOWLEDGED', requestedDate: '2026-10-16', committedDate: '2026-10-20' });
    expect(s().notifications.at(-1)).toMatchObject({ toId: ELEC_LEADER, relatedId: rid });

    as(ELEC);
    expect(s().commitRequest(rid, '2026-10-19')).toBe(true); // the old bug: this silently returned false
    expect(req(rid)).toMatchObject({ status: 'COMMITTED', committedDate: '2026-10-19' });
    expect(req(rid).history.at(-1)).toMatchObject({ type: 'COMMITTED', from: '2026-10-20', to: '2026-10-19', byId: ELEC });
    expect(s().dateChanges.length).toBe(dcBefore); // proposals are not slips

    as(REQ_LEAD);
    expect(s().acceptRequest(rid)).toBe(true);
    expect(req(rid).status).toBe('ACCEPTED');
    expect(act('A3_7_4').forecastEnd).toBe('2026-10-20'); // accepted date propagates (next working day)
    // Accepted but undelivered is still open and blocking in every metric.
    expect(isRequestOpen(req(rid)) && isRequestBlocking(req(rid)) && isRequestLive(req(rid))).toBe(true);
    expect(blockerHeatmap(s().requests, s().demoToday).find((h) => h.toId === 'electronics')!.total).toBeGreaterThan(0);

    as(ELEC);
    const before = snapshot();
    expect(s().commitRequest(rid, '2026-10-22')).toBe(false); // changing an accepted commitment needs a reason
    expect(snapshot()).toBe(before);
    expect(s().commitRequest(rid, '2026-10-22', 'WAITING_DEPT', 'Component shortage', 'electronics')).toBe(true);
    expect(req(rid)).toMatchObject({ status: 'ACCEPTED', committedDate: '2026-10-22' });
    expect(s().dateChanges.find((c) => c.entity === 'request' && c.entityId === rid)).toMatchObject({ field: 'committed', from: '2026-10-19', to: '2026-10-22', reasonCode: 'WAITING_DEPT', attributedTo: 'electronics', byId: ELEC });
    expect(req(rid).history.at(-1)).toMatchObject({ type: 'COMMITTED', from: '2026-10-19', to: '2026-10-22', reasonCode: 'WAITING_DEPT', attributedTo: 'electronics', detail: 'Component shortage' });
    expect(act('A3_7_4').forecastEnd).toBe('2026-10-23');

    expect(s().deliverRequest(rid)).toBe(true);
    expect(requestPhase(req(rid))).toBe('AWAITING_RECEIPT');
    expect(req(rid).receivedAt).toBeUndefined();
    expect(isRequestBlocking(req(rid))).toBe(false);
    expect(isRequestOpen(req(rid))).toBe(true);
    expect(act('A3_7_4').status).toBe('BLOCKED'); // awaiting verification, not released yet
    expect(s().confirmDelivery(rid, true)).toBe(false); // receiver cannot confirm its own delivery

    as(REQ_LEAD);
    expect(s().confirmDelivery(rid, true)).toBe(true);
    expect(requestPhase(req(rid))).toBe('CLOSED');
    expect(act('A3_7_4').status).toBe('IN_PROGRESS');
  });

  it('delivery rejection keeps the dependency, records the reason and notifies the receiving lead', () => {
    const rid = raiseToElectronics();
    const tid = req(rid).taskId!;
    expect(task(tid)).toMatchObject({ ownerIds: [ENGINEER], status: 'BLOCKED', waitingOn: { id: 'electronics', requestId: rid } });
    as(ELEC); s().acknowledgeRequest(rid); s().commitRequest(rid, '2026-10-16');
    as(ENGINEER); s().acceptRequest(rid);
    as(ELEC); s().deliverRequest(rid);
    expect(task(tid).waitingOn).toMatchObject({ requestId: rid, note: 'Delivered, awaiting receipt' });

    as(ENGINEER);
    expect(s().confirmDelivery(rid, false, '  ')).toBe(false); // reason required
    expect(s().confirmDelivery(rid, false, 'Build missing the EMI fix')).toBe(true);
    expect(req(rid)).toMatchObject({ status: 'ACCEPTED', deliveredAt: undefined, receivedAt: undefined });
    expect(req(rid).history.at(-1)).toMatchObject({ type: 'DELIVERY_REJECTED', detail: 'Build missing the EMI fix', byId: ENGINEER });
    expect(task(tid)).toMatchObject({ status: 'BLOCKED', waitingOn: { kind: 'TEAM', id: 'electronics', requestId: rid } });
    expect(s().notifications.at(-1)).toMatchObject({ toId: ELEC_LEADER, relatedId: rid });

    as(ELEC); s().deliverRequest(rid);
    as(ENGINEER); expect(s().confirmDelivery(rid, true)).toBe(true);
    expect(task(tid)).toMatchObject({ status: 'IN_PROGRESS', waitingOn: null });
  });

  it('R&D records an offline department (DQA) as itself: entered by the engineer for DQA, accepted and closed in one step', () => {
    as(ENGINEER);
    const rid = s().raiseRequest({ toId: 'dqa', toKind: 'DEPT', title: 'Software validation', teamId: 'rac', neededBy: '2026-10-16', projectId: 'prj-rac-01', activityId: 'A3_8' });
    expect(s().acknowledgeRequest(rid)).toBe(true);
    expect(req(rid).history.at(-1)).toMatchObject({ type: 'ACKNOWLEDGED', byId: ENGINEER, onBehalfOf: 'dqa' });
    expect(s().commitRequest(rid, '2026-10-20')).toBe(true);
    expect(req(rid).status).toBe('ACCEPTED');
    expect(req(rid).history.at(-1)).toMatchObject({ type: 'COMMITTED', to: '2026-10-20', byId: ENGINEER, onBehalfOf: 'dqa' });
    expect(s().deliverRequest(rid)).toBe(true);
    expect(requestPhase(req(rid))).toBe('CLOSED');
    expect(act('A3_8').status).not.toBe('BLOCKED');
  });

  it('cancellation: requester only, reason required, link cleared and logged', () => {
    const rid = raiseToElectronics({ activityId: 'A4_1' });
    as(ELEC);
    expect(s().cancelRequest(rid, 'not needed')).toBe(false); // receiving side cannot withdraw it
    as(REQ_LEAD);
    expect(s().cancelRequest(rid, '')).toBe(false);
    expect(s().cancelRequest(rid, 'Resolved inside the team')).toBe(true);
    expect(requestPhase(req(rid))).toBe('CANCELLED');
    expect(req(rid).history.at(-1)).toMatchObject({ type: 'CANCELLED', byId: REQ_LEAD, detail: 'Resolved inside the team' });
    expect(act('A4_1').requestId).toBeUndefined();
    expect(s().actionLog.at(-1)).toMatchObject({ action: 'REQUEST_CANCEL', entityId: rid });
    expect(s().notifications.at(-1)).toMatchObject({ toId: ELEC_LEADER, relatedId: rid });
    expect(isRequestOpen(req(rid))).toBe(false);
  });

  it('refused actions (wrong persona or wrong phase) change nothing and send nothing', () => {
    const rid = raiseToElectronics({ activityId: 'A3_7_4' });
    const before = snapshot();
    as(ENGINEER);
    expect(s().acknowledgeRequest(rid)).toBe(false); // requester is not the receiver (Electronics logs in)
    expect(s().deliverRequest(rid)).toBe(false);
    as(ELEC);
    expect(s().acceptRequest(rid)).toBe(false); // receiver cannot accept its own date
    expect(s().counterRequest(rid, '2026-10-20', 'x')).toBe(false);
    as('p-management-lead');
    expect(s().commitRequest(rid, '2026-10-20')).toBe(false);
    expect(s().cancelRequest(rid, 'x')).toBe(false);
    as(REQ_LEAD);
    expect(s().acceptRequest(rid)).toBe(false); // nothing proposed yet
    expect(s().confirmDelivery(rid, true)).toBe(false); // not delivered
    expect(s().commentRequest(rid, '   ')).toBe(false);
    s().setPersona(ENGINEER);
    expect(snapshot()).toBe(before);
  });
});
