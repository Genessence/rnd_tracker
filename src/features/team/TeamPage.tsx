// #/team/:teamId: the team lead's workspace (model teams) and the supporting R&D lead's workspace (support-rnd teams:
// same page, incoming requests first). View and task filters live in the URL so navigation can deep-link:
//   ?view=overview|tasks|workload|requests|approvals
//   Team tasks: &win=overdue|today|week|month|all &project= &stage= &assignee= &status= &priority= &unassigned=1
import { AlertTriangle, Inbox } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { teamBanner } from '../banners';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Avatar, PageHeader } from '../../app/Shell';
import {
  ActionBanner, Badge, cx, DatePair, EmptyState, KpiStrip, KpiTile, Panel, PriorityBadge, SectionHeader, Select, StatusDot, table, Tabs, TabsContent,
  TabsList, TabsTrigger, TASK_STATUS, WaitingChip,
} from '../../design';
import { PRIORITIES, PRIORITY_LABEL, STAGE_LABEL, type Person, type Priority, type StageCode, type TaskStatus } from '../../domain/types';
import { inWindow, isItemOpen, isItemOverdue, itemsByTeam, WORK_STATUS_LABEL, type Window, type WorkItem } from '../../domain/workitems';
import { isRequestOpen } from '../../domain/requests';
import { fmtLong } from '../../lib/dates';
import { shortTeam, useExceptions, useWorkItems } from '../../store/selectors';
import { useStore } from '../../store/store';
import { openWorkItem } from '../../store/ui';
import { requestIdOf, unitLabel, waitingLabel } from '../myday/labels';
import { AddTaskButton, NewProjectButton, RaiseRequestButton, useLeadTeam } from '../project/LeadActions';
import { ProjectList } from '../project/views/ProjectList';
import { useProjectRows } from '../project/views/rows';
import {
  asView, filterTeamTasks, incomingRequests, leadIdsOf, needsAttention, NO_TASK_FILTER, teamLists, workloadRows,
  type TaskFilter, type TeamView, type WorkloadRow,
} from './model';
import { Approvals, AssignSelect, Dependencies, IncomingRequests, NeedsAttention, RebalancePanel } from './panels';

const TASK_KEYS = ['win', 'project', 'stage', 'assignee', 'status', 'priority', 'unassigned'] as const;

/** View + task filter in the URL. go() switches view and optionally replaces the task filter (KPI / drill-down). */
function useTeamParams() {
  const [params, setParams] = useSearchParams();
  const view = asView(params.get('view'));
  const filter: TaskFilter = useMemo(() => ({
    win: (params.get('win') as Window) || NO_TASK_FILTER.win,
    project: params.get('project') ?? '',
    stage: (params.get('stage') as StageCode) ?? '',
    assignee: params.get('assignee') ?? '',
    status: (params.get('status') as TaskStatus) ?? '',
    priority: (params.get('priority') as Priority) ?? '',
    unassigned: params.get('unassigned') === '1',
  }), [params]);
  const patch = (p: Record<string, string>, reset = false) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (reset) for (const k of TASK_KEYS) next.delete(k);
    for (const [k, v] of Object.entries(p)) { if (v) next.set(k, v); else next.delete(k); }
    return next;
  }, { replace: !('view' in p) });
  const go = (v: TeamView, filterPatch?: Record<string, string>) => patch({ view: v === 'overview' ? '' : v, ...(filterPatch ?? {}) }, !!filterPatch);
  return { view, filter, patch, go };
}

/** Shown to the team's own leads: give an engineer a task, raise a request, start a project. */
function TeamLeadActions({ teamId }: { teamId: string }) {
  const lead = useLeadTeam(teamId);
  if (!lead) return null;
  return (
    <>
      <RaiseRequestButton teamId={lead} />
      <AddTaskButton teamId={lead} />
      <NewProjectButton teamId={lead} />
    </>
  );
}

