// Project table: one row per project from the shared rows. Sortable columns; rows open the project (real link on the name).
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, cx, DatePair, HEALTH_SOURCE_LABEL, ProgressBar, RagDot, StageRail, table } from '../../../design';
import type { Project } from '../../../domain/types';
import { fmtShort } from '../../../lib/dates';
import { useStore } from '../../../store/store';
import { BOARD_GROUPS, byBoardOrder, skippedStages, type ProjectRow } from './rows';

// ---- Shared cells (also used by the board cards) --------------------------------------------------------------
/** Effective health, plus where it comes from when it is not calculated (override, deck, hold, stopped). */
export function HealthLabel({ r }: { r: ProjectRow }) {
  const h = r.health;
  return (
    <span className="inline-flex flex-col" title={`${HEALTH_SOURCE_LABEL[h.source]}: ${h.reason}`}>
      <RagDot rag={h.effective} showLabel />
      {h.source !== 'calculated' && <span className="text-meta text-foreground-secondary">{HEALTH_SOURCE_LABEL[h.source]}</span>}
    </span>
  );
}

/** Next milestone name, committed date and the forecast variance (milestoneImpact) when it can be derived. */
export function MilestoneLabel({ r, className }: { r: ProjectRow; className?: string }) {
  const { p, impact } = r;
  if (!p.nextMilestone && !p.nextMilestoneDate) return <span className={cx('text-foreground-secondary', className)}>No milestone</span>;
  return (
    <span className={cx('flex min-w-0 flex-col', className)}>
      <span className="truncate" title={p.nextMilestone ?? undefined}>{p.nextMilestone ?? 'Milestone'}</span>
      {p.nextMilestoneDate
        ? impact.forecast ? <DatePair committed={p.nextMilestoneDate} forecast={impact.forecast} className="text-meta" />
          : <span className="text-meta tabular-nums text-foreground-secondary" title="Committed">{fmtShort(p.nextMilestoneDate)}</span>
        : <span className="text-meta text-foreground-secondary">No date</span>}
    </span>
  );
}

/** StageRail for one project with hold / stop / skipped state filled in (project header, Team workspace). */
export function ProjectStageRail({ project: p, size, showLabel, className }: { project: Project; size?: 'sm' | 'md'; showLabel?: boolean; className?: string }) {
  const decisions = useStore((s) => s.decisions);
  return (
    <StageRail stage={p.stage} trackStep={p.trackStep} onHold={p.onHold} stopped={p.stopped} heldFromStage={p.heldFromStage}
      skipped={skippedStages(p, decisions)} stagePlan={p.stagePlan} nextMilestone={p.nextMilestone} size={size} showLabel={showLabel} className={className} />
  );
}

// ---- Sorting --------------------------------------------------------------------------------------------------
type SortKey = 'priority' | 'name' | 'stage' | 'progress' | 'milestone' | 'open' | 'blocking';
const SORT: Record<Exclude<SortKey, 'priority'>, (a: ProjectRow, b: ProjectRow) => number> = {
  name: (a, b) => a.p.name.localeCompare(b.p.name),
  stage: (a, b) => BOARD_GROUPS.indexOf(a.group) - BOARD_GROUPS.indexOf(b.group) || (a.p.trackStep ?? 0) - (b.p.trackStep ?? 0),
  // Unknown progress / no date sort last in both directions (handled in sortRows).
  progress: (a, b) => (a.progress.pct ?? 0) - (b.progress.pct ?? 0),
  milestone: (a, b) => (a.p.nextMilestoneDate ?? '').localeCompare(b.p.nextMilestoneDate ?? ''),
  open: (a, b) => a.open - b.open,
  blocking: (a, b) => a.blocking - b.blocking,
};
const missing = (k: SortKey, r: ProjectRow) => (k === 'progress' && r.progress.pct === null) || (k === 'milestone' && !r.p.nextMilestoneDate);

export function sortRows(rows: ProjectRow[], key: SortKey, dir: 1 | -1, today: string): ProjectRow[] {
  const base = byBoardOrder(today);
  if (key === 'priority') return [...rows].sort(base);
  return [...rows].sort((a, b) => (+missing(key, a) - +missing(key, b)) || dir * SORT[key](a, b) || base(a, b));
}

export interface ProjectListProps {
  rows: ProjectRow[];
  today: string;
  emptyText?: string;
}

