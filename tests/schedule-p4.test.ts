// Workstream 4F: finish-to-start scheduling engine and the demo DV dependency graph.
import { describe, expect, it } from 'vitest';
import {
  acceptedExternalFinish, criticalPath, grossSlippage, milestoneVariance, planToScheduleInput, recomputeForecasts,
  rootCauseSlippage, schedule, slippageRootCause, validateGraph, type Dependency, type ScheduleActivity,
} from '../src/domain/schedule';
import { DEMO_GRAPH_NOTE, demoDependenciesFor } from '../src/domain/demoDependencies';
import { buildInitialState, HERO_REQUEST_ID, SHOWCASE_PROJECT_ID } from '../src/domain/seed';
import type { Request } from '../src/domain/types';

const TODAY = '2026-10-13'; // Tuesday
const act = (id: string, forecastEnd: string, over: Partial<ScheduleActivity> = {}): ScheduleActivity => ({
  id, stage: 'DV', durationDays: 1, baselineStart: '2026-10-01', baselineEnd: '2026-10-02',
  committedEnd: forecastEnd, forecastEnd, status: 'OPEN', ...over,
});
const fs = (from: string, to: string, lagDays?: number): Dependency => ({ from, to, type: 'FS', lagDays });
const ok = (r: ReturnType<typeof schedule>) => { if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r; };

describe('graph validation', () => {
  it('detects a cycle and returns its path instead of scheduling', () => {
    const r = schedule([act('a', TODAY), act('b', TODAY), act('c', TODAY)], [fs('a', 'b'), fs('b', 'c'), fs('c', 'a')], TODAY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]).toMatchObject({ kind: 'cycle', path: ['a', 'b', 'c', 'a'] });
  });
  it('lists missing references, self-deps; duplicates are warnings', () => {
    const v = validateGraph(['a', 'b'], [fs('a', 'zz'), fs('b', 'b'), fs('a', 'b'), fs('a', 'b')]);
    expect(v.errors.map((e) => e.kind)).toEqual(['missing-ref', 'self-dep']);
    expect(v.errors[0].ref).toBe('zz');
    expect(v.warnings).toHaveLength(1);
    expect(schedule([act('a', TODAY)], [fs('a', 'zz')], TODAY).ok).toBe(false);
  });
});

describe('forward pass (working days)', () => {
  it('FS crosses the weekend: Friday finish -> Monday start', () => {
    const r = ok(schedule([act('a', '2026-10-16', { durationDays: 3 }), act('b', TODAY, { durationDays: 2 })], [fs('a', 'b')], TODAY));
    expect(r.rows.b).toMatchObject({ es: '2026-10-19', ef: '2026-10-20', driver: 'predecessor', drivingPredecessorId: 'a' });
  });
  it('lag is in working days', () => {
    const r = ok(schedule([act('a', '2026-10-16'), act('b', TODAY, { durationDays: 2 })], [fs('a', 'b', 2)], TODAY));
    expect(r.rows.b).toMatchObject({ es: '2026-10-21', ef: '2026-10-22' });
  });
  it("keeps the owner's later estimate; null duration counts as 1 with a flag", () => {
    const r = ok(schedule([act('a', '2026-10-14'), act('b', '2026-10-30', { durationDays: null })], [fs('a', 'b')], TODAY));
    expect(r.rows.b).toMatchObject({ ef: '2026-10-30', driver: 'estimate', durationAssumed: true });
  });
  it('remaining work cannot finish before today; not-started work cannot start before today', () => {
    const r = ok(schedule([act('a', '2026-10-05'), act('b', '2026-10-01', { status: 'IN_PROGRESS' })], [], TODAY));
    expect(r.rows.a).toMatchObject({ es: TODAY, ef: TODAY, driver: 'today' });
    expect(r.rows.b.ef).toBe(TODAY);
  });
  it('done activities are fixed facts, never moved', () => {
    const acts = [act('a', '2026-10-20'), act('b', '2026-10-09', { status: 'DONE', actualEnd: '2026-10-09' })];
    const r = ok(schedule(acts, [fs('a', 'b')], TODAY));
    expect(r.rows.b).toMatchObject({ ef: '2026-10-09', driver: 'fixed', critical: false, totalFloat: null });
    const rc = recomputeForecasts(acts, [fs('a', 'b')], TODAY, 'a');
    expect(rc.ok && rc.changes).toEqual([]);
  });
});