export function TeamPage() {
  const { teamId = 'rac' } = useParams();
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const projects = useStore((s) => s.projects);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const today = useStore((s) => s.demoToday);
  const me = useStore((s) => s.people.find((p) => p.id === s.currentPersonId));
  const navigate = useNavigate();
  const { view, filter, patch, go } = useTeamParams();
  const allItems = useWorkItems();
  const exceptions = useExceptions();
  const projectRows = useProjectRows();
  const team = teams.find((t) => t.id === teamId);
  // Picking a member opens their open-work panel below the workload table: bring it into view.
  const pickScroll = useRef(false);
  const rebalanceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pickScroll.current || !filter.assignee) return;
    pickScroll.current = false;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    rebalanceRef.current?.scrollIntoView?.({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [filter.assignee]);

  const data = useMemo(() => {
    if (!team) return null;
    const items = itemsByTeam(allItems, team.id);
    const leadIds = leadIdsOf(team, me);
    const lists = teamLists({ projects, decisions }, team.id, items, exceptions, leadIds, today);
    return {
      items, lists,
      queue: needsAttention({ projects, tasks, requests, decisions }, team.id, lists, exceptions, leadIds),
      incoming: incomingRequests(requests, team.id),
      workload: workloadRows(people, team.id, allItems, items, today),
      members: people.filter((p) => p.teamId === team.id && p.role !== 'HEAD'),
      rows: projectRows.filter((r) => r.p.teamId === team.id),
      rowById: new Map(projectRows.map((r) => [r.p.id, r])),
    };
  }, [team, allItems, me, projects, tasks, requests, decisions, exceptions, people, projectRows, today]);

  if (!team || !data) return <Navigate to="/team/rac" replace />;
  const support = team.kind === 'support-rnd';
  const leader = people.find((p) => p.id === team.leaderId);
  const rdTeams = teams.filter((t) => t.kind === 'model' || t.kind === 'support-rnd');
  const { lists } = data;
  const incomingOpen = data.incoming.filter(isRequestOpen).length;

  const incoming = (compact: boolean) => <IncomingRequests teamId={team.id} requests={data.incoming} items={allItems} rows={data.rowById} compact={compact} />;
  const tasksPanel = (compact: boolean) => <TeamTasks items={data.items} members={data.members} filter={filter} patch={patch} today={today} compact={compact} />;
  const portfolio = (
    <section aria-label="Projects" className="min-w-0">
      <SectionHeader title="Projects" count={data.rows.length} />
      <ProjectList rows={data.rows} today={today} emptyText="No projects on this team." />
    </section>
  );

  return (
    <>
      <PageHeader
        title={shortTeam(team.name)}
        subtitle={<>{leader?.name ?? 'No leader'} · {fmtLong(today)}</>}
        actions={
          <>
            <TeamLeadActions teamId={team.id} />
            {me?.teamId !== team.id && (
              <Select fieldSize="sm" aria-label="Team" className="w-auto" value={team.id} onChange={(e) => navigate(`/team/${e.target.value}`)}>
                {rdTeams.map((t) => <option key={t.id} value={t.id}>{unitLabel(teams, t.id)}</option>)}
              </Select>
            )}
          </>
        }
      />
      {(() => {
        // Phase 05.1: one banner from the same Needs attention queue, shown to the team's own lead only.
        const b = me?.teamId === team.id ? teamBanner(data.queue.map((q) => q.kind), support) : null;
        if (!b) return null;
        const review = () => {
          if (support && b.action === 'Review incoming requests') { go('requests'); return; }
          go('overview');
          requestAnimationFrame(() => document.getElementById('needs-attention')?.scrollIntoView({ block: 'start' }));
        };
        return <ActionBanner className="mb-4" tone={b.tone} icon={b.tone === 'danger' ? AlertTriangle : Inbox} title={b.title} detail={b.detail} action={{ label: b.action, onClick: review }} />;
      })()}
      {(() => {
        // Phase 05.1: the same pattern as the head's Control Tower. The action count comes first and is emphasised;
        // every tile has a one-line hint, a semantic value colour when non-zero, and shows which list is open.
        const q = data.queue.length;
        const urgent = data.queue.some((x) => x.kind === 'overdue' || x.kind === 'overload');
        const tasks = view === 'tasks';
        const tone = (n: number, t: 'late' | 'risk' | 'wait') => (n ? t : 'default');
        const attention = () => { go('overview'); requestAnimationFrame(() => document.getElementById('needs-attention')?.scrollIntoView({ block: 'start' })); };
        return (
          <KpiStrip label="Team KPIs" className="mb-6">
            <KpiTile label="Needs attention" value={q} tone={q ? (urgent ? 'late' : 'risk') : 'ok'} emphasis={q > 0} selected={view === 'overview'}
              onClick={attention} hint={q ? 'Items waiting for you' : 'Nothing waiting'} />
            {support && <KpiTile label="Incoming requests" value={incomingOpen} tone={tone(incomingOpen, 'wait')} selected={view === 'requests'} onClick={() => go('requests')} hint="Open, to your team" />}
            <KpiTile label="Overdue work" value={lists.overdue.length} tone={tone(lists.overdue.length, 'late')} selected={tasks && filter.win === 'overdue'}
              onClick={() => go('tasks', { win: 'overdue' })} hint="Past its forecast date" />
            <KpiTile label="Blocked work" value={lists.blocked.length} tone={tone(lists.blocked.length, 'risk')} selected={tasks && filter.status === 'BLOCKED'}
              onClick={() => go('tasks', { win: 'all', status: 'BLOCKED' })} hint="Waiting on another team" />
            <KpiTile label="Pending approvals" value={lists.approvals.length} tone={tone(lists.approvals.length, 'risk')} selected={view === 'approvals'}
              onClick={() => go('approvals')} hint="Routed to the team lead" />
            <KpiTile label="Unassigned work" value={lists.unassigned.length} tone={tone(lists.unassigned.length, 'risk')} selected={tasks && filter.unassigned}
              onClick={() => go('tasks', { win: 'all', unassigned: '1' })} hint="Needs an owner" />
            <KpiTile label="Projects" value={lists.projects.length} onClick={() => navigate(`/projects?team=${team.id}`)} hint="Owned by the team" />
          </KpiStrip>
        );
      })()}

      <Tabs value={view} onValueChange={(v) => go(v as TeamView)}>
        <TabsList label="Team views" className="mb-6">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="workload">Workload</TabsTrigger>
          <TabsTrigger value="requests">Requests{incomingOpen > 0 && <span className="tabular-nums text-foreground-tertiary">{incomingOpen}</span>}</TabsTrigger>
          <TabsTrigger value="approvals">Approvals{lists.approvals.length > 0 && <span className="tabular-nums text-foreground-tertiary">{lists.approvals.length}</span>}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-6">
          {support && incoming(true)}
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col gap-6">
              <div id="needs-attention" className="scroll-mt-20"><NeedsAttention queue={data.queue} candidates={data.members} go={go} /></div>
              {portfolio}
              {tasksPanel(true)}
            </div>
            <div className="grid min-w-0 gap-6 lg:grid-cols-2 xl:grid-cols-1">
              <Workload compact rows={data.workload} onPick={(id) => go('tasks', { win: 'all', assignee: id })} />
              <Dependencies teamId={team.id} />
              <Approvals teamId={team.id} approvals={lists.approvals} />
            </div>
          </div>
        </TabsContent>
        <TabsContent value="tasks">{tasksPanel(false)}</TabsContent>
        <TabsContent value="workload" className="flex flex-col gap-6">
          <Workload rows={data.workload} selected={filter.assignee} onPick={(id) => { pickScroll.current = true; go('workload', { assignee: id }); }} />
          <div ref={rebalanceRef} className="scroll-mt-4">
            {(() => {
              const person = data.members.find((p) => p.id === filter.assignee);
              return person
                ? <RebalancePanel person={person} members={data.members} items={allItems} onClose={() => go('workload', {})} />
                : <div className="card"><EmptyState>Select a member to rebalance their work.</EmptyState></div>;
            })()}
          </div>
        </TabsContent>
        <TabsContent value="requests" className="flex flex-col gap-6">
          {incoming(false)}
          <Dependencies teamId={team.id} />
        </TabsContent>
        <TabsContent value="approvals"><Approvals teamId={team.id} approvals={lists.approvals} /></TabsContent>
      </Tabs>
    </>
  );
}

