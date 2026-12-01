// @vitest-environment jsdom
// Phase 04 (4F integration + 4E health): the dependency scheduler wired into store propagation, health, milestone
// impact, ledger and exceptions.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { projectSchedule, selectExceptions } from '../src/store/selectors';
import { milestoneImpact, projectDependencies, projectHealth } from '../src/domain/health';
import { cascadePlan, groupInbox, headId, propagatePlan } from '../src/domain/rules';
import { isRootCause, ledgerSummary } from '../src/domain/ledger';
import { buildInitialState, DEMO_MODEL_IDS, DEMO_SHARED_ACTIVITY_ID, DEMO_SHARED_REQUEST_ID, HERO_REQUEST_ID, SHOWCASE_PROJECT_ID } from '../src/domain/seed';
import { daysBetween } from '../src/lib/dates';
import type { DateChange } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', DQA = 'p-dqa-lead', ELEC = 'p-neeraj-kumar-electronics';
const proj = (id: string) => s().projects.find((p) => p.id === id)!;
const rac = () => proj(SHOWCASE_PROJECT_ID);
const act = (aid: string, pid = SHOWCASE_PROJECT_ID) => proj(pid).plan!.find((a) => a.activityId === aid)!;
const ref = (aid: string, pid = SHOWCASE_PROJECT_ID) => `${pid}:${aid}`;

/** req-001 accepted at `date` (DQA proposes, the R&D requester accepts). */
const acceptReq001 = (date: string) => {
  s().setPersona(DQA);
  s().acknowledgeRequest(HERO_REQUEST_ID);
  expect(s().commitRequest(HERO_REQUEST_ID, date)).toBe(true);
  s().setPersona(ENG);
  expect(s().acceptRequest(HERO_REQUEST_ID)).toBe(true);
};

beforeEach(() => s().resetDemo());

describe('graphs and stage plan backfill', () => {
  it('prj-rac-01 and the FULL_NPD demo models have a graph; other projects do not', () => {
    const withGraph = s().projects.filter((p) => projectDependencies(p).length).map((p) => p.id);
    // + the FULL_NPD demo schedules (Phase 05, src/domain/demoData.ts); TOOLING / INFRA and imported projects have none.
    expect([...withGraph].sort()).toEqual([SHOWCASE_PROJECT_ID, ...DEMO_MODEL_IDS, 'prj-rac-04', 'prj-cac-06', 'prj-duct-02', 'prj-rac-03', 'prj-cac-01', 'prj-apwd-06', 'prj-duct-09'].sort()); // + 05.1 on-track demo schedules
    const sch = projectSchedule(rac(), s())!;
    expect(sch.stageBasis).toMatchObject({ DV: 'complete' });
    expect(sch.criticalPath.DV).not.toBeNull();
    expect(projectSchedule(proj(DEMO_MODEL_IDS[0]), s())!.stageBasis.PROTO).toBe('none');
    expect(projectSchedule(rac(), s())).toBe(sch); // memoised per project / requests / today
  });

  it('prj-rac-01 gets a stage plan and baseline v1 without any date changing', () => {
    const st = buildInitialState();
    const p = st.projects.find((x) => x.id === SHOWCASE_PROJECT_ID)!;
    expect(p.stagePlan!.map((x) => x.stage)).toEqual(['CE', 'PROTO', 'DV', 'PP', 'MP']);
    expect(p.baselines).toHaveLength(1);
    expect(p.nextMilestoneDate).toBe('2026-10-30');
    expect(p.stagePlan!.find((x) => x.stage === 'DV')).toMatchObject({ committedEnd: '2026-10-30', forecastEnd: '2026-10-30', baselineEnd: '2026-10-30', gateStatus: 'IN_PROGRESS' });
    expect(milestoneImpact(p, st)).toMatchObject({ committed: '2026-10-30', forecast: '2026-10-30', varianceDays: 0, basis: 'complete' });
    // Older saves (no stagePlan) are backfilled the same way on load.
    const { stagePlan: _sp, baselines: _b, ...old } = p;
    void _sp; void _b;
    useStore.setState((x) => ({ projects: x.projects.map((q) => (q.id === p.id ? (old as typeof p) : q)) }));
    const merged = useStore.persist.getOptions().merge!({ ...s() }, s()) as ReturnType<typeof s>;
    expect(merged.projects.find((q) => q.id === p.id)!.stagePlan).toEqual(p.stagePlan);
  });
});

