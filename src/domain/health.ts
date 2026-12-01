// Project health and milestone impact: the ONE derived read of how a project stands. Pure, recomputed on read.
// `project.rag` stays stored as the 13 Oct deck judgement (and the fallback when nothing is dated); it is never live truth.
import { addWorkingDays, daysBetween } from '../lib/dates';
import { isRequestBlocking } from './requests';
import { currentStageActivities } from './gate';
import { demoDependenciesFor } from './demoDependencies';
import {
  BASIS_LABEL, activityRef, criticalPath, planToScheduleInput, schedule, slippageRootCause,
  type Basis, type Dependency, type RootCause, type ScheduleResult, type ValidationIssue,
} from './schedule';
import { isDraftProject, type DomainState, type Project, type Rag, type Request, type Task } from './types';

// ---- Dependency schedule (Phase 04, 4F/4E): the one read of a project's schedule --------------------------------

/**
 * A project's dependency graph. Projects with a graph: prj-rac-01 (DEMO_PROJECT_IDS) and every FULL_NPD project, i.e.
 * the demo programme models prj-tdodu-30 / -50 and FULL_NPD projects published from the wizard. The demo graph covers
 * DV only, so their other stages schedule with basis 'none' (existing plan, sequential cascade). Everything else: [].
 * Note: on the FULL_NPD models the template scheduler packs DV slightly tighter than the graph allows (a few DV
 * activities and DV sign-off 1 working day later in `projectSchedule` rows than stored); stored forecasts only move
 * when something on their chain moves.
 */
export const projectDependencies = (p: Pick<Project, 'id' | 'plan' | 'templateId'>): Dependency[] =>
  demoDependenciesFor(p.id, p.plan, { workflow: p.templateId === 'FULL_NPD' ? 'FULL_NPD' : undefined });

export interface ProjectSchedule {
  deps: Dependency[];
  /** Engine result over the whole plan (rows keyed `${projectId}:${activityId}` with es/ef/ls/lf/totalFloat/critical/driver). */
  result: ScheduleResult;
  /** Per stage; 'none' for every stage without dependency edges. Empty when the graph is invalid. */
  stageBasis: Record<string, Basis>;
  /** Per stage; only where the stage's graph is complete (else null). */
  criticalPath: Record<string, string[] | null>;
  /** Graph warnings (duplicates) or, when `result.ok` is false, the errors. */
  warnings: ValidationIssue[];
}

const NO_REQUESTS: Request[] = [];
const scheduleCache = new WeakMap<Project, WeakMap<Request[], { today: string; value: ProjectSchedule | null }>>();

/**
 * The project's schedule from its plan, dependency graph and accepted request commitments. Pure and memoised per
 * (project object, requests array, today): store updates replace those objects, so a cached value is never stale.
 * Never mutates its inputs. null for a project without a plan.
 *
 * For a Gantt: draw bars from the STORED plan dates (forecastEnd etc.), and use `result.rows` only for float, critical
 * and driver. The engine lifts unfinished overdue work to today in its rows (remaining work cannot finish in the past),
 * so a row's es/ef can differ from the stored forecast.
 */
export function projectSchedule(p: Project, s: { requests?: Request[]; demoToday: string }): ProjectSchedule | null {
  if (!p.plan?.length) return null;
  const requests = s.requests ?? NO_REQUESTS;
  const byReq = scheduleCache.get(p) ?? new WeakMap();
  scheduleCache.set(p, byReq);
  const hit = byReq.get(requests);
  if (hit && hit.today === s.demoToday) return hit.value;
  const deps = projectDependencies(p);
  const result = schedule(planToScheduleInput(p.id, p.plan, requests), deps, s.demoToday);
  const stageBasis = result.ok ? result.stageBasis : {};
  const value: ProjectSchedule = {
    deps, result, stageBasis,
    criticalPath: Object.fromEntries(Object.keys(stageBasis).map((st) => [st, criticalPath(result, st)])),
    warnings: result.ok ? result.warnings : result.errors,
  };
  byReq.set(requests, { today: s.demoToday, value });
  return value;
}

/** The current stage's schedule when it has dependencies (basis ≠ 'none'), else null (sequential model). */
function currentStageSchedule(p: Project, s: { requests?: Request[]; demoToday: string }) {
  const ps = projectSchedule(p, s);
  const basis: Basis = ps?.stageBasis[p.stage] ?? 'none';
  return ps && ps.result.ok && basis !== 'none' ? { result: ps.result, basis } : null;
}

