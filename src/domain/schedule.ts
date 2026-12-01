// Phase 04 scheduling engine (workstream 4F): finish-to-start dependency forecasting. Pure, deterministic.
//
// Assumptions (POC):
// - Calendar: Mon–Fri working days, no holidays (src/lib/dates). Durations and lags are working days.
// - Finish-to-start only. Successor start = predecessor finish + lag + 1 working day.
// - DONE activities are fixed facts: their actual (or last forecast) dates are never shifted.
// - Remaining work cannot finish before today: a not-done activity's finish is ≥ today (next working day if
//   today is a weekend); a not-yet-started (OPEN) activity cannot start before today.
// - An activity's own forecastEnd is its owner's current estimate. Predecessors and accepted external
//   commitments can only push it later; the engine never pulls a forecast earlier (the owner re-forecasts).
// - An accepted external commitment (accepted request date) means the activity finishes no earlier than
//   commitment + 1 working day (same as propagateRequestDate). Proposed dates are not constraints.
// - Activities with no edges keep their own forecast (parallel by default); `basis` says whether the graph
//   is complete, so the UI only claims a critical path where it is.
// - Baselines are inputs only and are never returned changed.
import { addWorkingDays, nextWorkingDay, workingDaysBetween } from '../lib/dates';
import { hasAcceptedCommitment } from './requests';
import type { PlanActivity, Request } from './types';

export interface Dependency {
  from: string;
  to: string;
  type: 'FS';
  lagDays?: number;
  note?: string;
}

export interface ScheduleActivity {
  /** Stable ref, e.g. `${projectId}:${activityId}`. Never a title. */
  id: string;
  stage?: string;
  durationDays: number | null;
  baselineStart: string;
  baselineEnd: string;
  committedEnd: string;
  forecastEnd: string;
  actualEnd?: string;
  status: PlanActivity['status'];
  earliestStart?: string;
  /** Accepted external commitment date (request committedDate). */
  externalFinish?: string;
}

export interface ScheduleOptions {
  /** Ids explicitly marked independent (count as "in the graph" for basis). */
  independent?: string[];
  /** Backward-pass target per stage; default = the stage's forecast milestone (max ef). */
  targets?: Record<string, string>;
}

export type Basis = 'complete' | 'partial' | 'none';
export type DriverKind = 'fixed' | 'estimate' | 'predecessor' | 'external' | 'today' | 'earliestStart';

export interface ScheduledActivity {
  id: string;
  stage: string;
  es: string;
  /** New forecast finish. */
  ef: string;
  ls: string;
  lf: string;
  /** Working days; null for done activities. */
  totalFloat: number | null;
  drivingPredecessorId?: string;
  /** What set ef. */
  driver: DriverKind;
  critical: boolean;
  durationAssumed: boolean;
  inGraph: boolean;
}

export interface ValidationIssue {
  kind: 'missing-ref' | 'self-dep' | 'duplicate' | 'cycle';
  message: string;
  edge?: Dependency;
  ref?: string;
  path?: string[];
}

export type ScheduleResult =
  | {
      ok: true;
      rows: Record<string, ScheduledActivity>;
      /** Topological order, ties broken by id. */
      order: string[];
      basis: Basis;
      stageBasis: Record<string, Basis>;
      milestones: Record<string, { forecastEnd: string; activityId: string }>;
      warnings: ValidationIssue[];
    }
  | { ok: false; errors: ValidationIssue[] };

export const BASIS_LABEL: Record<Basis, string> = {
  complete: 'Forecast based on the dependency graph',
  partial: 'Forecast based on available dependencies',
  none: 'Forecast based on the existing plan (no dependencies)',
};

const maxDate = (...d: (string | undefined)[]) => d.filter(Boolean).sort().at(-1) as string;
const minDate = (...d: (string | undefined)[]) => d.filter(Boolean).sort()[0] as string;

