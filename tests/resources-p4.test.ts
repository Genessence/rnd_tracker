// @vitest-environment jsdom
// Phase 04 (4J): allocation context (personLoadSummary), R5 Rebalance, per-item reassign with history.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { actionsFor } from '../src/domain/describe';
import { personLoadSummary } from '../src/domain/resources';
import { isItemOpen, itemsByTeam, workItems } from '../src/domain/workitems';
import { workloadRows } from '../src/features/team/model';
import type { Exception } from '../src/domain/types';

const s = () => useStore.getState();
const as = (id: string) => s().setPersona(id);
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', ENG2 = 'p-abhishek-sharma';
const r5 = (personId: string, routedToId: string): Exception => ({
  id: `R5:${personId}:test`, ruleId: 'R5', entityId: personId, teamId: 'rac', title: 'overloaded', detail: 'Load 12 / 12 pts', since: '2026-09-28', routedToId,
});

beforeEach(() => { s().resetDemo(); as(TL); });

describe('personLoadSummary', () => {
  it('matches the Workload table (points, open, blocked) and counts projects', () => {
    const all = workItems(s());
    const row = workloadRows(s().people, 'rac', all, itemsByTeam(all, 'rac'), s().demoToday).find((r) => r.person.id === ENG)!;
    const l = personLoadSummary(s(), ENG);
    expect(l.points).toBe(row.points);
    expect(l.capacity).toBe(s().settings.r5WeeklyCapacity);
    expect(l.over).toBe(l.points > l.capacity);
    const mine = all.filter((w) => isItemOpen(w) && w.ownerIds.includes(ENG));
    expect(l.open).toBe(mine.length);
    expect(l.projects).toBe(new Set(mine.map((w) => w.projectId).filter(Boolean)).size);
  });
});

describe('R5 Rebalance', () => {
  it('is the primary R5 decision', () => {
    expect(actionsFor(r5(ENG, TL), [])[0].action).toBe('REBALANCE');
  });

  it('creates a resource review for the team lead, linked to the person, and reassigns nothing', () => {
    const owned = () => workItems(s()).filter((w) => w.ownerIds.includes(ENG)).length;
    const before = owned();
    const ex = r5(ENG, TL);
    expect(s().decideException(ex, 'REBALANCE', 'Move two DV items')).toBe(true);
    const c = s().clearedExceptions[ex.id];
    expect(c.mode).toBe('monitor');
    const t = s().tasks.find((x) => x.id === c.followUpTaskId)!;
    expect(t.title).toBe("Rebalance Jatin Sharma's workload");
    expect(t.ownerIds).toEqual([TL]);
    expect(t.followUpOf).toBe(ENG);
    expect(owned()).toBe(before);
    expect(s().actionLog.some((l) => l.action === 'EXCEPTION_REBALANCE' && l.entityId === ex.id)).toBe(true);
  });

  it('a leader overloaded (routed to the head): the review goes to that leader', () => {
    as(HEAD);
    const ex = r5(TL, HEAD);
    expect(s().decideException(ex, 'REBALANCE', '')).toBe(true);
    const t = s().tasks.find((x) => x.id === s().clearedExceptions[ex.id].followUpTaskId)!;
    expect(t.ownerIds).toEqual([TL]);
    expect(s().notifications.some((n) => n.toId === TL && n.text.startsWith('Rebalance'))).toBe(true);
  });

  it('refused on anything but R5, and for someone it is not routed to (nothing changes)', () => {
    const n = s().tasks.length;
    expect(s().decideException({ ...r5(ENG, TL), ruleId: 'R7', entityId: s().tasks[0].id }, 'REBALANCE', '')).toBe(false);
    as(ENG);
    expect(s().decideException(r5(ENG, TL), 'REBALANCE', '')).toBe(false);
    expect(s().tasks.length).toBe(n);
  });
});

describe('per-item reassign', () => {
  it('lead moves one owner share of a task, history recorded; an engineer is refused', () => {
    const t = s().tasks.find((x) => x.teamId === 'rac' && x.status !== 'DONE' && x.ownerIds.includes(ENG))!;
    s().updateTask(t.id, { ownerIds: t.ownerIds.map((o) => (o === ENG ? ENG2 : o)) });
    expect(s().tasks.find((x) => x.id === t.id)!.ownerIds).toContain(ENG2);
    expect(s().actionLog.at(-1)).toMatchObject({ action: 'TASK_UPDATE', entityId: t.id });
    expect(s().actionLog.at(-1)!.note).toContain(`→`);
    as(ENG);
    expect(s().updateTask(t.id, { ownerIds: [ENG] }) as unknown).toBe(false);
    expect(s().tasks.find((x) => x.id === t.id)!.ownerIds).toContain(ENG2);
  });

  it('lead reassigns a plan activity (logged prev → new)', () => {
    s().assignActivity('prj-rac-01', 'A3_7_7', ENG2);
    expect(s().projects.find((p) => p.id === 'prj-rac-01')!.plan!.find((a) => a.activityId === 'A3_7_7')!.ownerId).toBe(ENG2);
    expect(s().actionLog.at(-1)).toMatchObject({ action: 'ACTIVITY_ASSIGN', note: `p-suraj-mehta→${ENG2}` });
  });
});
