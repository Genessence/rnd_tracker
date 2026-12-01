// One read model for every project view (Projects list / board, Portfolio, Team workspace). Pure functions plus
// thin hooks: the list and the board render the SAME filtered rows, so counts always reconcile.
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { can, canSeeProject } from '../../../domain/access';
import { nextStage } from '../../../domain/gate';
import { milestoneImpact, projectHealth, type MilestoneImpact, type ProjectHealth } from '../../../domain/health';
import { isRequestBlocking } from '../../../domain/requests';
import { isDraftProject, RAIL_STAGES, STAGE_LABEL, type Decision, type Project, type Rag, type RailStage } from '../../../domain/types';
import { isItemBlocked, isItemOpen, isItemOverdue, projectProgress, projectScope, workItems, type Progress, type WorkItem } from '../../../domain/workitems';
import { addDays } from '../../../lib/dates';
import { shortTeam, useHealthMap, useWorkItems } from '../../../store/selectors';
import { useStore, type AppData } from '../../../store/store';

// ---- Board groups ---------------------------------------------------------------------------------------------
export type BoardGroup = RailStage | 'TOOLING' | 'INFRA' | 'ON_HOLD' | 'STOPPED';
/** Full lifecycle, always shown (empty columns included). */
export const BOARD_GROUPS: BoardGroup[] = [...RAIL_STAGES, 'TOOLING', 'INFRA', 'ON_HOLD', 'STOPPED'];
export const BOARD_GROUP_LABEL: Record<BoardGroup, string> = { ...STAGE_LABEL, STOPPED: 'Stopped' };

/** The one column a project belongs to; each project lands in exactly one, by precedence:
 *  stopped > on hold (flag or the seed's ON_HOLD stage) > tooling / infra track > its rail stage (from project.stage).
 *  A gate Go changes project.stage, so the project moves column with no board-specific state. */
export function boardGroup(p: Project): BoardGroup {
  if (p.stopped) return 'STOPPED';
  if (p.onHold || p.stage === 'ON_HOLD') return 'ON_HOLD';
  return p.stage as BoardGroup; // TOOLING, INFRA or a rail stage (ON_HOLD handled above)
}

/** Rail stages passed over by a "Go, skip next stage" gate decision (derived from decided gate asks). */
export function skippedStages(p: Project, decisions: Decision[]): RailStage[] {
  return decisions
    .filter((d) => d.kind === 'GATE' && d.projectId === p.id && d.skipStage && d.status === 'DECIDED' && d.stage)
    .map((d) => nextStage(d.stage!))
    .filter((s): s is RailStage => !!s);
}

// ---- Rows -----------------------------------------------------------------------------------------------------
export interface ProjectRow {
  p: Project;
  group: BoardGroup;
  teamName: string;
  ownerName: string;
  health: ProjectHealth;
  impact: MilestoneImpact;
  progress: Progress;
  /** Open / overdue / blocked scope items (plan activities when there is a plan, else tasks; never child tasks). */
  open: number;
  overdue: number;
  blocked: number;
  /** Requests on this project that still hold work up (isRequestBlocking). */
  blocking: number;
  skipped: RailStage[];
}

type RS = Pick<AppData, 'projects' | 'tasks' | 'requests' | 'people' | 'teams' | 'decisions' | 'demoToday' | 'settings'>;

/** Every active project the persona may see (canSeeProject), with its derived figures. Drafts are not active work:
 *  they never appear in a list, board or count (see draftProjects). */
export function buildProjectRows(s: RS, personId: string, items: WorkItem[] = workItems(s), health?: Map<string, ProjectHealth>): ProjectRow[] {
  const team = (id: string) => shortTeam(s.teams.find((t) => t.id === id)?.name ?? id);
  return s.projects.filter((p) => !isDraftProject(p) && canSeeProject(s, personId, p)).map((p) => {
    const scope = projectScope(items, p);
    return {
      p,
      group: boardGroup(p),
      teamName: team(p.teamId),
      ownerName: s.people.find((x) => x.id === p.ownerId)?.name ?? 'Unassigned',
      health: health?.get(p.id) ?? projectHealth(p, s),
      impact: milestoneImpact(p, s),
      progress: projectProgress(items, p),
      open: scope.filter(isItemOpen).length,
      overdue: scope.filter((w) => isItemOverdue(w, s.demoToday)).length,
      blocked: scope.filter(isItemBlocked).length,
      blocking: s.requests.filter((r) => r.projectId === p.id && isRequestBlocking(r)).length,
      skipped: skippedStages(p, s.decisions),
    };
  });
}

/** Days ahead a committed milestone counts as "approaching" for board order. */
export const APPROACHING_DAYS = 14;
/** No live basis for health: the shown value is the 13 Oct deck fallback. */
export const isHealthUnknown = (r: ProjectRow) => r.health.source === 'deck';

/** Phase 05.1: the one health classification for counts, charts and the health filter. Each project lands in exactly
 *  one bucket: stopped > on hold > unknown (no live basis: deck status only, never counted as on track) > the live
 *  (calculated or approved override) effective health. */
export type HealthBucket = 'green' | 'amber' | 'red' | 'unknown' | 'hold' | 'stopped';
export const HEALTH_BUCKETS: HealthBucket[] = ['green', 'amber', 'red', 'hold', 'unknown', 'stopped'];
export function healthBucket(r: Pick<ProjectRow, 'group' | 'health'>): HealthBucket {
  if (r.group === 'STOPPED') return 'stopped';
  if (r.group === 'ON_HOLD') return 'hold';
  if (r.health.source === 'deck') return 'unknown';
  return r.health.effective;
}

