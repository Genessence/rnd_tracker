// @vitest-environment jsdom
// Phase 04 (4G): timeline scale math, bars from stored dates (not schedule rows), dependency links only for real edges,
// driving path only where a stage graph is complete, portfolio timeline rows = list rows.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { projectSchedule } from '../src/domain/health';
import { makeScale, dateRange, PX_PER_DAY } from '../src/features/timeline/scale';
import { activityBars, stageSegments, visibleLinks, predecessorsOf } from '../src/features/timeline/bars';
import { drivingIds } from '../src/features/project/workspace/Timeline';
import { timelineRows } from '../src/features/project/views/ProjectTimeline';
import { buildProjectRows, filterRows, NO_FILTER } from '../src/features/project/views/rows';
import type { StagePlan } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender';
beforeEach(() => s().resetDemo());

describe('scale', () => {
  it('maps calendar days to x at week and month zoom; bars include the end day', () => {
    const w = makeScale('2026-10-05', '2026-11-01', 'week');
    expect(w.x('2026-10-05')).toBe(0);
    expect(w.x('2026-10-12')).toBe(7 * PX_PER_DAY.week);
    expect(w.width).toBe(28 * PX_PER_DAY.week);
    expect(w.bar('2026-10-05', '2026-10-05')).toEqual({ x: 0, w: PX_PER_DAY.week });
    expect(w.ticks.map((t) => t.date)).toEqual(['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']); // Mondays
    const m = makeScale('2026-09-20', '2026-12-10', 'month');
    expect(m.pxPerDay).toBe(PX_PER_DAY.month);
    expect(m.x('2026-10-01')).toBe(11 * 4);
    expect(m.ticks.map((t) => t.date)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
  });
  it('fit spreads the range over the width, with a floor', () => {
    expect(makeScale('2026-01-01', '2026-01-10', 'fit', 1000).pxPerDay).toBe(100);
    expect(makeScale('2020-01-01', '2030-01-01', 'fit', 100).pxPerDay).toBe(0.5);
    expect(dateRange([null, '2026-10-10', '2026-10-01'], 2)).toEqual({ start: '2026-09-29', end: '2026-10-12' });
    expect(dateRange([])).toBeNull();
  });
});

describe('bars use stored dates', () => {
  it('an overdue open activity keeps its stored forecast even though the schedule row lifts it to today', () => {
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const later = '2026-11-20'; // open DV work is overdue by then
    const ps = projectSchedule(p, { requests: s().requests, demoToday: later })!;
    const a = p.plan!.find((x) => x.status !== 'DONE' && x.forecastEnd < later && ps.result.ok && ps.result.rows[`${p.id}:${x.activityId}`].ef !== x.forecastEnd)!;
    expect(a).toBeTruthy();
    const b = activityBars(a);
    expect(b.forecast.to).toBe(a.forecastEnd);
    expect(b.baseline).toEqual({ from: a.baselineStart, to: a.baselineEnd });
    expect(b.committed).toBe(a.committedEnd);
    const done = p.plan!.find((x) => x.status === 'DONE' && x.actualEnd)!;
    expect(activityBars(done).forecast.to).toBe(done.actualEnd);
    expect(activityBars(done).actual).toBe(done.actualEnd);
  });
  it('stage segments come from the stagePlan; skipped stages get no bars; no stage plan = no schedule', () => {
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const segs = stageSegments(p);
    expect(segs.map((x) => x.stage)).toEqual(p.stagePlan!.map((x) => x.stage));
    expect(segs[0].baseline).toEqual({ from: p.stagePlan![0].baselineStart, to: p.stagePlan![0].baselineEnd });
    const skipped = { stagePlan: p.stagePlan!.map((e): StagePlan => (e.stage === 'PP' ? { ...e, applicability: 'SKIPPED' } : e)) };
    const pp = stageSegments(skipped).find((x) => x.stage === 'PP')!;
    expect([pp.forecast, pp.baseline, pp.committed]).toEqual([null, null, null]);
    expect(stageSegments({})).toEqual([]);
  });
});

describe('dependencies and driving path', () => {
  it('links are drawn only for real edges with both ends shown', () => {
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const deps = projectSchedule(p, s())!.deps;
    expect(deps.length).toBeGreaterThan(0);
    expect(visibleLinks(deps, () => true)).toEqual(deps);
    const dvOnly = (id: string) => p.plan!.find((a) => `${p.id}:${a.activityId}` === id)?.stage === 'DV';
    expect(visibleLinks(deps, (id) => !dvOnly(id))).toEqual([]);
    expect(predecessorsOf(deps, `${p.id}:A3_8`).length).toBe(3);
    const noGraph = s().projects.find((x) => !x.plan?.length)!;
    expect(projectSchedule(noGraph, s())).toBeNull();
  });
  it('driving path only for stages whose graph is complete', () => {
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const ps = projectSchedule(p, s())!;
    const ids = drivingIds(ps.criticalPath, ps.result);
    expect(ids.size).toBeGreaterThan(0);
    for (const id of ids) expect(p.plan!.find((a) => `${p.id}:${a.activityId}` === id)!.stage).toBe('DV');
    const none = Object.fromEntries(Object.keys(ps.criticalPath).map((k) => [k, null]));
    expect(drivingIds(none, ps.result).size).toBe(0);
  });
});

describe('portfolio timeline', () => {
  it('shows exactly the filtered list rows', () => {
    const all = buildProjectRows(s(), HEAD);
    for (const f of [NO_FILTER, { ...NO_FILTER, team: 'rac' }, { ...NO_FILTER, health: 'red' as const }]) {
      const list = filterRows(all, f, s().demoToday);
      const tl = timelineRows(list, s().demoToday);
      expect(tl.length).toBe(list.length);
      expect(new Set(tl.map((r) => r.p.id))).toEqual(new Set(list.map((r) => r.p.id)));
    }
  });
});
