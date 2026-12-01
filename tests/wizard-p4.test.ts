// @vitest-environment jsdom
// Phase 04 (4C) creation wizard: wizard state → createProjectDraft / publishProject, drafts out of the active views,
// stage-plan-aware StageRail.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { stageRailModel } from '../src/design/domain';
import { buildProjectRows, draftProjects, groupRows } from '../src/features/project/views/rows';
import {
  assignedCount, emptyState, fromDraft, pendingApprovals, stepErrors, suggestAssignments, toDraftInput, type WizardState,
} from '../src/features/project/create/model';
import type { StagePlan } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma';
const proj = (id: string) => s().projects.find((p) => p.id === id)!;
const wiz = (over: Partial<WizardState> = {}): WizardState =>
  ({ ...emptyState({ teamId: 'rac', ownerId: TL, today: '2026-10-19' }), name: 'Wizard ODU', ...over });
const create = (w: WizardState) => {
  const r = s().createProjectDraft(toDraftInput(w));
  if (!r || !r.ok) throw new Error('refused');
  return r;
};

beforeEach(() => { s().resetDemo(); s().setPersona(TL); });

describe('drafts stay out of the active views', () => {
  it('a draft is excluded from rows and board counts, and listed for its team lead', () => {
    const before = buildProjectRows(s(), TL).length;
    const { projectIds } = create(wiz());
    const rows = buildProjectRows(s(), TL);
    expect(rows.length).toBe(before);
    expect(rows.some((r) => r.p.id === projectIds[0])).toBe(false);
    expect([...groupRows(rows, s().demoToday).values()].reduce((n, l) => n + l.length, 0)).toBe(before);
    expect(draftProjects(s(), TL).map((p) => p.id)).toContain(projectIds[0]);
    expect(draftProjects(s(), ENG)).toHaveLength(0); // same team, but engineers cannot create
    expect(s().publishProject(projectIds[0])).toBe(true);
    expect(buildProjectRows(s(), TL).length).toBe(before + 1);
    expect(draftProjects(s(), TL)).toHaveLength(0);
  });
});

