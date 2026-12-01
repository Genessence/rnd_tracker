// @vitest-environment jsdom
// Phase 03 / 3C: My Day groups (precedence, each item once), view horizons and the dependency summary.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { itemsByOwner, workItems, type WorkItem } from '../src/domain/workitems';
import { commitmentText, dependencyOf, groupMyDay, groupOf, GROUP_ORDER } from '../src/features/myday/groups';
import type { Request } from '../src/domain/types';

const s = () => useStore.getState();
const ENG = 'p-jatin-sharma', TODAY = '2026-10-13';
const base = { status: 'OPEN', waitingOn: null, forecast: TODAY, actual: null, priority: 'NORMAL', title: 'x' } as const;
const item = (key: string, p: Partial<WorkItem>) => ({ ...base, key, storeId: key, ...p }) as WorkItem;

beforeEach(() => s().resetDemo());

describe('my day groups', () => {
  const items = [
    item('done', { status: 'DONE', actual: TODAY }),
    item('doneOld', { status: 'DONE', actual: '2026-10-01' }),
    item('blockedLate', { status: 'BLOCKED', forecast: '2026-10-01' }),
    item('waiting', { waitingOn: { kind: 'DEPT', id: 'dqa' }, forecast: '2026-10-20' }),
    item('late', { forecast: '2026-10-05' }),
    item('today', {}),
    item('week', { forecast: '2026-10-16' }),
    item('later', { forecast: '2026-11-30' }),
  ];
  it('precedence: completed today > blocked > overdue > today > upcoming; blocked keeps overdue', () => {
    expect(groupOf(items[2], TODAY)).toBe('blocked');
    const all = groupMyDay(items, TODAY, 'all');
    expect(all.done.map((w) => w.key)).toEqual(['done']);
    expect(all.blocked.map((w) => w.key)).toEqual(['blockedLate', 'waiting']);
    expect(all.overdue.map((w) => w.key)).toEqual(['late']);
    expect(all.today.map((w) => w.key)).toEqual(['today']);
    expect(all.upcoming.map((w) => w.key)).toEqual(['week', 'later']);
    const keys = GROUP_ORDER.flatMap((g) => all[g].map((w) => w.key));
    expect(new Set(keys).size).toBe(keys.length); // each item once
  });
  it('views set the horizon', () => {
    const t = groupMyDay(items, TODAY, 'today');
    expect(t.blocked.map((w) => w.key)).toEqual(['blockedLate']);
    expect(t.upcoming).toHaveLength(0);
    expect(groupMyDay(items, TODAY, 'week').upcoming.map((w) => w.key)).toEqual(['week']);
  });
  it('Urgent and High sort first within a group', () => {
    const g = groupMyDay([item('a', { forecast: '2026-10-14' }), item('b', { forecast: '2026-10-15', priority: 'URGENT' })], TODAY, 'all');
    expect(g.upcoming.map((w) => w.key)).toEqual(['b', 'a']);
  });
  it('the engineer’s seed items all land in exactly one group', () => {
    const mine = itemsByOwner(workItems(s()), ENG);
    const all = groupMyDay(mine, TODAY, 'all');
    const n = GROUP_ORDER.reduce((k, g) => k + all[g].length, 0);
    expect(n).toBe(mine.filter((w) => w.status !== 'DONE' || w.actual === TODAY).length);
  });
});

describe('dependency summary', () => {
  const req = (p: Partial<Request>) => ({ id: 'r1', toId: 'dqa', toKind: 'DEPT', status: 'COMMITTED', committedDate: '2026-10-20', requestedDate: '2026-10-18', ...p }) as Request;
  it('a proposed date is not a commitment; accepted and revised are', () => {
    expect(commitmentText(req({}))).toBe('Proposed 20 Oct, not accepted');
    expect(commitmentText(req({ status: 'ACCEPTED' }))).toBe('Accepted 20 Oct');
    expect(commitmentText(req({ status: 'ACCEPTED' }), [{ entity: 'request', entityId: 'r1', field: 'committed' } as never])).toBe('Revised 20 Oct');
    expect(commitmentText(req({ status: 'OPEN', committedDate: null }))).toBe('Needed 18 Oct');
  });
  it('names the department, request phase and awaiting receipt', () => {
    const teams = s().teams;
    const w = item('w', { waitingOn: { kind: 'DEPT', id: 'dqa', requestId: 'r1' } });
    expect(dependencyOf(w, [req({ status: 'ACCEPTED' })], teams)).toMatchObject({ to: 'DQA', phase: 'ACCEPTED', commitment: 'Accepted 20 Oct', awaitingReceipt: false });
    expect(dependencyOf(w, [req({ status: 'DONE' })], teams)).toMatchObject({ awaitingReceipt: true });
    expect(dependencyOf(item('free', {}), [], teams)).toBeNull();
  });
});
