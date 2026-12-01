// @vitest-environment jsdom
// Phase 02 end-to-end scenario (store level, shared state, demo clock only): the 18 steps in docs/PHASE_02_REPORT.md.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { evaluate } from '../src/domain/rules';
import { findWorkItem, itemsByOwner, itemsByTeam, projectProgress, workItems } from '../src/domain/workitems';
import { requestPhase } from '../src/domain/requests';
import { selectFollowUps } from '../src/store/selectors';

const s = () => useStore.getState();
const as = (id: string) => s().setPersona(id);
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', ELEC = 'p-dhiraj-gupta';
const PID = 'prj-rac-01';

beforeEach(() => s().resetDemo());

describe('cross-role scenario: assignment → blocker → negotiation → slip → head → recovery → delivery → completion', () => {
  it('runs end to end on shared state', () => {
    const p0 = s().projects.find((p) => p.id === PID)!;
    const act = p0.plan!.find((a) => a.stage === p0.stage && a.status !== 'DONE' && !a.requestId && a.kind !== 'approval' && a.kind !== 'documentation')!;
    expect(act).toBeTruthy();
    const id = `${PID}:${act.activityId}`;
    const progress0 = projectProgress(workItems(s()), p0);

    // 1. Team lead assigns the template activity to the engineer.
    as(TL);
    s().assignActivity(PID, act.activityId, ENG);
    // 2. It is in the engineer's work and in the team's work, once.
    expect(itemsByOwner(workItems(s()), ENG).filter((w) => w.storeId === id)).toHaveLength(1);
    expect(itemsByTeam(workItems(s()), 'rac').filter((w) => w.storeId === id)).toHaveLength(1);

    // 3. Engineer starts work and raises an Electronics dependency on that activity.
    as(ENG);
    s().updateTask(id, { status: 'IN_PROGRESS' });
    expect(findWorkItem(s(), id)!.status).toBe('IN_PROGRESS');
    const rid = s().raiseRequest({ toId: 'electronics', toKind: 'TEAM', title: 'Controller firmware for DV build', teamId: 'rac', neededBy: '2026-10-20', projectId: PID, activityId: act.activityId });
    expect(rid).toBeTruthy();
    expect(findWorkItem(s(), id)!.requestIds).toContain(rid);

    // 4. Electronics lead sees it incoming.  5. Proposes a date.
    as(ELEC);
    expect(s().requests.find((r) => r.id === rid)!.toId).toBe('electronics');
    expect(s().acknowledgeRequest(rid)).toBe(true);
    expect(s().commitRequest(rid, '2026-10-22')).toBe(true);
    // 6. Requesting lead counters.
    as(TL);
    expect(s().counterRequest(rid, '2026-10-20', 'DV build starts 21 Oct')).toBe(true);
    // 7. Electronics proposes a revised date (no reason needed before acceptance).
    as(ELEC);
    expect(s().commitRequest(rid, '2026-10-21')).toBe(true);
    // 8. Requesting lead accepts.
    as(TL);
    expect(s().acceptRequest(rid)).toBe(true);
    expect(requestPhase(s().requests.find((r) => r.id === rid)!)).toBe('ACCEPTED');

    // 9. The accepted commitment slips past the DV milestone; a reason is mandatory.
    as(ELEC);
    expect(s().commitRequest(rid, '2026-11-06')).toBe(false); // no reason → refused
    expect(s().commitRequest(rid, '2026-11-06', 'FIRMWARE', 'Supplier SDK late', 'electronics')).toBe(true);
    // 10. Linked activity forecast and the delay ledger update.
    const item = findWorkItem(s(), id)!;
    expect(item.forecast > p0.nextMilestoneDate!).toBe(true);
    expect(item.baseline).toBe(act.baselineEnd); // baseline untouched
    expect(s().dateChanges.some((c) => c.entity === 'request' && c.entityId === rid && c.field === 'committed' && c.attributedTo === 'electronics')).toBe(true);
    expect(s().dateChanges.some((c) => c.entity === 'activity' && c.entityId === id && c.field === 'forecast')).toBe(true);

    // 11. Milestone breach → an exception for the head.
    const headEx = evaluate(s(), s().demoToday).find((e) => e.routedToId === HEAD && e.entityId === id && e.ruleId === 'R2');
    expect(headEx).toBeTruthy();

    // 12. Head requests a recovery plan.
    as(HEAD);
    expect(s().decideException(headEx!, 'RECOVERY_PLAN', 'Recovery plan by Friday')).toBe(true);
    // A recorded decision cannot be repeated accidentally.
    expect(s().decideException(headEx!, 'RECOVERY_PLAN', 'again')).toBe(false);
    // 13. The team lead has the recovery action; the issue stays visible (monitoring) while the cause remains.
    const follow = s().tasks.find((t) => t.followUpOf === id);
    expect(follow?.ownerIds).toContain(TL);
    expect(selectFollowUps(s()).some((e) => e.id === headEx!.id)).toBe(true);

    // 14. Electronics delivers. 15. Requesting team confirms receipt.
    as(ELEC);
    expect(s().deliverRequest(rid, 'Firmware v1.2 released')).toBe(true);
    expect(requestPhase(s().requests.find((r) => r.id === rid)!)).toBe('AWAITING_RECEIPT');
    as(TL);
    expect(s().confirmDelivery(rid, true)).toBe(true);
    expect(requestPhase(s().requests.find((r) => r.id === rid)!)).toBe('CLOSED');
    expect(findWorkItem(s(), id)!.status).not.toBe('BLOCKED');

    // 16. Engineer resumes and completes the activity.
    as(ENG);
    s().completeTask(id);
    expect(findWorkItem(s(), id)!.status).toBe('DONE');

    // 17. Project progress moves on (same shared state for every screen).
    const progress1 = projectProgress(workItems(s()), s().projects.find((p) => p.id === PID)!);
    expect(progress1.done).toBe(progress0.done + 1);

    // 18. The issue leaves the active queue but stays in history.
    expect(evaluate(s(), s().demoToday).some((e) => e.id === headEx!.id)).toBe(false);
    expect(selectFollowUps(s()).some((e) => e.id === headEx!.id)).toBe(false);
    expect(s().clearedExceptions[headEx!.id]).toBeTruthy();
    expect(s().actionLog.some((l) => l.entityId === headEx!.id)).toBe(true);
  });
});
