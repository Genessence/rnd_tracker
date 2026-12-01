// Phase 04 (4B): the POC template registry. Pure; derived from seed/rd-cycle-template.json, never edits it.
//
// - FULL_NPD: RD-CYCLE-AC-v1 exactly as seeded (137 activities, CE → Proto → DV → PP → MP).
// - VARIANT:  the same activities; Proto is skippable and proposed as skipped by default. Client: variants may skip
//             Proto, and skipping needs the R&D head's approval (the store raises a STAGE_CONFIG ask at publish).
// - TOOLING / INFRA: one stage whose activity groups are the TRACK_STEPS (client Q7). The seed template has no tooling
//             or infrastructure activities, so each step gets two minimal generic activities named by the step.
//             POC placeholders: names and planned days are not client data.
//
// Mandatory deliverables (POC assumption, same as gate.ts isGateItem): a stage's activities of kind approval or
// documentation. Approval roles come from gateCoApproverTeam (Q8) plus the R&D head's final decision. Gate conditions
// are text derived from that data; no extra rules are invented.
//
// UNRESOLVED: the client workbook lists 104 three-level activities; RD-CYCLE-AC-v1 has 137. The POC keeps the seeded
// 137 and does not invent or drop activities until the client confirms which list is current.
import templateJson from '../../seed/rd-cycle-template.json';
import { gateCoApproverTeam } from './gate';
import {
  STAGE_LABEL, TRACK_STEPS,
  type ProjectType, type RailStage, type StageApplicability, type StageCode, type Template, type TemplateActivity, type TemplateSubStage,
} from './types';

export const TEMPLATE_ACTIVITY_DISCREPANCY =
  'Client workbook: 104 three-level activities; RD-CYCLE-AC-v1 seed: 137. Unresolved; the POC uses the seeded 137.';

export interface StageSpec {
  code: StageCode;
  order: number;
  name: string;
  /** Planned working days for the stage. */
  plannedDays: number;
  skippable: boolean;
  defaultApplicability: StageApplicability;
  /** Q8 co-approver before the head: the team lead, DQA, or nobody (head only). */
  coApprover: 'TEAM_LEAD' | 'dqa' | null;
  /** Mandatory deliverables: approval / documentation activities of the stage (POC assumption). */
  deliverables: { id: string; name: string }[];
  gateConditions: string[];
  /** Activity groups (sub-stages / track steps) with activities, planned days and responsibility (default owner role). */
  groups: TemplateSubStage[];
}

export interface PocTemplate {
  id: 'FULL_NPD' | 'VARIANT' | 'TOOLING' | 'INFRA';
  name: string;
  version: number;
  projectType: ProjectType;
  /** The schedulable template (stages → sub-stages → activities) handed to scheduler.scheduleTemplate. */
  template: Template;
  stages: StageSpec[];
  note: string;
}

const seedTemplate = templateJson as unknown as Template;
const clean = (x: string) => x.replace(/\s+/g, ' ').trim();

function specs(t: Template, skippable: StageCode[] = [], proposed: StageCode[] = []): StageSpec[] {
  return t.stages.map((st, order) => {
    const code = st.code as StageCode;
    const acts = st.subStages.flatMap((g) => g.activities);
    const deliverables = acts.filter((a) => a.kind === 'approval' || a.kind === 'documentation').map((a) => ({ id: a.id, name: clean(a.name) }));
    const co = gateCoApproverTeam(code);
    const label = STAGE_LABEL[code];
    const gateConditions = [
      ...(deliverables.length ? [`All ${deliverables.length} ${label} sign-off and documentation activities completed`] : []),
      co ? `Co-approved by ${co === 'dqa' ? 'DQA' : 'the team lead'}, then decided by the R&D head` : 'Decided by the R&D head',
      ...(skippable.includes(code) ? [`${label} may be skipped only with the R&D head's approval`] : []),
    ];
    return {
      code, order, name: clean(st.name), plannedDays: st.plannedDays, skippable: skippable.includes(code),
      defaultApplicability: proposed.includes(code) ? 'SKIP_PROPOSED' : 'INCLUDED', coApprover: co, deliverables, gateConditions, groups: st.subStages,
    };
  });
}

