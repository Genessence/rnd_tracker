// @vitest-environment jsdom
// Phase 02 / 2D: date semantics, commitment approval, undo completion, project health, delay ledger.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { milestoneImpact, projectHealth } from '../src/domain/health';
import { daysLostByDepartment, inPeriod, ledgerSummary, periodStart } from '../src/domain/ledger';
import type { DateChange, Project } from '../src/domain/types';
import { defaultSettings } from '../src/domain/seed';

const s = () => useStore.getState();
const task = (id: string) => s().tasks.find((t) => t.id === id)!;
const hero = () => s().projects.find((p) => p.id === 'prj-rac-01')!;
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma';

beforeEach(() => s().resetDemo());

const baselines = () => [
  ...s().tasks.map((t) => `${t.id}=${t.baselineDate}`),
  ...s().projects.flatMap((p) => (p.plan ?? []).map((a) => `${p.id}:${a.activityId}=${a.baselineStart}/${a.baselineEnd}`)),
];

describe('date semantics', () => {
  it('baseline never changes across forecast moves (with cascade), extensions and accept-date', () => {
    const before = baselines();
    s().setPersona(TL);
    s().raiseAsk({ kind: 'DATE_EXTENSION', title: 'Grill lock', ask: 'Vendor late', taskId: 'tsk-004', proposedDate: '2026-10-20' }); // TL self-approves
    expect(task('tsk-004').committedDate).toBe('2026-10-20');
    s().setPersona(ENG);
    expect(s().moveForecast('task', 'tsk-011', '2026-10-28', 'SUPPLIER')).toBe(true);
    s().setPersona(HEAD);
    const open = hero().plan!.findIndex((a, i, all) => a.stage === 'DV' && a.status !== 'DONE' && all[i + 1]?.status !== 'DONE');
    const a = hero().plan![open];
    expect(s().moveForecast('activity', `prj-rac-01:${a.activityId}`, '2026-11-20', 'TOOLING', undefined, 'electronics')).toBe(true);
    s().setPersona(HEAD);
    const r1 = selectExceptions(s()).find((e) => e.entityId === `prj-rac-01:${a.activityId}` && e.routedToId === HEAD)!;
    expect(s().decideException(r1, 'ACCEPT_DATE', '')).toBe(true);
    expect(baselines()).toEqual(before);
  });

  it('forecast revision records previous, new, reason, note, attribution, actor and demo date; committed is untouched', () => {
    s().setPersona(ENG);
    expect(s().moveForecast('task', 'tsk-011', '2026-10-22', 'DESIGN_CHANGE')).toBe(false); // note required
    expect(s().moveForecast('task', 'tsk-011', '2026-10-22', 'DESIGN_CHANGE', 'Grill redesign', 'rac')).toBe(true);
    const c = s().dateChanges.find((x) => x.entityId === 'tsk-011' && x.field === 'forecast')!;
    expect(c).toMatchObject({ from: '2026-10-16', to: '2026-10-22', reasonCode: 'DESIGN_CHANGE', note: 'Grill redesign', attributedTo: 'rac', byId: ENG, at: '2026-10-13' });
    expect(task('tsk-011')).toMatchObject({ forecastDate: '2026-10-22', committedDate: '2026-10-16', baselineDate: '2026-10-16' }); // forecast (unapproved) vs committed
  });

  it('reason catalogue covers the client list', () => {
    const codes = s().reasonCodes.map((r) => r.code);
    expect(codes).toEqual(expect.arrayContaining(['SUPPLIER', 'TEST_FAIL', 'DESIGN_CHANGE', 'WAITING_DEPT', 'CUSTOMER', 'CAPACITY', 'SCOPE', 'LAB_SLOT', 'BIS_CERT', 'TOOLING', 'FIRMWARE', 'RESOURCE_LEAVE']));
  });
});