export function ProjectList({ rows, today, emptyText = 'No projects match the filters.' }: ProjectListProps) {
  const navigate = useNavigate();
  const programmes = useStore((s) => s.programmes);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'priority', dir: 1 });
  const sorted = sortRows(rows, sort.key, sort.dir, today);
  const th = (key: SortKey, label: string, right = false, title?: string) => {
    const on = sort.key === key;
    return (
      <th className={cx(table.th, right && 'text-right')} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} title={title}>
        <button type="button" onClick={() => setSort(on && sort.dir === 1 ? { key, dir: -1 } : on ? { key: 'priority', dir: 1 } : { key, dir: 1 })}
          className={cx('inline-flex items-center gap-1 rounded hover:text-foreground', on && 'text-foreground')}>
          {label}{on && (sort.dir === 1 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
        </button>
      </th>
    );
  };
  const dash = <span className="text-foreground-tertiary">–</span>;

  return (
    <div className="card overflow-hidden">
      <div className={cx(table.wrap, 'relative')}>
        <table className={table.table} aria-label="Projects">
          <thead>
            <tr>
              {th('name', 'Project')}
              {th('stage', 'Stage')}
              <th className={table.th}>Health</th>
              {th('milestone', 'Next milestone')}
              {th('progress', 'Progress')}
              {th('open', 'Open', true, 'Open scope items')}
              {th('blocking', 'Blocking', true, 'Requests to other teams that still hold work up')}
              <th className={table.th}>Owner</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-body text-foreground-secondary">{emptyText}</td></tr>}
            {sorted.map((r) => {
              const { p } = r;
              const none = r.progress.basis === 'none';
              return (
                <tr key={p.id} onClick={() => navigate(`/projects/${p.id}`)} className={cx(table.tr, 'cursor-pointer [&:last-child>td]:border-0')}>
                  <td className={cx(table.td, 'min-w-[200px] max-w-[260px]')}>
                    <Link to={`/projects/${p.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-medium text-foreground hover:underline" title={p.name}>{p.name}</Link>
                    <div className="truncate text-meta text-foreground-secondary">{r.teamName}{p.customer && ` · ${p.customer}`}</div>
                    {p.programmeId && (() => { const pr = programmes?.find((x) => x.id === p.programmeId); return pr && (
                      <Link to={`/programmes/${pr.id}`} onClick={(e) => e.stopPropagation()} className="block truncate text-meta text-foreground-secondary underline-offset-2 hover:text-foreground hover:underline" title={`Programme: ${pr.name}`}>Programme: {pr.name}</Link>
                    ); })()}
                  </td>
                  <td className={table.td}>
                    <StageRail size="sm" stage={p.stage} trackStep={p.trackStep} onHold={p.onHold} stopped={p.stopped} heldFromStage={p.heldFromStage} skipped={r.skipped} stagePlan={p.stagePlan} nextMilestone={p.nextMilestone} />
                  </td>
                  <td className={cx(table.td, 'whitespace-nowrap')}><HealthLabel r={r} /></td>
                  <td className={cx(table.td, 'min-w-[160px] max-w-[200px]')}><MilestoneLabel r={r} /></td>
                  <td className={cx(table.td, 'whitespace-nowrap')}>
                    {none ? <span className="text-foreground-secondary">No schedule</span> : (
                      <>
                        <ProgressBar done={r.progress.done} total={r.progress.total} />
                        <div className="text-meta text-foreground-secondary">{r.progress.basis === 'plan' ? 'Plan activities' : 'Tasks'}</div>
                      </>
                    )}
                  </td>
                  <td className={cx(table.td, 'whitespace-nowrap text-right tabular-nums')}>
                    {none ? dash : r.open}
                    {(r.overdue > 0 || r.blocked > 0) && (
                      <div className="text-meta">
                        {r.overdue > 0 && <div className="text-danger">{r.overdue} overdue</div>}
                        {r.blocked > 0 && <div className="text-warning">{r.blocked} blocked</div>}
                      </div>
                    )}
                  </td>
                  <td className={cx(table.td, 'text-right tabular-nums', r.blocking > 0 ? 'text-info' : 'text-foreground-tertiary')}>{r.blocking}</td>
                  <td className={cx(table.td, 'whitespace-nowrap')}>
                    <span className="flex items-center gap-2" title={r.ownerName}><Avatar name={r.ownerName} className="h-6 w-6" /><span className="sr-only max-w-[140px] truncate min-[1700px]:not-sr-only">{r.ownerName}</span></span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
