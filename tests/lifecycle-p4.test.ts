// @vitest-environment jsdom
// Phase 04 foundations: hierarchy, templates, creation, stage applicability, milestones and baselines.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { TEMPLATES, getTemplate } from '../src/domain/templates';
import { proposeSchedule, programmeRollup, stageStatus } from '../src/domain/milestones';
import { advanceStage, nextStage, stageGroup } from '../src/domain/gate';
import { buildInitialState, DEMO_MODEL_IDS, DEMO_PROGRAMME_ID, DEMO_SHARED_ACTIVITY_ID, DEMO_SHARED_REQUEST_ID } from '../src/domain/seed';
import { findWorkItem, itemsByOwner, workItems } from '../src/domain/workitems';
import { evaluate } from '../src/domain/rules';
import { projectsRedNow } from '../src/domain/health';
import { isRootCause } from '../src/domain/ledger';
import { TRACK_STEPS, type ProjectDraftInput, type Project } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', ELEC = 'p-neeraj-kumar-electronics';
const proj = (id: string) => s().projects.find((p) => p.id === id)!;
const exFor = (id: string) => selectExceptions(s()).find((e) => e.entityId === id)!;
const draft = (over: Partial<ProjectDraftInput> = {}): ProjectDraftInput =>
  ({ name: 'Test ODU', teamId: 'rac', projectType: 'NPD', templateId: 'FULL_NPD', startDate: '2026-10-19', ...over });
const createAndPublish = (over: Partial<ProjectDraftInput> = {}) => {
  const r = s().createProjectDraft(draft(over));
  if (!r || !r.ok) throw new Error('draft refused');
  expect(s().publishProject(r.projectIds[0])).toBe(true);
  return r.projectIds[0];
};
const milestoneAgrees = (p: Project) => p.nextMilestoneDate === p.stagePlan!.find((x) => x.stage === p.stage)!.committedEnd;

beforeEach(() => { s().resetDemo(); s().setPersona(TL); });

describe('template registry', () => {
  it('has four versioned templates with stages, groups, deliverables, approvers and gate conditions', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['FULL_NPD', 'VARIANT', 'TOOLING', 'INFRA']);
    for (const t of TEMPLATES) {
      expect(t.version).toBe(1);
      expect(t.stages.map((x) => x.order)).toEqual(t.stages.map((_, i) => i));
      for (const st of t.stages) {
        expect(st.groups.length).toBeGreaterThan(0);
        expect(st.gateConditions.length).toBeGreaterThan(0);
      }
    }
    const npd = getTemplate('FULL_NPD')!;
    expect(npd.template.activityCount).toBe(137);
    expect(npd.stages.map((x) => x.code)).toEqual(['CE', 'PROTO', 'DV', 'PP', 'MP']);
    expect(npd.stages.find((x) => x.code === 'DV')!.coApprover).toBe('dqa');
    expect(npd.stages.flatMap((x) => x.deliverables).length).toBe(14 + 17); // approval + documentation activities
    expect(getTemplate('RD-CYCLE-AC-v1')).toBe(npd);
    const variant = getTemplate('VARIANT')!;
    expect(variant.template).toBe(npd.template);
    expect(variant.stages.find((x) => x.code === 'PROTO')).toMatchObject({ skippable: true, defaultApplicability: 'SKIP_PROPOSED' });
    expect(getTemplate('TOOLING')!.stages[0].groups.map((g) => g.name)).toEqual(TRACK_STEPS.TOOLING);
    expect(getTemplate('INFRA')!.stages[0].groups.map((g) => g.name)).toEqual(TRACK_STEPS.INFRA);
  });
});

