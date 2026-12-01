// Analytics moved from the Control Tower in Phase 05.1 (docs/KPI_INVENTORY.md): deck task counts with per-team
// breakdown, the weekly review watch, the department blocker heatmap and the top-10 load. Used by the Dashboard only.
import * as HoverCard from '@radix-ui/react-hover-card';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cx, KpiStrip, KpiTile, Panel, type KpiTileProps } from '../../design';
import { countTasks, dateChangesByProject, momActions, needsHead, reviewsDue, topBlockers } from '../../domain/metrics';
import { projectsRedNow } from '../../domain/health';
import { fmtShort } from '../../lib/dates';
import { AGE_BUCKETS, blockerHeatmap, shortTeam, topLoad, useKpis } from '../../store/selectors';
import { useStore } from '../../store/store';

// ---- Weekly review watch (client Q3): reviews due, MOM actions, date changes, top blockers --------------------

export function ReviewWatch() {
  const s = useStore();
  const name = (pid: string) => s.projects.find((p) => p.id === pid)?.name ?? pid;
  const team = (id: string) => shortTeam(s.teams.find((t) => t.id === id)?.name ?? id);
  const reviews = useMemo(() => reviewsDue(s.projects, s.demoToday), [s.projects, s.demoToday]);
  const mom = useMemo(() => momActions(s.moms, s.tasks, s.demoToday), [s.moms, s.tasks, s.demoToday]);
  const changes = useMemo(() => dateChangesByProject(s.dateChanges, s.tasks, s.requests).slice(0, 5), [s.dateChanges, s.tasks, s.requests]);
  const blockers = useMemo(() => topBlockers(s.requests, s.demoToday), [s.requests, s.demoToday]);
  const row = 'flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-table text-foreground transition-colors last:border-0 hover:bg-surface-hover';
  const empty = (text: string) => <p className="px-4 py-3 text-table text-foreground-secondary">{text}</p>;
  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
      <Panel title="Reviews in 15–30 days" count={reviews.length} className="min-w-0">
        {reviews.slice(0, 5).map((p) => (
          <Link key={p.id} to={`/projects/${p.id}`} className={row}>
            <span className="min-w-0 truncate">{p.name}<span className="block truncate text-meta text-foreground-secondary">{p.nextMilestone}</span></span>
            <span className="shrink-0 tabular-nums">{fmtShort(p.nextMilestoneDate!)}</span>
          </Link>
        ))}
        {!reviews.length && empty('No reviews in the next 15–30 days.')}
      </Panel>
      <Panel title="MOM actions" className="min-w-0"
        actions={<span className="text-table tabular-nums text-foreground-secondary" title="Overdue / open"><span className={cx(mom.overdue.length > 0 && 'text-danger')}>{mom.overdue.length} overdue</span> / {mom.open.length}</span>}>
        {mom.overdue.slice(0, 5).map((t) => (
          <Link key={t.id} to={t.projectId ? `/projects/${t.projectId}` : `/team/${t.teamId}`} className={row}>
            <span className="min-w-0 truncate">{t.title}</span><span className="shrink-0 tabular-nums text-danger">{fmtShort(t.forecastDate)}</span>
          </Link>
        ))}
        {!mom.overdue.length && (mom.open.length ? <p className="px-4 py-3 text-table text-foreground-secondary">{mom.open.length} open, none overdue.</p> : empty('No open MOM actions.'))}
      </Panel>
      <Panel title="Date changes by project" className="min-w-0">
        {changes.map((c) => (
          <Link key={c.projectId} to={`/projects/${c.projectId}`} className={row}>
            <span className="min-w-0 truncate">{name(c.projectId)}</span><span className="shrink-0 tabular-nums">{c.n}</span>
          </Link>
        ))}
        {!changes.length && empty('No date changes.')}
      </Panel>
      <Panel title="Top blockers" className="min-w-0">
        {blockers.map(({ r, age }) => (
          <Link key={r.id} to={`/requests?id=${r.id}`} className={row}>
            <span className="min-w-0 truncate">{r.title}<span className="block truncate text-meta text-info">⟶ {team(r.toId)}</span></span>
            <span className={cx('shrink-0 tabular-nums', age > 14 && 'text-danger')}>{age}d</span>
          </Link>
        ))}
        {!blockers.length && empty('No open blockers.')}
      </Panel>
    </div>
  );
}

