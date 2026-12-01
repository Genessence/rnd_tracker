// @vitest-environment jsdom
// Phase 04 (4K): project reviews (agenda + review facts from shared state), MOM publishing once, weekly export scope.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { buildAgenda, draftMom, endMeeting, projectReview, publishMom, scheduleMeeting, type NewMeeting } from '../src/sim/teams';
import { tables, toCsv } from '../src/features/export/weeklyExport';
import { canSeeProject } from '../src/domain/access';
import { itemsByOwner, itemsByProject, itemsByTeam, workItems } from '../src/domain/workitems';
import { selectHeadInbox, selectMyTasks } from '../src/store/selectors';

const s = () => useStore.getState();
const as = (id: string) => s().setPersona(id);
const TL = 'p-satbir-singh', ENG = 'p-jatin-sharma';
const mtg: NewMeeting = { title: 'DV review', projectId: 'prj-rac-01', stage: 'DV', attendeeIds: [ENG, TL], date: '2026-10-16', time: '10:00', weekly: false };

beforeEach(() => s().resetDemo());

describe('project reviews', () => {
  it('agenda starts with the upcoming milestone and lists pending decisions from shared state', () => {
    const rv = projectReview(s(), 'prj-rac-01', 'DV')!;
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    expect(rv.milestone).toBe(p.nextMilestone);
    expect(rv.committed).toBe(p.nextMilestoneDate);
    const agenda = buildAgenda({ projectId: 'prj-rac-01', stage: 'DV' });
    expect(agenda[0].text.startsWith(`Milestone: ${p.nextMilestone} `)).toBe(true);
    expect(agenda.filter((a) => a.text.startsWith('Decision: ')).length).toBe(rv.decisions.length);
    expect(agenda.filter((a) => a.text.startsWith('Open request: ')).length).toBe(rv.blockers.length);
  });

  it('a pending decision on the project appears in the review and the agenda', () => {
    as(TL);
    s().raiseAsk({ kind: 'DECISION', title: 'Pick the DV compressor', ask: 'A or B', projectId: 'prj-rac-01' });
    expect(projectReview(s(), 'prj-rac-01')!.decisions.map((d) => d.title)).toContain('Pick the DV compressor');
    expect(buildAgenda({ projectId: 'prj-rac-01' }).some((a) => a.text === 'Decision: Pick the DV compressor')).toBe(true);
  });
});

describe('MOM publishing', () => {
  it('creates each task once; re-publishing is refused; tasks show in My Day, Team tasks and the project', () => {
    as(TL);
    const id = scheduleMeeting(mtg);
    endMeeting(id);
    const momId = draftMom(id);
    expect(publishMom(momId)).toBe(true);
    const created = s().tasks.filter((t) => t.momId === momId);
    expect(created.length).toBeGreaterThan(0);
    const n = s().tasks.length;
    expect(publishMom(momId)).toBe(false);
    expect(s().tasks.length).toBe(n);
    const items = workItems(s());
    for (const t of created) {
      expect(itemsByProject(items, 'prj-rac-01').some((w) => w.storeId === t.id)).toBe(true);
      expect(itemsByTeam(items, t.teamId).some((w) => w.storeId === t.id)).toBe(true);
      for (const o of t.ownerIds) {
        expect(selectMyTasks(s(), o).some((x) => x.id === t.id)).toBe(true);
        expect(itemsByOwner(items, o).some((w) => w.storeId === t.id)).toBe(true);
      }
    }
  });
});

describe('weekly export', () => {
  it('head: every live project, pending decisions = head inbox', () => {
    const t = tables(s());
    const by = (name: string) => t.find((x) => x.name === name)!;
    expect(by('Projects').rows.length).toBe(s().projects.length);
    expect(by('Pending decisions').rows.length).toBe(selectHeadInbox(s()).length);
    expect(by('Stage milestones').rows.some((r) => r[0] === 'MHI 2028 BEE line-up (5 models)' && r[1] === 'DV')).toBe(true);
    expect(t.every((x) => x.rows.every((r) => r.length === x.head.length))).toBe(true);
    expect(toCsv(s())).toContain('Gate readiness');
  });

  it("an engineer's export covers only the projects they can see", () => {
    as(ENG);
    const visible = s().projects.filter((p) => canSeeProject(s(), ENG, p)).map((p) => p.name);
    const t = tables(s());
    expect(t[0].rows.map((r) => r[1]).sort()).toEqual([...visible].sort());
    expect(visible.length).toBeLessThan(s().projects.length);
    const names = new Set(visible);
    for (const r of t.find((x) => x.name === 'Major blockers')!.rows) if (r[1]) expect(names.has(String(r[1]))).toBe(true);
  });
});