export type HealthSource = 'calculated' | 'override' | 'deck' | 'hold' | 'stopped';
export interface ProjectHealth {
  /** From open tasks + open current-stage activities vs the next milestone. 'unknown' when nothing is dated to judge. */
  calculated: Rag | 'unknown';
  /** Approved team-lead override (Q11), kept alongside the calculated value. */
  override?: Rag;
  /** What screens show: override > calculated > deck RAG. Stopped / on hold show their last RAG with that source. */
  effective: Rag;
  source: HealthSource;
  reason: string;
}

/** `requests` feeds accepted commitments into the dependency schedule; pass it wherever it is at hand (every store
 *  selector does). Without it, stored forecasts (which already carry propagated commitments) are used as they are. */
type HS = Pick<DomainState, 'tasks' | 'demoToday' | 'settings'> & { requests?: Request[] };

/** Open current-stage scope: open project tasks and open activities of the current stage (Phase 04: plus stages merged
 *  into it; the current track step for a templated tooling / infra plan). When the current stage has dependencies an
 *  activity's date is the scheduled finish (predecessors and commitments pushed in, never before today); otherwise
 *  its stored forecast. */
function openScope(p: Project, s: { tasks: Task[]; requests?: Request[]; demoToday: string }) {
  const sch = currentStageSchedule(p, s);
  return {
    sch,
    items: [
      ...s.tasks.filter((t) => t.projectId === p.id && t.status !== 'DONE').map((t) => ({ id: t.id, forecast: t.forecastDate })),
      ...currentStageActivities(p).filter((a) => a.status !== 'DONE').map((a) => {
        const id = activityRef(p.id, a.activityId);
        return { id, forecast: sch?.result.rows[id]?.ef ?? a.forecastEnd };
      }),
    ],
  };
}

/** The committed milestone health judges against: the current stage's committed end when the project has a stagePlan
 *  (authoritative, Phase 04), else the stored next milestone date (seed projects). */
export const committedMilestone = (p: Project): string | null =>
  p.stagePlan?.find((x) => x.stage === p.stage)?.committedEnd ?? p.nextMilestoneDate ?? null;

/** When open work can finish at the earliest: its forecast, or today if that has passed. */
const expected = (forecast: string, today: string) => (forecast < today ? today : forecast);

/** Client Q11: red if open work lands after the next milestone; amber within `amberWithinDays` working days of it or
 *  anything overdue; else green. No milestone date: amber if overdue, otherwise unknown (nothing to judge against). */
export function calculatedHealth(p: Project, s: HS): { rag: Rag | 'unknown'; reason: string } {
  const raw = openScope(p, s).items.map((x) => x.forecast);
  if (!raw.length) return { rag: 'unknown', reason: 'No dated open work' };
  const overdue = raw.filter((d) => d < s.demoToday).length;
  const dates = raw.map((d) => expected(d, s.demoToday)); // open work cannot finish before today
  const ms = committedMilestone(p);
  if (ms) {
    const late = dates.filter((d) => d > ms).length;
    if (late) return { rag: 'red', reason: `${late} item${late === 1 ? '' : 's'} after the milestone` };
    const edge = addWorkingDays(ms, -s.settings.amberWithinDays);
    const tight = dates.filter((d) => d > edge).length;
    if (tight) return { rag: 'amber', reason: `${tight} item${tight === 1 ? '' : 's'} within ${s.settings.amberWithinDays} working days of the milestone` };
  }
  if (overdue) return { rag: 'amber', reason: `${overdue} overdue` };
  return ms ? { rag: 'green', reason: 'All open work inside the milestone' } : { rag: 'unknown', reason: 'No milestone date' };
}

export function projectHealth(p: Project, s: HS): ProjectHealth {
  const calc = calculatedHealth(p, s);
  const override = p.ragOverride?.rag;
  const fallback = calc.rag === 'unknown' ? p.rag : calc.rag;
  if (p.stopped) return { calculated: calc.rag, override, effective: override ?? fallback, source: 'stopped', reason: 'Stopped' };
  if (p.onHold || p.stage === 'ON_HOLD') return { calculated: calc.rag, override, effective: override ?? fallback, source: 'hold', reason: 'On hold' };
  if (override) return { calculated: calc.rag, override, effective: override, source: 'override', reason: p.ragOverride!.note };
  if (calc.rag === 'unknown') return { calculated: 'unknown', effective: p.rag, source: 'deck', reason: `${calc.reason}; showing the 13 Oct deck status` };
  return { calculated: calc.rag, effective: calc.rag, source: 'calculated', reason: calc.reason };
}