describe('propagation', () => {
  const acts = [act('a', '2026-10-20'), act('b', '2026-10-15'), act('c', '2026-10-15'), act('d', '2026-10-16')];
  const deps = [fs('a', 'b'), fs('c', 'd')];

  it('parallel branches do not affect each other; every change carries the root originId', () => {
    const rc = recomputeForecasts(acts, deps, TODAY, 'a', 'dc-root');
    if (!rc.ok) throw new Error();
    expect(rc.changes).toEqual([{ id: 'b', from: '2026-10-15', to: '2026-10-21', originId: 'dc-root', driver: 'predecessor' }]);
  });
  it('cascades through a chain, root cause linked once', () => {
    const chain = [act('a', '2026-10-20'), act('b', '2026-10-15'), act('c', '2026-10-16')];
    const rc = recomputeForecasts(chain, [fs('a', 'b'), fs('b', 'c')], TODAY, 'a', 'dc-1');
    if (!rc.ok) throw new Error();
    expect(rc.changes.map((c) => [c.id, c.to, c.originId])).toEqual([['b', '2026-10-21', 'dc-1'], ['c', '2026-10-22', 'dc-1']]);
  });
  it('an accepted external commitment pushes only its own branch (commitment + 1 working day)', () => {
    const withExt = acts.map((x) => (x.id === 'c' ? { ...x, externalFinish: '2026-10-23' } : x));
    const rc = recomputeForecasts(withExt, deps, TODAY, 'c', 'dc-req');
    if (!rc.ok) throw new Error();
    expect(rc.changes.map((c) => [c.id, c.to, c.driver])).toEqual([['c', '2026-10-26', 'external'], ['d', '2026-10-27', 'predecessor']]);
    expect(rc.ok && rc.result.ok && rc.result.rows.b.ef).toBe('2026-10-21');
  });
  it('never touches baselines or inputs', () => {
    const before = structuredClone(acts);
    const rc = recomputeForecasts(acts, deps, TODAY, 'a');
    expect(acts).toEqual(before);
    expect(rc.ok && rc.result.ok && Object.keys(rc.result.rows.b)).not.toContain('baselineEnd');
  });
  it('selects only accepted request commitments as constraints (proposed dates ignored)', () => {
    const base = buildInitialState().requests.find((r) => r.id === HERO_REQUEST_ID)!;
    const proposed: Request = { ...base, status: 'COMMITTED', committedDate: '2026-10-29' };
    const accepted: Request = { ...base, status: 'ACCEPTED', committedDate: '2026-10-27' };
    const a = { activityId: 'A3_7_9', requestId: HERO_REQUEST_ID };
    expect(acceptedExternalFinish([proposed], SHOWCASE_PROJECT_ID, a)).toBeUndefined();
    expect(acceptedExternalFinish([accepted], SHOWCASE_PROJECT_ID, a)).toBe('2026-10-27');
  });
});

