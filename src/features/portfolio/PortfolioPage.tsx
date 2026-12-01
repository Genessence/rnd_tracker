// #/portfolio: Management's read-only landing. Headline health (with its source), the shared project list / board,
// and reporting from existing data only. No mutating controls.
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Download, FileSpreadsheet, Presentation } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { button, cx, DatePair, KpiStrip, KpiTile, PageHeader, Panel, SectionHeader, table } from '../../design';
import { daysLostByDepartment, deliveryScorecard, onTimeTrend } from '../../domain/ledger';
import { fmtShort } from '../../lib/dates';
import { AGE_BUCKETS, blockerHeatmap } from '../../store/selectors';
import { unitLabel } from '../myday/labels';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { ProjectBoard } from '../project/views/ProjectBoard';
import { ProjectFilters, ProjectViewSwitcher } from '../project/views/ProjectFilters';
import { ProjectList } from '../project/views/ProjectList';
import { ProjectTimelineView } from '../project/views/ProjectTimeline';
import {
  BOARD_GROUPS, BOARD_GROUP_LABEL, filterRows, isHealthUnknown, readView, useProjectFilter, useProjectRows, writeView,
  type ProjectRow, type ProjectView,
} from '../project/views/rows';

const VIEW_KEY = 'ct.portfolio.view';
const active = (r: ProjectRow) => r.group !== 'ON_HOLD' && r.group !== 'STOPPED';

/** Headline counts. Health tiles count active projects by effective health and say where it came from. */
export function portfolioKpis(rows: ProjectRow[]) {
  const act = rows.filter(active);
  const by = (rag: 'green' | 'amber' | 'red') => {
    const list = act.filter((r) => r.health.effective === rag);
    const n = (src: string) => list.filter((r) => r.health.source === src).length;
    return { n: list.length, calculated: n('calculated'), deck: n('deck'), override: n('override') };
  };
  return {
    total: rows.length, green: by('green'), amber: by('amber'), red: by('red'),
    hold: rows.filter((r) => r.group === 'ON_HOLD').length,
    stopped: rows.filter((r) => r.group === 'STOPPED').length,
    unknown: act.filter(isHealthUnknown).length,
  };
}

const sourceHint = (k: { calculated: number; deck: number; override: number }) =>
  [`${k.calculated} calculated`, `${k.deck} deck`, k.override ? `${k.override} override` : ''].filter(Boolean).join(' · ');

export function PortfolioPage() {
  const today = useStore((s) => s.demoToday);
  const all = useProjectRows();
  const [filter, setFilter] = useProjectFilter();
  const [view, setView] = useState<ProjectView>(() => readView(VIEW_KEY));
  const rows = filterRows(all, filter, today);
  const k = portfolioKpis(rows);
  const pick = (v: ProjectView) => { setView(v); writeView(VIEW_KEY, v); };

  return (
    <>
      <PageHeader
        title="Portfolio"
        subtitle={<><span className="tabular-nums text-foreground">{rows.length}</span> of <span className="tabular-nums">{all.length}</span> projects</>}
        actions={<><ProjectViewSwitcher value={view} onChange={pick} /><ExportMenu /></>}
      />
      <div className="flex flex-col gap-6">
        <KpiStrip label="Portfolio health">
          <KpiTile label="Total projects" value={k.total} />
          <KpiTile label="On track" value={k.green.n} hint={sourceHint(k.green)} />
          <KpiTile label="At risk" value={k.amber.n} tone={k.amber.n ? 'risk' : 'default'} hint={sourceHint(k.amber)} />
          <KpiTile label="Delayed" value={k.red.n} tone={k.red.n ? 'late' : 'default'} hint={sourceHint(k.red)} />
          <KpiTile label="On hold" value={k.hold} />
          <KpiTile label="Unknown health" value={k.unknown} hint="Shown as 13 Oct deck status" />
          {k.stopped > 0 && <KpiTile label="Stopped" value={k.stopped} />}
        </KpiStrip>
        <section aria-label="Projects" className="min-w-0">
          <ProjectFilters value={filter} onChange={setFilter} rows={all} showUpcoming />
          {view === 'board' ? <ProjectBoard rows={rows} today={today} /> : view === 'timeline' ? <ProjectTimelineView rows={rows} today={today} /> : <ProjectList rows={rows} today={today} />}
        </section>
        <Reporting rows={rows} />
      </div>
    </>
  );
}