/** Missing refs, self-deps and cycles are errors; duplicate edges are warnings (first kept). */
export function validateGraph(ids: string[], deps: Dependency[]): { errors: ValidationIssue[]; warnings: ValidationIssue[]; edges: Dependency[] } {
  const known = new Set(ids);
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const seen = new Set<string>();
  const edges: Dependency[] = [];
  for (const e of deps) {
    for (const ref of [e.from, e.to])
      if (!known.has(ref)) errors.push({ kind: 'missing-ref', ref, edge: e, message: `Unknown activity ${ref} in ${e.from} → ${e.to}` });
    if (e.from === e.to) { errors.push({ kind: 'self-dep', edge: e, message: `${e.from} depends on itself` }); continue; }
    const key = `${e.from}>${e.to}`;
    if (seen.has(key)) { warnings.push({ kind: 'duplicate', edge: e, message: `Duplicate edge ${e.from} → ${e.to} (first kept)` }); continue; }
    seen.add(key);
    if ((e.lagDays ?? 0) < 0) errors.push({ kind: 'self-dep', edge: e, message: `Negative lag on ${e.from} → ${e.to} (not supported)` });
    edges.push(e);
  }
  if (!errors.length) {
    const cycle = findCycle(ids, edges);
    if (cycle) errors.push({ kind: 'cycle', path: cycle, message: `Dependency cycle: ${cycle.join(' → ')}` });
  }
  return { errors, warnings, edges };
}

/** Returns a cycle as [a, b, ..., a], or null. Deterministic (ids and successors visited in sorted order). */
export function findCycle(ids: string[], edges: Dependency[]): string[] | null {
  const succ = adjacency(edges);
  const state = new Map<string, 1 | 2>(); // 1 = on stack, 2 = done
  const stack: string[] = [];
  const visit = (n: string): string[] | null => {
    state.set(n, 1);
    stack.push(n);
    for (const m of succ.get(n) ?? []) {
      if (state.get(m) === 1) return [...stack.slice(stack.indexOf(m)), m];
      if (!state.has(m)) { const c = visit(m); if (c) return c; }
    }
    stack.pop();
    state.set(n, 2);
    return null;
  };
  for (const id of [...ids].sort()) if (!state.has(id)) { const c = visit(id); if (c) return c; }
  return null;
}

function adjacency(edges: Dependency[]) {
  const m = new Map<string, string[]>();
  for (const e of edges) m.set(e.from, [...(m.get(e.from) ?? []), e.to]);
  for (const v of m.values()) v.sort();
  return m;
}

/** Kahn's algorithm, smallest ready id first. Assumes no cycle. ponytail: O(n²) pick, fine for plan sizes. */
function topoOrder(ids: string[], edges: Dependency[]): string[] {
  const indeg = new Map(ids.map((id) => [id, 0]));
  for (const e of edges) indeg.set(e.to, indeg.get(e.to)! + 1);
  const succ = adjacency(edges);
  const ready = ids.filter((id) => indeg.get(id) === 0).sort();
  const out: string[] = [];
  while (ready.length) {
    const n = ready.shift()!;
    out.push(n);
    for (const m of succ.get(n) ?? []) {
      indeg.set(m, indeg.get(m)! - 1);
      if (indeg.get(m) === 0) { ready.push(m); ready.sort(); }
    }
  }
  return out;
}