describe('creation: drafts and publishing', () => {
  it('a draft is not work: excluded from work items, rules and live metrics', () => {
    const r = s().createProjectDraft(draft());
    expect(r && r.ok).toBe(true);
    const id = (r as { projectIds: string[] }).projectIds[0];
    expect(proj(id)).toMatchObject({ status: 'DRAFT', templateId: 'FULL_NPD', templateVersion: 1 });
    expect(proj(id).plan).toBeUndefined();
    // Even with a plan attached, a draft stays out of work items, rules and red counts.
    const plan = s().projects.find((p) => p.id === 'prj-rac-01')!.plan!;
    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id === id ? { ...p, plan, stage: 'DV' as const, nextMilestoneDate: '2026-01-01' } : p)) }));
    expect(workItems(s()).some((w) => w.projectId === id)).toBe(false);
    expect(evaluate(s(), s().demoToday).some((e) => e.entityId.startsWith(`${id}:`))).toBe(false);
    const red = projectsRedNow(s());
    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id === id ? { ...p, status: 'ACTIVE' } : p)) }));
    expect(projectsRedNow(s())).toBe(red + 1);
  });

  it('several models make one programme with one draft per model', () => {
    const r = s().createProjectDraft(draft({ programme: { name: 'Test family' }, models: [{ name: '1.5 TR', capacity: '1.5 TR' }, { name: '2.0 TR' }] }));
    if (!r) throw new Error('refused');
    expect(r.projectIds).toHaveLength(2);
    expect(s().programmes.find((x) => x.id === r.programmeId)!.name).toBe('Test family');
    expect(r.projectIds.map((id) => proj(id).programmeId)).toEqual([r.programmeId, r.programmeId]);
    expect(proj(r.projectIds[0]).name).toBe('Test ODU · 1.5 TR');
  });

  it('publish creates baseline v1 and the stage plan, notifies assigned engineers, keeps unassigned activities unassigned', () => {
    const id = createAndPublish({ assignments: { A1_1_1: ENG, A1_1_2: null } });
    const p = proj(id);
    expect(p.status).toBe('ACTIVE');
    expect(p.draft).toBeUndefined();
    expect(p.plan).toHaveLength(137);
    expect(p.stagePlan!.map((x) => x.stage)).toEqual(['CE', 'PROTO', 'DV', 'PP', 'MP']);
    expect(p.stagePlan![0].gateStatus).toBe('IN_PROGRESS');
    expect(p.baselines).toHaveLength(1);
    expect(p.baselines![0]).toMatchObject({ version: 1, reason: 'Published', byId: TL });
    expect(p.baselines![0].stages.map((x) => x.end)).toEqual(p.stagePlan!.map((x) => x.baselineEnd));
    expect(milestoneAgrees(p)).toBe(true);
    expect(p.plan!.find((a) => a.activityId === 'A1_1_1')!.ownerId).toBe(ENG);
    expect(p.plan!.find((a) => a.activityId === 'A1_1_2')!.ownerId).toBeUndefined();
    expect(p.plan!.filter((a) => !a.ownerId).length).toBeGreaterThan(50); // nobody invented
    expect(s().notifications.some((n) => n.toId === ENG && n.relatedId === id && n.kind === 'ASSIGNMENT')).toBe(true);
    expect(itemsByOwner(workItems(s()), ENG).some((w) => w.storeId === `${id}:A1_1_1`)).toBe(true);
  });

  it('proposeSchedule warns when the target release is earlier than the schedule allows; publish is refused', () => {
    const ok = proposeSchedule(draft());
    expect(ok.feasible).toBe(true);
    expect(ok.stages.map((x) => x.days)).toEqual([75, 105, 66, 34, 4]);
    const tight = proposeSchedule(draft({ targetReleaseDate: '2027-07-30' }));
    expect(tight.feasible).toBe(false);
    expect(tight.gapWorkingDays).toBeGreaterThan(0);
    expect(tight.warnings.at(-1)).toMatch(/earlier than the planned schedule allows/);
    const r = s().createProjectDraft(draft({ targetReleaseDate: '2027-07-30' }));
    if (!r) throw new Error('refused');
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(s().publishProject(r.projectIds[0])).toBe(false);
    expect(proj(r.projectIds[0]).status).toBe('DRAFT');
    // Shortening stages explicitly makes it fit.
    expect(proposeSchedule(draft({ targetReleaseDate: '2027-07-30', stageDurations: { PROTO: 40, DV: 40, PP: 20 } })).feasible).toBe(true);
  });

  it('a tooling project runs on its track steps', () => {
    const id = createAndPublish({ projectType: 'TOOLING', templateId: 'TOOLING' });
    const p = proj(id);
    expect(p).toMatchObject({ stage: 'TOOLING', trackStep: 0, nextMilestone: 'Design complete', projectType: 'TOOLING' });
    expect(p.plan).toHaveLength(6);
    expect(milestoneAgrees(p)).toBe(true);
  });

  it('an engineer cannot create a project', () => {
    s().setPersona(ENG);
    expect(s().createProjectDraft(draft())).toBe(false);
  });
});