/** Board priority: 0 delayed (red), 1 at risk, 2 committed milestone within APPROACHING_DAYS, 3 the rest. */
export function boardRank(r: ProjectRow, today: string): number {
  if (r.health.effective === 'red') return 0;
  if (r.health.effective === 'amber') return 1;
  const ms = r.p.nextMilestoneDate;
  return ms && ms >= today && ms <= addDays(today, APPROACHING_DAYS) ? 2 : 3;
}
/** Deterministic order: rank, then name, then id (stable whatever the input order). */
export const byBoardOrder = (today: string) => (a: ProjectRow, b: ProjectRow) =>
  boardRank(a, today) - boardRank(b, today) || a.p.name.localeCompare(b.p.name) || a.p.id.localeCompare(b.p.id);

/** Rows per column, every column present, each sorted by board order. */
export function groupRows(rows: ProjectRow[], today: string): Map<BoardGroup, ProjectRow[]> {
  const m = new Map<BoardGroup, ProjectRow[]>(BOARD_GROUPS.map((g) => [g, []]));
  for (const r of rows) m.get(r.group)!.push(r);
  for (const list of m.values()) list.sort(byBoardOrder(today));
  return m;
}

// ---- Filters --------------------------------------------------------------------------------------------------
export type HealthFilter = Rag | 'unknown' | '';
export interface ProjectFilter {
  q: string;
  team: string;
  /** A board group: rail stage, TOOLING, INFRA, ON_HOLD or STOPPED. */
  stage: BoardGroup | '';
  customer: string;
  health: HealthFilter;
  /** Committed milestone within this many days from today ('' = any). */
  upcoming: '' | '14' | '30';
}
export const NO_FILTER: ProjectFilter = { q: '', team: '', stage: '', customer: '', health: '', upcoming: '' };

export function filterRows(rows: ProjectRow[], f: ProjectFilter, today: string): ProjectRow[] {
  const q = f.q.trim().toLowerCase();
  const until = f.upcoming ? addDays(today, Number(f.upcoming)) : '';
  return rows.filter(({ p, group, health, teamName, ownerName }) =>
    (!q || [p.name, p.id, p.customer ?? '', teamName, ownerName].some((x) => x.toLowerCase().includes(q)))
    && (!f.team || p.teamId === f.team)
    && (!f.stage || group === f.stage)
    && (!f.customer || p.customer === f.customer)
    && (!f.health || healthBucket({ group, health }) === f.health)
    && (!until || (!!p.nextMilestoneDate && p.nextMilestoneDate >= today && p.nextMilestoneDate <= until)));
}

// ---- View preference (UI only, per browser; not demo data) ----------------------------------------------------
/** Views a project page can show (ProjectViewSwitcher). */
export type ProjectView = 'list' | 'board' | 'timeline';
const VIEWS: ProjectView[] = ['list', 'board', 'timeline'];
export function readView(key: string, fallback: ProjectView = 'list'): ProjectView {
  try {
    const v = localStorage.getItem(key) as ProjectView | null;
    return v && VIEWS.includes(v) ? v : fallback;
  } catch { return fallback; }
}
export function writeView(key: string, v: ProjectView) {
  try { localStorage.setItem(key, v); } catch { /* storage blocked: preference just isn't remembered */ }
}

/** Drafts the persona may continue or publish (same check as creating a project for that team). */
export function draftProjects(s: Pick<AppData, 'projects' | 'people' | 'teams' | 'tasks'>, personId: string): Project[] {
  return s.projects.filter((p) => isDraftProject(p) && !!p.draft && can(s as AppData, personId, 'createProject', { teamId: p.teamId }));
}

// ---- Hooks ----------------------------------------------------------------------------------------------------
/** Permission-scoped rows for the current persona, recomputed when the data changes. */
export function useProjectRows(): ProjectRow[] {
  const projects = useStore((s) => s.projects);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const decisions = useStore((s) => s.decisions);
  const demoToday = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  const meId = useStore((s) => s.currentPersonId);
  const items = useWorkItems();
  const health = useHealthMap();
  return useMemo(() => buildProjectRows({ projects, tasks, requests, people, teams, decisions, demoToday, settings }, meId, items, health),
    [projects, tasks, requests, people, teams, decisions, demoToday, settings, meId, items, health]);
}

export function useDraftProjects(): Project[] {
  const projects = useStore((s) => s.projects);
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const tasks = useStore((s) => s.tasks);
  const meId = useStore((s) => s.currentPersonId);
  return useMemo(() => draftProjects({ projects, people, teams, tasks }, meId), [projects, people, teams, tasks, meId]);
}

/** Filter state in the URL (?q=&team=&stage=&customer=&health=&upcoming=), so it survives view switches and back navigation. */
export function useProjectFilter(): [ProjectFilter, (patch: Partial<ProjectFilter> | null) => void] {
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => {
    const out = { ...NO_FILTER };
    for (const k of Object.keys(NO_FILTER) as (keyof ProjectFilter)[]) (out as Record<string, string>)[k] = params.get(k) ?? '';
    return out;
  }, [params]);
  const set = (patch: Partial<ProjectFilter> | null) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const k of Object.keys(NO_FILTER) as (keyof ProjectFilter)[]) {
      if (!patch) next.delete(k);
      else if (k in patch) { const v = patch[k]; if (v) next.set(k, v); else next.delete(k); }
    }
    return next;
  }, { replace: true });
  return [f, set];
}
