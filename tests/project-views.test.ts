// @vitest-environment jsdom
// Workstream 3G / 3F: shared project rows, board grouping and order, permission scope, labelled StageRail, view preference.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { stageRailModel } from '../src/design/domain';
import { selectExceptions } from '../src/store/selectors';
import {
  BOARD_GROUPS, boardGroup, buildProjectRows, byBoardOrder, filterRows, groupRows, NO_FILTER, readView, writeView,
} from '../src/features/project/views/rows';
import { healthCounts } from '../src/features/dashboard/model';
import type { Project } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma';
const rows = (who = HEAD) => buildProjectRows(s(), who);

beforeEach(() => s().resetDemo());

describe('board grouping', () => {
  it('puts every project in exactly one column and the counts reconcile with the list', () => {
    const all = rows();
    const g = groupRows(all, s().demoToday);
    expect([...g.keys()]).toEqual(BOARD_GROUPS); // full lifecycle, empty columns included
    const ids = [...g.values()].flat().map((r) => r.p.id);
    expect(ids.length).toBe(all.length);
    expect(new Set(ids).size).toBe(all.length);
    // same for a filtered collection (one data source for list and board)
    const f = filterRows(all, { ...NO_FILTER, team: 'rac' }, s().demoToday);
    expect([...groupRows(f, s().demoToday).values()].reduce((n, l) => n + l.length, 0)).toBe(f.length);
  });

  it('precedence: stopped > on hold > track > rail stage', () => {
    const p = { stage: 'DV', onHold: false } as Project;
    expect(boardGroup(p)).toBe('DV');
    expect(boardGroup({ ...p, stage: 'TOOLING' })).toBe('TOOLING');
    expect(boardGroup({ ...p, onHold: true, heldFromStage: 'DV' })).toBe('ON_HOLD');
    expect(boardGroup({ ...p, stage: 'ON_HOLD', onHold: false })).toBe('ON_HOLD');
    expect(boardGroup({ ...p, onHold: true, stopped: true })).toBe('STOPPED');
    expect(boardGroup({ ...p, stage: 'INFRA', stopped: true })).toBe('STOPPED');
  });

  it('orders each column deterministically: red, at risk, approaching milestone, rest, then name', () => {
    const today = s().demoToday;
    const a = groupRows(rows(), today);
    const b = groupRows([...rows()].reverse(), today);
    for (const g of BOARD_GROUPS) {
      expect(a.get(g)!.map((r) => r.p.id)).toEqual(b.get(g)!.map((r) => r.p.id));
      const ranks = a.get(g)!.map((r) => (r.health.effective === 'red' ? 0 : r.health.effective === 'amber' ? 1 : 2));
      expect(ranks).toEqual([...ranks].sort());
    }
    expect([...rows()].sort(byBoardOrder(today))[0].health.effective).toBe('red');
  });

  it('a gate Go moves the project to the next column with no board state', () => {
    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== 'prj-rac-01' ? p
      : { ...p, plan: p.plan!.map((a) => (a.stage === p.stage && (a.kind === 'approval' || a.kind === 'documentation') ? { ...a, status: 'DONE' as const, deliverable: { mandatory: true, status: 'APPROVED' as const, revision: 1, history: [] } } : a)) })) }));
    const col = () => rows().find((r) => r.p.id === 'prj-rac-01')!.group;
    expect(col()).toBe('DV');
    s().setPersona(TL);
    const id = s().requestGate('prj-rac-01')!;
    const ex = () => selectExceptions(s()).find((e) => e.entityId === id)!;
    s().setPersona('p-dqa-lead');
    s().decideException(ex(), 'DECIDE', '');
    s().setPersona(HEAD);
    expect(col()).toBe('DV'); // co-approval alone does not move it
    expect(s().decideException(ex(), 'DECIDE', '')).toBe(true);
    expect(col()).toBe('PP');
  });
});

describe('permission scope', () => {
  it('engineers see only projects they are on; leads and the head see all', () => {
    const total = s().projects.length;
    expect(rows(HEAD)).toHaveLength(total);
    expect(rows(TL)).toHaveLength(total);
    const mine = rows(ENG);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(total);
    const me = s().people.find((p) => p.id === ENG)!;
    expect(mine.every((r) => r.p.teamId === me.teamId || r.p.ownerId === ENG
      || s().tasks.some((t) => t.projectId === r.p.id && t.ownerIds.includes(ENG))
      || (r.p.plan ?? []).some((a) => a.ownerId === ENG))).toBe(true);
  });
});