describe('stage applicability', () => {
  it('variant proposes skipping Proto; only the head approves; Go jumps over it and it never shows completed', () => {
    const id = createAndPublish({ projectType: 'VARIANT', templateId: 'VARIANT' });
    expect(proj(id).stagePlan!.find((x) => x.stage === 'PROTO')!.applicability).toBe('SKIP_PROPOSED');
    const ask = s().decisions.find((d) => d.kind === 'STAGE_CONFIG' && d.projectId === id && d.status === 'PENDING')!;
    expect(ask.stageConfig).toMatchObject({ stage: 'PROTO', change: 'SKIP' });
    for (const who of [ENG, TL]) {
      s().setPersona(who);
      expect(s().decideException(exFor(ask.id), 'DECIDE', '')).toBe(false);
    }
    expect(proj(id).stagePlan!.find((x) => x.stage === 'PROTO')!.applicability).toBe('SKIP_PROPOSED');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(ask.id), 'DECIDE', 'Variant of a proven platform')).toBe(true);
    const p = proj(id);
    const proto = p.stagePlan!.find((x) => x.stage === 'PROTO')!;
    expect(proto).toMatchObject({ applicability: 'SKIPPED', gateStatus: 'SKIPPED' });
    expect(p.plan!.some((a) => a.stage === 'PROTO')).toBe(false);
    expect(nextStage('CE', p.stagePlan)).toBe('DV');
    const after = advanceStage(p);
    expect(after.stage).toBe('DV');
    expect(stageStatus(after, 'PROTO')).toBe('skipped');
    expect(stageStatus(after, 'CE')).toBe('completed');
  });

  it('head push-back on a skip keeps the stage', () => {
    const id = DEMO_MODEL_IDS[0];
    const ask = s().proposeStageChange(id, 'DV', 'SKIP', undefined, 'Reuse 3.0 TR DV data');
    expect(ask).toMatch(/^ask-/);
    expect(proj(id).stagePlan!.find((x) => x.stage === 'DV')!.applicability).toBe('SKIP_PROPOSED');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(ask), 'PUSH_BACK', 'DV is mandatory here')).toBe(true);
    expect(proj(id).stagePlan!.find((x) => x.stage === 'DV')!.applicability).toBe('INCLUDED');
  });

  it('merge proposal: the merged stage belongs to the gate it merges into', () => {
    const id = DEMO_MODEL_IDS[0];
    expect(s().proposeStageChange(id, 'MP', 'MERGE', 'DV')).toBe(''); // not adjacent: refused, nothing changes
    expect(s().decisions.some((d) => d.kind === 'STAGE_CONFIG' && d.projectId === id)).toBe(false);
    const mpEnd = proj(id).stagePlan!.find((x) => x.stage === 'MP')!.committedEnd;
    const ask = s().proposeStageChange(id, 'MP', 'MERGE', 'PP', 'Pilot and mass production as one event');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(ask), 'DECIDE', '')).toBe(true);
    const p = proj(id);
    expect(p.stagePlan!.find((x) => x.stage === 'MP')).toMatchObject({ applicability: 'MERGED', mergedInto: 'PP' });
    expect(p.stagePlan!.find((x) => x.stage === 'PP')!.committedEnd).toBe(mpEnd);
    expect(stageGroup(p, 'PP')).toEqual(['PP', 'MP']);
    expect(nextStage('DV', p.stagePlan)).toBe('PP');
    expect(nextStage('PP', p.stagePlan)).toBeNull();
    expect(stageStatus(p, 'MP')).toBe('merged');
  });
});

