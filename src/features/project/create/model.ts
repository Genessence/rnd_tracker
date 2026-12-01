// Phase 04 (4C) project creation wizard: form state ⇄ ProjectDraftInput, per-step validation and suggested owners.
// Pure. The store (createProjectDraft / publishProject) stays the authority; this only shapes the input.
import { proposeSchedule } from '../../../domain/milestones';
import { templateForType, type PocTemplate } from '../../../domain/templates';
import { STAGE_LABEL, type ProjectDraftInput, type ProjectType, type StageCode } from '../../../domain/types';

export const STEPS = ['Details', 'Models', 'Workflow', 'Milestones', 'Team', 'Review'] as const;
export type Step = (typeof STEPS)[number];

export const TYPE_LABEL: Record<ProjectType, string> = { NPD: 'Full NPD', VARIANT: 'Variant', TOOLING: 'Tooling', INFRA: 'Infrastructure' };

/** What the lead asks for a stage. Skip / merge become proposals the R&D head decides at publish. */
export type StageRequest = 'INCLUDED' | 'SKIPPED' | 'MERGED';
export interface Model { name: string; capacity: string; description: string }

export interface WizardState {
  name: string;
  customer: string;
  productFamily: string;
  teamId: string;
  projectType: ProjectType;
  ownerId: string;
  programmeMode: 'none' | 'existing' | 'new';
  programmeId: string;
  programmeName: string;
  modelMode: 'standalone' | 'mother' | 'variant';
  models: Model[];
  variantOfProjectId: string;
  stages: Partial<Record<StageCode, { request: StageRequest; mergeInto?: StageCode }>>;
  startDate: string;
  targetReleaseDate: string;
  stageDurations: Partial<Record<StageCode, number>>;
  engineerIds: string[];
  supportTeams: string[];
  dqaApproverId: string;
  /** Activity owner (null = unassigned on purpose). Every template activity has an entry once the Team step ran. */
  assignments: Record<string, string | null>;
  /** True once the lead edits owners by hand: suggestions stop following owner / engineer changes. */
  assignmentsCustom: boolean;
  /** Continuing a saved draft: its model / programme structure is fixed (one draft per model). */
  structureLocked: boolean;
}

export const isTrackType = (t: ProjectType) => t === 'TOOLING' || t === 'INFRA';
export const templateOf = (w: Pick<WizardState, 'projectType'>): PocTemplate => templateForType(w.projectType);

/** Stage requests as the template proposes them (variant: Proto skip). */
export function defaultStages(type: ProjectType): WizardState['stages'] {
  const out: WizardState['stages'] = {};
  for (const s of templateForType(type).stages) out[s.code] = { request: s.defaultApplicability === 'SKIP_PROPOSED' ? 'SKIPPED' : 'INCLUDED' };
  return out;
}

export function emptyState(o: { teamId: string; ownerId: string; today: string; dqaApproverId?: string }): WizardState {
  return {
    name: '', customer: '', productFamily: '', teamId: o.teamId, projectType: 'NPD', ownerId: o.ownerId,
    programmeMode: 'none', programmeId: '', programmeName: '',
    modelMode: 'standalone', models: [{ name: '', capacity: '', description: '' }, { name: '', capacity: '', description: '' }], variantOfProjectId: '',
    stages: defaultStages('NPD'), startDate: o.today, targetReleaseDate: '', stageDurations: {},
    engineerIds: [], supportTeams: [], dqaApproverId: o.dqaApproverId ?? '', assignments: {}, assignmentsCustom: false, structureLocked: false,
  };
}