describe('filters and portfolio counts', () => {
  it('stage filter uses the board group; unknown health means deck fallback', () => {
    const all = rows();
    const today = s().demoToday;
    expect(filterRows(all, { ...NO_FILTER, stage: 'ON_HOLD' }, today).every((r) => r.group === 'ON_HOLD')).toBe(true);
    expect(filterRows(all, { ...NO_FILTER, health: 'unknown' }, today).every((r) => r.health.source === 'deck')).toBe(true);
    expect(filterRows(all, { ...NO_FILTER, q: 'mhi 2028' }, today).map((r) => r.p.id)).toContain('prj-rac-01');
  });

  it('health buckets (Phase 05.1, moved from Portfolio to the Dashboard) add up to the total; deck-only health is Unknown, never On track', () => {
    const r = rows();
    const k = healthCounts(r);
    expect(k.green + k.amber + k.red + k.hold + k.unknown + k.stopped).toBe(k.total);
    expect(r.filter((x) => x.health.source === 'deck' && x.group !== 'ON_HOLD' && x.group !== 'STOPPED')).toHaveLength(k.unknown);
    expect(filterRows(r, { ...NO_FILTER, health: 'green' }, s().demoToday).every((x) => x.health.source !== 'deck' && x.group !== 'ON_HOLD')).toBe(true);
    expect(filterRows(r, { ...NO_FILTER, health: 'green' }, s().demoToday)).toHaveLength(k.green);
  });
});

describe('labelled StageRail', () => {
  it('names the current stage and every segment state', () => {
    const m = stageRailModel({ stage: 'DV' });
    expect(m.name).toBe('DV');
    expect(m.segments.map((x) => x.state)).toEqual(['completed', 'completed', 'current', 'upcoming', 'upcoming']);
    expect(m.summary).toMatch(/^Stage: DV\. CE completed, Proto completed, DV current/);
  });
  it('held, stopped, skipped and track variants', () => {
    expect(stageRailModel({ stage: 'DV', onHold: true }).name).toBe('DV · On hold');
    expect(stageRailModel({ stage: 'ON_HOLD', heldFromStage: 'PROTO' }).segments[1].state).toBe('held');
    expect(stageRailModel({ stage: 'ON_HOLD' }).name).toBe('On hold');
    expect(stageRailModel({ stage: 'PP', stopped: true }).segments[3].state).toBe('stopped');
    expect(stageRailModel({ stage: 'PP', skipped: ['DV'] }).segments[2].state).toBe('skipped');
    const t = stageRailModel({ stage: 'TOOLING', trackStep: 1 });
    expect(t.name).toBe('Tooling · Trial');
    expect(t.segments.map((x) => x.label)).toEqual(['Design', 'Trial', 'Approval']);
  });
});

describe('view preference', () => {
  it('persists per key and falls back on bad values', () => {
    localStorage.clear();
    expect(readView('k')).toBe('list');
    writeView('k', 'board');
    expect(readView('k')).toBe('board');
    localStorage.setItem('k', 'timeline'); // Phase 04: a real view now
    expect(readView('k')).toBe('timeline');
    localStorage.setItem('k', 'gantt');
    expect(readView('k')).toBe('list');
  });
});

describe('Portfolio page (render)', () => {
  it('renders read-only for Management: project exploration only (KPIs and reporting moved to the Dashboard in 05.1)', async () => {
    const { render, screen, fireEvent, cleanup } = await import('@testing-library/react');
    const { createElement } = await import('react');
    const { MemoryRouter } = await import('react-router-dom');
    const { PortfolioPage } = await import('../src/features/portfolio/PortfolioPage');
    localStorage.clear();
    const mgmt = s().people.find((p) => p.teamId === 'management')!;
    s().setPersona(mgmt.id);
    render(createElement(MemoryRouter, null, createElement(PortfolioPage)));
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Portfolio health' })).toBeNull();
    expect(screen.getByRole('table', { name: 'Projects' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /new project/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    expect(screen.getByRole('region', { name: 'Project board' })).toBeTruthy();
    expect(readView('ct.portfolio.view')).toBe('board');
    expect(screen.queryByText('Root-cause delays by department')).toBeNull();
    cleanup();
  }, 30_000); // full render of 60 rows + reporting is slow under a parallel suite
});