describe('float, critical path, basis', () => {
  // a(3) -> b(2) -> d(1); a -> c(1) -> d. Forecasts set early so the graph drives.
  const acts = [
    act('a', TODAY, { durationDays: 3 }), act('b', TODAY, { durationDays: 2 }),
    act('c', TODAY, { durationDays: 1 }), act('d', TODAY, { durationDays: 1 }),
  ];
  const deps = [fs('a', 'b'), fs('b', 'd'), fs('a', 'c'), fs('c', 'd')];

  it('complete graph: zero-float chain is critical, off-path has positive float', () => {
    const r = ok(schedule(acts, deps, TODAY));
    expect(r.stageBasis.DV).toBe('complete');
    expect(r.milestones.DV).toEqual({ forecastEnd: '2026-10-20', activityId: 'd' });
    expect(criticalPath(r, 'DV')).toEqual(['a', 'b', 'd']);
    expect(r.rows.c.totalFloat).toBe(1);
    expect(slippageRootCause(r, 'DV')).toMatchObject({ activityId: 'a', chain: ['d', 'b', 'a'] });
  });
  it('partial graph: no critical path claimed; explicit independent makes it complete', () => {
    const more = [...acts, act('e', '2026-10-15')];
    const r = ok(schedule(more, deps, TODAY));
    expect(r.stageBasis.DV).toBe('partial');
    expect(criticalPath(r, 'DV')).toBeNull();
    expect(ok(schedule(more, deps, TODAY, { independent: ['e'] })).stageBasis.DV).toBe('complete');
    expect(ok(schedule(more, [], TODAY)).basis).toBe('none');
  });
});

describe('net vs gross', () => {
  it('milestone variance, gross and root-cause slippage', () => {
    expect(milestoneVariance('2026-10-16', '2026-10-20')).toBe(2);
    expect(milestoneVariance('2026-10-20', '2026-10-16')).toBe(-2);
    const changes = [
      { from: '2026-10-16', to: '2026-10-21' },
      { from: '2026-10-19', to: '2026-10-22', originId: 'x' },
      { from: '2026-10-22', to: '2026-10-20' },
    ];
    expect(grossSlippage(changes)).toBe(6);
    expect(rootCauseSlippage(changes)).toBe(3);
  });
});

describe('demo DV graph (prj-rac-01)', () => {
  const st = buildInitialState();
  const p = st.projects.find((x) => x.id === SHOWCASE_PROJECT_ID)!;
  const deps = demoDependenciesFor(p.id, p.plan);
  const dv = planToScheduleInput(p.id, p.plan!, st.requests).filter((a) => a.stage === 'DV');

  it('is valid, uses stable refs and covers every DV activity', () => {
    expect(DEMO_GRAPH_NOTE).toMatch(/not client-approved/);
    expect(deps.length).toBeGreaterThan(20);
    expect(deps.every((d) => /^prj-rac-01:A3_[\d_]+$/.test(d.from) && /^prj-rac-01:A3_[\d_]+$/.test(d.to))).toBe(true);
    const v = validateGraph(dv.map((a) => a.id), deps);
    expect(v.errors).toEqual([]);
    expect(v.warnings).toEqual([]);
    expect(ok(schedule(dv, deps, TODAY)).stageBasis.DV).toBe('complete');
    expect(demoDependenciesFor('prj-other', p.plan)).toEqual([]);
    expect(demoDependenciesFor('prj-tdodu', p.plan, { workflow: 'FULL_NPD' })).toHaveLength(deps.length);
  });
  it('the seeded forecasts are already consistent with the graph', () => {
    const r = ok(schedule(dv, deps, TODAY));
    for (const a of dv) expect(r.rows[a.id].ef, a.id).toBe(a.status === 'DONE' ? (a.actualEnd ?? a.forecastEnd) : a.forecastEnd);
  });
  it('accepting req-001 late moves 3.7.9 and DV sign-off only; root cause = the external commitment', () => {
    const hero = `${p.id}:A3_7_9`;
    const withExt = dv.map((a) => (a.id === hero ? { ...a, externalFinish: '2026-10-29' } : a));
    const rc = recomputeForecasts(withExt, deps, TODAY, hero, 'dc-req-001');
    if (!rc.ok || !rc.result.ok) throw new Error();
    expect(rc.changes.map((c) => [c.id, c.to])).toEqual([[hero, '2026-10-30'], [`${p.id}:A3_8`, '2026-11-02']]);
    expect(rc.changes.every((c) => c.originId === 'dc-req-001')).toBe(true);
    expect(slippageRootCause(rc.result, 'DV')).toMatchObject({ activityId: hero, driver: 'external' });
    expect(criticalPath(rc.result, 'DV')).toEqual([hero, `${p.id}:A3_8`]);
  });
});