/** Health for every project, keyed by id. */
export const healthMap = (s: HS & Pick<DomainState, 'projects'>) => new Map(s.projects.map((p) => [p.id, projectHealth(p, s)]));

/** Projects whose effective health is red (live counterpart of metrics.projectsAtRed, which reads the deck RAG). */
export const projectsRedNow = (s: HS & Pick<DomainState, 'projects'>, teamId?: string) =>
  s.projects.filter((p) => !isDraftProject(p) && (!teamId || p.teamId === teamId) && projectHealth(p, s).effective === 'red').length;

// ---- Milestone impact ----------------------------------------------------------------------------------------

export interface MilestoneImpact {
  milestone: string | null;
  /** The committed milestone date. Forecast moves never change it. */
  committed: string | null;
  /** Latest expected finish of the open current-stage scope (open project tasks + open current-stage activities);
   *  an overdue item counts as finishing today at the earliest. */
  forecast: string | null;
  /** forecast − committed in calendar days; null when either is missing. */
  varianceDays: number | null;
  /** Store ids of open scope items forecast after the committed milestone. */
  affected: string[];
  /** Live requests that hold up open scope items. */
  blockingRequestIds: string[];
  /** 'sequential': the latest open forecast decides the milestone (no dependencies for the current stage).
   *  'dependency': the current stage's activities are scheduled through the dependency graph (projectSchedule). */
  model: 'sequential' | 'dependency';
  /** Basis of the current stage's forecast, with the label screens show next to it. */
  basis: Basis;
  basisLabel: string;
  /** Current stage's critical path (activity refs) — only when its graph is complete. */
  criticalPath?: string[];
  /** What drives the current stage's milestone (dependency model only). */
  rootCause?: RootCause;
}

export function milestoneImpact(p: Project, s: Pick<DomainState, 'tasks' | 'requests' | 'demoToday'>): MilestoneImpact {
  const { sch, items } = openScope(p, s);
  const scope = items.map((x) => ({ id: x.id, forecast: expected(x.forecast, s.demoToday) }));
  const basis: Basis = sch?.basis ?? 'none';
  const cp = sch ? criticalPath(sch.result, p.stage) : null;
  const rootCause = sch ? slippageRootCause(sch.result, p.stage) : null;
  const committed = committedMilestone(p);
  const forecast = scope.reduce<string | null>((m, x) => (!m || x.forecast > m ? x.forecast : m), null);
  const ids = new Set(scope.map((x) => x.id));
  const blocks = (r: Request) => isRequestBlocking(r) && ((!!r.taskId && ids.has(r.taskId)) || (!!r.activityId && r.projectId === p.id && ids.has(`${p.id}:${r.activityId}`))
    || !!r.affects?.some((x) => (!!x.taskId && ids.has(x.taskId)) || (!!x.activityId && x.projectId === p.id && ids.has(`${p.id}:${x.activityId}`))));
  return {
    milestone: p.nextMilestone ?? null,
    committed,
    forecast,
    varianceDays: committed && forecast ? daysBetween(committed, forecast) : null,
    affected: committed ? scope.filter((x) => x.forecast > committed).map((x) => x.id) : [],
    blockingRequestIds: s.requests.filter(blocks).map((r) => r.id),
    model: sch ? 'dependency' : 'sequential',
    basis,
    basisLabel: BASIS_LABEL[basis],
    ...(cp ? { criticalPath: cp } : {}),
    ...(rootCause ? { rootCause } : {}),
  };
}

/** (3) Net milestone variance across active projects where it can be derived: days the latest open forecast lands
 *  after the committed next milestone, summed over projects that are late. */
export function netMilestoneVariance(s: Pick<DomainState, 'tasks' | 'requests' | 'projects' | 'demoToday'>): { days: number; projects: number; derivable: number } {
  let days = 0, projects = 0, derivable = 0;
  for (const p of s.projects) {
    if (p.stopped || p.onHold || p.stage === 'ON_HOLD' || isDraftProject(p)) continue;
    const v = milestoneImpact(p, s).varianceDays;
    if (v === null) continue;
    derivable++;
    if (v > 0) { days += v; projects++; }
  }
  return { days, projects, derivable };
}
