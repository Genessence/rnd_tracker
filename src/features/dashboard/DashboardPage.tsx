// #/dashboard (Phase 05.1): the central analytics workspace: how the organisation, a team or a customer's projects are
// performing. Decisions stay on the Control Tower, work on the operational pages. Every figure comes from the shared
// state through src/features/dashboard/model.ts; counts that link somewhere link to a list with the same number.
// Definitions and limitations: docs/DASHBOARD_ANALYTICS.md.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, cx, DatePair, EmptyState, KpiStrip, KpiTile, LAB_BOOKING_STATUS, PageHeader, Panel, SimulatedTag, table, Tabs, TabsContent, TabsList, TabsTrigger, DELIVERABLE_STATUS } from '../../design';
import { headId } from '../../domain/rules';
import { ledgerSummary } from '../../domain/ledger';
import { requestConflicts } from '../../domain/labs';
import { personLoadSummary } from '../../domain/resources';
import { fmtLong, fmtShort } from '../../lib/dates';
import { shortTeam, useWorkItems } from '../../store/selectors';
import { useStore } from '../../store/store';
import { unitLabel } from '../myday/labels';
import { ProjectFilters } from '../project/views/ProjectFilters';
import { filterRows, useProjectFilter, useProjectRows, type ProjectFilter, type ProjectRow } from '../project/views/rows';
import { HeadlineNumbers } from './analytics';
import {
  blockerAgeing, BUCKET_LABEL, BUCKET_TONE, commitmentReliability, decisionTurnaround, delayByDepartment, deliverableStatus, deliveryCounts, dependencyKpis,
  gateStats, healthCounts, milestoneRows, projectsLink, recordedGateClosures, scopeChanges, scopeRequests, stageCounts, teamHealth, upcomingMilestones,
} from './model';
import type { HealthBucket } from '../project/views/rows';

