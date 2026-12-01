// @vitest-environment jsdom
// Phase 02 / 2A + 2B foundations: unified work items and simulated permissions.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { canAccessRoute, check } from '../src/domain/access';
import { findWorkItem, inWindow, itemLoad, itemsByOwner, projectProgress, refFromStoreId, refKey, workItems } from '../src/domain/workitems';
import { personLoad } from '../src/domain/metrics';
import { weekStart } from '../src/lib/dates';

const s = () => useStore.getState();
beforeEach(() => s().resetDemo());

describe('unified work items', () => {
  it('one item per task and per plan activity, with collision-free keys', () => {
    const items = workItems(s());
    const activities = s().projects.reduce((n, p) => n + (p.plan?.length ?? 0), 0);
    expect(items.length).toBe(s().tasks.length + activities);
    expect(new Set(items.map((w) => w.key)).size).toBe(items.length);
    expect(refKey({ kind: 'task', id: 'tsk-011' })).not.toBe(refKey({ kind: 'activity', projectId: 'tsk', activityId: '011' }));
    expect(refFromStoreId('prj-rac-01:A3_7_9')).toEqual({ kind: 'activity', projectId: 'prj-rac-01', activityId: 'A3_7_9' });
    expect(refFromStoreId('tsk-011')).toEqual({ kind: 'task', id: 'tsk-011' });
  });

  it('reads the authoritative entities: completing an activity shows everywhere at once', () => {
    const id = 'prj-rac-01:A3_7_9';
    const owner = findWorkItem(s(), id)!.ownerIds[0];
    expect(itemsByOwner(workItems(s()), owner).some((w) => w.storeId === id)).toBe(true);
    s().setPersona(owner);
    s().completeTask(id);
    expect(findWorkItem(s(), id)!.status).toBe('DONE');
    expect(workItems(s()).filter((w) => w.storeId === id)).toHaveLength(1);
  });

  it('load over work items equals the existing personLoad (no double counting)', () => {
    const ws = weekStart(s().demoToday);
    const items = workItems(s());
    for (const p of s().people.slice(0, 40)) expect(itemLoad(items, p.id, ws)).toBe(personLoad(s().tasks, p.id, ws, s().projects));
  });

  it('project progress uses plan scope; child tasks of an activity never count as scope', () => {
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const before = projectProgress(workItems(s()), p);
    expect(before.basis).toBe('plan');
    expect(before.total).toBe(p.plan!.length);
    s().createTask({ title: 'Child of 3.7.9', projectId: p.id, ownerIds: [s().currentPersonId] });
    useStore.setState((st) => ({ tasks: st.tasks.map((t) => (t.title === 'Child of 3.7.9' ? { ...t, activityId: 'prj-rac-01:A3_7_9' } : t)) }));
    expect(projectProgress(workItems(s()), p).total).toBe(before.total);
  });

  it('time windows do not repeat overdue items in today / month', () => {
    const today = s().demoToday;
    const items = workItems(s());
    const overdue = items.filter((w) => inWindow(w, 'overdue', today));
    expect(overdue.length).toBeGreaterThan(0);
    for (const w of overdue) {
      expect(inWindow(w, 'today', today)).toBe(false);
      expect(inWindow(w, 'month', today)).toBe(false);
    }
  });
});

describe('simulated permissions', () => {
  it('routes: only the head and management open the Control Tower; ledger for leads and above', () => {
    expect(canAccessRoute(s(), 'p-mahender', '/tower')).toBe(true);
    expect(canAccessRoute(s(), 'p-management-lead', '/tower')).toBe(true);
    expect(canAccessRoute(s(), 'p-jatin-sharma', '/tower')).toBe(false);
    expect(canAccessRoute(s(), 'p-jatin-sharma', '/ledger')).toBe(false);
    expect(canAccessRoute(s(), 'p-dqa-lead', '/ledger')).toBe(true);
  });

  it('an engineer cannot move someone else\'s forecast; the refusal changes nothing', () => {
    const t = s().tasks.find((x) => !x.ownerIds.includes('p-jatin-sharma') && x.status !== 'DONE')!;
    s().setPersona('p-jatin-sharma');
    const changes = s().dateChanges.length;
    expect(check(s(), 'p-jatin-sharma', 'moveForecast', { item: findWorkItem(s(), t.id) }).ok).toBe(false);
    expect(s().moveForecast('task', t.id, '2026-12-01', 'WAITING_DEPT')).toBe(false);
    expect(s().dateChanges.length).toBe(changes);
    expect(s().tasks.find((x) => x.id === t.id)!.forecastDate).toBe(t.forecastDate);
  });

  it('an engineer cannot decide the head\'s exceptions or stop a project', () => {
    s().setPersona('p-jatin-sharma');
    const d = s().decisions.find((x) => x.status === 'PENDING' && !x.approverId)!;
    const ex = { id: `R3:${d.id}`, ruleId: 'R3' as const, entityId: d.id, teamId: d.teamId, title: d.title, detail: '', since: d.raisedOn, routedToId: 'p-mahender' };
    expect(s().decideException(ex, 'DECIDE', '')).toBe(false);
    expect(s().decisions.find((x) => x.id === d.id)!.status).toBe('PENDING');
    expect(s().clearedExceptions[ex.id]).toBeUndefined();
  });

  it('management is read-only: no state, email or notification changes', () => {
    s().setPersona('p-management-lead');
    const before = { t: s().tasks.length, e: s().emails.length, n: s().notifications.length, r: s().requests.length, a: s().actionLog.length };
    expect(s().createTask({ title: 'x' })).toBe(false);
    expect(s().createRequest({ toId: 'dqa', toKind: 'DEPT', title: 'x' })).toBe(false);
    expect(s().createProject({ name: 'x', teamId: 'rac', startDate: '2026-10-14', engineerIds: [] })).toBe(false);
    expect({ t: s().tasks.length, e: s().emails.length, n: s().notifications.length, r: s().requests.length, a: s().actionLog.length }).toEqual(before);
  });

  it('a team lead cannot create work for another team; can for their own', () => {
    s().setPersona('p-satbir-singh');
    expect(check(s(), 'p-satbir-singh', 'createWorkItem', { teamId: 'cac', ownerIds: ['p-nishu-kumar'] }).ok).toBe(false);
    const own = s().people.find((p) => p.teamId === 'rac' && p.role === 'ENGINEER')!;
    expect(check(s(), 'p-satbir-singh', 'createWorkItem', { teamId: 'rac', ownerIds: [own.id] }).ok).toBe(true);
  });
});
