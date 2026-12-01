// @vitest-environment jsdom
// Phase 02 / 2E: escalation routing, decision outcomes with consequences, follow-up, bulk, hold/resume, gate outcomes.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions, selectFollowUps } from '../src/store/selectors';
import { evaluate, exceptionPriority, groupInbox } from '../src/domain/rules';
import { suggestResumeStage } from '../src/domain/gate';
import type { Exception } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma';
const proj = (id: string) => s().projects.find((p) => p.id === id)!;
const find = (fn: (e: Exception) => boolean) => selectExceptions(s()).find(fn)!;

/** tsk-011 forecast past the 30 Oct milestone of prj-rac-01. */
const breach = (date = '2026-11-20') => { s().setPersona(ENG); s().moveForecast('task', 'tsk-011', date, 'SUPPLIER'); s().setPersona(HEAD); };
const r2Head = () => find((e) => e.ruleId === 'R2' && e.entityId === 'tsk-011' && e.routedToId === HEAD);

beforeEach(() => s().resetDemo());

describe('escalation routing', () => {
  it('routine overdue stays with the team lead; a milestone breach (R2) reaches the head', () => {
    const all = evaluate(s(), s().demoToday);
    expect(all.filter((e) => e.ruleId === 'R7').length).toBeGreaterThan(0);
    expect(all.filter((e) => e.ruleId === 'R7' && e.routedToId === HEAD)).toHaveLength(0);
    expect(all.filter((e) => e.ruleId === 'R4' && e.routedToId === HEAD).every((e) => e.id.endsWith(':head'))).toBe(true);
    breach();
    const r2 = evaluate(s(), s().demoToday).filter((e) => e.ruleId === 'R2' && e.entityId === 'tsk-011');
    expect(r2.map((e) => e.routedToId).sort()).toEqual([HEAD, TL].sort()); // owner of prj-rac-01 is the TL
  });

  it('priority is deterministic and explained; one card per item and per blocking request', () => {
    breach();
    const head = selectExceptions(s()).filter((e) => e.routedToId === HEAD);
    const p = exceptionPriority(r2Head(), s());
    expect(p.reasons[0]).toMatch(/past milestone/);
    const g1 = groupInbox(head, s());
    expect(groupInbox(head, s())).toEqual(g1);
    expect(g1.map((g) => g.score)).toEqual([...g1.map((g) => g.score)].sort((a, b) => b - a));
    // R1 + R2 head copies on tsk-011 collapse into one card
    const cards = g1.filter((g) => g.items.some((e) => e.entityId === 'tsk-011'));
    expect(cards).toHaveLength(1);
    expect(new Set(g1.flatMap((g) => g.items.map((e) => e.id))).size).toBe(head.length); // nothing lost
  });
});

describe('decision outcomes', () => {
  it('return for recovery plan: TL gets a linked follow-up task; the exception stays under follow-up until the condition clears', () => {
    breach();
    const ex = r2Head();
    const n = s().tasks.length;
    expect(s().decideException(ex, 'RECOVERY_PLAN', 'Recover DV by 30 Oct')).toBe(true);
    const t = s().tasks.at(-1)!;
    expect(s().tasks.length).toBe(n + 1);
    expect(t).toMatchObject({ ownerIds: [TL], followUpOf: 'tsk-011', projectId: 'prj-rac-01' });
    expect(s().notifications.some((x) => x.toId === TL && x.relatedId === t.id)).toBe(true);
    expect(s().clearedExceptions[ex.id]).toMatchObject({ action: 'RECOVERY_PLAN', mode: 'monitor', followUpTaskId: t.id });
    expect(selectExceptions(s()).some((e) => e.id === ex.id)).toBe(false);
    expect(selectFollowUps(s()).some((e) => e.id === ex.id)).toBe(true);
    // condition clears: the forecast is back inside the milestone
    s().setPersona(ENG);
    s().moveForecast('task', 'tsk-011', '2026-10-28', 'SUPPLIER');
    expect(selectFollowUps(s()).some((e) => e.entityId === 'tsk-011' && e.ruleId === 'R2')).toBe(false);
  });

  it('repeating a recorded decision is refused and changes nothing', () => {
    breach();
    const ex = r2Head();
    expect(s().decideException(ex, 'PUSH_BACK', 'Hold the milestone')).toBe(true);
    const log = s().actionLog.length;
    const notes = s().notifications.length;
    expect(s().decideException(ex, 'PUSH_BACK', 'Hold the milestone')).toBe(false);
    expect(s().actionLog.length).toBe(log);
    expect(s().notifications.length).toBe(notes);
  });

  it('push back on a rule exception notifies the owner and the lead with the note and keeps monitoring', () => {
    breach();
    const ex = r2Head();
    expect(s().decideException(ex, 'PUSH_BACK', '')).toBe(false); // note required
    expect(s().decideException(ex, 'PUSH_BACK', 'Pull in the software build')).toBe(true);
    for (const who of [ENG, TL]) expect(s().notifications.some((x) => x.toId === who && x.text.includes('Pull in the software build'))).toBe(true);
    expect(s().clearedExceptions[ex.id].mode).toBe('monitor');
    expect(selectFollowUps(s()).map((e) => e.id)).toContain(ex.id);
  });

  it('request information routes a question; reject keeps the commitment and notifies', () => {
    breach();
    const ex = r2Head();
    expect(s().decideException(ex, 'REQUEST_INFO', 'Which build fixes it?')).toBe(true);
    expect(s().notifications.some((x) => x.toId === TL && x.text.includes('Which build fixes it?'))).toBe(true);
    expect(s().decideException(ex, 'REJECT', 'Date not accepted')).toBe(true); // a different decision is allowed while following up
    expect(s().tasks.find((t) => t.id === 'tsk-011')!.committedDate).toBe('2026-10-16');
    expect(s().notifications.some((x) => x.toId === ENG && x.text.includes('Date not accepted'))).toBe(true);
  });

  it('bulk accept reports each failure instead of stopping or hiding it', () => {
    breach();
    const ex = r2Head();
    const ask = find((e) => e.ruleId === 'R3' && e.routedToId === HEAD && s().decisions.some((d) => d.id === e.entityId));
    const r = s().decideExceptions([ex, ask, ex], 'ACCEPT_DATE', 'Accepted for the whole project');
    expect(r.ok).toEqual([ex.id]);
    expect(r.failed.map((f) => f.id)).toEqual([ask.id, ex.id]);
    expect(r.failed[0].reason).toMatch(/Not available/);
    expect(r.failed[1].reason).toMatch(/already recorded/);
  });
});