/** POC placeholder activities per track step: [name, kind, plannedDays, responsibility]. */
const TRACK_ACTIVITIES: Record<'TOOLING' | 'INFRA', [string, string, number, string][][]> = {
  TOOLING: [
    [['Design: tool design', 'design', 6, 'Project Incharge'], ['Design: tool design review', 'review', 4, 'Team leader']],
    [['Trial: tool trial', 'testing', 7, 'Project Incharge'], ['Trial: trial parts inspection', 'testing', 3, 'Project Incharge']],
    [['Approval: tool approval sign-off', 'approval', 3, 'Team leader'], ['Approval: tooling documentation', 'documentation', 2, 'Project Incharge']],
  ],
  INFRA: [
    [['Plan: scope and layout plan', 'design', 6, 'Project Incharge'], ['Plan: plan review', 'review', 4, 'Team leader']],
    [['Execute: installation', 'task', 12, 'Project Incharge'], ['Execute: progress review', 'review', 3, 'Team leader']],
    [['Commission: commissioning trial', 'testing', 3, 'Project Incharge'], ['Commission: commissioning sign-off', 'approval', 2, 'Team leader']],
  ],
};

function trackTemplate(code: 'TOOLING' | 'INFRA'): Template {
  const prefix = code === 'TOOLING' ? 'T' : 'I';
  let order = 0;
  const subStages: TemplateSubStage[] = TRACK_STEPS[code].map((step, si) => {
    const activities: TemplateActivity[] = TRACK_ACTIVITIES[code][si].map(([name, kind, plannedDays, responsibility], ai) => ({
      id: `${prefix}${si + 1}_${ai + 1}`, sNo: `1.${si + 1}.${ai + 1}`, name, plannedDays, dependencyTeam: null, parallelWith: null,
      responsibility, ownership: null, kind, order: ++order,
    }));
    return { sNo: `1.${si + 1}`, name: step, plannedDays: activities.reduce((n, a) => n + (a.plannedDays ?? 0), 0), activities };
  });
  return {
    templateId: `${code}-POC-v1`, name: `${STAGE_LABEL[code]} (POC)`, stageOrder: [code as RailStage], activityCount: order,
    stages: [{ code: code as RailStage, sNo: '1', name: STAGE_LABEL[code], plannedDays: subStages.reduce((n, g) => n + (g.plannedDays ?? 0), 0), owner: 'Project Incharge', subStages }],
  };
}

const tooling = trackTemplate('TOOLING');
const infra = trackTemplate('INFRA');

export const TEMPLATES: PocTemplate[] = [
  { id: 'FULL_NPD', name: 'Full NPD (RD-CYCLE-AC-v1)', version: 1, projectType: 'NPD', template: seedTemplate, stages: specs(seedTemplate),
    note: 'Seeded R&D cycle template, unchanged.' },
  { id: 'VARIANT', name: 'Variant (Proto optional)', version: 1, projectType: 'VARIANT', template: seedTemplate, stages: specs(seedTemplate, ['PROTO'], ['PROTO']),
    note: 'Same activities as Full NPD. Proto is proposed as skipped; the R&D head approves or keeps it.' },
  { id: 'TOOLING', name: 'Tooling (POC)', version: 1, projectType: 'TOOLING', template: tooling, stages: specs(tooling),
    note: 'Design / Trial / Approval steps with generic placeholder activities (POC).' },
  { id: 'INFRA', name: 'Infrastructure (POC)', version: 1, projectType: 'INFRA', template: infra, stages: specs(infra),
    note: 'Plan / Execute / Commission steps with generic placeholder activities (POC).' },
];

/** Registry lookup. The seed template id (RD-CYCLE-AC-v1, stored on older projects) resolves to FULL_NPD. */
export const getTemplate = (id: string | null | undefined): PocTemplate | undefined =>
  TEMPLATES.find((t) => t.id === id) ?? (id === seedTemplate.templateId ? TEMPLATES[0] : undefined);

/** Default template for a project type. */
export const templateForType = (type: ProjectType): PocTemplate => TEMPLATES.find((t) => t.projectType === type)!;

/** Stage codes in template order. */
export const templateStages = (t: PocTemplate): StageCode[] => t.stages.map((s) => s.code);