/** Back from a saved draft (Continue). */
export function fromDraft(d: ProjectDraftInput, base: WizardState): WizardState {
  const stages = defaultStages(d.projectType);
  for (const c of d.stageConfig ?? []) {
    stages[c.stage] = { request: c.applicability.startsWith('SKIP') ? 'SKIPPED' : c.applicability.startsWith('MERGE') ? 'MERGED' : 'INCLUDED', ...(c.mergeInto ? { mergeInto: c.mergeInto } : {}) };
  }
  const model = d.models?.[0];
  const engineers = [...new Set(Object.values(d.assignments ?? {}).filter((x): x is string => !!x && x !== d.ownerId))];
  return {
    ...base,
    name: d.name, customer: d.customer ?? '', productFamily: d.productFamily ?? '', teamId: d.teamId, projectType: d.projectType,
    ownerId: d.ownerId ?? base.ownerId,
    programmeMode: d.programme ? ('id' in d.programme ? 'existing' : 'new') : 'none',
    programmeId: d.programme && 'id' in d.programme ? d.programme.id : '', programmeName: d.programme && 'name' in d.programme ? d.programme.name : '',
    modelMode: d.variantOfProjectId ? 'variant' : model ? 'mother' : 'standalone',
    models: model ? [{ name: model.name, capacity: model.capacity ?? '', description: model.description ?? '' }] : base.models,
    variantOfProjectId: d.variantOfProjectId ?? '',
    stages, startDate: d.startDate, targetReleaseDate: d.targetReleaseDate ?? '', stageDurations: d.stageDurations ?? {},
    engineerIds: engineers.filter((id) => id !== base.ownerId), supportTeams: d.supportTeams ?? [], dqaApproverId: d.dqaApproverId ?? base.dqaApproverId,
    assignments: d.assignments ?? {}, assignmentsCustom: !!d.assignments, structureLocked: true,
  };
}

/** The store input. Stage requests that differ from INCLUDED (or from the template default) are sent as stageConfig. */
export function toDraftInput(w: WizardState): ProjectDraftInput {
  const t = templateOf(w);
  const track = isTrackType(w.projectType);
  const models = !track && w.modelMode === 'mother' ? w.models.filter((m) => m.name.trim()).map((m) => ({ name: m.name.trim(), ...(m.capacity.trim() ? { capacity: m.capacity.trim() } : {}), ...(m.description.trim() ? { description: m.description.trim() } : {}) })) : undefined;
  const stageConfig = t.stages.flatMap((s) => {
    const r = w.stages[s.code];
    const want = r?.request ?? 'INCLUDED';
    const dflt = s.defaultApplicability === 'SKIP_PROPOSED' ? 'SKIPPED' : 'INCLUDED';
    if (want === dflt) return [];
    return [{ stage: s.code, applicability: want, ...(want === 'MERGED' ? { mergeInto: r?.mergeInto } : {}) }];
  });
  const durations = Object.fromEntries(Object.entries(w.stageDurations).filter(([k, v]) => v !== undefined && t.stages.some((s) => s.code === k && s.plannedDays !== v)));
  return {
    name: w.name.trim(), teamId: w.teamId, projectType: w.projectType, templateId: t.id, startDate: w.startDate,
    ...(w.customer.trim() ? { customer: w.customer.trim() } : {}),
    ...(w.productFamily.trim() ? { productFamily: w.productFamily.trim() } : {}),
    ...(w.ownerId ? { ownerId: w.ownerId } : {}),
    ...(w.programmeMode === 'existing' && w.programmeId ? { programme: { id: w.programmeId } } : w.programmeMode === 'new' ? { programme: { name: w.programmeName } } : {}),
    ...(models?.length ? { models } : {}),
    ...(!track && w.modelMode === 'variant' && w.variantOfProjectId ? { variantOfProjectId: w.variantOfProjectId } : {}),
    ...(stageConfig.length ? { stageConfig } : {}),
    ...(w.targetReleaseDate ? { targetReleaseDate: w.targetReleaseDate } : {}),
    ...(Object.keys(durations).length ? { stageDurations: durations } : {}),
    ...(Object.keys(w.assignments).length ? { assignments: w.assignments } : {}),
    ...(w.supportTeams.length ? { supportTeams: w.supportTeams } : {}),
    ...(w.dqaApproverId ? { dqaApproverId: w.dqaApproverId } : {}),
  };
}

export const scheduleOf = (w: WizardState) => proposeSchedule(toDraftInput(w));