describe('milestones and baselines', () => {
  it('nextMilestone mirrors the current stage of the stage plan, also after a gate Go', () => {
    for (const p of s().projects.filter((x) => x.stagePlan)) expect(milestoneAgrees(p)).toBe(true);
    const id = DEMO_MODEL_IDS[0];
    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== id ? p
      : { ...p, plan: p.plan!.map((a) => (a.stage === 'PROTO' && (a.kind === 'approval' || a.kind === 'documentation') ? { ...a, status: 'DONE' as const, deliverable: { mandatory: true, status: 'APPROVED' as const, revision: 1, history: [] } } : a)) })) }));
    const gate = s().requestGate(id)!;
    expect(proj(id).stagePlan!.find((x) => x.stage === 'PROTO')!.gateStatus).toBe('REVIEW_REQUESTED');
    s().setPersona(HEAD);
    expect(s().decideException(exFor(gate), 'DECIDE', '')).toBe(true);
    const p = proj(id);
    expect(p.stage).toBe('DV');
    expect(p.nextMilestone).toBe('DV closure');
    expect(milestoneAgrees(p)).toBe(true);
    expect(p.stagePlan!.find((x) => x.stage === 'PROTO')).toMatchObject({ gateStatus: 'APPROVED', actualEnd: s().demoToday });
  });

  it('routine operations never change baselines or stage commitments', () => {
    const id = DEMO_MODEL_IDS[1];
    const before = structuredClone(proj(id));
    const aid = proj(id).plan!.find((a) => a.stage === 'PROTO' && a.status !== 'DONE')!.activityId;
    s().setPersona(HEAD);
    expect(s().moveForecast('activity', `${id}:${aid}`, '2027-02-26', 'SUPPLIER', undefined, 'sourcing')).toBe(true);
    const p = proj(id);
    expect(p.baselines).toEqual(before.baselines);
    expect(p.stagePlan!.map((x) => [x.baselineStart, x.baselineEnd, x.committedEnd])).toEqual(before.stagePlan!.map((x) => [x.baselineStart, x.baselineEnd, x.committedEnd]));
    expect(p.stagePlan!.find((x) => x.stage === 'PROTO')!.forecastEnd > before.stagePlan!.find((x) => x.stage === 'PROTO')!.forecastEnd).toBe(true);
    expect(p.nextMilestoneDate).toBe(before.nextMilestoneDate);
  });

  it('rebaseline: head approval adds v2, keeps v1 and moves the committed stage ends', () => {
    const id = DEMO_MODEL_IDS[0];
    const v1 = structuredClone(proj(id).baselines!);
    const ask = s().requestRebaseline(id, 'Customer moved the launch', [{ stage: 'PROTO', start: '2026-07-27', end: '2027-01-08' }]);
    expect(ask).toMatch(/^ask-/);
    expect(proj(id).baselines).toEqual(v1); // nothing until approved
    s().setPersona(TL);
    expect(s().decideException(exFor(ask), 'DECIDE', '')).toBe(false);
    s().setPersona(HEAD);
    expect(s().decideException(exFor(ask), 'DECIDE', 'OK')).toBe(true);
    const p = proj(id);
    expect(p.baselines).toHaveLength(2);
    expect(p.baselines![0]).toEqual(v1[0]);
    expect(p.baselines![1]).toMatchObject({ version: 2, reason: 'Customer moved the launch', byId: HEAD });
    expect(p.stagePlan!.find((x) => x.stage === 'PROTO')).toMatchObject({ baselineEnd: '2027-01-08', committedEnd: '2027-01-08' });
    expect(p.nextMilestoneDate).toBe('2027-01-08');
    expect(milestoneAgrees(p)).toBe(true);
  });
});

describe('programme and shared support', () => {
  it('programme roll-up: models, worst health, shared blockers', () => {
    const prg = s().programmes.find((x) => x.id === DEMO_PROGRAMME_ID)!;
    const r = programmeRollup(prg, s());
    expect(r.models.map((m) => m.projectId)).toEqual([...DEMO_MODEL_IDS]);
    expect(r.models.every((m) => m.stage === 'PROTO')).toBe(true);
    expect(r.sharedBlockers).toEqual([expect.objectContaining({ requestId: DEMO_SHARED_REQUEST_ID, projectIds: [...DEMO_MODEL_IDS] })]);
    const rank = { green: 0, amber: 1, red: 2 } as const;
    expect(rank[r.overall.health as 'red']).toBe(Math.max(...r.models.map((m) => rank[m.health])));
  });

  it('one shared request appears on both models and its commitment moves both, counted once as a root cause', () => {
    for (const id of DEMO_MODEL_IDS) {
      const w = findWorkItem(s(), `${id}:${DEMO_SHARED_ACTIVITY_ID}`)!;
      expect(w.requestIds).toContain(DEMO_SHARED_REQUEST_ID);
      expect(w.waitingOn).toMatchObject({ id: 'electronics', requestId: DEMO_SHARED_REQUEST_ID });
    }
    const n = s().dateChanges.length;
    s().setPersona(ELEC);
    expect(s().commitRequest(DEMO_SHARED_REQUEST_ID, '2026-11-25')).toBe(true);
    s().setPersona(TL);
    expect(s().acceptRequest(DEMO_SHARED_REQUEST_ID)).toBe(true);
    for (const id of DEMO_MODEL_IDS) expect(proj(id).plan!.find((a) => a.activityId === DEMO_SHARED_ACTIVITY_ID)!.forecastEnd).toBe('2026-11-26');
    const all = s().dateChanges;
    const byId = new Map(all.map((c) => [c.id, c]));
    const consumers = all.slice(n).filter((c) => c.entityId.endsWith(`:${DEMO_SHARED_ACTIVITY_ID}`));
    expect(consumers).toHaveLength(2);
    expect(consumers.filter((c) => isRootCause(c, byId))).toHaveLength(1);
  });

  it('demo seed is deterministic', () => {
    expect(buildInitialState()).toEqual(buildInitialState());
    const st = buildInitialState();
    expect(st.programmes.map((x) => x.id)).toEqual([DEMO_PROGRAMME_ID]);
    expect(st.projects.filter((p) => p.programmeId === DEMO_PROGRAMME_ID).every((p) => p.source === 'demo' && p.baselines?.length === 1)).toBe(true);
  });
});