function ExportMenu() {
  const item = 'flex h-8 cursor-pointer items-center gap-2 rounded-input px-2 text-table text-foreground outline-none data-[highlighted]:bg-surface-hover';
  const run = async (kind: 'xlsx' | 'pptx') => {
    const { exportExcel, exportPowerPoint } = await import('../export/weeklyExport');
    const s = useStore.getState();
    if (kind === 'xlsx') exportExcel(s); else await exportPowerPoint(s);
    toast(kind === 'xlsx' ? 'CSV file downloaded' : 'PowerPoint downloaded');
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={button()}><Download size={14} aria-hidden /> Export</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-56 rounded-card border border-border bg-surface p-1 shadow-popover">
          <DropdownMenu.Item className={item} onSelect={() => run('xlsx')}><FileSpreadsheet size={14} aria-hidden /> Weekly review · CSV</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => run('pptx')}><Presentation size={14} aria-hidden /> Weekly review · PowerPoint</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---- Reporting ------------------------------------------------------------------------------------------------

/** Label, neutral proportional bar, count. Bars carry the number next to them; no status colour. */
function CountBars({ items, empty }: { items: { key: string; label: ReactNode; n: number }[]; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.n));
  if (!items.length) return <p className="px-4 py-3 text-table text-foreground-secondary">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2 px-4 py-3">
      {items.map((i) => (
        <li key={i.key} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_2.5rem] items-center gap-3 text-table">
          <span className="truncate text-foreground">{i.label}</span>
          <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-surface-active">
            <span className="block h-full bg-foreground-secondary" style={{ width: `${(i.n / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-foreground-secondary">{i.n}</span>
        </li>
      ))}
    </ul>
  );
}

const empty = (text: string) => <p className="px-4 py-3 text-table text-foreground-secondary">{text}</p>;

function Reporting({ rows }: { rows: ProjectRow[] }) {
  const today = useStore((s) => s.demoToday);
  const teams = useStore((s) => s.teams);
  const requests = useStore((s) => s.requests);
  const dateChanges = useStore((s) => s.dateChanges);
  const tasks = useStore((s) => s.tasks);
  const unit = (id: string) => (id === 'unattributed' ? 'Unattributed' : unitLabel(teams, id));

  const byTeam = useMemo(() => {
    const m = new Map<string, { key: string; label: string; n: number }>();
    for (const r of rows) { const x = m.get(r.p.teamId) ?? { key: r.p.teamId, label: r.teamName, n: 0 }; x.n++; m.set(r.p.teamId, x); }
    return [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  }, [rows]);
  const byStage = BOARD_GROUPS.map((g) => ({ key: g, label: BOARD_GROUP_LABEL[g], n: rows.filter((r) => r.group === g).length })).filter((x) => x.n);
  const upcoming = rows.filter((r) => active(r) && r.p.nextMilestoneDate && r.p.nextMilestoneDate >= today)
    .sort((a, b) => a.p.nextMilestoneDate!.localeCompare(b.p.nextMilestoneDate!) || a.p.name.localeCompare(b.p.name)).slice(0, 8);
  const delays = useMemo(() => daysLostByDepartment(dateChanges).slice(0, 6), [dateChanges]);
  const heat = useMemo(() => blockerHeatmap(requests, today).slice(0, 6), [requests, today]);
  const delivery = useMemo(() => deliveryScorecard(requests).filter((d) => d.delivered).slice(0, 6), [requests]);
  const trend = useMemo(() => onTimeTrend(tasks, today, 8), [tasks, today]);
  const trendHasData = trend.some((t) => t.done);

  return (
    <section aria-label="Reporting" className="min-w-0">
      <SectionHeader title="Reporting" />
      <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
        <Panel title="Projects by team" count={rows.length}><CountBars items={byTeam} empty="No projects match the filters." /></Panel>
        <Panel title="Projects by stage" count={rows.length}><CountBars items={byStage} empty="No projects match the filters." /></Panel>
        <Panel title="Upcoming milestones" count={upcoming.length}>
          {upcoming.length ? (
            <ul>
              {upcoming.map((r) => (
                <li key={r.p.id}>
                  <Link to={`/projects/${r.p.id}`} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2 text-table transition-colors hover:bg-surface-hover">
                    <span className="min-w-0"><span className="block truncate text-foreground">{r.p.name}</span><span className="block truncate text-meta text-foreground-secondary">{r.p.nextMilestone}</span></span>
                    {r.impact.forecast ? <DatePair committed={r.p.nextMilestoneDate!} forecast={r.impact.forecast} className="shrink-0 text-meta" />
                      : <span className="shrink-0 text-meta tabular-nums text-foreground-secondary">{fmtShort(r.p.nextMilestoneDate!)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : empty('No upcoming milestones.')}
        </Panel>
        <Panel title="Root-cause delays by department">
          {delays.length ? (
            <table className={table.table}>
              <thead><tr><th className={table.th}>Department</th><th className={cx(table.th, 'text-right')}>Days lost</th><th className={cx(table.th, 'text-right')}>Changes</th></tr></thead>
              <tbody>{delays.map((d) => (
                <tr key={d.key} className="[&:last-child>td]:border-0"><td className={table.td}>{unit(d.key)}</td><td className={cx(table.td, 'text-right tabular-nums')}>{d.days}</td><td className={cx(table.td, 'text-right tabular-nums text-foreground-secondary')}>{d.count}</td></tr>
              ))}</tbody>
            </table>
          ) : empty('No delays recorded.')}
        </Panel>
        <Panel title="Blocker ageing">
          {heat.length ? (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead><tr><th className={table.th}>Waiting on</th>{AGE_BUCKETS.map((b) => <th key={b} className={cx(table.th, 'text-right')}>{b} days</th>)}<th className={cx(table.th, 'text-right')}>Total</th></tr></thead>
                <tbody>{heat.map((h) => (
                  <tr key={h.toId} className="[&:last-child>td]:border-0">
                    <td className={table.td}>{unit(h.toId)}</td>
                    {h.cells.map((n, i) => <td key={i} className={cx(table.td, 'text-right tabular-nums', !n ? 'text-foreground-tertiary' : i === 3 ? 'text-danger' : 'text-foreground')}>{n}</td>)}
                    <td className={cx(table.td, 'text-right font-medium tabular-nums')}>{h.total}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : empty('No open blockers.')}
        </Panel>
        <Panel title="Commitment reliability">
          {delivery.length ? (
            <table className={table.table}>
              <thead><tr><th className={table.th}>Department</th><th className={cx(table.th, 'text-right')}>Delivered</th><th className={cx(table.th, 'text-right')}>On time</th><th className={cx(table.th, 'text-right')}>Avg late</th></tr></thead>
              <tbody>{delivery.map((d) => (
                <tr key={d.dept} className="[&:last-child>td]:border-0">
                  <td className={table.td}>{unit(d.dept)}</td>
                  <td className={cx(table.td, 'text-right tabular-nums')}>{d.delivered}</td>
                  <td className={cx(table.td, 'text-right tabular-nums')}>{Math.round((100 * d.onTime) / d.delivered)}%</td>
                  <td className={cx(table.td, 'text-right tabular-nums text-foreground-secondary')}>{d.avgDaysLate}d</td>
                </tr>
              ))}</tbody>
            </table>
          ) : empty('No delivered requests yet.')}
        </Panel>
        <Panel title="On-time task completion" className="lg:col-span-2 2xl:col-span-3">
          {trendHasData ? (
            <div className={table.wrap}>
              <table className={table.table}>
                <thead><tr><th className={table.th}>Week of</th>{trend.map((t) => <th key={t.weekStart} className={cx(table.th, 'text-right')}>{fmtShort(t.weekStart)}</th>)}</tr></thead>
                <tbody>
                  <tr><td className={table.td}>Done</td>{trend.map((t) => <td key={t.weekStart} className={cx(table.td, 'text-right tabular-nums')}>{t.done}</td>)}</tr>
                  <tr className="[&>td]:border-0"><td className={table.td}>On time</td>{trend.map((t) => <td key={t.weekStart} className={cx(table.td, 'text-right tabular-nums', t.pct === null && 'text-foreground-tertiary')}>{t.pct === null ? '–' : `${t.pct}%`}</td>)}</tr>
                </tbody>
              </table>
            </div>
          ) : empty('No tasks completed in the last 8 weeks.')}
        </Panel>
      </div>
    </section>
  );
}