describe('Scenario B: req-001 accepted late on prj-rac-01', () => {
  it('moves 3.7.9 and DV sign-off only, links origins, counts the root once, updates milestone, health and R2', () => {
    const before = structuredClone(rac());
    const healthBefore = projectHealth(rac(), s());
    const n = s().dateChanges.length;
    acceptReq001('2026-10-29');

    expect(act('A3_7_9').forecastEnd).toBe('2026-10-30');
    expect(act('A3_8').forecastEnd).toBe('2026-11-02');
    // Parallel branches and done work unchanged; baselines never move.
    for (const a of rac().plan!) {
      const b = before.plan!.find((x) => x.activityId === a.activityId)!;
      expect([a.baselineStart, a.baselineEnd, a.committedEnd], a.activityId).toEqual([b.baselineStart, b.baselineEnd, b.committedEnd]);
      if (a.activityId !== 'A3_7_9' && a.activityId !== 'A3_8') expect(a.forecastEnd, a.activityId).toBe(b.forecastEnd);
    }
    expect(rac().baselines).toEqual(before.baselines);
    expect(rac().stagePlan!.map((x) => x.baselineEnd)).toEqual(before.stagePlan!.map((x) => x.baselineEnd));

    // DateChanges: root (3.7.9) is the first commitment (no request change → root cause); the follower links to it.
    const mine = s().dateChanges.slice(n);
    const root = mine.find((c) => c.entityId === ref('A3_7_9'))!;
    const follower = mine.find((c) => c.entityId === ref('A3_8'))!;
    expect(root.originId).toBeUndefined();
    expect(follower).toMatchObject({ originId: root.id, reasonCode: 'WAITING_DEPT', attributedTo: root.attributedTo, from: '2026-10-30', to: '2026-11-02' });
    const sum = ledgerSummary(mine, s().dateChanges);
    expect(sum.followOns).toBe(1);
    expect(sum.rootDays).toBe(sum.grossDays - daysBetween(follower.from, follower.to));

    // Projected DV milestone, variance, root cause, critical path; health recomputed.
    const m = milestoneImpact(rac(), s());
    expect(m).toMatchObject({ committed: '2026-10-30', forecast: '2026-11-02', varianceDays: 3, model: 'dependency', basis: 'complete' });
    expect(m.rootCause).toMatchObject({ activityId: ref('A3_7_9'), driver: 'external' });
    expect(m.criticalPath).toEqual([ref('A3_7_9'), ref('A3_8')]);
    expect(m.affected).toContain(ref('A3_8'));
    const h = projectHealth(rac(), s());
    expect(h).toMatchObject({ calculated: 'red', source: 'calculated' });
    expect(h).not.toEqual(healthBefore);
    expect(rac().nextMilestoneDate).toBe('2026-10-30'); // committed milestone never moves with forecasts

    // R2 for the head on DV sign-off; the inbox shows one card for it, not one per moved activity.
    const head = headId(s());
    const headEx = selectExceptions(s()).filter((e) => e.routedToId === head);
    expect(headEx.some((e) => e.ruleId === 'R2' && e.entityId === ref('A3_8'))).toBe(true);
    const groups = groupInbox(headEx, s()).filter((g) => g.items.some((e) => e.entityId === ref('A3_8')));
    expect(groups).toHaveLength(1);
  });

  it('a revision of the accepted commitment links the root to the request change; root-cause days counted once', () => {
    acceptReq001('2026-10-29');
    s().setPersona(DQA);
    const n = s().dateChanges.length;
    expect(s().commitRequest(HERO_REQUEST_ID, '2026-11-03', 'WAITING_DEPT', 'Build late', 'electronics')).toBe(true);
    const mine = s().dateChanges.slice(n);
    const reqChange = mine.find((c) => c.entity === 'request')!;
    const root = mine.find((c) => c.entityId === ref('A3_7_9'))!;
    const follower = mine.find((c) => c.entityId === ref('A3_8'))!;
    expect(root.originId).toBe(reqChange.id);
    expect(follower).toMatchObject({ originId: root.id, attributedTo: 'electronics', to: '2026-11-05' });
    const byId = new Map(s().dateChanges.map((c) => [c.id, c]));
    expect(isRootCause(root, byId)).toBe(true);
    expect(isRootCause(follower, byId)).toBe(false);
    expect(ledgerSummary(mine, s().dateChanges).followOns).toBe(1);
  });
});