describe('hold and resume', () => {
  it('hold remembers the stage; resume restores it; seed ON_HOLD projects need the stage chosen; stopped is terminal', () => {
    s().setPersona(HEAD);
    expect(s().holdProject('prj-rac-01', '')).toBe(false); // reason required
    expect(s().holdProject('prj-rac-01', 'Customer paused')).toBe(true);
    expect(proj('prj-rac-01')).toMatchObject({ onHold: true, heldFromStage: 'DV', stage: 'DV' });
    s().setPersona(TL); // the team lead may resume their own project
    expect(s().resumeProject('prj-rac-01')).toBe(true);
    expect(proj('prj-rac-01')).toMatchObject({ onHold: false, stage: 'DV' });
    expect(proj('prj-rac-01').heldFromStage).toBeUndefined();

    s().setPersona(HEAD);
    expect(proj('prj-rac-09').stage).toBe('ON_HOLD');
    expect(suggestResumeStage(proj('prj-rac-09'))).toBeNull(); // nothing says: the resumer chooses
    expect(suggestResumeStage(proj('prj-cac-09'))).toBe('DV'); // "DV closure"
    expect(s().resumeProject('prj-rac-09')).toBe(false);
    expect(proj('prj-rac-09').stage).toBe('ON_HOLD'); // never silently reset to CE
    expect(s().resumeProject('prj-rac-09', 'PROTO', 'Coil samples in')).toBe(true);
    expect(proj('prj-rac-09')).toMatchObject({ stage: 'PROTO', onHold: false });

    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id === 'prj-rac-02' ? { ...p, stopped: true, onHold: true } : p)) }));
    expect(s().resumeProject('prj-rac-02', 'PROTO')).toBe(false);
  });
});

describe('gate outcomes in history', () => {
  const signOff = () => useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== 'prj-rac-01' ? p
    : { ...p, plan: p.plan!.map((a) => (a.stage === p.stage && (a.kind === 'approval' || a.kind === 'documentation') ? { ...a, status: 'DONE' as const, deliverable: { mandatory: true, status: 'APPROVED' as const, revision: 1, history: [] } } : a)) })) }));
  const gate = (action: 'RECYCLE' | 'STOP' | 'PUSH_BACK' | 'DECIDE', note: string) => {
    s().setPersona(TL);
    const id = s().requestGate('prj-rac-01')!;
    s().setPersona('p-dqa-lead');
    s().decideException(find((e) => e.entityId === id), 'DECIDE', '');
    s().setPersona(HEAD);
    expect(s().decideException(find((e) => e.entityId === id), action, note)).toBe(true);
    return s().decisions.find((d) => d.id === id)!;
  };

  it('stores the true outcome: Recycle and Stop are not Hold', () => {
    signOff();
    expect(gate('RECYCLE', 'DFMEA incomplete')).toMatchObject({ status: 'PUSHED_BACK', outcomeKind: 'RECYCLE' });
    expect(gate('PUSH_BACK', 'BOM costing')).toMatchObject({ outcomeKind: 'HOLD' });
    expect(proj('prj-rac-01')).toMatchObject({ onHold: true, heldFromStage: 'DV' });
    expect(gate('STOP', 'Customer cancelled')).toMatchObject({ outcomeKind: 'STOP' });
    expect(proj('prj-rac-01').stopped).toBe(true);
    s().resetDemo(); signOff();
    expect(gate('DECIDE', '')).toMatchObject({ status: 'DECIDED', outcomeKind: 'GO' });
  });
});
