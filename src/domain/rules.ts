// Rules engine (plan section 8): evaluate(state, demoToday) -> Exception[], plus request-date propagation. Pure.
import { addDays, addWorkingDays, daysBetween, fmtShort, weekStart, workingDaysBetween } from '../lib/dates';
import { isOpen, isWaitingOnHead, personLoad } from './metrics';
import { projectDependencies, projectHealth } from './health';
import { isRequestBlocking } from './requests';
import { activityRef, planToScheduleInput, recomputeForecasts } from './schedule';
import type { DateChange, DomainState, Exception, PlanActivity, Project, Request, Task } from './types';

export type RuleState = Pick<DomainState, 'settings' | 'teams' | 'people' | 'projects' | 'tasks' | 'requests' | 'decisions'>;

export const headId = (s: Pick<DomainState, 'people'>) => s.people.find((p) => p.role === 'HEAD')?.id ?? '';
export const leaderOf = (s: Pick<DomainState, 'teams'>, teamId: string) =>
  s.teams.find((t) => t.id === teamId)?.leaderId ?? '';

/** Departments outside R&D do not log in (client Q17): R&D records their acknowledgement, dates and delivery. */
export const isOfflineTeam = (s: Pick<DomainState, 'teams'>, teamId: string) => {
  const kind = s.teams.find((t) => t.id === teamId)?.kind;
  return kind === 'cross-functional' || kind === 'external';
};

/** The requesting R&D side records the steps of a department that does not log in. */
export function recordsOnBehalf(s: Pick<DomainState, 'teams' | 'people'>, r: Request, personId: string): boolean {
  const me = s.people.find((p) => p.id === personId);
  const inReceiving = me?.teamId === r.toId || leaderOf(s, r.toId) === personId;
  const isRequester = r.raisedById === personId || me?.teamId === r.fromTeamId;
  return !inReceiving && isRequester && isOfflineTeam(s, r.toId);
}

/**
 * Who approves a committed-date change (client Q13): the team lead; the head when the new date passes the
 * project's next milestone or the project is red. ponytail: one approver, the head replaces the lead in those
 * cases (the lead is copied); make it a two-step chain if Amber wants both sign-offs recorded.
 */
export function dateChangeApprover(
  s: Pick<DomainState, 'teams' | 'people' | 'projects' | 'tasks' | 'demoToday' | 'settings'>,
  item: { projectId?: string | null; teamId: string } | undefined,
  proposedDate?: string,
): string {
  const head = headId(s);
  if (!item) return head;
  const p = s.projects.find((x) => x.id === item.projectId);
  const pastMilestone = !!p?.nextMilestoneDate && !!proposedDate && proposedDate > p.nextMilestoneDate;
  if ((p && projectHealth(p, s).effective === 'red') || pastMilestone) return head;
  return leaderOf(s, item.teamId) || head;
}