export function schedule(activities: ScheduleActivity[], deps: Dependency[], today: string, options: ScheduleOptions = {}): ScheduleResult {
  const ids = activities.map((a) => a.id);
  const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
  const { errors, warnings, edges } = validateGraph(ids, deps);
  for (const id of new Set(dupIds)) errors.push({ kind: 'duplicate', ref: id, message: `Activity id ${id} appears twice` });
  if (errors.length) return { ok: false, errors };

  const byId = new Map(activities.map((a) => [a.id, a]));
  const preds = new Map<string, Dependency[]>();
  const succs = new Map<string, Dependency[]>();
  for (const e of edges) {
    preds.set(e.to, [...(preds.get(e.to) ?? []), e]);
    succs.set(e.from, [...(succs.get(e.from) ?? []), e]);
  }
  const independent = new Set(options.independent ?? []);
  const order = topoOrder(ids, edges);
  const floorToday = nextWorkingDay(today);
  const rows: Record<string, ScheduledActivity> = {};
  const durOf = new Map<string, number>();

  // Forward pass.
  for (const id of order) {
    const a = byId.get(id)!;
    const durationAssumed = a.durationDays == null;
    const dur = Math.max(1, a.durationDays ?? 1);
    const inGraph = preds.has(id) || succs.has(id);
    const base = { id, stage: a.stage ?? '', durationAssumed, inGraph: inGraph || independent.has(id) };
    if (a.status === 'DONE') {
      const ef = a.actualEnd ?? a.forecastEnd;
      const es = addWorkingDays(ef, -(dur - 1));
      rows[id] = { ...base, es, ef, ls: es, lf: ef, totalFloat: null, driver: 'fixed', critical: false };
      continue;
    }
    // Earliest start: latest of project/stage start, predecessors' finish + lag + 1, today (if not started).
    let es: string | undefined = a.earliestStart;
    let esBy: DriverKind = 'earliestStart';
    let drivingPredecessorId: string | undefined;
    for (const e of [...(preds.get(id) ?? [])].sort((x, y) => (x.from < y.from ? -1 : 1))) {
      const s = addWorkingDays(rows[e.from].ef, 1 + (e.lagDays ?? 0));
      if (!es || s > es) [es, esBy, drivingPredecessorId] = [s, 'predecessor', e.from];
    }
    if (a.status === 'OPEN' && (!es || floorToday > es)) [es, esBy, drivingPredecessorId] = [floorToday, 'today', undefined];
    if (!es) [es, esBy] = [addWorkingDays(a.forecastEnd, -(dur - 1)), 'estimate'];

    // Finish: latest of start + duration, own estimate, external commitment + 1, today. The date never moves on a tie,
    // but the driver is the constraint the estimate equals (so a forecast already pushed by a commitment or a
    // predecessor still explains itself as such on the next read).
    const candidates: [DriverKind, string][] = [
      ['estimate', a.forecastEnd],
      [esBy, addWorkingDays(es, dur - 1)],
      ...(a.externalFinish ? [['external', addWorkingDays(a.externalFinish, 1)] as [DriverKind, string]] : []),
      ['today', floorToday],
    ];
    let [driver, ef] = candidates[0];
    for (const [k, d] of candidates.slice(1)) if (d > ef || (d === ef && driver === 'estimate' && k !== 'today')) [driver, ef] = [k, d];
    rows[id] = { ...base, es, ef, ls: es, lf: ef, totalFloat: 0, drivingPredecessorId, driver, critical: false };
    durOf.set(id, dur);
  }

  // Stage milestones and basis.
  const milestones: Record<string, { forecastEnd: string; activityId: string }> = {};
  for (const id of order) {
    const r = rows[id];
    const m = milestones[r.stage];
    if (!m || r.ef > m.forecastEnd) milestones[r.stage] = { forecastEnd: r.ef, activityId: id };
  }
  const stageBasis: Record<string, Basis> = {};
  for (const stage of Object.keys(milestones)) stageBasis[stage] = basisOf(Object.values(rows).filter((r) => r.stage === stage), byId);

  // Backward pass: lf = min(stage target, successors' ls − lag − 1). Done activities don't constrain.
  for (const id of [...order].reverse()) {
    const r = rows[id];
    if (byId.get(id)!.status === 'DONE') continue;
    let lf = options.targets?.[r.stage] ?? milestones[r.stage].forecastEnd;
    for (const e of succs.get(id) ?? []) {
      if (byId.get(e.to)!.status === 'DONE') continue;
      lf = minDate(lf, addWorkingDays(rows[e.to].ls, -(1 + (e.lagDays ?? 0))));
    }
    r.lf = lf;
    r.ls = addWorkingDays(lf, -(durOf.get(id)! - 1)); // latest start for its duration (own estimate may be longer)
    r.totalFloat = workingDaysBetween(r.ef, lf);
    r.critical = r.totalFloat <= 0;
  }

  return { ok: true, rows, order, basis: basisOf(Object.values(rows), byId), stageBasis, milestones, warnings };
}

function basisOf(rows: ScheduledActivity[], byId: Map<string, ScheduleActivity>): Basis {
  const open = rows.filter((r) => byId.get(r.id)!.status !== 'DONE');
  const inGraph = open.filter((r) => r.inGraph).length;
  return open.length && inGraph === open.length ? 'complete' : inGraph ? 'partial' : 'none';
}

export interface ForecastChange {
  id: string;
  from: string;
  to: string;
  /** The root change; every knock-on change links to it so root-cause days are counted once. */
  originId: string;
  driver: DriverKind;
}

/**
 * Knock-on forecast changes caused by `changedId` (its own move already applied in `activities` by the
 * caller, or an externalFinish just set on it). Returns only activities whose finish is driven, through a
 * chain of driving predecessors, by `changedId` (plus `changedId` itself if the engine moved it, e.g. an
 * external commitment). Unrelated activities are never touched; done activities and baselines never move.
 */
