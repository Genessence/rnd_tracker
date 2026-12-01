// @vitest-environment jsdom
// Phase 05.1: appearance, semantic colour mapping, Dashboard analytics, Control Tower banner and persona banners.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../src/store/store';
import { APPEARANCE_KEY, applyTheme, readAppearance, resolveTheme, setAppearance } from '../src/app/theme';
import { loadScenario } from '../src/app/scenarios';
import { DELIVERABLE_STATUS, RAG_STATUS, stageRailModel, TASK_STATUS } from '../src/design/domain';
import { buildProjectRows, filterRows, healthBucket, NO_FILTER } from '../src/features/project/views/rows';
import {
  blockerAgeing, commitmentReliability, dependencyKpis, delayByDepartment, deliveryCounts, healthCounts, milestoneRows, projectsLink,
  recordedGateClosures, scopeRequests, stageCounts, teamHealth,
} from '../src/features/dashboard/model';
import { bannerModel } from '../src/features/tower/TowerPage';
import { approvalsBanner, labBanner, myDayBanner, teamBanner } from '../src/features/banners';
import { workItems } from '../src/domain/workitems';
import { ledgerSummary } from '../src/domain/ledger';
import { groupInbox, headId } from '../src/domain/rules';
import { categoryOf } from '../src/domain/describe';
import { selectExceptions } from '../src/store/selectors';
import { canAccessRoute } from '../src/domain/access';

const s = () => useStore.getState();
const rowsFor = (id = 'p-mahender') => buildProjectRows(s(), id);
beforeEach(() => { s().resetDemo(); localStorage.removeItem(APPEARANCE_KEY); });

