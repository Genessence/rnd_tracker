// @vitest-environment jsdom
// 2A acceptance: one counting rule for project scope/progress, and effective health (not the deck RAG) everywhere.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { projectHealth } from '../src/domain/health';
import { projectProgress, projectScope, workItems } from '../src/domain/workitems';

const s = () => useStore.getState();
const prj = (id: string) => s().projects.find((p) => p.id === id)!;
const progress = (id: string) => projectProgress(workItems(s()), prj(id));

beforeEach(() => s().resetDemo());

describe('project metrics (2A)', () => {
  it('scope is plan activities when a plan exists, tasks otherwise, none when neither', () => {
    expect(progress('prj-rac-01')).toMatchObject({ basis: 'plan', total: prj('prj-rac-01').plan!.length });
    expect(progress('prj-rac-05')).toMatchObject({ basis: 'tasks', total: s().tasks.filter((t) => t.projectId === 'prj-rac-05').length });
    expect(progress('prj-rac-02')).toMatchObject({ basis: 'none', total: 0, pct: null });
  });

  it('an assigned activity counts once; completing it moves progress; a child task never counts', () => {
    s().setPersona('p-satbir-singh'); // RAC lead
    const before = progress('prj-rac-01');
    const sid = 'prj-rac-01:A3_7_4';
    const tid = s().createTask({ title: 'Child of A3_7_4', ownerIds: ['p-jatin-sharma'], teamId: 'rac', projectId: 'prj-rac-01', stage: 'DV', activityId: sid });
    expect(s().tasks.find((t) => t.id === tid)?.activityId).toBe(sid);
    const items = workItems(s());
    expect(items.filter((w) => w.storeId === sid)).toHaveLength(1);
    expect(projectScope(items, prj('prj-rac-01')).some((w) => w.storeId === tid)).toBe(false);
    expect(progress('prj-rac-01')).toEqual(before);

    s().completeTask(tid);
    expect(progress('prj-rac-01')).toEqual(before);
    s().completeTask(sid);
    expect(progress('prj-rac-01')).toMatchObject({ done: before.done + 1, total: before.total });
  });

  it('health is effective: calculated when dated work exists, the 13 Oct deck only as a labelled fallback', () => {
    // prj-duct-06: no plan, health calculated from its dated tasks (prj-rac-04 now has a demo schedule).
    const calc = projectHealth(prj('prj-duct-06'), s());
    expect(calc).toMatchObject({ source: 'calculated', effective: 'green' });
    expect(projectHealth(prj('prj-rac-02'), s())).toMatchObject({ source: 'deck', effective: prj('prj-rac-02').rag });
  });

  it('weekly export uses effective health, its source and scope progress', async () => {
    const { tables } = await import('../src/features/export/weeklyExport');
    const t = tables(s())[0];
    const col = (name: string) => t.head.indexOf(name);
    const row = (name: string) => t.rows.find((r) => r[col('Project')] === name)!;
    expect(row(prj('prj-duct-06').name)[col('Health')]).toBe('On track');
    expect(row(prj('prj-duct-06').name)[col('Health source')]).toBe('Calculated');
    expect(row(prj('prj-rac-02').name)[col('Health source')]).toBe('13 Oct deck');
    expect(row(prj('prj-rac-02').name)[col('Progress')]).toBe('No schedule');
    expect(String(row(prj('prj-rac-01').name)[col('Progress')])).toMatch(/^\d+\/\d+ activities$/);
  });
});
