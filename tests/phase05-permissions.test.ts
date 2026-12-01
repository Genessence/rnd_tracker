// @vitest-environment jsdom
// Phase 05 (5G): permission regression on the demo data. Refused actions change nothing.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { canAccessRoute } from '../src/domain/access';
import { PERSONAS } from '../src/app/personas';
import { selectExceptions } from '../src/store/selectors';
import { DEMO } from '../src/domain/demoData';

const s = () => useStore.getState();
const as = (id: string) => s().setPersona(id);
const MGMT = 'p-management-lead';
const snapshot = () => JSON.stringify({ p: s().projects, t: s().tasks, r: s().requests, d: s().decisions, c: s().dateChanges, x: s().clearedExceptions, l: s().labBookings });

beforeEach(() => s().resetDemo());

describe('routes', () => {
  it('every persona can open its home; only the head and Management open the Control Tower', () => {
    for (const p of PERSONAS) expect(canAccessRoute(s(), p.id, p.home)).toBe(true);
    expect(canAccessRoute(s(), DEMO.engineer, '/tower')).toBe(false);
    expect(canAccessRoute(s(), DEMO.dqa, '/tower')).toBe(false);
    expect(canAccessRoute(s(), DEMO.racLead, '/tower')).toBe(false);
    expect(canAccessRoute(s(), MGMT, '/tower')).toBe(true);
    expect(canAccessRoute(s(), DEMO.engineer, '/ledger')).toBe(false);
  });
});

describe('gate decisions', () => {
  const headGate = () => selectExceptions(s()).find((e) => e.entityId === `dec-demo-gate-${DEMO.gateHead}` && e.routedToId === DEMO.head)!;
  it('DQA, the team lead and the engineer cannot record the head\'s gate decision; the head can', () => {
    const ex = headGate();
    expect(ex).toBeTruthy();
    const before = snapshot();
    for (const who of [DEMO.dqa, DEMO.racLead, DEMO.engineer, MGMT]) {
      as(who);
      expect(s().decideException(ex, 'DECIDE', '')).toBe(false);
      expect(s().decideException(ex, 'STOP', 'no')).toBe(false);
    }
    expect(snapshot()).toBe(before);
    as(DEMO.head);
    expect(s().decideException(ex, 'DECIDE', '')).toBe(true);
    expect(s().projects.find((p) => p.id === DEMO.gateHead)!.stage).toBe('PP');
  });

  it('DQA co-approves the gate routed to DQA but cannot decide it for the head afterwards', () => {
    const co = selectExceptions(s()).find((e) => e.entityId === `dec-demo-gate-${DEMO.gateDqa}` && e.routedToId === DEMO.dqa)!;
    as(DEMO.dqa);
    expect(s().decideException(co, 'DECIDE', '')).toBe(true);
    const fin = selectExceptions(s()).find((e) => e.entityId === `dec-demo-gate-${DEMO.gateDqa}` && e.routedToId === DEMO.head)!;
    expect(fin).toBeTruthy();
    expect(s().decideException(fin, 'DECIDE', '')).toBe(false);
    expect(s().projects.find((p) => p.id === DEMO.gateDqa)!.stage).toBe('DV');
  });
});

describe('supporting lead and management', () => {
  it('the Electronics lead cannot assign, hold or plan an RAC project', () => {
    as(DEMO.elecLead);
    const before = snapshot();
    s().assignActivity(DEMO.sac, 'A3_7_9', 'p-sashi');
    expect(s().holdProject(DEMO.sac, 'x')).toBe(false);
    expect(s().requestGate(DEMO.sac)).toBe(false);
    expect(s().requestRebaseline(DEMO.sac, 'x')).toBe(false);
    expect(snapshot()).toBe(before);
  });

  it('Management is read-only on every mutating action used in the scenarios', () => {
    as(MGMT);
    const before = snapshot();
    expect(s().createTask({ title: 'x', teamId: 'rac' })).toBe(false);
    expect(s().moveForecast('activity', `${DEMO.sac}:A3_8`, '2026-11-30', 'SUPPLIER')).toBe(false);
    expect(s().raiseRequest({ toId: 'electronics', toKind: 'TEAM', title: 'x', teamId: 'rac', neededBy: '2026-10-20' })).toBe(false);
    expect(s().acknowledgeRequest('req-demo-new')).toBe(false);
    expect(s().confirmDelivery('req-demo-receipt', true)).toBe(false);
    expect(s().bookLabSlot('lb-005', '2026-10-19', '2026-10-23')).toBe(false);
    expect(s().addEvidence(`${DEMO.sac}:A3_8`, { kind: 'sample', name: '', ref: 'ffr' })).toBe(false);
    expect(s().reviewDeliverable(`${DEMO.sac}:A3_6_1`, 'APPROVE')).toBe(false);
    expect(s().publishProject(DEMO.sac)).toBe(false);
    expect(snapshot()).toBe(before);
  });

  it('the engineer cannot decide head exceptions or approve the team lead\'s pending extension', () => {
    as(DEMO.engineer);
    const before = snapshot();
    for (const e of selectExceptions(s()).filter((x) => x.routedToId === DEMO.head || x.routedToId === DEMO.racLead).slice(0, 10))
      expect(s().decideException(e, 'DECIDE', 'x')).toBe(false);
    expect(snapshot()).toBe(before);
  });
});

describe('demo data integrity', () => {
  it('every demo request, decision and task links to an existing project and work item', () => {
    const st = s();
    const proj = (id?: string | null) => st.projects.find((p) => p.id === id);
    for (const r of st.requests.filter((x) => x.demo)) {
      expect(proj(r.projectId), r.id).toBeTruthy();
      expect(proj(r.projectId)!.plan!.some((a) => a.activityId === r.activityId), r.id).toBe(true);
    }
    for (const d of st.decisions.filter((x) => x.demo)) {
      if (d.projectId) expect(proj(d.projectId), d.id).toBeTruthy();
      if (d.itemId) expect(proj(d.itemId.split(':')[0])!.plan!.some((a) => a.activityId === d.itemId!.split(':')[1]), d.id).toBe(true);
      if (d.taskId) expect(st.tasks.some((t) => t.id === d.taskId), d.id).toBe(true);
    }
    for (const t of st.tasks.filter((x) => x.demo)) expect(proj(t.projectId), t.id).toBeTruthy();
    // Deterministic: a second reset gives byte-identical data.
    const a = snapshot();
    s().resetDemo();
    expect(snapshot()).toBe(a);
  });

  it('every persona has meaningful content at reset', () => {
    const st = s();
    const ex = selectExceptions(st);
    expect(ex.filter((e) => e.routedToId === DEMO.head).length).toBeGreaterThan(5);
    expect(ex.filter((e) => e.routedToId === DEMO.dqa).length).toBeGreaterThan(0); // gate awaiting DQA co-approval
    expect(st.projects.some((p) => p.plan?.some((a) => a.deliverable?.status === 'SUBMITTED'))).toBe(true);
    expect(st.projects.some((p) => p.plan?.some((a) => a.deliverable?.status === 'RETURNED'))).toBe(true);
    expect(st.tasks.some((t) => t.ownerIds.includes(DEMO.engineer) && t.followUpOf && t.status !== 'DONE')).toBe(true); // corrective
    expect(st.decisions.some((d) => d.status === 'PENDING' && d.approverId === DEMO.racLead)).toBe(true); // TL approval
    expect(Object.values(st.clearedExceptions).some((c) => c.mode === 'monitor')).toBe(true); // head following up
    expect(st.labBookings.some((b) => b.state === 'REQUESTED' && b.workItemId)).toBe(true);
  });
});