describe('appearance', () => {
  it('defaults to Light; invalid saved values recover to Light', () => {
    expect(readAppearance()).toBe('light');
    localStorage.setItem(APPEARANCE_KEY, 'calm');
    expect(readAppearance()).toBe('light');
  });

  it('Light, Dark and System set data-theme; System follows the OS preference', () => {
    setAppearance('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe('dark');
    setAppearance('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q.includes('dark'), media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
    setAppearance('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    mm.mockRestore();
  });

  it('is a UI preference: persona switch, Reset demo and scenario loading never change it', () => {
    setAppearance('dark');
    s().setPersona('p-jatin-sharma');
    s().resetDemo();
    loadScenario('s03');
    expect(localStorage.getItem(APPEARANCE_KEY)).toBe('dark');
    expect(JSON.stringify(s())).not.toMatch(/appearance/);
    applyTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

describe('semantic colours', () => {
  it('health, completion and approval map to the right families; unknown is never green', () => {
    expect(RAG_STATUS.green).toEqual({ label: 'On track', tone: 'success' });
    expect(RAG_STATUS.amber.tone).toBe('warning');
    expect(RAG_STATUS.red).toEqual({ label: 'Delayed', tone: 'danger' });
    expect(TASK_STATUS.DONE.tone).toBe('success');
    expect(TASK_STATUS.IN_PROGRESS.tone).toBe('info');
    expect(DELIVERABLE_STATUS.APPROVED.tone).toBe('success');
    const rows = rowsFor();
    const deckGreen = rows.filter((r) => r.health.source === 'deck' && r.health.effective === 'green' && r.group !== 'ON_HOLD');
    for (const r of deckGreen) expect(healthBucket(r)).toBe('unknown');
    for (const r of rows.filter((x) => x.group === 'ON_HOLD')) expect(healthBucket(r)).toBe('hold');
  });

  it('stage rail: plan-backed completion is green, deck-inferred completion is shown neutral', () => {
    const inferred = stageRailModel({ stage: 'DV' });
    expect(inferred.segments[0]).toMatchObject({ state: 'completed', inferred: true });
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const planned = stageRailModel({ stage: p.stage, stagePlan: p.stagePlan, nextMilestone: p.nextMilestone });
    expect(planned.segments[0]).toMatchObject({ state: 'completed', inferred: false });
  });
});

describe('dashboard analytics', () => {
  it('health, stage and team counts reconcile with each other and with the filtered project list', () => {
    const rows = rowsFor();
    const k = healthCounts(rows);
    expect(k.green + k.amber + k.red + k.hold + k.unknown + k.stopped).toBe(k.total);
    expect(stageCounts(rows).reduce((n, x) => n + x.n, 0)).toBe(rows.length);
    const teams = teamHealth(rows);
    expect(teams.reduce((n, t) => n + t.total, 0)).toBe(rows.length);
    for (const t of teams) expect(Object.values(t.counts).reduce((a, b) => a + b, 0)).toBe(t.total);
    // Drill-down: the Projects page runs filterRows on the same rows, so every bucket count equals its list.
    for (const b of ['green', 'amber', 'red', 'unknown'] as const) expect(filterRows(rows, { ...NO_FILTER, health: b }, s().demoToday)).toHaveLength(k[b]);
    expect(filterRows(rows, { ...NO_FILTER, stage: 'ON_HOLD' }, s().demoToday)).toHaveLength(k.hold);
    expect(projectsLink({ team: 'rac' }, { health: 'green' })).toBe('#/projects?team=rac&health=green');
    // No project counted twice.
    expect(new Set(rows.map((r) => r.p.id)).size).toBe(rows.length);
  });

  it('team filter scopes every count to that team', () => {
    const rows = filterRows(rowsFor(), { ...NO_FILTER, team: 'rac' }, s().demoToday);
    expect(rows.every((r) => r.p.teamId === 'rac')).toBe(true);
    expect(teamHealth(rows).map((t) => t.teamId)).toEqual(['rac']);
    const reqs = scopeRequests(s().requests, rows, { ...NO_FILTER, team: 'rac' });
    expect(reqs.every((r) => (r.projectId && rows.some((x) => x.p.id === r.projectId)) || r.fromTeamId === 'rac' || r.toId === 'rac')).toBe(true);
  });

  it('delivery counts use project scope only: a child task is never counted with its parent activity', () => {
    const rows = rowsFor();
    const items = workItems(s());
    const d = deliveryCounts(rows, items, s().demoToday);
    const children = items.filter((w) => w.childOfActivity).length;
    expect(children).toBeGreaterThan(0);
    expect(d.open + d.completed).toBe(d.scope);
    expect(d.scope).toBeLessThan(items.length);
  });

  it('milestones without a schedule are never shown with a variance', () => {
    const ms = milestoneRows(rowsFor());
    for (const m of ms.filter((x) => !x.scheduled)) expect(m.variance).toBeNull();
    expect(ms.some((m) => m.scheduled && (m.variance ?? 0) > 0)).toBe(true);
  });

  it('root-cause delay is counted once: department root totals equal the ledger root-cause days', () => {
    const all = s().dateChanges;
    const by = delayByDepartment(all, all);
    expect(by.reduce((n, r) => n + r.root, 0)).toBe(ledgerSummary(all, all).rootDays);
  });

  it('dependencies, ageing and reliability come from request records; missing history is reported as none', () => {
    const reqs = s().requests;
    const k = dependencyKpis(reqs, s().demoToday);
    expect(blockerAgeing(reqs, s().demoToday).reduce((n, b) => n + b.n, 0)).toBe(k.blocking);
    expect(k.overdue).toBeGreaterThan(0);
    const rel = commitmentReliability(reqs);
    expect(rel.onFirst).toBeLessThanOrEqual(rel.delivered);
    expect(rel.onLatest).toBeLessThanOrEqual(rel.delivered);
    expect(recordedGateClosures(rowsFor(), s().decisions, s().clearedExceptions)).toEqual([]); // no gate closed in the tool yet
  });

  it('route access: head, Management and team leads; not engineers or DQA', () => {
    for (const id of ['p-mahender', 'p-management-lead', 'p-satbir-singh', 'p-dhiraj-gupta']) expect(canAccessRoute(s(), id, '/dashboard')).toBe(true);
    for (const id of ['p-jatin-sharma', 'p-dqa-lead']) expect(canAccessRoute(s(), id, '/dashboard')).toBe(false);
  });

  it('Management reading the Dashboard changes nothing', () => {
    s().setPersona('p-management-lead');
    const before = JSON.stringify({ p: s().projects, r: s().requests, d: s().decisions });
    healthCounts(rowsFor('p-management-lead'));
    deliveryCounts(rowsFor('p-management-lead'), workItems(s()), s().demoToday);
    expect(JSON.stringify({ p: s().projects, r: s().requests, d: s().decisions })).toBe(before);
  });
});

describe('Control Tower banner', () => {
  const counts = () => {
    const ds = s();
    const head = headId(ds);
    const open = selectExceptions(ds).filter((e) => e.routedToId === head);
    const groups = groupInbox(open, ds);
    const by = (f: string) => groups.filter((g) => categoryOf(g.lead, ds.decisions) === f).length;
    return { groups: groups.length, milestones: by('MILESTONE'), dates: by('DATES'), gates: by('GATES'), resource: by('RESOURCE'), other: by('OTHER') };
  };
  it('counts the grouped queue once per issue; danger when a milestone is at risk; parts add up', () => {
    const c = counts();
    const m = bannerModel(c)!;
    expect(m.title).toBe(`${c.groups} decisions need your attention`);
    expect(c.milestones + c.dates + c.gates + c.resource + c.other).toBe(c.groups);
    expect(m.tone).toBe(c.milestones ? 'danger' : 'warning');
    expect(m.detail).toContain(`${c.milestones} milestone risk`);
  });
  it('routine-only queues are a warning; an empty queue shows no banner', () => {
    expect(bannerModel({ groups: 2, milestones: 0, dates: 1, gates: 1, resource: 0, other: 0 })!.tone).toBe('warning');
    expect(bannerModel({ groups: 0, milestones: 0, dates: 0, gates: 0, resource: 0, other: 0 })).toBeNull();
  });
});

describe('persona banners', () => {
  it('team, engineer, approvals and lab banners say what is waiting, or nothing', () => {
    expect(teamBanner(['unassigned', 'unassigned', 'approval', 'recovery'], false)).toMatchObject({ title: '4 items require your intervention', detail: '2 unassigned activities · 1 approval · 1 recovery action', tone: 'warning' });
    expect(teamBanner(['overdue'], false)!.tone).toBe('danger');
    expect(teamBanner(['incoming', 'incoming', 'approval'], true)).toMatchObject({ title: '2 requests awaiting your response', action: 'Review incoming requests' });
    expect(teamBanner([], false)).toBeNull();
    expect(myDayBanner({ overdue: 2, dueToday: 1 })).toMatchObject({ title: '2 overdue activities', tone: 'danger' });
    expect(myDayBanner({ overdue: 0, dueToday: 3 })).toMatchObject({ title: '3 activities due today', tone: 'info' });
    expect(myDayBanner({ overdue: 0, dueToday: 0 })).toBeNull();
    expect(approvalsBanner({ deliverables: 3, gates: 1 })).toMatchObject({ title: '4 approvals pending', detail: '3 deliverable reviews · 1 gate approval' });
    expect(approvalsBanner({ deliverables: 0, gates: 0 })).toBeNull();
    expect(labBanner(1)!.title).toBe('1 booking conflict requires resolution');
    expect(labBanner(0)).toBeNull();
  });
});

describe('robust date display', () => {
  it('a missing or malformed date shows "–" instead of crashing the page (Invalid time value)', async () => {
    const { fmtShort, fmtDay, fmtLong, addDays, addWorkingDays } = await import('../src/lib/dates');
    for (const bad of ['', undefined, null, 'not-a-date']) {
      expect(fmtShort(bad as string)).toBe('–');
      expect(fmtDay(bad as string)).toBe('–');
      expect(fmtLong(bad as string)).toBe('–');
    }
    expect(addDays('', 3)).toBe('');
    expect(addWorkingDays('bad', 2)).toBe('');
    expect(fmtShort('2026-10-13')).toBe('13 Oct');
  });
});
