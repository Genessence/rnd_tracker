// @vitest-environment jsdom
// Workstream 2F acceptance at store level: one template activity seen from My Day (owner) and Team tasks (team),
// completed and undone through the same actions the WorkItemDrawer calls, with the same history from both places.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { findWorkItem, inWindow, itemsByOwner, itemsByTeam, projectProgress, projectScope, workItems } from '../src/domain/workitems';
import { itemHistory } from '../src/features/workitem/history';

const s = () => useStore.getState();
const TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', PID = 'prj-rac-01';
const name = (id: string) => id;

beforeEach(() => s().resetDemo());

describe('work item drawer flows', () => {
  it('assign → visible to owner and team → complete → undo restores status and clears the actual date', () => {
    const p = s().projects.find((x) => x.id === PID)!;
    const act = p.plan!.find((a) => a.status === 'OPEN' && !a.requestId && a.ownerId !== ENG)!;
    const id = `${PID}:${act.activityId}`;
    const before = projectProgress(workItems(s()), p);

    s().setPersona(TL);
    s().assignActivity(PID, act.activityId, ENG);
    const mine = itemsByOwner(workItems(s()), ENG).find((w) => w.storeId === id)!;
    const team = itemsByTeam(workItems(s()), 'rac').find((w) => w.storeId === id)!;
    expect(mine).toEqual(team); // same dates, status, requests: one read model
    const hist = () => itemHistory(findWorkItem(s(), id)!, s(), name);
    // Phase 03: reassignment shows previous → new owner.
    expect(hist()[0]).toMatchObject(act.ownerId ? { text: 'Reassigned', detail: `${act.ownerId} → ${ENG}`, byId: TL } : { text: 'Assigned', detail: `to ${ENG}`, byId: TL });

    s().setPersona(ENG);
    s().completeTask(id);
    expect(findWorkItem(s(), id)).toMatchObject({ status: 'DONE', actual: s().demoToday });
    expect(projectProgress(workItems(s()), s().projects.find((x) => x.id === PID)!).done).toBe(before.done + 1);
    expect(hist()[0].text).toBe('Completed');

    expect(s().reopenWorkItem(id, 'OPEN')).toBe(true);
    expect(findWorkItem(s(), id)).toMatchObject({ status: 'OPEN', actual: null });
    expect(projectProgress(workItems(s()), s().projects.find((x) => x.id === PID)!).done).toBe(before.done);
    expect(hist()[0]).toMatchObject({ text: 'Reopened', detail: 'back to To do' });
  });

  it('a refused action changes nothing (engineer cannot reassign)', () => {
    s().setPersona(ENG);
    const t = s().tasks.find((x) => x.ownerIds.includes(ENG) && x.status !== 'DONE')!;
    expect(s().updateTask(t.id, { ownerIds: [TL] })).toBe(false);
    expect(s().tasks.find((x) => x.id === t.id)!.ownerIds).toEqual(t.ownerIds);
  });

  it('forecast moves show in history with reason and booked department', () => {
    s().setPersona(ENG);
    const t = s().tasks.find((x) => x.ownerIds.includes(ENG) && x.status !== 'DONE')!;
    expect(s().moveForecast('task', t.id, '2026-12-01', 'WAITING_DEPT', undefined, 'dqa')).toBe(true);
    const h = itemHistory(findWorkItem(s(), t.id)!, s(), name)[0];
    expect(h.text).toMatch(/^Forecast .* → 1 Dec/);
    expect(h.detail).toContain('booked to dqa');
  });

  it('windows never repeat overdue, and sub-tasks are work but not project scope', () => {
    const items = workItems(s());
    const today = s().demoToday;
    for (const w of items) if (inWindow(w, 'overdue', today)) expect(['today', 'week', 'month'].some((x) => inWindow(w, x as 'today', today))).toBe(false);
    s().setPersona(TL);
    const p = s().projects.find((x) => x.id === PID)!;
    const act = p.plan!.find((a) => a.status !== 'DONE')!;
    const scope0 = projectScope(workItems(s()), p).length;
    s().createTask({ title: 'Child step', projectId: PID, activityId: `${PID}:${act.activityId}`, ownerIds: [ENG], teamId: 'rac' });
    const child = workItems(s()).find((w) => w.title === 'Child step')!;
    expect(child.childOfActivity).toBe(true);
    expect(itemsByOwner(workItems(s()), ENG)).toContainEqual(child);
    expect(projectScope(workItems(s()), p).length).toBe(scope0);
  });
});