// ---- KPI strip with per-team breakdown on hover ------------------------------------------------------------

type KpiKey = 'open' | 'overdue' | 'dueThisWeek' | 'waiting' | 'needsHead' | 'projectsAtRed';
const KPIS: { key: KpiKey; deck: keyof DeckRow; label: string; tone: KpiTileProps['tone'] }[] = [
  // Task-based like the 13 Oct deck they are compared with (src/domain/workitems.ts counting rule).
  { key: 'open', deck: 'openItems', label: 'Open tasks', tone: 'default' },
  { key: 'overdue', deck: 'overdue', label: 'Overdue tasks', tone: 'late' },
  { key: 'dueThisWeek', deck: 'dueThisWeek', label: 'Tasks due this week', tone: 'default' },
  { key: 'waiting', deck: 'waitingOnOthers', label: 'Tasks waiting on others', tone: 'wait' },
  { key: 'needsHead', deck: 'needsHead', label: 'Needs head', tone: 'accent' },
  { key: 'projectsAtRed', deck: 'projectsAtRed', label: 'Projects at red (live)', tone: 'late' },
];
type DeckRow = { openItems: number; overdue: number; dueThisWeek: number; waitingOnOthers: number; needsHead: number; projectsAtRed: number };

export function HeadlineNumbers() {
  const total = useKpis();
  const tasks = useStore((s) => s.tasks);
  const decisions = useStore((s) => s.decisions);
  const projects = useStore((s) => s.projects);
  const teams = useStore((s) => s.teams);
  const deckKpis = useStore((s) => s.deckKpis) as Record<string, DeckRow>;
  const today = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  const perTeam = useMemo(
    () => Object.keys(deckKpis).map((teamId) => ({
      teamId,
      name: shortTeam(teams.find((t) => t.id === teamId)?.name ?? teamId),
      k: { ...countTasks(tasks, today, teamId), needsHead: needsHead(tasks, decisions, teamId), projectsAtRed: projectsRedNow({ projects, tasks, demoToday: today, settings }, teamId) },
    })),
    [deckKpis, teams, tasks, decisions, projects, today, settings],
  );
  const deckTotal = (k: keyof DeckRow) => Object.values(deckKpis).reduce((n, r) => n + r[k], 0);

  return (
    <KpiStrip label="Headline numbers">
      {KPIS.map(({ key, deck, label, tone }) => (
        <HoverCard.Root key={key} openDelay={150} closeDelay={50}>
          <HoverCard.Trigger asChild>
            <div tabIndex={0} className="h-full bg-surface">
              <KpiTile
                label={label}
                value={total[key]}
                tone={tone}
                delta={total[key] - deckTotal(deck)}
                hint={<span>13 Oct deck: <span className="tabular-nums">{deckTotal(deck)}</span></span>}
                className="w-full"
              />
            </div>
          </HoverCard.Trigger>
          <HoverCard.Portal>
            <HoverCard.Content sideOffset={6} className="z-40 w-64 rounded-card border border-border bg-surface p-3 shadow-popover">
              <div className="mb-2 text-meta font-medium text-foreground-secondary">{label} by team</div>
              <table className="w-full text-table">
                <tbody>
                  {perTeam.map((t) => (
                    <tr key={t.teamId} className="border-t border-border first:border-0">
                      <td className="py-1"><Link to={`/team/${t.teamId}`} className="text-foreground hover:underline">{t.name}</Link></td>
                      <td className="py-1 text-right tabular-nums">{t.k[key]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </HoverCard.Content>
          </HoverCard.Portal>
        </HoverCard.Root>
      ))}
    </KpiStrip>
  );
}

// ---- Department blocker heatmap ----------------------------------------------------------------------------

/** Open requests by receiving team and age; `teamId` limits it to what that team raised (team page, Q4). */
export function BlockerHeatmap({ teamId }: { teamId?: string }) {
  const navigate = useNavigate();
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const today = useStore((s) => s.demoToday);
  const rows = useMemo(() => blockerHeatmap(requests, today, teamId), [requests, today, teamId]);
  const max = Math.max(1, ...rows.flatMap((r) => r.cells));
  const name = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const top = rows[0];

  return (
    <section className="min-w-0" aria-label="Department blocker heatmap">
      <Panel
        title="Who is holding work"
        actions={top && <span className="text-table text-foreground-secondary">most: <span className="font-medium text-danger">{name(top.toId)}</span></span>}
        bodyClassName="p-4"
      >
      <table className="w-full table-fixed text-table">
        <thead>
          <tr className="text-meta text-foreground-secondary">
            <th className="w-[38%] pb-1 text-left font-medium">Receiving</th>
            {AGE_BUCKETS.map((b) => <th key={b} className="pb-1 font-medium tabular-nums">{b}d</th>)}
            <th className="pb-1 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.toId} className="cursor-pointer transition-colors hover:bg-surface-hover" onClick={() => navigate(`/requests?to=${r.toId}`)} title={`Open ${name(r.toId)} queue`}>
              <td className="truncate py-1 pr-2">
                <Link to={`/requests?to=${r.toId}`} onClick={(e) => e.stopPropagation()} className="text-foreground hover:underline">{name(r.toId)}</Link>
              </td>
              {r.cells.map((n, i) => {
                const pct = n ? 12 + Math.round((n / max) * 58) : 0; // capped at 70% so ink text stays >= 4.5:1
                return (
                  <td key={i} className="p-0.5">
                    <div
                      className={cx('grid h-7 place-items-center rounded text-meta font-medium tabular-nums', n ? 'text-foreground' : 'text-foreground-tertiary')}
                      style={{ background: n ? `color-mix(in srgb, var(--heat) ${pct}%, var(--heat-base))` : 'var(--background-secondary)' }}
                    >
                      {n || '·'}
                    </div>
                  </td>
                );
              })}
              <td className="py-1 text-right font-medium tabular-nums">{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="text-table text-foreground-secondary">No open requests.</p>}
      </Panel>
    </section>
  );
}

// ---- Load per person ---------------------------------------------------------------------------------------

export function LoadTop10() {
  const tasks = useStore((s) => s.tasks);
  const people = useStore((s) => s.people);
  const today = useStore((s) => s.demoToday);
  const cap = useStore((s) => s.settings.r5WeeklyCapacity);
  const projects = useStore((s) => s.projects);
  const rows = useMemo(() => topLoad({ tasks, people, demoToday: today, projects }), [tasks, people, today, projects]);
  const scale = Math.max(cap * 1.5, ...rows.map((r) => r.load));
  return (
    <section aria-label="Load per person">
      <Panel title="Load this week · top 10" actions={<span className="text-table tabular-nums text-foreground-secondary">cap {cap}</span>} bodyClassName="p-4">
        <ul className="flex flex-col gap-2">
          {rows.map(({ person, load }) => (
            <li key={person.id} className="grid grid-cols-[130px_1fr_32px] items-center gap-2 text-table">
              <span className="truncate">{person.name}</span>
              <span className="relative h-2 rounded-full bg-surface-active">
                <span className={cx('absolute inset-y-0 left-0 rounded-full', load > cap * 1.2 ? 'bg-danger-indicator' : load > cap ? 'bg-warning-indicator' : 'bg-success-indicator')} style={{ width: `${(load / scale) * 100}%` }} />
                <span aria-hidden className="absolute -top-1 h-4 w-px bg-foreground" style={{ left: `${(cap / scale) * 100}%` }} />
              </span>
              <span className={cx('text-right tabular-nums', load > cap * 1.2 ? 'text-danger' : load > cap && 'text-warning')}>{load}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}