/** Problems that stop Next on a step (Review collects every step). Concise, user-facing. */
export function stepErrors(w: WizardState, step: Step): string[] {
  const t = templateOf(w);
  const order = t.stages.map((s) => s.code);
  switch (step) {
    case 'Details':
      return [
        !w.name.trim() && 'Give the project a name',
        !w.teamId && 'Pick the team',
        !w.ownerId && 'Pick the owner',
        w.programmeMode === 'existing' && !w.programmeId && 'Pick the programme',
        w.programmeMode === 'new' && !w.programmeName.trim() && 'Give the programme a name',
      ].filter((x): x is string => !!x);
    case 'Models':
      if (isTrackType(w.projectType)) return [];
      if (w.modelMode === 'mother') {
        const named = w.models.filter((m) => m.name.trim());
        return [named.length < (w.structureLocked ? 1 : 2) && 'A mother project needs at least two models', w.models.some((m) => !m.name.trim() && (m.capacity.trim() || m.description.trim())) && 'Every model needs a name'].filter((x): x is string => !!x);
      }
      return w.modelMode === 'variant' && !w.variantOfProjectId ? ['Pick the base project'] : [];
    case 'Workflow':
      return t.stages.flatMap((s, i) => {
        const r = w.stages[s.code];
        if (r?.request !== 'MERGED') return [];
        const into = r.mergeInto;
        const target = into ? w.stages[into]?.request ?? 'INCLUDED' : null;
        return !into || Math.abs(order.indexOf(into) - i) !== 1 || target !== 'INCLUDED' ? [`${STAGE_LABEL[s.code]}: merge into an adjacent stage that stays in the plan`] : [];
      });
    case 'Milestones': {
      const p = scheduleOf(w);
      return [
        !/^\d{4}-\d{2}-\d{2}$/.test(w.startDate) && 'Pick a start date',
        w.targetReleaseDate && w.targetReleaseDate < w.startDate && 'Target release is before the start',
        Object.values(w.stageDurations).some((d) => d !== undefined && (!Number.isFinite(d) || d < 1)) && 'Every stage needs at least 1 working day',
        !p.feasible && p.warnings.at(-1),
      ].filter((x): x is string => !!x);
    }
    case 'Team':
      return [];
    case 'Review':
      return STEPS.slice(0, -1).flatMap((s) => stepErrors(w, s));
  }
}

/** Errors that block saving a draft (an infeasible target can still be saved and fixed later). */
export const draftErrors = (w: WizardState) => [...stepErrors(w, 'Details'), ...stepErrors(w, 'Models'), ...stepErrors(w, 'Workflow')];

/**
 * Suggested owner per template activity, from its responsibility (first role named wins, same rule as the scheduler):
 * team leader → the team lead; project incharge → the project owner; team member → participating engineers in turn;
 * anything else (Purchase, blank) and team-member work with no engineers picked → unassigned.
 */
export function suggestAssignments(w: Pick<WizardState, 'projectType' | 'ownerId' | 'engineerIds'>, leadId: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  let turn = 0;
  for (const st of templateOf(w).template.stages) for (const g of st.subStages) for (const a of g.activities) {
    const r = (a.responsibility ?? '').toLowerCase();
    out[a.id] = r.startsWith('team leader') ? leadId || null
      : r.startsWith('project incharge') ? w.ownerId || null
      : r.startsWith('team member') && w.engineerIds.length ? w.engineerIds[turn++ % w.engineerIds.length]
      : null;
  }
  return out;
}

export const assignedCount = (a: Record<string, string | null>) => Object.values(a).filter(Boolean).length;

/** Stage changes waiting for the R&D head once published. */
export function pendingApprovals(w: WizardState): string[] {
  return templateOf(w).stages.flatMap((s) => {
    const r = w.stages[s.code];
    return r?.request === 'SKIPPED' ? [`Skip ${STAGE_LABEL[s.code]}`]
      : r?.request === 'MERGED' && r.mergeInto ? [`Merge ${STAGE_LABEL[s.code]} into ${STAGE_LABEL[r.mergeInto]}`] : [];
  });
}

/** Template activities that need another team (activity dependencyTeam). */
export const dependencyCount = (w: Pick<WizardState, 'projectType'>) =>
  templateOf(w).template.stages.flatMap((s) => s.subStages.flatMap((g) => g.activities)).filter((a) => a.dependencyTeam).length;

export const activityCount = (w: Pick<WizardState, 'projectType'>) => templateOf(w).template.stages.reduce((n, s) => n + s.subStages.reduce((m, g) => m + g.activities.length, 0), 0);