// ---- Team tasks: every open work item of the team, by due window, with shared filters -------------------------------

const WINDOWS: { id: Window; label: string }[] = [
  { id: 'overdue', label: 'Overdue' }, { id: 'today', label: 'Today' }, { id: 'week', label: 'This week' }, { id: 'month', label: 'This month' }, { id: 'all', label: 'All' },
];

function TeamTasks({ items, members, filter: f, patch, today, compact }: {
  items: WorkItem[]; members: Person[]; filter: TaskFilter; patch: (p: Record<string, string>) => void; today: string; compact: boolean;
}) {
  const teams = useStore((s) => s.teams);
  const navigate = useNavigate();
  const inScope = useMemo(() => filterTeamTasks(items, f, today, true), [items, f, today]);
  const shown = inScope.filter((w) => inWindow(w, f.win, today));
  const open = items.filter(isItemOpen);
  const projects = [...new Map(open.filter((w) => w.projectId).map((w) => [w.projectId!, w.projectName ?? w.projectId!])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const stages = [...new Set(open.map((w) => w.stage).filter(Boolean) as StageCode[])];
  const name = (id: string) => members.find((p) => p.id === id)?.name ?? id;
  const active = TASK_KEYS.some((k) => k !== 'win' && !!f[k]);

  return (
    <Panel title="Team tasks" count={shown.length} aria-label="Team tasks">
      <Tabs value={f.win} onValueChange={(v) => patch({ win: v })}>
        <TabsList label="Due window" className="px-4">
          {WINDOWS.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              {t.label}<span className="tabular-nums text-foreground-tertiary">{inScope.filter((w) => inWindow(w, t.id, today)).length}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="grid grid-cols-2 items-center gap-2 border-b border-border px-4 py-2 sm:flex sm:flex-wrap">
          <Select fieldSize="sm" aria-label="Project" className="sm:w-auto sm:max-w-44" value={f.project} onChange={(e) => patch({ project: e.target.value })}>
            <option value="">All projects</option>
            <option value="none">No project</option>
            {projects.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </Select>
          <Select fieldSize="sm" aria-label="Stage" className="sm:w-auto" value={f.stage} onChange={(e) => patch({ stage: e.target.value })}>
            <option value="">All stages</option>
            {stages.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </Select>
          <Select fieldSize="sm" aria-label="Assignee" className="sm:w-auto sm:max-w-44" value={f.assignee} onChange={(e) => patch({ assignee: e.target.value })}>
            <option value="">Anyone</option>
            {members.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select fieldSize="sm" aria-label="Status" className="sm:w-auto" value={f.status} onChange={(e) => patch({ status: e.target.value })}>
            <option value="">Any status</option>
            {(['OPEN', 'IN_PROGRESS', 'BLOCKED'] as TaskStatus[]).map((s) => <option key={s} value={s}>{WORK_STATUS_LABEL[s]}</option>)}
          </Select>
          <Select fieldSize="sm" aria-label="Priority" className="sm:w-auto" value={f.priority} onChange={(e) => patch({ priority: e.target.value })}>
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </Select>
          <label className="flex items-center gap-1.5 text-table text-foreground-secondary">
            <input type="checkbox" checked={f.unassigned} onChange={(e) => patch({ unassigned: e.target.checked ? '1' : '' })} className="accent-[var(--primary)]" />
            Unassigned
          </label>
          {active && <button type="button" className="justify-self-start text-table text-foreground-secondary underline-offset-2 hover:underline" onClick={() => patch(Object.fromEntries(TASK_KEYS.filter((k) => k !== 'win').map((k) => [k, ''])))}>Clear filters</button>}
        </div>
        <TabsContent value={f.win}>
          {shown.length === 0 ? <EmptyState>No open work matches.</EmptyState> : (
            <div className={cx(table.wrap, compact && 'max-h-[520px] overflow-y-auto')}>
              <table className={table.table} aria-label="Team tasks">
                <tbody className="[&>tr:last-child>td]:border-b-0">
                  {shown.map((w) => {
                    const wl = waitingLabel(teams, w.waitingOn);
                    const rid = requestIdOf(w.waitingOn);
                    const late = isItemOverdue(w, today);
                    const dueToday = w.forecast === today;
                    return (
                      <tr key={w.key} onClick={() => openWorkItem(w.storeId)} className={cx(table.tr, 'cursor-pointer')}>
                        <td className={cx(table.td, 'w-2 pr-0')}>
                          <StatusDot tone={late ? 'danger' : dueToday ? 'warning' : 'neutral'} label={late ? 'Overdue' : dueToday ? 'Due today' : 'Upcoming'} />
                        </td>
                        <td className={cx(table.td, 'min-w-[220px]')}>
                          <button type="button" onClick={(e) => { e.stopPropagation(); openWorkItem(w.storeId); }} className="text-left font-medium hover:underline">{w.title}</button>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-foreground-secondary">
                            <span>{w.projectName ?? (w.supportsRequestId ? 'Support work' : 'No project')}{w.stage && ` · ${STAGE_LABEL[w.stage]}`}</span>
                            <PriorityBadge priority={w.priority} />
                            {w.childOfActivity && <Badge title="Execution step of a plan activity: not counted as project scope">Sub-task</Badge>}
                            {w.status !== 'OPEN' && <Badge tone={TASK_STATUS[w.status].tone}>{WORK_STATUS_LABEL[w.status]}</Badge>}
                          </div>
                        </td>
                        <td className={table.td}>
                          {wl && <WaitingChip className="max-w-[200px]" to={wl} onClick={rid ? () => navigate(`/requests?id=${rid}`) : undefined} />}
                        </td>
                        <td className={cx(table.td, 'whitespace-nowrap text-foreground-secondary')} onClick={(e) => w.ownerIds.length === 0 && e.stopPropagation()}>
                          {w.ownerIds.length ? w.ownerIds.map(name).join(', ') : <AssignSelect w={w} candidates={members} />}
                        </td>
                        <td className={cx(table.td, 'whitespace-nowrap text-right')}><DatePair committed={w.committed} forecast={w.forecast} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </Panel>
  );
}

// ---- Workload: S1 / M2 / L4 points against weekly capacity ---------------------------------------------------------

function Workload({ rows, onPick, compact, selected }: { rows: WorkloadRow[]; onPick: (personId: string) => void; compact?: boolean; selected?: string }) {
  const cap = useStore((s) => s.settings.r5WeeklyCapacity);
  const r5 = useStore((s) => s.settings.r5LoadPct) / 100; // R5 overload threshold (existing rule)
  return (
    <Panel title="Workload this week" aria-label="Workload">
      <div className={table.wrap}>
        <table className={table.table} aria-label="Workload">
          <thead>
            <tr>
              <th className={table.th}>Member</th>
              <th className={table.th} title={`Points due this week (S1 M2 L4) against ${cap}`}>Load</th>
              <th className={cx(table.th, 'text-right')}>Open</th>
              <th className={cx(table.th, 'text-right')}>Overdue</th>
              <th className={cx(table.th, 'text-right')}>Blocked</th>
            </tr>
          </thead>
          <tbody className="[&>tr:last-child>td]:border-b-0">
            {rows.map(({ person: p, points, open, overdue, blocked, hasWork }) => {
              const over = points > cap;
              return (
                <tr key={p.id} onClick={() => onPick(p.id)} className={cx(table.tr, 'cursor-pointer', selected === p.id && 'bg-surface-active')}>
                  <td className={cx(table.td, compact ? 'max-w-[150px]' : 'max-w-[220px]')}>
                    <button type="button" aria-pressed={selected !== undefined ? selected === p.id : undefined} onClick={(e) => { e.stopPropagation(); onPick(p.id); }} className="flex min-w-0 items-center gap-2 text-left hover:underline" title={selected !== undefined ? `Rebalance ${p.name}'s work` : `Show ${p.name}'s tasks`}>
                      {!compact && <Avatar name={p.name} className="h-6 w-6 shrink-0" />}<span className="truncate font-medium">{p.name}</span>
                    </button>
                  </td>
                  <td className={cx(table.td, 'whitespace-nowrap')}>
                    {hasWork ? (
                      <span className="flex items-center gap-2" title={over ? 'Over weekly capacity' : undefined}>
                        <span aria-hidden className={cx('h-1.5 shrink-0 overflow-hidden rounded-full bg-surface-active', compact ? 'w-10' : 'w-16')}>
                          <span className={cx('block h-full', points > cap * r5 ? 'bg-danger-indicator' : over ? 'bg-warning-indicator' : 'bg-success-indicator')} style={{ width: `${Math.min(100, (points / cap) * 100)}%` }} />
                        </span>
                        <span className={cx('tabular-nums', points > cap * r5 ? 'text-danger' : over ? 'text-warning' : 'text-foreground-secondary')}>{points}/{cap}</span>
                      </span>
                    ) : <span className="text-foreground-secondary">No work logged</span>}
                  </td>
                  <td className={cx(table.td, 'text-right tabular-nums')}>{open}</td>
                  <td className={cx(table.td, 'text-right tabular-nums', overdue ? 'text-danger' : 'text-foreground-tertiary')}>{overdue}</td>
                  <td className={cx(table.td, 'text-right tabular-nums', blocked ? 'text-warning' : 'text-foreground-tertiary')}>{blocked}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
