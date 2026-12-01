// DEMO dependency graph for the DV stage.
// Illustrative POC graph, not client-approved; built from activity names in RD-CYCLE-AC-v1.
// The template has no dependency data (one unexplained parallelWith "45" on A3_7_6 is ignored).
import type { PlanActivity } from './types';
import { activityRef, type Dependency } from './schedule';

export const DEMO_GRAPH_NOTE =
  'Illustrative dependency graph for the DV stage (POC demo, not client-approved), built from the activity names in the R&D cycle template.';

/** Projects that get the demo graph without asking. Others opt in with workflow 'FULL_NPD'. */
export const DEMO_PROJECT_IDS: readonly string[] = ['prj-rac-01'];

/**
 * [from, to] on template activity ids. Branches:
 * - Documentation: BOM → drawing release → production guideline → review, feeding the construction witness.
 * - Material & assembly: material → supplier follow-up → arrival → plant target → assembly → DQA construction.
 * After construction closer (A3_5_2) parallel branches converge on DV sign-off (A3_8):
 * - Software validation: A3_7_9 (DQA, blocked on req-001 in the demo) → sign-off.
 * - Lab testing → observation → reliability: psychrometric lab (test plan + handover → installation →
 *   witness → closer) and manual lab (handover → lab management → witness → closer; transportation test),
 *   with production line observation, feed the DV observation meeting → observation closer → reliability lab
 *   alignment → DQA electronics handover → sign-off.
 * - Drawings: production line observation → NPL/CPL drawing release → FPA request → AQMS approval → sign-off.
 * Chosen so the seeded prj-rac-01 forecasts are already consistent (recompute on load changes nothing).
 */
const DV_EDGES: [string, string][] = [
  ['A3_1_1', 'A3_1_2'], ['A3_1_2', 'A3_1_3'], ['A3_1_3', 'A3_1_4'], ['A3_1_4', 'A3_5_1'],
  ['A3_2_1', 'A3_2_2'], ['A3_2_2', 'A3_2_3'], ['A3_2_3', 'A3_3'], ['A3_3', 'A3_4_1'],
  ['A3_4_1', 'A3_4_2'], ['A3_4_2', 'A3_4_3'], ['A3_4_3', 'A3_5_1'], ['A3_5_1', 'A3_5_2'],
  ['A3_6_1', 'A3_6_2'], ['A3_5_2', 'A3_6_2'], ['A3_6_2', 'A3_6_3'], ['A3_6_3', 'A3_6_4'], ['A3_6_4', 'A3_6_5'],
  ['A3_5_2', 'A3_6_7'], ['A3_6_7', 'A3_6_6'], ['A3_6_6', 'A3_6_8'], ['A3_6_8', 'A3_6_9'], ['A3_6_7', 'A3_6_10'],
  ['A3_5_2', 'A3_7_9'], ['A3_7_9', 'A3_8'],
  ['A3_5_2', 'A3_7_1'], ['A3_7_1', 'A3_7_5'], ['A3_6_5', 'A3_7_5'], ['A3_6_9', 'A3_7_5'], ['A3_6_10', 'A3_7_5'],
  ['A3_7_5', 'A3_7_6'], ['A3_7_6', 'A3_7_7'], ['A3_7_7', 'A3_7_8'], ['A3_7_8', 'A3_8'],
  ['A3_7_1', 'A3_7_2'], ['A3_7_2', 'A3_7_3'], ['A3_7_3', 'A3_7_4'], ['A3_7_4', 'A3_8'],
];

/** The DV graph for any plan instantiated from RD-CYCLE-AC-v1. Edges whose ends are not in the plan are dropped. */
export function npdDvDependencies(projectId: string, plan: Pick<PlanActivity, 'activityId'>[]): Dependency[] {
  const have = new Set(plan.map((a) => a.activityId));
  return DV_EDGES.filter(([f, t]) => have.has(f) && have.has(t)).map(([f, t]) => ({
    from: activityRef(projectId, f),
    to: activityRef(projectId, t),
    type: 'FS' as const,
    note: 'demo',
  }));
}

/** Demo graph for a project: the DV graph for demo projects or FULL_NPD programmes, else []. */
export function demoDependenciesFor(
  projectId: string,
  plan: Pick<PlanActivity, 'activityId'>[] | undefined,
  opts: { workflow?: string } = {},
): Dependency[] {
  if (!plan || !(DEMO_PROJECT_IDS.includes(projectId) || opts.workflow === 'FULL_NPD')) return [];
  return npdDvDependencies(projectId, plan);
}
