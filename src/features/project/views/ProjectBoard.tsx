// Stage board: the same rows as the list, one column per lifecycle group (grouping rule: rows.ts boardGroup).
// Read-only: no drag and drop. Stages move only through the gate engine; the board re-derives from project.stage.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, IconButton, StageRail } from '../../../design';
import { BOARD_GROUPS, BOARD_GROUP_LABEL, groupRows, type BoardGroup, type ProjectRow } from './rows';
import { HealthLabel, MilestoneLabel } from './ProjectList';
import { STAGE_LABEL } from '../../../domain/types';

export interface ProjectBoardProps {
  rows: ProjectRow[];
  today: string;
  /** Shown instead of the columns when nothing matches. */
  emptyText?: string;
}

export function ProjectBoard({ rows, today, emptyText = 'No projects match the filters.' }: ProjectBoardProps) {
  const groups = groupRows(rows, today);
  const box = useRef<HTMLDivElement>(null);
  const cue = useScrollCue(box);
  return (
    <div className="min-w-0">
      {rows.length === 0 && <p className="mb-3 text-body text-foreground-secondary">{emptyText}</p>}
      {(cue.left > 0 || cue.right > 0) && (
        <div className="mb-2 flex items-center justify-end gap-2 text-meta text-foreground-secondary">
          {cue.left > 0 && <span className="tabular-nums">{cue.left} column{cue.left === 1 ? '' : 's'} to the left</span>}
          <IconButton label="Scroll board left" variant="secondary" disabled={!cue.left} onClick={() => cue.scroll(-1)}><ChevronLeft size={16} /></IconButton>
          <IconButton label="Scroll board right" variant="secondary" disabled={!cue.right} onClick={() => cue.scroll(1)}><ChevronRight size={16} /></IconButton>
          {cue.right > 0 && <span className="tabular-nums">{cue.right} more column{cue.right === 1 ? '' : 's'}</span>}
        </div>
      )}
      {/* Scrolls inside its own container; `relative` keeps sr-only text clipped too, so the page never scrolls sideways. */}
      <div ref={box} className="relative overflow-x-auto pb-2" role="region" aria-label="Project board" tabIndex={0}>
        <div className="flex items-start gap-3">
          {BOARD_GROUPS.map((g) => <ProjectBoardColumn key={g} group={g} rows={groups.get(g)!} />)}
        </div>
      </div>
    </div>
  );
}

const COL = 280 + 12; // column width + gap

/** Columns hidden off each edge of the board's scroll box, and a column-sized scroll. */
function useScrollCue(ref: React.RefObject<HTMLDivElement | null>) {
  const [cue, setCue] = useState({ left: 0, right: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const n = (px: number) => (px > 8 ? Math.ceil((px - 8) / COL) : 0); // partly hidden columns count
      const left = n(el.scrollLeft), right = n(el.scrollWidth - el.clientWidth - el.scrollLeft);
      setCue((c) => (c.left === left && c.right === right ? c : { left, right }));
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update); // absent in jsdom
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', update); ro?.disconnect(); };
  }, [ref]);
  return { ...cue, scroll: (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * COL * 2, behavior: 'smooth' }) };
}

export function ProjectBoardColumn({ group, rows }: { group: BoardGroup; rows: ProjectRow[] }) {
  return (
    <section aria-label={`${BOARD_GROUP_LABEL[group]}: ${rows.length}`} className="flex w-[280px] shrink-0 flex-col rounded-card border border-border bg-background-secondary">
      <header className="flex h-10 items-center justify-between border-b border-border px-3">
        <h3 className="text-panel text-foreground">{BOARD_GROUP_LABEL[group]}</h3>
        <span className="text-meta tabular-nums text-foreground-tertiary">{rows.length}</span>
      </header>
      <ul className="flex flex-col gap-2 p-2">
        {rows.length === 0 && <li className="px-1 py-2 text-table text-foreground-secondary">No projects.</li>}
        {rows.map((r) => <li key={r.p.id}><ProjectBoardCard r={r} /></li>)}
      </ul>
    </section>
  );
}

/** Secondary stage info only where the column does not already say it: track step, held-from or stopped-at stage. */
function stageNote(r: ProjectRow) {
  const { p } = r;
  if (r.group === 'TOOLING' || r.group === 'INFRA') return <StageRail size="sm" stage={p.stage} trackStep={p.trackStep} />;
  const at = p.stage === 'ON_HOLD' ? p.heldFromStage : p.stage;
  if (r.group === 'ON_HOLD') return at ? `From ${STAGE_LABEL[at]}` : null;
  if (r.group === 'STOPPED') return at && at !== 'ON_HOLD' ? `Stopped at ${STAGE_LABEL[at]}` : null;
  return null;
}

export function ProjectBoardCard({ r }: { r: ProjectRow }) {
  const { p } = r;
  const note = stageNote(r);
  return (
    <Link to={`/projects/${p.id}`} className="block rounded-input border border-border bg-surface p-3 transition-colors hover:border-border-hover hover:bg-surface-hover">
      <div className="line-clamp-2 text-table font-medium text-foreground">{p.name}</div>
      <div className="mt-0.5 truncate text-meta text-foreground-secondary">{r.teamName}{p.customer && ` · ${p.customer}`}</div>
      {note && <div className="mt-2 text-meta text-foreground-secondary">{note}</div>}
      <MilestoneLabel r={r} className="mt-2 border-t border-border pt-2 text-table" />
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2 text-meta">
        <HealthLabel r={r} />
        <span className="flex items-center gap-3 tabular-nums text-foreground-secondary">
          <span title="Open work">{r.progress.basis === 'none' ? 'No schedule' : `${r.open} open`}</span>
          {r.blocking > 0 && <span className="text-info" title="Blocking requests">{r.blocking} blocking</span>}
          <span title={`Owner: ${r.ownerName}`}><Avatar name={r.ownerName} className="h-6 w-6" /><span className="sr-only">Owner: {r.ownerName}</span></span>
        </span>
      </div>
    </Link>
  );
}