describe('commitment approval routing', () => {
  it('TL approves inside the milestone; past the milestone only the head can accept the new date', () => {
    s().setPersona(ENG);
    const ask = s().raiseAsk({ kind: 'DATE_EXTENSION', title: 'x', ask: 'y', taskId: 'tsk-004', proposedDate: '2026-10-27' });
    expect(selectExceptions(s()).find((e) => e.entityId === ask)!.routedToId).toBe(TL);
    const ask2 = s().raiseAsk({ kind: 'DATE_EXTENSION', title: 'x', ask: 'y', taskId: 'tsk-004', proposedDate: '2026-11-03' });
    expect(selectExceptions(s()).find((e) => e.entityId === ask2)!.routedToId).toBe(HEAD);

    s().setPersona(TL);
    s().moveForecast('task', 'tsk-011', '2026-11-20', 'SUPPLIER'); // past the 30 Oct milestone
    const r1 = selectExceptions(s()).find((e) => e.ruleId === 'R1' && e.entityId === 'tsk-011' && e.routedToId === TL)!;
    expect(s().decideException(r1, 'ACCEPT_DATE', '')).toBe(false);
    expect(task('tsk-011').committedDate).toBe('2026-10-16');
    s().setPersona(HEAD);
    const r2 = selectExceptions(s()).find((e) => e.ruleId === 'R2' && e.entityId === 'tsk-011' && e.routedToId === HEAD)!;
    expect(s().decideException(r2, 'ACCEPT_DATE', '')).toBe(true);
    expect(task('tsk-011')).toMatchObject({ committedDate: '2026-11-20', baselineDate: '2026-10-16' });
  });
});

describe('undo completion', () => {
  it('reopen restores the previous status and clears the actual date (task and activity)', () => {
    s().setPersona(HEAD);
    s().updateTask('tsk-004', { status: 'IN_PROGRESS' });
    s().completeTask('tsk-004');
    expect(task('tsk-004')).toMatchObject({ status: 'DONE', doneDate: '2026-10-13' });
    expect(s().reopenWorkItem('tsk-004')).toBe(true);
    expect(task('tsk-004').status).toBe('IN_PROGRESS');
    expect(task('tsk-004').doneDate).toBeUndefined();
    expect(s().actionLog.at(-1)).toMatchObject({ action: 'TASK_REOPEN', entityId: 'tsk-004' });
    expect(s().reopenWorkItem('tsk-004')).toBe(false); // not done any more

    const a = hero().plan!.find((x) => x.stage === 'DV' && x.status === 'OPEN')!;
    const id = `prj-rac-01:${a.activityId}`;
    s().completeTask(id);
    expect(s().reopenWorkItem(id, 'OPEN')).toBe(true);
    const back = hero().plan!.find((x) => x.activityId === a.activityId)!;
    expect(back.status).toBe('OPEN');
    expect(back.actualEnd).toBeUndefined();
  });
});

describe('project health (one selector)', () => {
  const base: Project = { id: 'p1', name: 'P1', teamId: 'rac', stage: 'DV', onHold: false, nextMilestone: 'DV closure', nextMilestoneDate: '2026-10-30', rag: 'red', ownerId: 'lead' };
  const hs = (tasks: { forecastDate: string }[] = []) => ({ demoToday: '2026-10-13', settings: defaultSettings(),
    tasks: tasks.map((t, i) => ({ id: `t${i}`, title: 'T', teamId: 'rac', projectId: 'p1', ownerIds: ['e'], size: 'S' as const, status: 'OPEN' as const,
      baselineDate: t.forecastDate, committedDate: t.forecastDate, forecastDate: t.forecastDate, lastUpdatedAt: '2026-10-13', source: 'user' as const })) });

  it('dated work is calculated (deck RAG ignored); override sits beside it; no dated work is unknown and falls back to the deck', () => {
    expect(projectHealth(base, hs([{ forecastDate: '2026-10-20' }]))).toMatchObject({ calculated: 'green', effective: 'green', source: 'calculated' });
    const ov = { ...base, ragOverride: { rag: 'amber' as const, note: 'Customer slip', byId: 'h', at: '2026-10-13' } };
    expect(projectHealth(ov, hs([{ forecastDate: '2026-11-02' }]))).toMatchObject({ calculated: 'red', override: 'amber', effective: 'amber', source: 'override' });
    expect(projectHealth(base, hs())).toMatchObject({ calculated: 'unknown', effective: 'red', source: 'deck' });
    expect(projectHealth({ ...base, onHold: true }, hs([{ forecastDate: '2026-10-20' }])).source).toBe('hold');
    expect(projectHealth({ ...base, stopped: true }, hs()).source).toBe('stopped');
    // A passed milestone with open work is red (open work cannot finish before today).
    expect(projectHealth({ ...base, nextMilestoneDate: '2026-10-01' }, hs([{ forecastDate: '2026-09-30' }])).calculated).toBe('red');
  });

  it('every seed project gets a health without being touched; untouched projects with dated work are calculated', () => {
    const all = s().projects.map((p) => [p, projectHealth(p, s())] as const);
    expect(all.some(([, h]) => h.source === 'calculated')).toBe(true);
    for (const [p, h] of all) {
      if (h.source === 'deck') expect(h).toMatchObject({ calculated: 'unknown', effective: p.rag });
      if (h.calculated === 'unknown') expect(h.effective).toBe(p.rag); // never shown green without dated work
    }
  });

  it('milestone impact: forecast moves never change the committed milestone', () => {
    s().setPersona(ENG);
    s().moveForecast('task', 'tsk-011', '2026-11-06', 'SUPPLIER');
    const m = milestoneImpact(hero(), s());
    expect(m).toMatchObject({ committed: '2026-10-30', model: 'dependency', basis: 'complete' }); // Phase 04: prj-rac-01 DV has the demo dependency graph
    expect(m.varianceDays).toBeGreaterThanOrEqual(7);
    expect(m.affected).toContain('tsk-011');
    expect(hero().nextMilestoneDate).toBe('2026-10-30');
  });
});