describe('wizard input → projects', () => {
  it('standalone: one project, published with the chosen owners; unassigned activities stay unassigned', () => {
    const w = wiz({ engineerIds: [ENG] });
    const assignments = suggestAssignments(w, TL);
    const total = Object.keys(assignments).length;
    expect(total).toBe(137);
    expect(assignedCount(assignments)).toBeLessThan(total); // Purchase / blank responsibilities are not invented
    assignments.A1_1_1 = null;
    const { projectIds, programmeId } = create({ ...w, assignments });
    expect(projectIds).toHaveLength(1);
    expect(programmeId).toBeUndefined();
    expect(s().publishProject(projectIds[0])).toBe(true);
    const p = proj(projectIds[0]);
    expect(p.status).toBe('ACTIVE');
    expect(p.plan).toHaveLength(137);
    expect(p.plan!.find((a) => a.activityId === 'A1_1_1')!.ownerId).toBeUndefined();
    expect(p.plan!.filter((a) => !a.ownerId).length).toBe(total - assignedCount(assignments));
    expect(p.plan!.some((a) => a.ownerId === ENG)).toBe(true);
  });

  it('mother project with two models: one programme and two projects', () => {
    const w = wiz({ modelMode: 'mother', programmeMode: 'new', programmeName: 'Wizard family',
      models: [{ name: '1.5 TR', capacity: '1.5 TR', description: '' }, { name: '2.0 TR', capacity: '2.0 TR', description: 'High wall' }] });
    expect(stepErrors(w, 'Models')).toEqual([]);
    expect(stepErrors({ ...w, models: w.models.slice(0, 1) }, 'Models')).toEqual(['A mother project needs at least two models']);
    const { projectIds, programmeId } = create(w);
    expect(projectIds).toHaveLength(2);
    expect(s().programmes.find((x) => x.id === programmeId)!.name).toBe('Wizard family');
    expect(projectIds.map((id) => proj(id).modelName)).toEqual(['1.5 TR', '2.0 TR']);
    for (const id of projectIds) expect(s().publishProject(id)).toBe(true);
    expect(projectIds.every((id) => proj(id).programmeId === programmeId && proj(id).status === 'ACTIVE')).toBe(true);
  });

  it('variant with the Proto skip proposed raises a STAGE_CONFIG ask; Proto stays included until the head approves', () => {
    const base = s().projects.find((p) => p.teamId === 'rac' && p.status !== 'DRAFT')!;
    const w = wiz({ projectType: 'VARIANT', modelMode: 'variant', variantOfProjectId: base.id, stages: { PROTO: { request: 'SKIPPED' } } });
    expect(pendingApprovals(w)).toEqual(['Skip Proto']);
    const { projectIds } = create(w);
    expect(proj(projectIds[0]).variantOfProjectId).toBe(base.id);
    expect(s().publishProject(projectIds[0])).toBe(true);
    const p = proj(projectIds[0]);
    const proto = p.stagePlan!.find((x) => x.stage === 'PROTO')!;
    expect(proto.applicability).toBe('SKIP_PROPOSED');
    expect(p.plan!.some((a) => a.stage === 'PROTO')).toBe(true);
    expect(s().decisions.some((d) => d.kind === 'STAGE_CONFIG' && d.projectId === p.id && d.status === 'PENDING' && d.stageConfig?.stage === 'PROTO')).toBe(true);
    expect(stageRailModel({ stage: p.stage, stagePlan: p.stagePlan }).segments.find((x) => x.key === 'PROTO')!.state).toBe('upcoming');
  });

  it('keeping Proto on a variant sends an explicit INCLUDED and raises no ask', () => {
    const w = wiz({ projectType: 'VARIANT', stages: { PROTO: { request: 'INCLUDED' } } });
    expect(toDraftInput(w).stageConfig).toEqual([{ stage: 'PROTO', applicability: 'INCLUDED' }]);
    const { projectIds } = create(w);
    expect(s().publishProject(projectIds[0])).toBe(true);
    expect(s().decisions.some((d) => d.kind === 'STAGE_CONFIG' && d.projectId === projectIds[0])).toBe(false);
  });

  it('an infeasible target is blocked with the gap message and publish is refused', () => {
    const w = wiz({ targetReleaseDate: '2027-07-30' });
    const errs = stepErrors(w, 'Milestones');
    expect(errs.at(-1)).toMatch(/working days earlier than the planned schedule allows/);
    expect(stepErrors(w, 'Review')).toEqual(errs);
    const { projectIds } = create(w); // a draft may still be saved
    expect(s().publishProject(projectIds[0])).toBe(false);
    expect(proj(projectIds[0]).status).toBe('DRAFT');
    expect(stepErrors({ ...w, stageDurations: { PROTO: 40, DV: 40, PP: 20 } }, 'Milestones')).toEqual([]);
  });

  it('merges must target an adjacent stage that stays in the plan', () => {
    expect(stepErrors(wiz({ stages: { PP: { request: 'MERGED', mergeInto: 'DV' } } }), 'Workflow')).toEqual([]);
    expect(stepErrors(wiz({ stages: { PP: { request: 'MERGED', mergeInto: 'CE' } } }), 'Workflow')).toHaveLength(1);
    expect(stepErrors(wiz({ stages: { PP: { request: 'MERGED', mergeInto: 'DV' }, DV: { request: 'MERGED', mergeInto: 'PP' } } }), 'Workflow')).toHaveLength(2);
  });

  it('continuing a draft round-trips the wizard input', () => {
    const w = wiz({ customer: 'Amber CBU', targetReleaseDate: '2029-01-31', stageDurations: { DV: 50 } });
    const { projectIds } = create(w);
    const back = fromDraft(proj(projectIds[0]).draft!, wiz());
    expect(toDraftInput(back)).toMatchObject({ name: 'Wizard ODU', customer: 'Amber CBU', targetReleaseDate: '2029-01-31', stageDurations: { DV: 50 } });
    expect(back.structureLocked).toBe(true);
  });

  it('an engineer cannot create a project', () => {
    s().setPersona(ENG);
    expect(s().createProjectDraft(toDraftInput(wiz()))).toBe(false);
    s().setPersona(HEAD);
    expect(s().createProjectDraft(toDraftInput(wiz()))).toMatchObject({ ok: true });
  });
});

describe('StageRail with a stage plan', () => {
  const entry = (stage: StagePlan['stage'], applicability: StagePlan['applicability'], mergedInto?: StagePlan['stage']): StagePlan =>
    ({ stage, applicability, ...(mergedInto ? { mergedInto } : {}), baselineStart: '', baselineEnd: '', committedEnd: '', forecastEnd: '', gateStatus: 'NOT_STARTED' });
  const plan = [entry('CE', 'INCLUDED'), entry('PROTO', 'SKIPPED'), entry('DV', 'INCLUDED'), entry('PP', 'MERGED', 'DV'), entry('MP', 'INCLUDED')];

  it('renders skipped and merged stages distinctly; a skipped stage is never completed', () => {
    const m = stageRailModel({ stage: 'DV', stagePlan: plan });
    expect(m.segments.map((x) => x.state)).toEqual(['completed', 'skipped', 'current', 'merged', 'upcoming']);
    expect(m.segments[3].mergedInto).toBe('DV');
    expect(m.summary).toContain('PP merged into DV');
    expect(m.summary).toContain('Proto skipped');
    const later = stageRailModel({ stage: 'MP', stagePlan: plan });
    expect(later.segments[1].state).toBe('skipped');
  });

  it('without a stage plan the rail is unchanged', () => {
    expect(stageRailModel({ stage: 'DV' }).segments.map((x) => x.state)).toEqual(['completed', 'completed', 'current', 'upcoming', 'upcoming']);
  });
});