const TABS = ['overview', 'delivery', 'dependencies', 'resources', 'governance'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { overview: 'Overview', delivery: 'Delivery', dependencies: 'Dependencies', resources: 'Resources', governance: 'Governance' };
const IND: Record<HealthBucket, string> = {
  green: 'bg-success-indicator', amber: 'bg-warning-indicator', red: 'bg-danger-indicator', hold: 'bg-foreground-tertiary', unknown: 'bg-surface-active', stopped: 'bg-foreground-secondary',
};
const VAR: Record<HealthBucket, string> = {
  green: 'var(--success-indicator)', amber: 'var(--warning-indicator)', red: 'var(--danger-indicator)', hold: 'var(--foreground-tertiary)', unknown: 'var(--surface-active)', stopped: 'var(--foreground-secondary)',
};
const ORDER: HealthBucket[] = ['green', 'amber', 'red', 'hold', 'unknown', 'stopped'];
const none = (text: string) => <p className="px-4 py-3 text-table text-foreground-secondary">{text}</p>;

export function DashboardPage() {
  const today = useStore((s) => s.demoToday);
  const me = useStore((s) => s.people.find((p) => p.id === s.currentPersonId));
  const myTeam = useStore((s) => s.teams.find((t) => t.id === me?.teamId));
  const all = useProjectRows();
  const [filter, setFilter] = useProjectFilter();
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'overview';
  const pickTab = (t: string) => setParams((p) => { const n = new URLSearchParams(p); if (t === 'overview') n.delete('tab'); else n.set('tab', t); return n; }, { replace: true });

  // Team leads open on their own team (they may widen to all teams: cross-team view is read-only, a POC assumption).
  const defaulted = useRef(false);
  const lead = me?.role === 'TEAM_LEADER' && myTeam && (myTeam.kind === 'model' || myTeam.kind === 'support-rnd');
  useEffect(() => {
    if (defaulted.current) return;
    defaulted.current = true;
    if (lead && !params.has('team')) setFilter({ team: myTeam!.id });
  }, [lead, myTeam, params, setFilter]);

  const rows = useMemo(() => filterRows(all, filter, today), [all, filter, today]);
  const scope = filter.team ? shortTeam(all.find((r) => r.p.teamId === filter.team)?.teamName ?? filter.team) : 'All teams';

  return (
    <>
      <PageHeader title="Dashboard" subtitle={<><span className="text-foreground">{scope}</span> · <span className="tabular-nums">{rows.length}</span> of <span className="tabular-nums">{all.length}</span> projects · as of {fmtLong(today)}</>} />
      <ProjectFilters value={filter} onChange={setFilter} rows={all} />
      <Tabs value={tab} onValueChange={pickTab}>
        <TabsList label="Dashboard sections" className="mb-6">
          {TABS.map((t) => <TabsTrigger key={t} value={t}>{TAB_LABEL[t]}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="overview"><Overview rows={rows} filter={filter} /></TabsContent>
        <TabsContent value="delivery"><Delivery rows={rows} /></TabsContent>
        <TabsContent value="dependencies"><Dependencies rows={rows} filter={filter} /></TabsContent>
        <TabsContent value="resources"><Resources rows={rows} filter={filter} /></TabsContent>
        <TabsContent value="governance"><Governance rows={rows} filter={filter} /></TabsContent>
      </Tabs>
    </>
  );
}

// ---- Overview -----------------------------------------------------------------------------------------------------
function Overview({ rows, filter }: { rows: ProjectRow[]; filter: ProjectFilter }) {
  const k = healthCounts(rows);
  const base = { ...filter, health: '' as const, stage: filter.stage };
  const link = (b: HealthBucket) => b === 'hold' ? projectsLink(base, { stage: 'ON_HOLD' }) : b === 'stopped' ? projectsLink(base, { stage: 'STOPPED' }) : projectsLink(base, { health: b });
  const stages = stageCounts(rows).filter((s) => s.n || ['CE', 'PROTO', 'DV', 'PP', 'MP'].includes(s.key));
  const teams = teamHealth(rows);
  const maxStage = Math.max(1, ...stages.map((s) => s.n));
  return (
    <div className="flex flex-col gap-6">
      <KpiStrip label="Project health">
        <KpiTile label="Total projects" value={k.total} href={projectsLink(filter)} hint="Active, held and stopped" />
        <KpiTile label="On track" value={k.green} tone={k.green ? 'ok' : 'default'} href={link('green')} hint="Live health" />
        <KpiTile label="At risk" value={k.amber} tone={k.amber ? 'risk' : 'default'} href={link('amber')} hint="Live health" />
        <KpiTile label="Delayed" value={k.red} tone={k.red ? 'late' : 'default'} href={link('red')} hint="Live health" />
        <KpiTile label="On hold" value={k.hold} href={link('hold')} hint="Paused, stage kept" />
        <KpiTile label="Unknown" value={k.unknown} href={link('unknown')} hint="Deck status only" />
        {k.stopped > 0 && <KpiTile label="Stopped" value={k.stopped} href={link('stopped')} />}
      </KpiStrip>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Project health" count={k.total}>
          <div className="flex flex-col items-center gap-6 p-4 sm:flex-row">
            <Donut parts={ORDER.map((b) => ({ key: b, n: k[b], color: VAR[b], label: BUCKET_LABEL[b] }))} total={k.total} />
            <ul className="flex w-full flex-col gap-1">
              {ORDER.filter((b) => b !== 'stopped' || k.stopped).map((b) => (
                <li key={b}>
                  <a href={link(b)} className="flex items-center gap-2 rounded-input px-2 py-1 text-table hover:bg-surface-hover">
                    <span aria-hidden className={cx('h-2.5 w-2.5 rounded-sm', IND[b], b === 'unknown' && 'border border-border-strong')} />
                    <span className="flex-1">{BUCKET_LABEL[b]}</span>
                    <span className={cx('tabular-nums font-medium', b === 'green' && k[b] ? 'text-success' : b === 'amber' && k[b] ? 'text-warning' : b === 'red' && k[b] ? 'text-danger' : 'text-foreground')}>{k[b]}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
          {k.override > 0 && <p className="border-t border-border px-4 py-2 text-meta text-foreground-secondary">{k.override} with an approved status override (shown, not recalculated).</p>}
        </Panel>
        <Panel title="Projects by stage" count={rows.length}>
          <ul className="flex flex-col gap-1 p-4">
            {stages.map((s) => (
              <li key={s.key}>
                <a href={projectsLink({ ...filter, stage: '' }, { stage: s.key })} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2.5rem] items-center gap-3 rounded-input px-2 py-1 text-table hover:bg-surface-hover">
                  <span className="truncate">{s.label}</span>
                  <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-active"><span className="block h-full rounded-full bg-foreground-secondary" style={{ width: `${(s.n / maxStage) * 100}%` }} /></span>
                  <span className="text-right tabular-nums">{s.n}</span>
                </a>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title="Health by team" count={teams.length}>
        {teams.length ? (
          <ul className="flex flex-col gap-2 p-4">
            {teams.map((t) => (
              <li key={t.teamId} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2.5rem] items-center gap-3 text-table">
                <Link to={`/team/${t.teamId}`} className="truncate hover:underline">{t.team}</Link>
                <span className="flex h-5 overflow-hidden rounded border border-border-kpi" role="group" aria-label={`${t.team}: ${ORDER.filter((b) => t.counts[b]).map((b) => `${t.counts[b]} ${BUCKET_LABEL[b].toLowerCase()}`).join(', ')}`}>
                  {ORDER.filter((b) => t.counts[b]).map((b) => (
                    <a key={b} href={b === 'hold' ? projectsLink({ team: t.teamId }, { stage: 'ON_HOLD' }) : b === 'stopped' ? projectsLink({ team: t.teamId }, { stage: 'STOPPED' }) : projectsLink({ team: t.teamId }, { health: b })}
                      title={`${t.team} · ${BUCKET_LABEL[b]}: ${t.counts[b]}`} style={{ width: `${(t.counts[b] / t.total) * 100}%` }}
                      className={cx('grid min-w-[18px] place-items-center text-meta font-medium tabular-nums hover:opacity-80', IND[b], b === 'unknown' ? 'text-foreground-secondary' : 'text-primary-foreground')}>
                      {t.counts[b]}
                    </a>
                  ))}
                </span>
                <span className="text-right tabular-nums text-foreground-secondary">{t.total}</span>
              </li>
            ))}
            <li className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-meta text-foreground-secondary">
              {ORDER.map((b) => <span key={b} className="inline-flex items-center gap-1.5"><span aria-hidden className={cx('h-2 w-3 rounded-sm', IND[b], b === 'unknown' && 'border border-border-strong')} />{BUCKET_LABEL[b]}</span>)}
            </li>
          </ul>
        ) : <EmptyState>No projects match the filters.</EmptyState>}
      </Panel>
    </div>
  );
}

/** Proportional ring (SVG strokes, theme colours). The legend beside it carries every count as text. */
function Donut({ parts, total }: { parts: { key: string; n: number; color: string; label: string }[]; total: number }) {
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label={`Project health: ${parts.filter((p) => p.n).map((p) => `${p.n} ${p.label.toLowerCase()}`).join(', ')}`}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-active)" strokeWidth="16" />
      {total > 0 && parts.filter((p) => p.n).map((p) => {
        const len = (p.n / total) * c;
        const el = <circle key={p.key} cx="70" cy="70" r={r} fill="none" stroke={p.color} strokeWidth="16" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off} transform="rotate(-90 70 70)" />;
        off += len;
        return el;
      })}
      <text x="70" y="68" textAnchor="middle" className="fill-foreground text-[22px] font-semibold tabular-nums">{total}</text>
      <text x="70" y="88" textAnchor="middle" className="fill-foreground-secondary text-[12px]">projects</text>
    </svg>
  );
}

// ---- Delivery -----------------------------------------------------------------------------------------------------
function Delivery({ rows }: { rows: ProjectRow[] }) {
  const today = useStore((s) => s.demoToday);
  const decisions = useStore((s) => s.decisions);
  const cleared = useStore((s) => s.clearedExceptions);
  const items = useWorkItems();
  const d = useMemo(() => deliveryCounts(rows, items, today), [rows, items, today]);
  const ms = useMemo(() => milestoneRows(rows), [rows]);
  const gates = useMemo(() => recordedGateClosures(rows, decisions, cleared), [rows, decisions, cleared]);
  const late = ms.filter((m) => (m.variance ?? 0) > 0).length;
  const onTime = gates.filter((g) => g.onTime).length;
  return (
    <div className="flex flex-col gap-6">
      <KpiStrip label="Delivery">
        <KpiTile label="Open activities" value={d.open} hint={`of ${d.scope} in project scope`} />
        <KpiTile label="Completed" value={d.completed} tone={d.completed ? 'ok' : 'default'} hint="Done in project scope" />
        <KpiTile label="Overdue" value={d.overdue} tone={d.overdue ? 'late' : 'default'} hint="Past forecast, still open" />
        <KpiTile label="Due this week" value={d.dueThisWeek} hint="Forecast by Sunday" />
        <KpiTile label="Blocked" value={d.blocked} tone={d.blocked ? 'risk' : 'default'} hint="Waiting on a team or the head" />
        <KpiTile label="Milestones forecast late" value={late} tone={late ? 'late' : 'ok'} hint={`of ${ms.filter((m) => m.scheduled).length} with a schedule`} />
      </KpiStrip>
      <p className="-mt-3 text-meta text-foreground-secondary">Project scope: plan activities where a project has a plan, otherwise its tasks. Execution sub-tasks are not counted twice.</p>
      <Panel title="Milestones" count={ms.length}>
        {ms.length ? (
          <div className={table.wrap}>
            <table className={cx(table.table, 'min-w-[860px]')} aria-label="Milestones">
              <thead><tr>
                <th className={table.th}>Project</th><th className={table.th}>Team</th><th className={table.th}>Milestone</th>
                <th className={table.th}>Baseline</th><th className={table.th}>Committed → forecast</th><th className={cx(table.th, 'text-right')}>Variance</th><th className={table.th}>Health</th>
              </tr></thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {ms.slice(0, 20).map((m) => (
                  <tr key={m.row.p.id} className={table.tr}>
                    <td className={cx(table.td, 'max-w-[240px] truncate')}><Link to={`/projects/${m.row.p.id}`} className="font-medium hover:underline">{m.row.p.name}</Link></td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>{m.row.teamName}</td>
                    <td className={cx(table.td, 'max-w-[200px] truncate')} title={m.milestone}>{m.milestone}</td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums text-foreground-secondary')}>{m.baseline ? fmtShort(m.baseline) : '–'}</td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>{m.scheduled && m.forecast && m.committed ? <DatePair committed={m.committed} forecast={m.forecast} /> : <span className="tabular-nums">{m.committed ? fmtShort(m.committed) : '–'} <span className="text-meta text-foreground-secondary">· no schedule</span></span>}</td>
                    <td className={cx(table.td, 'text-right tabular-nums', (m.variance ?? 0) > 0 ? 'text-danger' : m.variance === 0 ? 'text-success' : 'text-foreground-secondary')}>{m.variance == null ? '–' : m.variance > 0 ? `+${m.variance}d` : `${m.variance}d`}</td>
                    <td className={table.td}><HealthBadge row={m.row} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : none('No committed milestones in scope.')}
        {ms.length > 20 && <p className="border-t border-border px-4 py-2 text-meta text-foreground-secondary">Showing the 20 most urgent of {ms.length}. <a href={projectsLink({}, {})} className="underline">All projects</a></p>}
      </Panel>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="On-time stage closure">
          {gates.length ? (
            <div className="p-4 text-table">
              <p><span className={cx('text-kpi tabular-nums', onTime === gates.length ? 'text-success' : 'text-warning')}>{onTime}</span> <span className="text-foreground-secondary">of {gates.length} gates closed on or before the committed stage end</span></p>
              <p className="mt-1 text-meta text-foreground-secondary">Gate decisions recorded in this tool only.</p>
            </div>
          ) : none('No history yet: no gate has been closed through the tool. Stage dates before 13 Oct on demo schedules are synthetic and are not counted.')}
        </Panel>
        <HeadlineNumbers />
      </div>
    </div>
  );
}

function HealthBadge({ row }: { row: ProjectRow }) {
  const b: HealthBucket = row.group === 'ON_HOLD' ? 'hold' : row.health.source === 'deck' ? 'unknown' : row.health.effective;
  return <Badge tone={BUCKET_TONE[b]}>{BUCKET_LABEL[b]}</Badge>;
}

// ---- Dependencies ------------------------------------------------------------------------------------------------
function Dependencies({ rows, filter }: { rows: ProjectRow[]; filter: ProjectFilter }) {
  const today = useStore((s) => s.demoToday);
  const requests = useStore((s) => s.requests);
  const changes = useStore((s) => s.dateChanges);
  const tasks = useStore((s) => s.tasks);
  const teams = useStore((s) => s.teams);
  const reqs = useMemo(() => scopeRequests(requests, rows, filter), [requests, rows, filter]);
  const k = dependencyKpis(reqs, today);
  const ageing = blockerAgeing(reqs, today);
  const rel = commitmentReliability(reqs);
  const scoped = useMemo(() => scopeChanges(changes, rows, filter, tasks, requests), [changes, rows, filter, tasks, requests]);
  const delays = useMemo(() => delayByDepartment(scoped, changes), [scoped, changes]);
  const summary = ledgerSummary(scoped, changes);
  const maxAge = Math.max(1, ...ageing.map((a) => a.n));
  const maxRoot = Math.max(1, ...delays.map((d) => Math.max(d.root, d.gross)));
  const unit = (id: string) => (id === 'unattributed' ? 'Unattributed' : unitLabel(teams, id));
  const oldest = reqs.filter((r) => r.status !== 'DONE' && r.status !== 'REJECTED' && !r.deliveredAt).sort((a, b) => a.raisedAt.localeCompare(b.raisedAt)).slice(0, 5);
  return (
    <div className="flex flex-col gap-6">
      <KpiStrip label="Support requests">
        <KpiTile label="Open requests" value={k.open} href="#/requests?queue=all" hint="Not closed or cancelled" />
        <KpiTile label="Awaiting acknowledgement" value={k.awaitingAck} tone={k.awaitingAck ? 'risk' : 'default'} hint="Receiver has not replied" />
        <KpiTile label="Accepted commitments" value={k.accepted} tone={k.accepted ? 'wait' : 'default'} hint="Agreed date, not delivered" />
        <KpiTile label="Overdue commitments" value={k.overdue} tone={k.overdue ? 'late' : 'ok'} hint="Committed date passed" />
        <KpiTile label="Awaiting receipt" value={k.awaitingReceipt} tone={k.awaitingReceipt ? 'risk' : 'default'} hint="Delivered, not confirmed" />
        <KpiTile label="Average blocker age" value={k.avgAge == null ? '–' : `${k.avgAge}d`} hint={`${k.blocking} blocking, calendar days`} />
      </KpiStrip>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Delay by responsible department" actions={<Link to="/ledger" className="text-table underline-offset-2 hover:underline">Delay ledger</Link>}>
          {delays.length ? (
            <>
              <ul className="flex flex-col gap-2 p-4">
                {delays.slice(0, 8).map((d) => (
                  <li key={d.key}>
                    <Link to={`/ledger?dept=${d.key}&period=all`} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_5.5rem] items-center gap-3 rounded-input px-1 py-0.5 text-table hover:bg-surface-hover">
                      <span className="truncate">{unit(d.key)}</span>
                      <span aria-hidden className="relative h-3">
                        <span className="absolute inset-y-0 left-0 rounded-sm bg-surface-active" style={{ width: `${(d.gross / maxRoot) * 100}%` }} />
                        <span className="absolute inset-y-0 left-0 rounded-sm bg-danger-indicator" style={{ width: `${(d.root / maxRoot) * 100}%` }} />
                      </span>
                      <span className="text-right tabular-nums"><span className="font-medium text-danger">{d.root}d</span> <span className="text-foreground-secondary">/ {d.gross}d</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="flex flex-wrap gap-x-4 border-t border-border px-4 py-2 text-meta text-foreground-secondary">
                <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2 w-3 rounded-sm bg-danger-indicator" />Root-cause days {summary.rootDays}</span>
                <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2 w-3 rounded-sm bg-surface-active" />Gross activity-days {summary.grossDays}</span>
                <span>{summary.followOns} knock-on moves counted once at their origin</span>
              </p>
            </>
          ) : none('No date changes recorded in scope.')}
        </Panel>
        <Panel title="Blocker ageing" actions={<span className="text-meta text-foreground-secondary">Calendar days since raised, as of the demo date</span>}>
          <ul className="flex flex-col gap-2 p-4">
            {ageing.map((a, i) => (
              <li key={a.label} className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-table">
                <span>{a.label}</span>
                <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-active"><span className={cx('block h-full rounded-full', i === 3 ? 'bg-danger-indicator' : i === 2 ? 'bg-warning-indicator' : 'bg-foreground-secondary')} style={{ width: `${(a.n / maxAge) * 100}%` }} /></span>
                <span className={cx('text-right tabular-nums', i === 3 && a.n ? 'text-danger' : '')}>{a.n}</span>
              </li>
            ))}
          </ul>
          {oldest.length > 0 && (
            <ul className="border-t border-border">
              {oldest.map((r) => (
                <li key={r.id}><Link to={`/requests?id=${r.id}`} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2 text-table last:border-0 hover:bg-surface-hover">
                  <span className="min-w-0 truncate">{r.title}<span className="block truncate text-meta text-info">⟶ {unit(r.toId)}</span></span>
                  <span className="shrink-0 tabular-nums text-foreground-secondary">raised {fmtShort(r.raisedAt)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Commitment reliability">
        {rel.delivered ? (
          <dl className="grid gap-4 p-4 sm:grid-cols-3">
            <div><dt className="text-meta text-foreground-secondary">Delivered by the first accepted date</dt><dd className="text-kpi tabular-nums">{rel.onFirst}<span className="text-section text-foreground-secondary"> / {rel.delivered}</span></dd></div>
            <div><dt className="text-meta text-foreground-secondary">Delivered by the latest accepted date</dt><dd className="text-kpi tabular-nums">{rel.onLatest}<span className="text-section text-foreground-secondary"> / {rel.delivered}</span></dd></div>
            <div><dt className="text-meta text-foreground-secondary">Accepted date revised at least once</dt><dd className="text-kpi tabular-nums">{rel.revised}</dd></div>
          </dl>
        ) : none('Not enough data: no delivered request with an accepted commitment in scope yet.')}
      </Panel>
    </div>
  );
}

// ---- Resources ---------------------------------------------------------------------------------------------------
function Resources({ rows, filter }: { rows: ProjectRow[]; filter: ProjectFilter }) {
  const s = { tasks: useStore((x) => x.tasks), projects: useStore((x) => x.projects), requests: useStore((x) => x.requests), demoToday: useStore((x) => x.demoToday), settings: useStore((x) => x.settings) };
  const people = useStore((x) => x.people);
  const teams = useStore((x) => x.teams);
  const labs = useStore((x) => x.labs);
  const bookings = useStore((x) => x.labBookings);
  const items = useWorkItems();
  const r5 = s.settings.r5LoadPct / 100;
  const cap = s.settings.r5WeeklyCapacity;
  const rd = teams.filter((t) => (t.kind === 'model' || t.kind === 'support-rnd') && (!filter.team || t.id === filter.team));
  const members = people.filter((p) => rd.some((t) => t.id === p.teamId) && (p.role === 'ENGINEER' || p.role === 'TEAM_LEADER'));
  const loads = useMemo(() => members.map((p) => ({ p, l: personLoadSummary(s, p.id, items) })), [members, items]); // eslint-disable-line react-hooks/exhaustive-deps
  const withWork = loads.filter((x) => x.l.open > 0 || x.l.points > 0);
  const over = withWork.filter((x) => x.l.points > cap * r5);
  const pressure = withWork.filter((x) => x.l.points > cap && x.l.points <= cap * r5);
  const within = withWork.filter((x) => x.l.points <= cap);
  const unassigned = deliveryCounts(rows, items, s.demoToday).unassigned;
  const byTeam = rd.map((t) => {
    const l = loads.filter((x) => x.p.teamId === t.id);
    return { t, points: l.reduce((n, x) => n + x.l.points, 0), capacity: l.length * cap, people: l.length, over: l.filter((x) => x.l.points > cap * r5).length };
  }).filter((x) => x.people);
  const open = bookings.filter((b) => b.state === 'REQUESTED' || b.state === 'BOOKED');
  const conflicts = bookings.filter((b) => b.state === 'REQUESTED' && requestConflicts(bookings, b).length).length;
  return (
    <div className="flex flex-col gap-6">
      <KpiStrip label="Workload">
        <KpiTile label="Within capacity" value={within.length} tone={within.length ? 'ok' : 'default'} hint={`≤ ${cap} pts this week`} />
        <KpiTile label="Above capacity" value={pressure.length} tone={pressure.length ? 'risk' : 'default'} hint={`${cap}–${cap * r5} pts`} />
        <KpiTile label="Overloaded (R5)" value={over.length} tone={over.length ? 'late' : 'ok'} hint={`> ${cap * r5} pts`} />
        <KpiTile label="No work recorded" value={members.length - withWork.length} hint="Not idle time: nothing logged" />
        <KpiTile label="Unassigned activities" value={unassigned} tone={unassigned ? 'risk' : 'default'} hint="Project scope in view" />
      </KpiStrip>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Weekly load by team" actions={<span className="text-meta text-foreground-secondary">Points S1 M2 L4 vs {cap} per person</span>}>
          {byTeam.length ? (
            <ul className="flex flex-col gap-2 p-4">
              {byTeam.map((x) => {
                const pct = x.capacity ? x.points / x.capacity : 0;
                return (
                  <li key={x.t.id}>
                    <Link to={`/team/${x.t.id}?view=workload`} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_6rem] items-center gap-3 rounded-input px-1 py-0.5 text-table hover:bg-surface-hover">
                      <span className="truncate">{shortTeam(x.t.name)}</span>
                      <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-active"><span className={cx('block h-full rounded-full', pct > r5 ? 'bg-danger-indicator' : pct > 1 ? 'bg-warning-indicator' : 'bg-success-indicator')} style={{ width: `${Math.min(100, pct * 100)}%` }} /></span>
                      <span className="text-right tabular-nums">{x.points}/{x.capacity}{x.over ? <span className="text-danger"> · {x.over} over</span> : null}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : none('No R&D team in scope.')}
        </Panel>
        <Panel title="Most loaded this week" count={withWork.length}>
          <ul className="flex flex-col gap-2 p-4">
            {[...withWork].sort((a, b) => b.l.points - a.l.points).slice(0, 8).map(({ p, l }) => (
              <li key={p.id} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_3rem] items-center gap-3 text-table">
                <Link to={`/team/${p.teamId}?view=workload&assignee=${p.id}`} className="truncate hover:underline">{p.name}</Link>
                <span aria-hidden className="relative h-2 rounded-full bg-surface-active">
                  <span className={cx('absolute inset-y-0 left-0 rounded-full', l.points > cap * r5 ? 'bg-danger-indicator' : l.points > cap ? 'bg-warning-indicator' : 'bg-success-indicator')} style={{ width: `${Math.min(100, (l.points / (cap * 2)) * 100)}%` }} />
                  <span className="absolute -top-1 h-4 w-px bg-foreground" style={{ left: '50%' }} />
                </span>
                <span className={cx('text-right tabular-nums', l.points > cap * r5 ? 'text-danger' : l.points > cap && 'text-warning')}>{l.points}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title="Laboratories" actions={<Link to="/labs" className="text-table underline-offset-2 hover:underline">Labs</Link>}>
        <div className="grid gap-6 p-4 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-panel">Bookings <SimulatedTag label="Demo availability" /></h3>
            <dl className="grid grid-cols-2 gap-3 text-table sm:grid-cols-4">
              {(['REQUESTED', 'BOOKED', 'COMPLETED'] as const).map((st) => (
                <div key={st}><dt className="text-meta text-foreground-secondary">{LAB_BOOKING_STATUS[st].label}</dt><dd className="text-section tabular-nums">{bookings.filter((b) => b.state === st).length}</dd></div>
              ))}
              <div><dt className="text-meta text-foreground-secondary">Conflicts</dt><dd className={cx('text-section tabular-nums', conflicts && 'text-danger')}>{conflicts}</dd></div>
            </dl>
            <p className="mt-2 text-meta text-foreground-secondary">{open.length} open bookings. Availability is a demo rule, so no utilisation is claimed from it.</p>
          </div>
          <div>
            <h3 className="mb-2 text-panel">September history (13 Oct deck)</h3>
            <table className={table.table}>
              <thead><tr><th className={table.th}>Lab</th><th className={cx(table.th, 'text-right')}>Booked</th><th className={cx(table.th, 'text-right')}>Loss</th><th className={cx(table.th, 'text-right')}>Oct tests</th></tr></thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">{labs.map((l) => (
                <tr key={l.id}><td className={table.td}>{l.name}</td><td className={cx(table.td, 'text-right tabular-nums')}>{l.sepBookedPct}%</td><td className={cx(table.td, 'text-right tabular-nums')}>{l.sepLossHours} h</td><td className={cx(table.td, 'text-right tabular-nums')}>{l.octPlannedTests}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </Panel>
    </div>
  );
}

// ---- Governance --------------------------------------------------------------------------------------------------
function Governance({ rows, filter }: { rows: ProjectRow[]; filter: ProjectFilter }) {
  const today = useStore((s) => s.demoToday);
  const decisions = useStore((s) => s.decisions);
  const cleared = useStore((s) => s.clearedExceptions);
  const changes = useStore((s) => s.dateChanges);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const moms = useStore((s) => s.moms);
  const head = useStore((s) => headId(s));
  const g = gateStats(rows, decisions);
  const del = deliverableStatus(rows);
  const scoped = useMemo(() => scopeChanges(changes, rows, filter, tasks, requests), [changes, rows, filter, tasks, requests]);
  const sum = ledgerSummary(scoped, changes);
  const turn = decisionTurnaround(decisions, cleared, head);
  const ids = new Set(rows.map((r) => r.p.id));
  const recovery = tasks.filter((t) => t.title.startsWith('Recovery plan') && t.status !== 'DONE' && (!t.projectId || ids.has(t.projectId)));
  const momTaskIds = new Set(moms.filter((m) => m.status === 'PUBLISHED').flatMap((m) => m.actions.map((a) => a.taskId)).filter(Boolean));
  const momTasks = tasks.filter((t) => momTaskIds.has(t.id));
  const upcoming = upcomingMilestones(rows, today);
  const totalDel = del.PENDING + del.SUBMITTED + del.APPROVED + del.RETURNED;
  return (
    <div className="flex flex-col gap-6">
      <KpiStrip label="Governance">
        <KpiTile label="Gate reviews pending" value={g.pending} tone={g.pending ? 'risk' : 'default'} href="#/approvals" hint={`${g.withCo} with a co-approver`} />
        <KpiTile label="Gates approved" value={g.approved} tone={g.approved ? 'ok' : 'default'} hint="Go or conditional go" />
        <KpiTile label="Deliverables returned" value={del.RETURNED} tone={del.RETURNED ? 'late' : 'default'} hint="Current stages" />
        <KpiTile label="Date revisions" value={sum.revisions} hint={`${sum.rootDays} root-cause days`} />
        <KpiTile label="Open recovery plans" value={recovery.length} tone={recovery.length ? 'risk' : 'default'} />
        <KpiTile label="Decision turnaround" value={turn.avg == null ? '–' : `${turn.avg}d`} hint={turn.n ? `${turn.n} head decisions recorded` : 'No head decision recorded yet'} />
      </KpiStrip>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Current-stage deliverables" count={totalDel}>
          {totalDel ? (
            <div className="p-4">
              <div className="flex h-5 overflow-hidden rounded border border-border-kpi" role="img" aria-label={(['APPROVED', 'SUBMITTED', 'RETURNED', 'PENDING'] as const).map((k) => `${del[k]} ${DELIVERABLE_STATUS[k].label.toLowerCase()}`).join(', ')}>
                {(['APPROVED', 'SUBMITTED', 'RETURNED', 'PENDING'] as const).filter((k) => del[k]).map((k) => (
                  <span key={k} style={{ width: `${(del[k] / totalDel) * 100}%` }} className={k === 'APPROVED' ? 'bg-success-indicator' : k === 'SUBMITTED' ? 'bg-info-indicator' : k === 'RETURNED' ? 'bg-danger-indicator' : 'bg-surface-active'} />
                ))}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-table sm:grid-cols-4">
                {(['APPROVED', 'SUBMITTED', 'RETURNED', 'PENDING'] as const).map((k) => (
                  <div key={k}><dt className="text-meta text-foreground-secondary">{DELIVERABLE_STATUS[k].label}</dt><dd className={cx('text-section tabular-nums', k === 'APPROVED' && del[k] ? 'text-success' : k === 'RETURNED' && del[k] ? 'text-danger' : k === 'SUBMITTED' && del[k] ? 'text-info' : '')}>{del[k]}</dd></div>
                ))}
              </dl>
              <p className="mt-2 text-meta text-foreground-secondary">Mandatory deliverables of each project's current stage (projects with a plan).</p>
            </div>
          ) : none('No stage deliverables in scope (projects without a plan have none).')}
        </Panel>
        <Panel title="Meeting actions">
          {momTasks.length ? (
            <div className="p-4 text-table">
              <p><span className="text-kpi tabular-nums text-success">{momTasks.filter((t) => t.status === 'DONE').length}</span> <span className="text-foreground-secondary">of {momTasks.length} actions from published minutes closed</span></p>
              <p className="mt-1 text-meta text-foreground-secondary">{momTasks.filter((t) => t.status !== 'DONE' && t.forecastDate < today).length} overdue</p>
            </div>
          ) : none('No minutes published yet, so there are no meeting actions to measure.')}
        </Panel>
      </div>
      <Panel title="Committed milestones in the next 30 days" count={upcoming.length}>
        {upcoming.length ? (
          <ul>
            {upcoming.sort((a, b) => a.p.nextMilestoneDate!.localeCompare(b.p.nextMilestoneDate!)).slice(0, 12).map((r) => (
              <li key={r.p.id}><Link to={`/projects/${r.p.id}`} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2 text-table last:border-0 hover:bg-surface-hover">
                <span className="min-w-0"><span className="block truncate">{r.p.name}</span><span className="block truncate text-meta text-foreground-secondary">{r.teamName} · {r.p.nextMilestone}</span></span>
                <span className="flex shrink-0 items-center gap-2"><HealthBadge row={r} /><span className="tabular-nums">{fmtShort(r.p.nextMilestoneDate!)}</span></span>
              </Link></li>
            ))}
          </ul>
        ) : none('No committed milestones in the next 30 days.')}
      </Panel>
    </div>
  );
}

export type { ReactNode };