describe('delay ledger', () => {
  it('a cascade keeps the full trail (originId) but department attribution counts the root cause once', () => {
    s().setPersona(HEAD);
    const before = s().dateChanges.length;
    const i = hero().plan!.findIndex((a, k, all) => a.stage === 'DV' && a.status !== 'DONE' && all[k + 1]?.status !== 'DONE');
    const a = hero().plan![i];
    expect(s().moveForecast('activity', `prj-rac-01:${a.activityId}`, '2026-12-15', 'TOOLING', undefined, 'electronics')).toBe(true);
    const mine = s().dateChanges.slice(before);
    const root = mine[0];
    expect(mine.length).toBeGreaterThan(1);
    expect(mine.slice(1).every((c) => c.originId === root.id)).toBe(true);
    const bucket = daysLostByDepartment(mine).find((b) => b.key === 'electronics')!;
    expect(bucket.count).toBe(1);
    const sum = ledgerSummary(mine);
    expect(sum.rootDays).toBe(bucket.days);
    expect(sum.grossDays).toBeGreaterThan(sum.rootDays);
    expect(sum.followOns).toBe(mine.length - 1);
  });

  it('request propagation links item moves to the request change and still counts them as the root cause', () => {
    s().setPersona('p-dqa-lead');
    s().acknowledgeRequest('req-001');
    s().commitRequest('req-001', '2026-10-15');
    s().setPersona(ENG);
    s().acceptRequest('req-001');
    s().setPersona('p-dqa-lead');
    const before = s().dateChanges.length;
    expect(s().commitRequest('req-001', '2026-10-20', 'WAITING_DEPT', 'Build late', 'electronics')).toBe(true);
    const mine = s().dateChanges.slice(before);
    const reqChange = mine.find((c) => c.entity === 'request')!;
    expect(mine.filter((c) => c.entity !== 'request').every((c) => c.originId === reqChange.id)).toBe(true);
    expect(daysLostByDepartment(mine)).toEqual([{ key: 'electronics', days: 10, count: 2 }]);
  });

  it('periods are relative to the demo clock, not a fixed date', () => {
    const c = (at: string): DateChange => ({ id: at, entity: 'task', entityId: 't', field: 'forecast', from: '2026-10-01', to: '2026-10-05', reasonCode: 'SUPPLIER', byId: 'x', at });
    const list = [c('2026-10-13'), c('2026-10-14'), c('2026-10-20')];
    expect(periodStart('7d', '2026-10-20')).toBe('2026-10-14');
    expect(inPeriod(list, '7d', '2026-10-20').map((x) => x.at)).toEqual(['2026-10-14', '2026-10-20']);
    expect(inPeriod(list, 'all', '2026-10-20')).toHaveLength(3);
    expect(inPeriod(list, '7d', '2026-10-13').map((x) => x.at)).toEqual(['2026-10-13']);
  });
});
