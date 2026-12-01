// @vitest-environment jsdom
// Phase 03 / 3E: DQA approvals queue and the head's final gate decision.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { approvalQueues, gateReadiness, gateState, reviewDates } from '../src/features/approvals/queue';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', DQA = 'p-dqa-lead', PID = 'prj-rac-01';
const proj = () => s().projects.find((p) => p.id === PID)!;
const exFor = (id: string, to: string) => selectExceptions(s()).find((e) => e.entityId === id && e.routedToId === to)!;
/** Sign off the DV deliverables of the hero project so its gate is ready, then the TL requests the gate. */
const requestGate = () => {
  useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== PID ? p
    : { ...p, plan: p.plan!.map((a) => (a.stage === p.stage && (a.kind === 'approval' || a.kind === 'documentation') ? { ...a, status: 'DONE' as const, deliverable: { mandatory: true, status: 'APPROVED' as const, revision: 1, history: [] } } : a)) })) }));
  s().setPersona(TL);
  return s().requestGate(PID, 'Fixture drift on DV rig')!;
};
// The demo layer seeds other gates (MEI 36K awaiting DQA, 5.5TR duct awaiting the head); these tests follow MHI 2028.
const only = <T extends { projectId?: string }>(xs?: T[]) => (xs ?? []).filter((d) => d.projectId === PID);
const q0 = (me: string, mode: 'co' | 'final') => approvalQueues(s(), me, mode);
const q = (me: string, mode: 'co' | 'final') => { const r = q0(me, mode); return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? only(v) : v])) as typeof r; };

beforeEach(() => s().resetDemo());

describe('approvals queues', () => {
  it('TL requests → DQA pending → approve → head awaiting final → Go advances the stage', () => {
    const id = requestGate();
    expect(id).toBeTruthy();
    expect(q(DQA, 'co').pending!.map((d) => d.id)).toEqual([id]);
    expect(q(HEAD, 'final').withCo!.map((d) => d.id)).toEqual([id]);
    expect(q(HEAD, 'final').awaiting).toHaveLength(0);
    const d0 = s().decisions.find((d) => d.id === id)!;
    expect(gateReadiness(d0, proj())).toMatchObject({ outstanding: 0 });
    expect(gateState(d0).label).toBe('Pending co-approval');

    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'DECIDE', '')).toBe(true);
    expect(q(DQA, 'co').pending).toHaveLength(0);
    expect(q(DQA, 'co').approved!.map((d) => d.id)).toEqual([id]);
    expect(q(HEAD, 'final').awaiting!.map((d) => d.id)).toEqual([id]);
    expect(reviewDates(s().decisions.find((d) => d.id === id)!, s().clearedExceptions).co).toBe(s().demoToday);

    s().setPersona(HEAD);
    expect(s().decideException(exFor(id, HEAD), 'DECIDE', '')).toBe(true);
    expect(proj().stage).toBe('PP');
    const done = s().decisions.find((d) => d.id === id)!;
    expect(gateState(done).outcome).toBe('GO');
    expect(q(HEAD, 'final').decided!.map((d) => d.id)).toEqual([id]);
    expect(q(DQA, 'co').approved!.map((d) => d.id)).toEqual([id]); // later outcome stays in DQA's approved list
  });

  it('DQA returns for correction with a required note; the head never gets it', () => {
    const id = requestGate();
    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'PUSH_BACK', '')).toBe(false); // note required: nothing changes
    expect(q(DQA, 'co').pending).toHaveLength(1);
    expect(s().decideException(exFor(id, DQA), 'PUSH_BACK', 'DFMEA not updated')).toBe(true);
    expect(q(DQA, 'co').returned!.map((d) => d.id)).toEqual([id]);
    expect(gateState(s().decisions.find((d) => d.id === id)!).label).toBe('Returned');
    expect(q(HEAD, 'final').awaiting).toHaveLength(0);
    expect(selectExceptions(s()).some((e) => e.entityId === id && e.routedToId === HEAD)).toBe(false);
    // A return is not a hold: the project stays active in its stage, the lead can fix and ask again.
    expect(proj().onHold).toBe(false);
    expect(proj().stage).toBe('DV');
    expect(s().decisions.find((d) => d.id === id)!.outcomeKind).toBeUndefined();
  });

  it('DQA cannot stop a project or decide the head step', () => {
    const id = requestGate();
    s().setPersona(DQA);
    expect(s().decideException(exFor(id, DQA), 'STOP', 'No')).toBe(false);
    expect(proj().stopped).toBeFalsy();
    s().decideException(exFor(id, DQA), 'DECIDE', '');
    const headEx = exFor(id, HEAD);
    expect(s().decideException(headEx, 'DECIDE', '')).toBe(false);
    expect(proj().stage).toBe('DV');
  });
});
