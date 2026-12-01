// @vitest-environment jsdom
// Phase 04 / 4I: gate readiness, requestGate refusals, co-approval routing, decisions, history labels.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { gateReadiness, gateTimeline } from '../src/domain/gate';
import { DEMO_MODEL_IDS } from '../src/domain/seed';
import type { PlanActivity } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', DQA = 'p-dqa-lead', PID = 'prj-rac-01';
const proj = (id = PID) => s().projects.find((p) => p.id === id)!;
const exFor = (id: string, to: string) => selectExceptions(s()).find((e) => e.entityId === id && e.routedToId === to)!;
const gateItems = (id = PID, stage = proj(id).stage) => proj(id).plan!.filter((a) => a.stage === stage && (a.kind === 'approval' || a.kind === 'documentation'));
const rd = (id = PID) => gateReadiness(proj(id), proj(id).stage, s());
const patchPlan = (id: string, fn: (a: PlanActivity) => PlanActivity) =>
  useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== id ? p : { ...p, plan: p.plan!.map(fn) })) }));
/** Real flow for the open DV items: done → evidence → submit (engineer) → DQA approves. */
const signOffDv = () => {
  const open = gateItems().filter((a) => a.status !== 'DONE' || a.deliverable?.status !== 'APPROVED');
  for (const a of open) {
    const id = `${PID}:${a.activityId}`;
    s().setPersona(TL); s().completeTask(id);
    s().setPersona(ENG); s().addEvidence(id, { kind: 'sample', name: '', ref: 'dv-report' }); s().submitDeliverable(id);
    s().setPersona(DQA); expect(s().reviewDeliverable(id, 'APPROVE')).toBe(true);
  }
};
const requestDv = () => { s().setPersona(TL); return s().requestGate(PID, 'Fixture drift')!; };

beforeEach(() => s().resetDemo());

describe('gate readiness', () => {
  it('100% done but a deliverable not approved → not ready with the exact reason', () => {
    patchPlan(PID, (a) => (a.stage === 'DV' ? { ...a, status: 'DONE' } : a));
    const r = rd();
    expect(r.activities.done).toBe(r.activities.total);
    expect(r.ready).toBe(false);
    expect(r.missing).toContain('3.7.4 ' + gateItems().find((a) => a.activityId === 'A3_7_4')!.name + ': deliverable not submitted');
    expect(r.missing.every((m) => !/activity not done/.test(m))).toBe(true);
    expect(r.approvers).toMatchObject({ coApprover: 'dqa', coApproverId: DQA, headId: HEAD });
  });

  it('lists not-done, in review, returned and critical blockers; other blockers are warnings', () => {
    const a = gateItems().find((x) => x.activityId === 'A3_7_4')!;
    const r0 = rd();
    expect(r0.missing).toEqual(expect.arrayContaining([`${a.sNo} ${a.name}: activity not done`, `${a.sNo} ${a.name}: deliverable not submitted`]));
    expect(r0.warnings.some((w) => /other DV activities still open/.test(w))).toBe(true);
    expect(r0.warnings.some((w) => /blocking request/.test(w))).toBe(true); // req-001 is on a non-gate DV activity
    useStore.setState((st) => ({ requests: [...st.requests, { ...st.requests.find((r) => r.id === 'req-001')!, id: 'req-crit', title: 'Rig fixture', activityId: 'A3_7_4' }] }));
    expect(rd().missing.some((m) => m.startsWith('Blocked by request "Rig fixture"'))).toBe(true);
    expect(rd().blockers.map((r) => r.id)).toEqual(['req-crit']);
    expect(rd().closure.committed).toBeTruthy();
  });

  it('requestGate refuses with the reasons (nothing changes), accepts when ready', () => {
    s().setPersona(TL);
    const before = s().decisions.length;
    expect(s().requestGate(PID)).toBeUndefined();
    expect(s().decisions.length).toBe(before);
    signOffDv();
    expect(rd()).toMatchObject({ ready: true, missing: [] });
    const id = requestDv();
    expect(id).toBeTruthy();
    expect(exFor(id, DQA)).toBeTruthy(); // co-approval routed to DQA for DV
    expect(s().requestGate(PID)).toBeUndefined(); // one pending review
  });
});