export function recomputeForecasts(
  activities: ScheduleActivity[],
  deps: Dependency[],
  today: string,
  changedId: string,
  originId: string = changedId,
  options?: ScheduleOptions,
): { ok: true; changes: ForecastChange[]; result: ScheduleResult } | { ok: false; errors: ValidationIssue[] } {
  const result = schedule(activities, deps, today, options);
  if (!result.ok) return result;
  const affected = new Set([changedId]);
  const changes: ForecastChange[] = [];
  const byId = new Map(activities.map((a) => [a.id, a]));
  for (const id of result.order) {
    const r = result.rows[id];
    const a = byId.get(id)!;
    const caused = id === changedId || (r.driver === 'predecessor' && affected.has(r.drivingPredecessorId!));
    if (!caused) continue;
    affected.add(id);
    if (a.status !== 'DONE' && r.ef !== a.forecastEnd) changes.push({ id, from: a.forecastEnd, to: r.ef, originId, driver: r.driver });
  }
  return { ok: true, changes, result };
}

/** Zero-float activities of the stage in topological order; null unless the stage's graph is complete. */
export function criticalPath(result: ScheduleResult, stage: string): string[] | null {
  if (!result.ok || result.stageBasis[stage] !== 'complete') return null;
  return result.order.filter((id) => result.rows[id].stage === stage && result.rows[id].critical);
}

export interface RootCause {
  /** Activity at the start of the driving chain. */
  activityId: string;
  driver: DriverKind;
  /** Milestone activity back to the root cause. */
  chain: string[];
  explanation: string;
}

const DRIVER_TEXT: Record<DriverKind, string> = {
  fixed: 'its actual completion',
  estimate: "its owner's forecast",
  predecessor: 'a predecessor',
  external: 'an accepted external commitment',
  today: 'remaining work that cannot finish before today',
  earliestStart: 'the project/stage start',
};

/** What drives the milestone (a stage code or an activity id): follow driving predecessors to the root. */
export function slippageRootCause(result: ScheduleResult, milestone: string): RootCause | null {
  if (!result.ok) return null;
  let id = result.rows[milestone] ? milestone : result.milestones[milestone]?.activityId;
  if (!id) return null;
  const chain = [id];
  while (result.rows[id].driver === 'predecessor' && result.rows[id].drivingPredecessorId) {
    id = result.rows[id].drivingPredecessorId!;
    chain.push(id);
  }
  const driver = result.rows[id].driver;
  return { activityId: id, driver, chain, explanation: `${chain[0]} is driven by ${id} via ${DRIVER_TEXT[driver]}` };
}

/** Net milestone variance in working days (positive = late). */
export const milestoneVariance = (baselineEnd: string, forecastEnd: string) => workingDaysBetween(baselineEnd, forecastEnd);

/** Gross activity-days lost: every forward move counted, cascades included (pull-ins don't offset). */
export const grossSlippage = (changes: { from: string; to: string }[]) =>
  changes.reduce((s, c) => s + Math.max(0, workingDaysBetween(c.from, c.to)), 0);

/** Root-cause days: only changes without an originId (knock-ons excluded). */
export const rootCauseSlippage = (changes: { from: string; to: string; originId?: string }[]) =>
  grossSlippage(changes.filter((c) => !c.originId));

/** Latest accepted commitment linked to a plan activity. Proposed (not accepted) dates are ignored, and so is a request
 *  whose delivery was confirmed (receivedAt): delivery releases the constraint, so a later recompute does not keep pushing. */
export function acceptedExternalFinish(requests: Request[], projectId: string, a: Pick<PlanActivity, 'activityId' | 'requestId'>): string | undefined {
  const dates = requests
    .filter((r) => r.id === a.requestId || (r.projectId === projectId && r.activityId === a.activityId))
    .filter((r) => hasAcceptedCommitment(r) && !r.receivedAt)
    .map((r) => r.committedDate!);
  return dates.length ? maxDate(...dates) : undefined;
}

export const activityRef = (projectId: string, activityId: string) => `${projectId}:${activityId}`;

/** Maps a project plan to engine input (ids = `${projectId}:${activityId}`). */
export function planToScheduleInput(projectId: string, plan: PlanActivity[], requests: Request[] = []): ScheduleActivity[] {
  return plan.map((a) => ({
    id: activityRef(projectId, a.activityId),
    stage: a.stage,
    durationDays: a.plannedDays,
    baselineStart: a.baselineStart,
    baselineEnd: a.baselineEnd,
    committedEnd: a.committedEnd,
    forecastEnd: a.forecastEnd,
    actualEnd: a.actualEnd,
    status: a.status,
    externalFinish: acceptedExternalFinish(requests, projectId, a),
  }));
}
