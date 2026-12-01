// Portfolio timeline: the same filtered rows as List and Board, one row per project, stage segments from the stored
// stagePlan (baseline ghost, forecast segment, committed tick). Projects without a stage plan say "No schedule".
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { button, cx, RagDot, STAGE_STATE_LABEL } from '../../../design';
import { stageStatus } from '../../../domain/milestones';
import { STAGE_LABEL } from '../../../domain/types';
import { fmtShort } from '../../../lib/dates';
import { useStore } from '../../../store/store';
import { stageSegments, type Span } from '../../timeline/bars';
import { dateRange, type Scale, type Zoom } from '../../timeline/scale';
import { TimelineGrid, ZoomControl, type TimelineRow } from '../../timeline/TimelineGrid';
import { byBoardOrder, type ProjectRow } from './rows';

/** Rows in board order: exactly the filtered rows, nothing added or dropped. */
export const timelineRows = (rows: ProjectRow[], today: string) => [...rows].sort(byBoardOrder(today));

const FILL = { completed: 'bg-success-indicator text-primary-foreground', current: 'bg-info-indicator text-primary-foreground', upcoming: 'border border-border-strong bg-surface-active text-foreground', skipped: '', merged: 'border border-dashed border-foreground-secondary bg-surface text-foreground-secondary' } as const;
const range = (s: Span) => `${fmtShort(s.from)} – ${fmtShort(s.to)}`;

export function ProjectTimelineView({ rows, today, emptyText = 'No projects match the filters.' }: { rows: ProjectRow[]; today: string; emptyText?: string }) {
  const programmes = useStore((s) => s.programmes);
  const [zoom, setZoom] = useState<Zoom>('month');
  const [signal, setSignal] = useState(0);
  const sorted = useMemo(() => timelineRows(rows, today), [rows, today]);
  const r = useMemo(() => dateRange([today, ...sorted.flatMap(({ p }) => (p.stagePlan ?? []).flatMap((e) => [e.baselineStart, e.baselineEnd, e.committedEnd, e.forecastEnd, e.actualEnd]))], 14), [sorted, today])!;

  const tl: TimelineRow[] = sorted.map((row) => {
    const { p } = row;
    const segs = stageSegments(p);
    const prog = p.programmeId ? programmes?.find((x) => x.id === p.programmeId) : undefined;
    return {
      key: p.id,
      label: (
        <span className="flex min-w-0 items-center gap-2">
          <span title={`${row.health.effective} · ${row.health.reason}`}><RagDot rag={row.health.effective} /></span>
          <span className="min-w-0">
            <Link to={`/projects/${p.id}`} className="block truncate font-medium text-foreground hover:underline" title={p.name}>{p.name}</Link>
            <span className="block truncate text-meta text-foreground-secondary">{!segs.some((s) => s.forecast) && <span className="mr-1.5 rounded-sm bg-surface-active px-1 text-foreground">No schedule</span>}{row.teamName}{prog ? ` · ${prog.name}` : p.customer ? ` · ${p.customer}` : ''}</span>
          </span>
        </span>
      ),
      marks: (sc: Scale) => !segs.length || !segs.some((s) => s.forecast) ? (
        <>
          {p.nextMilestoneDate && (
            <span role="img" aria-label={`${p.nextMilestone ?? 'Milestone'} committed ${fmtShort(p.nextMilestoneDate)}`} title={`${p.nextMilestone ?? 'Milestone'} committed ${fmtShort(p.nextMilestoneDate)}`}
              className="absolute top-3 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-2 border-foreground bg-surface" style={{ left: sc.x(p.nextMilestoneDate) + sc.pxPerDay }} />
          )}
        </>
      ) : (
        <>
          {segs.map((s) => {
            if (!s.forecast) return null;
            const st = stageStatus(p, s.stage);
            const b = sc.bar(s.forecast.from, s.forecast.to);
            const tip = `${p.name} · ${s.label}: ${s.mergedInto ? `merged into ${STAGE_LABEL[s.mergedInto]}` : STAGE_STATE_LABEL[st]} · forecast ${range(s.forecast)}${s.baseline ? ` · baseline ${range(s.baseline)}` : ''}${s.committed ? ` · committed ${fmtShort(s.committed)}` : ''}${s.actual ? ` · actual ${fmtShort(s.actual)}` : ''}`;
            return (
              <span key={s.stage}>
                {s.baseline && <span aria-hidden className="absolute top-1.5 h-6 rounded-sm border border-dashed border-border-strong" style={{ left: sc.x(s.baseline.from), width: Math.max(2, sc.bar(s.baseline.from, s.baseline.to).w) }} />}
                <span role="img" aria-label={tip} title={tip} className={cx('absolute top-2.5 flex h-4 items-center overflow-hidden rounded-sm px-1 text-meta font-medium', FILL[st])} style={{ left: b.x, width: b.w }}>
                  {b.w > 28 && s.label}
                </span>
                {s.committed && <span aria-hidden className="absolute top-1 h-7 w-0.5 bg-foreground" style={{ left: sc.x(s.committed) + sc.pxPerDay - 1 }} />}
              </span>
            );
          })}
        </>
      ),
    };
  });

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Timeline controls">
        <ZoomControl value={zoom} onChange={setZoom} />
        <button type="button" className={button('secondary')} onClick={() => setSignal((n) => n + 1)}>Today</button>
        <ul className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-meta text-foreground-secondary" aria-label="Legend">
          <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-3 w-5 rounded-sm bg-info" />Current stage</li>
          <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-3 w-5 rounded-sm bg-success-indicator" />Completed</li>
          <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-3 w-5 rounded-sm border border-dashed border-border-strong" />Baseline</li>
          <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-3 w-0.5 bg-foreground" />Committed</li>
          <li className="inline-flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rotate-45 border-2 border-foreground bg-surface" />Committed milestone (no stage plan)</li>
          <li>Scale: calendar days</li>
        </ul>
      </div>
      <TimelineGrid label="Project timeline" start={r.start} end={r.end} zoom={zoom} today={today} rows={tl} todaySignal={signal} nameWidth={300}
        nameHeader={<span><span className="tabular-nums">{tl.length}</span> projects</span>} empty={emptyText} />
    </div>
  );
}