describe('gate decisions', () => {
  it('DQA cannot make head decisions; co-approval routes to the head; Go records actual and advances', () => {
    signOffDv();
    const id = requestDv();
    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'STOP', 'no')).toBe(false);
    expect(s().decideException(exFor(id, DQA), 'DECIDE', '')).toBe(true);
    expect(exFor(id, HEAD)).toBeTruthy();
    expect(s().decideException(exFor(id, HEAD), 'DECIDE', '')).toBe(false); // routed to the head
    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'DECIDE', '')).toBe(true);
    expect(proj().stage).toBe('PP');
    expect(s().decisions.find((d) => d.id === id)).toMatchObject({ outcomeKind: 'GO', advancedTo: 'PP', coApprovedBy: DQA });
  });

  it('Go with a stage plan sets the actual and skips a SKIPPED stage', () => {
    const M = DEMO_MODEL_IDS[0];
    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== M ? p
      : { ...p, stagePlan: p.stagePlan!.map((e) => (e.stage === 'DV' ? { ...e, applicability: 'SKIPPED' as const, gateStatus: 'SKIPPED' as const } : e)) })) }));
    patchPlan(M, (a) => (a.stage === 'PROTO' && (a.kind === 'approval' || a.kind === 'documentation')
      ? { ...a, status: 'DONE', deliverable: { mandatory: true, status: 'APPROVED', revision: 1, history: [] } } : a));
    s().setPersona(TL); // the team lead is the Proto co-approver: raising it is the co-approval
    const id = s().requestGate(M)!;
    expect(id).toBeTruthy();
    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'DECIDE', '')).toBe(true);
    expect(proj(M).stage).toBe('PP');
    expect(proj(M).stagePlan!.find((e) => e.stage === 'PROTO')!.actualEnd).toBe(s().demoToday);
    expect(proj(M).stagePlan!.find((e) => e.stage === 'DV')!.actualEnd).toBeUndefined();
  });

  it('Go and co-approval are refused while a mandatory deliverable is not approved (no bypass)', () => {
    signOffDv();
    const id = requestDv();
    patchPlan(PID, (a) => (a.activityId === 'A3_8' ? { ...a, deliverable: { ...a.deliverable!, status: 'RETURNED', observation: 'x' } } : a));
    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'DECIDE', '')).toBe(false);
    expect(s().decisions.find((d) => d.id === id)!.status).toBe('PENDING');
  });

  it('Conditional go creates one accountable task per condition, linked to the gate', () => {
    signOffDv();
    const id = requestDv();
    s().setPersona(DQA); s().decideException(exFor(id, DQA), 'DECIDE', '');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'DECIDE', '', { conditional: true })).toBe(false); // conditions required
    const before = s().tasks.length;
    expect(s().decideException(exFor(id, HEAD), 'DECIDE', 'see conditions', { conditional: true, conditions: [
      { text: 'Close noise gap', ownerId: ENG, due: '2026-10-30' }, { text: 'Update DFMEA' }, { text: '  ' },
    ] })).toBe(true);
    const made = s().tasks.slice(before);
    expect(made.map((t) => [t.ownerIds[0], t.forecastDate, t.followUpOf])).toEqual([[ENG, '2026-10-30', id], [TL, made[1].forecastDate, id]]);
    expect(proj().stage).toBe('PP');
    const tl = gateTimeline(proj(), 'DV', s(), s().clearedExceptions).map((e) => e.text);
    expect(tl).toEqual(expect.arrayContaining(['Gate review requested', 'Co-approved', 'Head decision: Conditional go', 'Moved to PP']));
    expect(tl.filter((t) => t.startsWith('Condition: '))).toHaveLength(2);
  });

  it('Hold keeps the stage and can resume; Recycle keeps the stage and links rework; Stop is head-only and terminal', () => {
    signOffDv();
    let id = requestDv();
    s().setPersona(DQA); s().decideException(exFor(id, DQA), 'DECIDE', '');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'HOLD', 'Wait for customer')).toBe(true);
    expect(proj()).toMatchObject({ stage: 'DV', onHold: true, heldFromStage: 'DV' });
    expect(s().resumeProject(PID)).toBe(true);
    expect(proj()).toMatchObject({ stage: 'DV', onHold: false });

    id = requestDv();
    s().setPersona(DQA); s().decideException(exFor(id, DQA), 'DECIDE', '');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'RECYCLE', 'DFMEA incomplete')).toBe(true);
    expect(proj()).toMatchObject({ stage: 'DV', onHold: false });
    expect(s().tasks.at(-1)).toMatchObject({ followUpOf: id, stage: 'DV', projectId: PID });

    id = requestDv();
    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'STOP', 'no')).toBe(false);
    s().decideException(exFor(id, DQA), 'DECIDE', '');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'STOP', 'Customer cancelled')).toBe(true);
    expect(proj()).toMatchObject({ stopped: true });
    s().setPersona(TL);
    expect(s().requestGate(PID)).toBeUndefined();

    const labels = s().decisions.filter((d) => d.kind === 'GATE' && d.projectId === PID).map((d) => d.outcomeKind);
    expect(labels.slice(-3)).toEqual(['HOLD', 'RECYCLE', 'STOP']);
    const tl = gateTimeline(proj(), 'DV', s(), s().clearedExceptions).map((e) => e.text);
    expect(tl).toEqual(expect.arrayContaining(['Head decision: Hold', 'Head decision: Recycle', 'Head decision: Stopped']));
    expect(tl.some((t) => t.startsWith('Rework: '))).toBe(true);
    expect(tl.some((t) => t.startsWith('Deliverable approved: '))).toBe(true);
  });

  it('co-approver return closes the review without a hold and shows as Returned in history', () => {
    signOffDv();
    const id = requestDv();
    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'PUSH_BACK', 'Add rig photos')).toBe(true);
    expect(proj()).toMatchObject({ stage: 'DV', onHold: false });
    const ev = gateTimeline(proj(), 'DV', s(), s().clearedExceptions).find((e) => e.text === 'Returned for correction')!;
    expect(ev).toMatchObject({ byId: DQA, detail: 'Add rig photos' });
  });
});
