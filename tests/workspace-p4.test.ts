// @vitest-environment jsdom
// Phase 04 (4D, 4A): activity hierarchy and filters, project requests, history from state only, tab aliases,
// and the programme page rendering programmeRollup data.
import { render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { workItems } from '../src/domain/workitems';
import { programmeRollup } from '../src/domain/milestones';
import {
  activityTree, filterTree, NO_ACTIVITY_FILTER, projectHistory, projectRequests, relatedModelRequests,
} from '../src/features/project/workspace/model';
import { normaliseTab } from '../src/features/project/workspace/params';
import { ProgrammePage } from '../src/features/programme/ProgrammePage';

const s = () => useStore.getState();
const PID = 'prj-rac-01', HEAD = 'p-mahender';
const proj = (id = PID) => s().projects.find((p) => p.id === id)!;
beforeEach(() => s().resetDemo());

describe('activity hierarchy', () => {
  it('groups stage → subStage in plan order, every activity exactly once', () => {
    const p = proj();
    const tree = activityTree(p.plan!, p.stagePlan!.map((e) => e.stage));
    expect(tree.map((n) => n.stage)).toEqual(['CE', 'PROTO', 'DV', 'PP', 'MP']);
    expect(tree.reduce((k, n) => k + n.count, 0)).toBe(p.plan!.length);
    const dv = tree.find((n) => n.stage === 'DV')!;
    expect(dv.groups[0].name).toBe(p.plan!.find((a) => a.stage === 'DV')!.subStage);
    expect(dv.groups.flatMap((g) => g.acts).map((a) => a.activityId)).toEqual(p.plan!.filter((a) => a.stage === 'DV').map((a) => a.activityId));
  });

  it('filters by stage, assignee, status and unassigned', () => {
    const p = proj();
    const items = new Map(workItems(s()).map((w) => [w.storeId, w]));
    const tree = activityTree(p.plan!);
    const today = s().demoToday;
    const count = (f: Partial<typeof NO_ACTIVITY_FILTER>) => filterTree(tree, items, PID, { ...NO_ACTIVITY_FILTER, ...f }, today).reduce((k, n) => k + n.count, 0);
    expect(count({})).toBe(p.plan!.length);
    expect(count({ stage: 'DV' })).toBe(p.plan!.filter((a) => a.stage === 'DV').length);
    expect(count({ status: 'DONE' })).toBe(p.plan!.filter((a) => a.status === 'DONE').length);
    const owner = p.plan!.find((a) => a.ownerId)!.ownerId!;
    expect(count({ owner })).toBe(p.plan!.filter((a) => a.ownerId === owner).length);
    const act = p.plan!.find((a) => a.status === 'OPEN')!;
    s().setPersona(HEAD);
    useStore.setState((st) => ({ projects: st.projects.map((x) => (x.id !== PID ? x : { ...x, plan: x.plan!.map((a) => (a.activityId === act.activityId ? { ...a, ownerId: undefined } : a)) })) }));
    const items2 = new Map(workItems(s()).map((w) => [w.storeId, w]));
    const un = filterTree(activityTree(proj().plan!), items2, PID, { ...NO_ACTIVITY_FILTER, flag: 'unassigned' }, today);
    expect(un.flatMap((n) => n.groups.flatMap((g) => g.acts)).map((a) => a.activityId)).toEqual([act.activityId]);
    expect(filterTree(tree, items2, PID, { ...NO_ACTIVITY_FILTER, owner: '-' }, today).flatMap((n) => n.groups.flatMap((g) => g.acts)).length).toBe(1);
  });
});

describe('requests on a project', () => {
  it('includes shared requests via affects and lists sibling-model requests separately', () => {
    const a = proj('prj-tdodu-30'), b = proj('prj-tdodu-50');
    expect(projectRequests(b, s().requests, s().tasks).map((r) => r.id)).toContain('req-tdodu-sw'); // via affects only
    expect(relatedModelRequests(a, s().projects, s().requests, s().tasks).map((r) => r.id)).not.toContain('req-tdodu-sw');
  });
});

describe('project history', () => {
  it('derives events only from state: baselines, decisions, date changes, log', () => {
    const p = proj();
    const ev = projectHistory(p, s());
    const ids = new Set([...s().actionLog.map((l) => `log:${l.id}`), ...(p.baselines ?? []).map((b) => `baseline:${b.version}`),
      ...s().dateChanges.map((c) => `dc:${c.id}`), ...s().decisions.flatMap((d) => [`dec:${d.id}`, `dec:${d.id}:out`])]);
    for (const e of ev) expect(ids.has(e.source)).toBe(true);
    expect(ev.some((e) => e.kind === 'baseline')).toBe(true);
    // Empty state: only what the project itself stores (baselines).
    expect(projectHistory(p, { actionLog: [], decisions: [], dateChanges: [], tasks: [] }).map((e) => e.kind)).toEqual((p.baselines ?? []).map(() => 'baseline'));
    // A real action adds exactly its own event.
    s().setPersona(HEAD);
    expect(s().holdProject(PID, 'Customer paused')).toBe(true);
    const after = projectHistory(proj(), s());
    expect(after.length).toBe(ev.length + 1);
    expect(after[0]).toMatchObject({ kind: 'hold', text: 'Put on hold', detail: 'Customer paused', byId: HEAD });
  });
});

describe('workspace tabs', () => {
  it('normalises tab params, keeping old links working', () => {
    expect(normaliseTab(null)).toBe('overview');
    expect(normaliseTab('plan')).toBe('activities');
    expect(normaliseTab('gate')).toBe('gates');
    expect(normaliseTab('timeline')).toBe('timeline');
    expect(normaliseTab('nonsense')).toBe('overview');
  });
});

describe('programme page', () => {
  it('renders the roll-up: models, overall status with method, shared blockers', () => {
    s().setPersona(HEAD);
    const prog = s().programmes!.find((x) => x.id === 'prg-tdodu')!;
    const roll = programmeRollup(prog, s());
    render(createElement(MemoryRouter, null, createElement(ProgrammePage, { programmeId: prog.id })));
    expect(screen.getByRole('heading', { level: 1, name: prog.name })).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Models' });
    expect(within(table).getAllByRole('row').length).toBe(roll.models.length + 1);
    for (const m of roll.models) expect(within(table).getByRole('link', { name: m.modelName! })).toBeTruthy();
    expect(screen.getByText(/Worst health of the active models/)).toBeTruthy();
    for (const b of roll.sharedBlockers) expect(screen.getByText(b.title)).toBeTruthy();
    expect(roll.sharedBlockers.map((b) => b.requestId)).toContain('req-tdodu-sw');
  });
});