export function evaluate(state: RuleState, demoToday: string): Exception[] {
  const { settings: cfg, projects, tasks } = state;
  const head = headId(state);
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const red = new Set(projects.filter((p) => projectHealth(p, { tasks, requests: state.requests, settings: cfg, demoToday }).effective === 'red').map((p) => p.id));
  const out: Exception[] = [];
  const add = (e: Exception) => out.push(e);

  // Items with forecast/committed dates: open tasks and open activities of instantiated plans.
  type Item = { id: string; teamId: string; title: string; committed: string; forecast: string; project?: Project };
  const items: Item[] = tasks.filter(isOpen).map((t) => ({
    id: t.id,
    teamId: t.teamId,
    title: t.title,
    committed: t.committedDate,
    forecast: t.forecastDate,
    project: t.projectId ? projectById.get(t.projectId) : undefined,
  }));
  const r2Activities = new Set<string>(); // R2 only looks at the project's current stage
  for (const p of projects) {
    if (p.status === 'DRAFT') continue; // drafts are not live work
    for (const a of p.plan ?? []) {
      if (a.status === 'DONE') continue;
      const id = `${p.id}:${a.activityId}`;
      if (a.stage === p.stage) r2Activities.add(id);
      items.push({ id, teamId: p.teamId, title: `${a.sNo} ${a.name} · ${p.name}`, committed: a.committedEnd, forecast: a.forecastEnd, project: p });
    }
  }

  for (const it of items) {
    // R7: past its date and nobody re-forecast (forecast = committed, both in the past) -> leader. R1 never sees these.
    // ponytail: fixed 2-day grace; make it a setting if leaders want to tune it.
    if (it.forecast === it.committed && it.forecast < addDays(demoToday, -2)) {
      add({ id: `R7:${it.id}:${it.forecast}`, ruleId: 'R7', entityId: it.id, teamId: it.teamId, title: it.title,
        detail: `Was due ${fmtShort(it.forecast)}, ${daysBetween(it.forecast, demoToday)}d ago; not done and not re-forecast`,
        since: addDays(it.forecast, 3), routedToId: leaderOf(state, it.teamId) });
    }
    // R1: forecast beyond committed by more than N calendar days -> leader; red project also -> head.
    const slip = daysBetween(it.committed, it.forecast);
    if (slip > cfg.r1SlipDays) {
      const base = { ruleId: 'R1' as const, entityId: it.id, teamId: it.teamId, title: it.title,
        detail: `Forecast ${fmtShort(it.forecast)} is ${slip}d past committed ${fmtShort(it.committed)}`, since: addDays(it.committed, cfg.r1SlipDays + 1) };
      add({ ...base, id: `R1:${it.id}:${it.forecast}`, routedToId: leaderOf(state, it.teamId) });
      if (it.project && red.has(it.project.id)) add({ ...base, id: `R1:${it.id}:${it.forecast}:head`, routedToId: head });
    }
    // R2: forecast later than the project's next (mother) milestone -> project owner, then the head.
    const p = it.project;
    const isTask = !it.id.includes(':');
    if (p && !p.onHold && p.nextMilestoneDate && it.forecast > p.nextMilestoneDate && (isTask || r2Activities.has(it.id))) {
      const base = { ruleId: 'R2' as const, entityId: it.id, teamId: it.teamId, title: it.title,
        detail: `Forecast ${fmtShort(it.forecast)} lands after "${p.nextMilestone}" (${fmtShort(p.nextMilestoneDate)})`, since: demoToday };
      add({ ...base, id: `R2:${it.id}:${it.forecast}`, routedToId: p.ownerId });
      add({ ...base, id: `R2:${it.id}:${it.forecast}:head`, routedToId: head });
    }
  }

  // R3: waiting on the head, or a pending decision.
  const asked = new Set(state.decisions.filter((d) => d.status === 'PENDING' && d.taskId).map((d) => d.taskId));
  for (const t of tasks.filter((t) => isWaitingOnHead(t) && !asked.has(t.id)))
    add({ id: `R3:${t.id}`, ruleId: 'R3', entityId: t.id, teamId: t.teamId, title: t.title,
      detail: 'Waiting on R&D head', since: t.lastUpdatedAt, routedToId: head });
  for (const d of state.decisions.filter((d) => d.status === 'PENDING'))
    // A co-approver's step has its own id, so clearing it does not hide the head's step that follows.
    add({ id: d.approverId ? `R3:${d.id}:${d.approverId}` : `R3:${d.id}`, ruleId: 'R3', entityId: d.id, teamId: d.teamId, title: d.title,
      detail: d.ask || d.title, since: d.raisedOn, routedToId: d.approverId ?? head });

  // R4: not updated for N days -> owner; after N+3 days -> team leader; after N+3+7 days the head as well.
  for (const t of tasks.filter(isOpen)) {
    const age = daysBetween(t.lastUpdatedAt, demoToday);
    if (age < cfg.r4StaleDays) continue;
    const toLeader = age >= cfg.r4StaleDays + cfg.r4EscalateAfterDays;
    const base = { ruleId: 'R4' as const, entityId: t.id, teamId: t.teamId, title: t.title, detail: `Not updated for ${age} days` };
    add({ ...base, id: `R4:${t.id}:${t.lastUpdatedAt}`, since: addDays(t.lastUpdatedAt, cfg.r4StaleDays),
      routedToId: toLeader ? leaderOf(state, t.teamId) : t.ownerIds[0] });
    const headAfter = cfg.r4StaleDays + cfg.r4EscalateAfterDays + cfg.r4HeadAfterDays;
    if (age >= headAfter) add({ ...base, id: `R4:${t.id}:${t.lastUpdatedAt}:head`, since: addDays(t.lastUpdatedAt, headAfter), routedToId: head });
  }

  // R5: load above X% of capacity in each of the last 2 full weeks -> team leader (leaders -> head).
  const limit = (cfg.r5WeeklyCapacity * cfg.r5LoadPct) / 100;
  const thisWeek = weekStart(demoToday);
  const weeks = [addDays(thisWeek, -14), addDays(thisWeek, -7)];
  const owners = new Set([...tasks.flatMap((t) => t.ownerIds), ...projects.flatMap((p) => (p.plan ?? []).map((a) => a.ownerId ?? ''))]);
  for (const person of state.people) {
    if (!owners.has(person.id)) continue;
    const loads = weeks.map((w) => personLoad(tasks, person.id, w, projects));
    if (!loads.every((l) => l > limit)) continue;
    const leader = leaderOf(state, person.teamId);
    add({ id: `R5:${person.id}:${thisWeek}`, ruleId: 'R5', entityId: person.id, teamId: person.teamId,
      title: `${person.name} overloaded`, detail: `Load ${loads.join(' / ')} pts vs ${limit} pts limit (last 2 weeks)`,
      since: weeks[0], routedToId: leader && leader !== person.id ? leader : head });
  }

  // R6: request still OPEN more than N working days after it was raised -> receiving lead, and the raising team's lead.
  for (const r of state.requests) {
    if (r.status !== 'OPEN' || workingDaysBetween(r.raisedAt, demoToday) <= cfg.r6AckWorkingDays) continue;
    const base = { ruleId: 'R6' as const, entityId: r.id, teamId: r.fromTeamId, title: r.title,
      detail: `Not acknowledged since ${r.raisedAt}`, since: addWorkingDays(r.raisedAt, cfg.r6AckWorkingDays + 1) };
    const receiver = leaderOf(state, r.toId);
    const raiser = leaderOf(state, r.fromTeamId);
    add({ ...base, id: `R6:${r.id}`, routedToId: receiver });
    if (raiser && raiser !== receiver) add({ ...base, id: `R6:${r.id}:raiser`, routedToId: raiser });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Propagation: a request's committed date later than a linked item's forecast moves the item to request
// date + 1 working day, logged as WAITING_DEPT and attributed to whoever the request's own latest change blamed.

type PropState = Pick<DomainState, 'tasks' | 'projects' | 'dateChanges'> & { requests?: Request[] };
export interface PropagationCtx {
  byId: string;
  at: string;
  nextId: () => string;
}

/** Department the request's own latest date change blamed; falls back to the receiving department. */
export function requestBlame(request: Request, dateChanges: DateChange[]): string {
  const own = dateChanges.filter((c) => c.entity === 'request' && c.entityId === request.id).at(-1);
  return own?.attributedTo ?? request.toId;
}

/** Pushes later activities of the same plan when their predecessor now ends on or after them. */
export function cascadePlan(
  projectId: string,
  plan: PlanActivity[],
  fromIndex: number,
  attributedTo: string,
  ctx: PropagationCtx,
  changes: DateChange[],
  /** The change that moved plan[fromIndex]; every pushed activity is linked to it (originId). */
  originId?: string,
): PlanActivity[] {
  const next = [...plan];
  for (let i = fromIndex + 1; i < next.length; i++) {
    const prev = next[i - 1];
    const a = next[i];
    if (a.status === 'DONE' || a.forecastEnd > prev.forecastEnd) break;
    const to = addWorkingDays(prev.forecastEnd, 1);
    changes.push({ id: ctx.nextId(), entity: 'activity', entityId: `${projectId}:${a.activityId}`, field: 'forecast',
      from: a.forecastEnd, to, reasonCode: 'WAITING_DEPT', note: `Follows ${prev.sNo}`, attributedTo, byId: ctx.byId, at: ctx.at, originId });
    next[i] = { ...a, forecastEnd: to };
  }
  return next;
}

/**
 * Knock-on forecast moves after plan[i] moved (its move is already applied in `plan`; its DateChange is `rootId`).
 * - plan[i] in the project's dependency graph (projectDependencies): the Phase 04 scheduler. Only activities driven,
 *   through the graph, by plan[i] follow; parallel branches stay; done activities never move; baselines never change.
 *   plan[i]'s own date stays as the caller set it (the owner's / the request's call).
 * - otherwise (no graph, or the activity's stage has none): the sequential cascade (basis 'none').
 * Followers: reason WAITING_DEPT, attributed to `attributedTo` (the root's blame), originId = rootId, so the ledger
 * counts the root once (two-level origin: root → request change or the user's move; follower → root).
 */
export function propagatePlan(
  p: Pick<Project, 'id' | 'templateId'>,
  plan: PlanActivity[],
  i: number,
  attributedTo: string,
  ctx: PropagationCtx,
  changes: DateChange[],
  rootId: string | undefined,
  requests: Request[] = [],
): PlanActivity[] {
  const deps = projectDependencies({ ...p, plan });
  const ref = activityRef(p.id, plan[i].activityId);
  const rc = deps.some((d) => d.from === ref || d.to === ref)
    ? recomputeForecasts(planToScheduleInput(p.id, plan, requests), deps, ctx.at, ref, rootId)
    : null;
  if (!rc?.ok || !rc.result.ok) return cascadePlan(p.id, plan, i, attributedTo, ctx, changes, rootId); // no graph, or invalid
  const rows = rc.result.rows;
  const index = new Map(plan.map((a, k) => [activityRef(p.id, a.activityId), k]));
  const next = [...plan];
  for (const c of rc.changes) {
    if (c.id === ref) continue;
    const k = index.get(c.id)!;
    const pred = plan[index.get(rows[c.id].drivingPredecessorId ?? '') ?? -1];
    changes.push({ id: ctx.nextId(), entity: 'activity', entityId: c.id, field: 'forecast', from: c.from, to: c.to, reasonCode: 'WAITING_DEPT',
      note: pred ? `Follows ${pred.sNo}` : 'Dependency', attributedTo, byId: ctx.byId, at: ctx.at, originId: rootId });
    next[k] = { ...next[k], forecastEnd: c.to };
  }
  return next;
}

export function propagateRequestDate(state: PropState, request: Request, ctx: PropagationCtx): PropState {
  const date = request.committedDate;
  if (!date) return state;
  const to = addWorkingDays(date, 1);
  const blame = requestBlame(request, state.dateChanges);
  // The request's own latest date change caused these moves (none on a first commit: then they are the root cause).
  const originId = state.dateChanges.filter((c) => c.entity === 'request' && c.entityId === request.id).at(-1)?.id;
  const changes: DateChange[] = [];
  const note = `${request.id} committed ${fmtShort(date)}`;

  // Shared support (Request.affects): every consumer gets the same forecast, but the root cause is counted once.
  // Primary links (taskId, projectId/activityId, PlanActivity.requestId) keep the Phase 02 behaviour; a consumer linked
  // only through `affects` points (originId) at the primary consumer's move, so the ledger counts it as a knock-on.
  // Phase 04: each consumer project then propagates through its own plan (propagatePlan: dependency graph or
  // sequential cascade); followers point at that consumer's root move.
  const consumers: { c: DateChange; primary: boolean }[] = [];
  const tasks = state.tasks.map((t): Task => {
    const primary = t.id === request.taskId;
    if ((!primary && !request.affects?.some((x) => x.taskId === t.id)) || t.status === 'DONE' || date <= t.forecastDate) return t;
    const c: DateChange = { id: ctx.nextId(), entity: 'task', entityId: t.id, field: 'forecast', from: t.forecastDate, to,
      reasonCode: 'WAITING_DEPT', note, attributedTo: blame, byId: ctx.byId, at: ctx.at, originId };
    changes.push(c);
    consumers.push({ c, primary });
    return { ...t, forecastDate: to, lastUpdatedAt: ctx.at };
  });

  const projects = state.projects.map((p): Project => {
    if (!p.plan) return p;
    const isPrimary = (a: PlanActivity) => a.requestId === request.id || (request.projectId === p.id && a.activityId === request.activityId);
    const i = p.plan.findIndex((a) => isPrimary(a) || !!request.affects?.some((x) => x.projectId === p.id && x.activityId === a.activityId));
    if (i < 0) return p;
    const a = p.plan[i];
    if (a.status === 'DONE' || date <= a.forecastEnd) return p;
    const root: DateChange = { id: ctx.nextId(), entity: 'activity', entityId: `${p.id}:${a.activityId}`, field: 'forecast',
      from: a.forecastEnd, to, reasonCode: 'WAITING_DEPT', note, attributedTo: blame, byId: ctx.byId, at: ctx.at, originId };
    changes.push(root);
    consumers.push({ c: root, primary: isPrimary(a) });
    const plan = [...p.plan];
    plan[i] = { ...a, forecastEnd: to };
    return { ...p, plan: propagatePlan(p, plan, i, blame, ctx, changes, root.id, state.requests) };
  });

  const anchor = (consumers.find((x) => x.primary) ?? consumers[0])?.c;
  for (const x of consumers) if (!x.primary && x.c !== anchor) x.c.originId = anchor.id;
  return { tasks, projects, dateChanges: [...state.dateChanges, ...changes] };
}

// ---------------------------------------------------------------------------------------------------------
// Inbox: deterministic priority, grouping of the same underlying issue, and follow-up after a decision. Pure.
//
// Routing (who sees what) stays in evaluate(). The head only receives: R3 (explicit head decisions, gates, date
// approvals routed to the head), R2 head copy (milestone-impacting slips), R1 head copy on red projects, R4 head
// stage (stale ≥ 24 days) and R5 for team leaders' own overload. Routine overdue (R7), R1 on healthy projects,
// R4 < 24 days and R6 stay with the owner / team lead.

type InboxState = Pick<DomainState, 'tasks' | 'projects' | 'requests' | 'decisions' | 'settings' | 'demoToday'>;
export interface Priority { score: number; reasons: string[] }

const itemOf = (e: Exception, s: InboxState) => {
  if (e.entityId.includes(':')) {
    const [pid, aid] = e.entityId.split(':');
    const p = s.projects.find((x) => x.id === pid);
    const a = p?.plan?.find((x) => x.activityId === aid);
    return a ? { projectId: pid, committed: a.committedEnd, forecast: a.forecastEnd, requestId: a.requestId } : undefined;
  }
  const t = s.tasks.find((x) => x.id === e.entityId);
  return t ? { projectId: t.projectId ?? undefined, committed: t.committedDate, forecast: t.forecastDate,
    requestId: t.waitingOn && 'requestId' in t.waitingOn ? t.waitingOn.requestId : undefined } : undefined;
};

/** Explainable score: milestone impact, decision urgency, delay days, project health, age. Highest first. */
export function exceptionPriority(e: Exception, s: InboxState, red = redProjects(s)): Priority {
  const parts: [number, string][] = [];
  const it = itemOf(e, s);
  const p = it?.projectId ? s.projects.find((x) => x.id === it.projectId) : undefined;
  const d = s.decisions.find((x) => x.id === e.entityId);
  if (e.ruleId === 'R2' && it && p?.nextMilestoneDate) {
    const n = daysBetween(p.nextMilestoneDate, it.forecast);
    parts.push([40 + Math.min(n, 30), `+${n}d past milestone`]);
  } else if (e.ruleId === 'R1' && it) {
    const n = daysBetween(it.committed, it.forecast);
    parts.push([10 + Math.min(n, 30), `+${n}d slip`]);
  } else if (e.ruleId === 'R7' && it) {
    const n = daysBetween(it.forecast, s.demoToday);
    parts.push([10 + Math.min(n, 30), `${n}d overdue`]);
  } else if (d) parts.push([d.kind === 'GATE' ? 35 : d.kind === 'DATE_EXTENSION' ? 30 : 25, d.kind === 'GATE' ? 'Gate decision' : d.kind === 'DATE_EXTENSION' ? 'Date approval' : 'Decision pending']);
  else if (e.ruleId === 'R3') parts.push([25, 'Waiting on you']);
  else if (e.ruleId === 'R5') parts.push([15, 'Overload']);
  else if (e.ruleId === 'R6') parts.push([10, 'Not acknowledged']);
  else if (e.ruleId === 'R4') parts.push([5, 'Not updated']);
  const pid = it?.projectId ?? d?.projectId;
  if (pid && red.has(pid)) parts.push([15, 'Red project']);
  const age = daysBetween(e.since, s.demoToday);
  if (age > 0) parts.push([Math.round(Math.min(age, 20) / 2), `${age}d old`]);
  parts.sort((a, b) => b[0] - a[0]);
  return { score: parts.reduce((n, [w]) => n + w, 0), reasons: parts.slice(0, 2).map(([, r]) => r) };
}

const redProjects = (s: InboxState) => new Set(s.projects.filter((p) => projectHealth(p, s).effective === 'red').map((p) => p.id));

export interface InboxGroup extends Priority {
  key: string;
  /** single: one exception; item: several rules on one item; request: items held by one request; project: date slips of one project. */
  kind: 'single' | 'item' | 'request' | 'project';
  lead: Exception;
  items: Exception[];
  projectId?: string;
  requestId?: string;
}

/** One card per underlying issue, highest priority first. Individual exceptions stay reachable in `items`. */
export function groupInbox(list: Exception[], s: InboxState): InboxGroup[] {
  const red = redProjects(s);
  const prio = new Map(list.map((e) => [e.id, exceptionPriority(e, s, red)]));
  const score = (e: Exception) => prio.get(e.id)!.score;
  const byScore = (a: Exception, b: Exception) => score(b) - score(a) || a.since.localeCompare(b.since) || a.id.localeCompare(b.id);
  // 1. Same item, several rules (e.g. R1 + R2 head copies) -> one unit.
  const units = new Map<string, Exception[]>();
  for (const e of list) units.set(e.entityId, [...(units.get(e.entityId) ?? []), e]);
  const isItem = (entityId: string) => entityId.includes(':') || s.tasks.some((t) => t.id === entityId);
  const liveReq = (id?: string) => (id ? s.requests.find((r) => r.id === id && isRequestBlocking(r)) : undefined);
  // 2. Items held up by the same live request -> request group. 3. Remaining date slips of one project -> project group.
  const byReq = new Map<string, string[]>();
  const byProj = new Map<string, string[]>();
  for (const [entityId, ex] of units) {
    if (!isItem(entityId) || ex.every((e) => e.ruleId === 'R3')) continue;
    const r = liveReq(itemOf(ex[0], s)?.requestId);
    if (r) byReq.set(r.id, [...(byReq.get(r.id) ?? []), entityId]);
  }
  const used = new Set<string>();
  const out: InboxGroup[] = [];
  const push = (kind: InboxGroup['kind'], key: string, items: Exception[], extra: Partial<InboxGroup> = {}) => {
    const sorted = [...items].sort(byScore);
    const n = new Set(items.map((e) => e.entityId)).size;
    const lead = prio.get(sorted[0].id)!;
    out.push({ key, kind, lead: sorted[0], items: sorted, score: lead.score + Math.min(20, 5 * (n - 1)),
      reasons: n > 1 ? [...lead.reasons.slice(0, 1), `${n} items`] : lead.reasons, ...extra });
  };
  for (const [rid, ids] of byReq) {
    if (ids.length < 2) continue;
    ids.forEach((id) => used.add(id));
    push('request', `req:${rid}`, ids.flatMap((id) => units.get(id)!), { requestId: rid });
  }
  for (const [entityId, ex] of units) {
    if (used.has(entityId) || !ex.some((e) => e.ruleId === 'R1' || e.ruleId === 'R2')) continue;
    const pid = itemOf(ex[0], s)?.projectId;
    if (pid) byProj.set(pid, [...(byProj.get(pid) ?? []), entityId]);
  }
  for (const [pid, ids] of byProj) {
    if (ids.length < 2) continue;
    ids.forEach((id) => used.add(id));
    push('project', `prj:${pid}`, ids.flatMap((id) => units.get(id)!), { projectId: pid });
  }
  for (const [entityId, ex] of units) if (!used.has(entityId)) push(ex.length > 1 ? 'item' : 'single', `ent:${entityId}`, ex);
  return out.sort((a, b) => b.score - a.score || a.lead.since.localeCompare(b.lead.since) || a.key.localeCompare(b.key));
}

/** Decided exceptions disappear, except a decision recorded in 'monitor' mode while its rule still fires: that one
 *  stays visible as "Following up" until the condition clears (the exception stops firing). */
export function splitInbox(all: Exception[], cleared: Record<string, { mode?: 'resolved' | 'monitor' }>): { open: Exception[]; following: Exception[] } {
  const open: Exception[] = [];
  const following: Exception[] = [];
  for (const e of all) {
    const c = cleared[e.id];
    if (!c) open.push(e);
    else if (c.mode === 'monitor') following.push(e);
  }
  return { open, following };
}
