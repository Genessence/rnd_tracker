// @vitest-environment jsdom
// Phase 03 / 3I: role navigation, landing pages, one active item per location, route permissions.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { activeNavKey, navFor } from '../src/app/nav';
import { homeOf, PERSONAS } from '../src/app/personas';
import { canAccessRoute } from '../src/domain/access';

const s = () => useStore.getState();
beforeEach(() => s().resetDemo());
const labels = (id: string) => navFor(s(), id).map((n) => n.label);

describe('role navigation', () => {
  it('each persona gets its own menu', () => {
    // Phase 05.1: Dashboard for the head, team leads, supporting leads and Management; menu order per the 05.1 spec.
    expect(labels('p-mahender')).toEqual(['Control Tower', 'Dashboard', 'Projects', 'Approvals', 'Requests', 'Teams', 'Delay ledger', 'Meetings', 'Labs']);
    expect(labels('p-satbir-singh')).toEqual(['Team workspace', 'Dashboard', 'My Day', 'Projects', 'Team tasks', 'Requests', 'Workload', 'Delay ledger', 'Meetings', 'Labs']);
    expect(labels('p-jatin-sharma')).toEqual(['My Day', 'My projects', 'My requests', 'Meetings']);
    expect(labels('p-dhiraj-gupta')).toEqual(['Team workspace', 'Dashboard', 'Incoming requests', 'Team tasks', 'My Day', 'Projects', 'Workload', 'Labs']);
    expect(labels('p-dqa-lead')).toEqual(['Approvals', 'My Day', 'Requests', 'Projects', 'Delay ledger']);
    expect(labels('p-management-lead')).toEqual(['Dashboard', 'Portfolio', 'Delay ledger']);
    expect(labels('p-deepak-kumar')[0]).toBe('Labs'); // lab lead coordinates test slots
  });

  it('every persona lands on a route it may open, and every menu item is openable', () => {
    for (const p of PERSONAS) {
      expect(canAccessRoute(s(), p.id, homeOf(p.id))).toBe(true);
      for (const n of navFor(s(), p.id)) expect(canAccessRoute(s(), p.id, n.to.split('?')[0])).toBe(true);
    }
    expect(homeOf('p-dqa-lead')).toBe('/approvals');
    expect(homeOf('p-management-lead')).toBe('/dashboard');
    for (const id of ['p-jatin-sharma', 'p-dqa-lead']) expect(canAccessRoute(s(), id, '/dashboard')).toBe(false);
    expect(homeOf('p-dhiraj-gupta')).toBe('/team/electronics');
  });

  it('items sharing a route are told apart by query: exactly one is active', () => {
    const items = navFor(s(), 'p-satbir-singh');
    expect(activeNavKey(items, '/team/rac', '')).toBe('/team/rac');
    expect(activeNavKey(items, '/team/rac', '?view=tasks')).toBe('/team/rac?view=tasks');
    expect(activeNavKey(items, '/team/rac', '?view=workload')).toBe('/team/rac?view=workload');
    expect(activeNavKey(items, '/projects/prj-rac-01', '')).toBe('/projects');
    const elec = navFor(s(), 'p-dhiraj-gupta');
    expect(activeNavKey(elec, '/requests', '?queue=incoming')).toBe('/requests?queue=incoming');
    expect(activeNavKey(elec, '/outbox', '')).toBeNull();
  });
});
