// What a timeline draws, as data. Pure. Bars come ONLY from stored dates (baseline / committed / forecast / actual);
// schedule rows (projectSchedule) are used for float, critical and driver, never for bar positions.
import { addDays, addWorkingDays, daysBetween } from '../../lib/dates';
import type { Dependency } from '../../domain/schedule';
import { STAGE_LABEL, type PlanActivity, type Project, type StageCode, type StagePlan } from '../../domain/types';

export interface Span { from: string; to: string }
export interface ActivityBars {
  baseline: Span;
  /** Forecast bar: ends at the stored forecastEnd (actual end when done); starts plannedDays working days earlier. */
  forecast: Span;
  committed: string;
  actual?: string;
}

/** Bars for one plan activity from its stored dates. */
export function activityBars(a: Pick<PlanActivity, 'baselineStart' | 'baselineEnd' | 'committedEnd' | 'forecastEnd' | 'actualEnd' | 'plannedDays' | 'status'>): ActivityBars {
  const end = a.status === 'DONE' && a.actualEnd ? a.actualEnd : a.forecastEnd;
  const dur = Math.max(1, a.plannedDays ?? (Math.max(0, daysBetween(a.baselineStart, a.baselineEnd)) || 1));
  const from = a.plannedDays ? addWorkingDays(end, -(dur - 1)) : addDays(end, -(daysBetween(a.baselineStart, a.baselineEnd)));
  return {
    baseline: { from: a.baselineStart, to: a.baselineEnd },
    forecast: { from: from <= end ? from : end, to: end },
    committed: a.committedEnd,
    ...(a.actualEnd ? { actual: a.actualEnd } : {}),
  };
}

export interface StageSegment {
  stage: StageCode;
  label: string;
  applicability: StagePlan['applicability'];
  mergedInto?: StageCode;
  baseline: Span | null;
  /** Previous drawn stage's forecast end + 1 day (the first stage: its baseline start) → this stage's forecast end. */
  forecast: Span | null;
  committed: string | null;
  actual: string | null;
}

/** Stage segments for a portfolio row from the stored stagePlan. Skipped stages carry no bars. [] = no schedule. */
export function stageSegments(p: Pick<Project, 'stagePlan'>): StageSegment[] {
  let prevEnd: string | null = null;
  return (p.stagePlan ?? []).map((e) => {
    const skipped = e.applicability === 'SKIPPED';
    const end = e.actualEnd ?? e.forecastEnd;
    const start = prevEnd ? addDays(prevEnd, 1) : e.baselineStart;
    const forecast = !skipped && end && start ? { from: start <= end ? start : end, to: end } : null;
    if (forecast) prevEnd = forecast.to;
    return {
      stage: e.stage, label: STAGE_LABEL[e.stage], applicability: e.applicability, ...(e.mergedInto ? { mergedInto: e.mergedInto } : {}),
      baseline: !skipped && e.baselineStart && e.baselineEnd ? { from: e.baselineStart, to: e.baselineEnd } : null,
      forecast, committed: skipped ? null : e.committedEnd || null, actual: skipped ? null : e.actualEnd ?? null,
    };
  });
}

/** Edges to draw: only real dependencies whose both ends are on screen. */
export const visibleLinks = (deps: Dependency[], shown: (id: string) => boolean) => deps.filter((d) => shown(d.from) && shown(d.to));

/** Predecessors (store ids) of an activity in the project's dependency graph. */
export const predecessorsOf = (deps: Dependency[], id: string) => deps.filter((d) => d.to === id).map((d) => d.from);