describe('moveForecast on a plan activity', () => {
  it('with a graph: only the driven chain follows (sequential cascade would also push the lab branch)', () => {
    s().setPersona(HEAD);
    const before = structuredClone(rac().plan!);
    const n = s().dateChanges.length;
    expect(s().moveForecast('activity', ref('A3_7_2'), '2026-10-27', 'LAB_SLOT', undefined, 'lab')).toBe(true);
    const mine = s().dateChanges.slice(n);
    const moved = mine.map((c) => c.entityId.split(':')[1]);
    expect(moved[0]).toBe('A3_7_2');
    expect(moved.slice(1).every((id) => ['A3_7_3', 'A3_7_4', 'A3_8'].includes(id))).toBe(true);
    expect(moved).toContain('A3_7_3');
    expect(mine.slice(1).every((c) => c.originId === mine[0].id && c.reasonCode === 'WAITING_DEPT' && c.attributedTo === 'lab')).toBe(true);
    for (const id of ['A3_7_5', 'A3_7_6', 'A3_7_7', 'A3_7_8', 'A3_7_9'])
      expect(act(id).forecastEnd, id).toBe(before.find((a) => a.activityId === id)!.forecastEnd);
    // Sequential cascade on the same move would have pushed A3_7_5.. as well.
    const plan = structuredClone(before);
    const i = plan.findIndex((a) => a.activityId === 'A3_7_2');
    plan[i] = { ...plan[i], forecastEnd: '2026-10-27' };
    const seq: DateChange[] = [];
    let k = 0;
    cascadePlan(SHOWCASE_PROJECT_ID, plan, i, 'lab', { byId: HEAD, at: '2026-10-13', nextId: () => `x${++k}` }, seq, 'root');
    expect(seq.map((c) => c.entityId)).toContain(ref('A3_7_5'));
  });

  it('without a graph: the sequential cascade (basis none) as before', () => {
    const st = buildInitialState();
    const plan = structuredClone(st.projects.find((p) => p.id === SHOWCASE_PROJECT_ID)!.plan!);
    const i = plan.findIndex((a) => a.activityId === 'A3_7_2');
    plan[i] = { ...plan[i], forecastEnd: '2026-10-27' };
    let k = 0;
    const ctx = () => ({ byId: HEAD, at: '2026-10-13', nextId: () => `x${++k}` });
    const viaGraphless: DateChange[] = [], viaCascade: DateChange[] = [];
    const a = propagatePlan({ id: 'prj-no-graph', templateId: null }, plan, i, 'lab', ctx(), viaGraphless, 'root', st.requests);
    k = 0;
    const b = cascadePlan('prj-no-graph', plan, i, 'lab', ctx(), viaCascade, 'root');
    expect(a).toEqual(b);
    expect(viaGraphless).toEqual(viaCascade);
    expect(viaGraphless.length).toBeGreaterThan(3);
  });

  it('an activity outside the graph (FULL_NPD model in Proto) still cascades sequentially', () => {
    s().setPersona(HEAD);
    const id = DEMO_MODEL_IDS[0];
    const open = proj(id).plan!.filter((a) => a.stage === 'PROTO' && a.status !== 'DONE');
    const n = s().dateChanges.length;
    expect(s().moveForecast('activity', ref(open[0].activityId, id), '2027-01-29', 'SUPPLIER', undefined, 'sourcing')).toBe(true);
    const mine = s().dateChanges.slice(n);
    expect(mine.length).toBeGreaterThan(1);
    expect(mine.slice(1).every((c) => c.originId === mine[0].id && c.note?.startsWith('Follows'))).toBe(true);
  });
});

describe('delivery releases the external constraint', () => {
  it('after receipt is confirmed the commitment no longer drives 3.7.9, and a pull-in is not pushed back', () => {
    acceptReq001('2026-10-29');
    expect(projectSchedule(rac(), s())!.result.ok && (projectSchedule(rac(), s())!.result as { rows: Record<string, { driver: string }> }).rows[ref('A3_7_9')].driver).toBe('external');
    s().setPersona(DQA);
    expect(s().deliverRequest(HERO_REQUEST_ID)).toBe(true);
    s().setPersona(ENG);
    expect(s().confirmDelivery(HERO_REQUEST_ID, true)).toBe(true);
    expect(act('A3_7_9').status).not.toBe('DONE'); // no auto-completion of engineering work
    s().setPersona(HEAD);
    expect(s().moveForecast('activity', ref('A3_7_9'), '2026-10-21', 'SCOPE')).toBe(true);
    const sch = projectSchedule(rac(), s())!;
    if (!sch.result.ok) throw new Error();
    expect(sch.result.rows[ref('A3_7_9')]).toMatchObject({ ef: '2026-10-21', driver: 'estimate' });
    expect(act('A3_7_9').forecastEnd).toBe('2026-10-21');
  });
});

describe('shared support request (Request.affects) on the demo models', () => {
  it('a revision moves both models; only the primary consumer is a root cause', () => {
    s().setPersona(ELEC);
    expect(s().commitRequest(DEMO_SHARED_REQUEST_ID, '2026-11-25')).toBe(true);
    s().setPersona(TL);
    expect(s().acceptRequest(DEMO_SHARED_REQUEST_ID)).toBe(true);
    s().setPersona(ELEC);
    const n = s().dateChanges.length;
    expect(s().commitRequest(DEMO_SHARED_REQUEST_ID, '2026-12-02', 'FIRMWARE', 'Second drop', 'electronics')).toBe(true);
    for (const id of DEMO_MODEL_IDS) expect(act(DEMO_SHARED_ACTIVITY_ID, id).forecastEnd).toBe('2026-12-03');
    const mine = s().dateChanges.slice(n);
    const byId = new Map(s().dateChanges.map((c) => [c.id, c]));
    const consumers = mine.filter((c) => c.entityId.endsWith(`:${DEMO_SHARED_ACTIVITY_ID}`));
    expect(consumers).toHaveLength(2);
    expect(consumers.filter((c) => isRootCause(c, byId))).toHaveLength(1);
    // Every follower links to its own model's root move: root-cause days = the primary consumer's move only.
    for (const c of mine.filter((x) => x.entity === 'activity' && !consumers.includes(x)))
      expect(consumers.map((x) => x.id)).toContain(c.originId);
    const primary = consumers.find((c) => isRootCause(c, byId))!;
    expect(ledgerSummary(mine, s().dateChanges).rootDays).toBe(daysBetween(primary.from, primary.to));
  });
});

