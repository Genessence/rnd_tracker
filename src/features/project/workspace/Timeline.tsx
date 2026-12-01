// Project Gantt (Phase 04, 4G). Rows stage → group → activity. Bars use STORED dates only (activityBars / stageSegments);
// projectSchedule supplies the real dependency edges and, where a stage's graph is complete, its critical / driving path.
// No drag to reschedule: a bar opens the work-item drawer, where Move forecast lives with its reason and permissions.
import * as Popover from '@radix-ui/react-popover';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { forwardRef, Fragment, useMemo, useState, type ReactNode } from 'react';
import { button, cx, EmptyState, SimulatedTag } from '../../../design';
import { DEMO_GRAPH_NOTE } from '../../../domain/demoDependencies';
import { stageVarianceDays } from '../../../domain/milestones';
import { BASIS_LABEL, slippageRootCause } from '../../../domain/schedule';
import { STAGE_LABEL, type PlanActivity, type Project, type StageCode } from '../../../domain/types';
import { fmtShort } from '../../../lib/dates';
import { useProjectSchedule } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { openWorkItem } from '../../../store/ui';
import { activityBars, stageSegments, visibleLinks, type Span } from '../../timeline/bars';
import { dateRange, type Scale, type Zoom } from '../../timeline/scale';
import { LayerToggle, ROW_H, TimelineGrid, ZoomControl, type TimelineRow } from '../../timeline/TimelineGrid';
import { activityTree } from './model';

type Layers = { baseline: boolean; committed: boolean; forecast: boolean; deps: boolean; driving: boolean };
const range = (s: Span) => `${fmtShort(s.from)} – ${fmtShort(s.to)}`;

/** Ids on the driving path: critical activities plus the milestone's driving chain, only for stages whose graph is complete. */
export function drivingIds(cp: Record<string, string[] | null>, result: Parameters<typeof slippageRootCause>[0]): Set<string> {
  const out = new Set<string>();
  for (const [stage, ids] of Object.entries(cp)) {
    if (!ids) continue;
    ids.forEach((id) => out.add(id));
    slippageRootCause(result, stage)?.chain.forEach((id) => out.add(id));
  }
  return out;
}

export function ProjectTimeline({ project: p, stageFilter }: { project: Project; stageFilter: StageCode | '' }) {
  const today = useStore((s) => s.demoToday);
  const sch = useProjectSchedule(p.id);
  const [zoom, setZoom] = useState<Zoom>('week');
  const [todaySignal, setTodaySignal] = useState(0);
  const [layers, setLayers] = useState<Layers>({ baseline: true, committed: true, forecast: true, deps: true, driving: true });
  const current = p.stage === 'ON_HOLD' ? p.heldFromStage : p.stage;
  const [open, setOpen] = useState<Set<string>>(() => new Set(current ? [current] : []));
  const [milestone, setMilestone] = useState<StageCode | null>(null);
  const tree = useMemo(() => activityTree(p.plan ?? [], p.stagePlan?.map((e) => e.stage)), [p.plan, p.stagePlan]);
  const segs = useMemo(() => new Map(stageSegments(p).map((s) => [s.stage, s])), [p]);
  const driving = useMemo(() => (sch?.result.ok ? drivingIds(sch.criticalPath, sch.result) : new Set<string>()), [sch]);
  const hasDriving = driving.size > 0;
  const deps = sch?.deps ?? [];
  const demo = deps.some((d) => d.note === 'demo');
  const set = (k: keyof Layers) => (v: boolean) => setLayers((l) => ({ ...l, [k]: v }));
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const r = useMemo(() => dateRange([
    today, ...(p.plan ?? []).flatMap((a) => [a.baselineStart, a.baselineEnd, a.forecastEnd, a.committedEnd, a.actualEnd]),
    ...(p.stagePlan ?? []).flatMap((e) => [e.baselineStart, e.committedEnd, e.forecastEnd, e.actualEnd]),
  ], 10), [p.plan, p.stagePlan, today]);

  // Open at the start of the inspected (or current) stage, so its first rows' bars are in view.
  const focusDate = useMemo(() => tree.find((n) => n.stage === (stageFilter || current))?.groups
    .flatMap((g) => g.acts).map((a) => activityBars(a).forecast.from).sort()[0], [tree, stageFilter, current]);

  if (!p.plan?.length || !r) return <section className="card"><EmptyState>No schedule: this project has no dated plan.</EmptyState></section>;

  const nodes = stageFilter ? tree.filter((n) => n.stage === stageFilter) : tree;
  const shown = new Set<string>();
  const byId = new Map((p.plan ?? []).map((a) => [`${p.id}:${a.activityId}`, a]));
  const rows: TimelineRow[] = [];
  for (const n of nodes) {
    const isOpen = !!stageFilter || open.has(n.stage);
    const sg = segs.get(n.stage);
    const e = p.stagePlan?.find((x) => x.stage === n.stage);
    const basis = sch?.stageBasis[n.stage] ?? 'none';
    rows.push({
      key: `s:${n.stage}`, className: 'bg-background-secondary',
      label: (
        <button type="button" aria-expanded={isOpen} disabled={!!stageFilter} onClick={() => toggle(n.stage)} className="flex min-w-0 items-center gap-1.5 rounded-input text-panel disabled:cursor-default" title={BASIS_LABEL[basis]}>
          {isOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
          <span>{STAGE_LABEL[n.stage]}</span>
          <span className="truncate text-meta font-normal text-foreground-secondary">{n.count} activities{e?.applicability === 'MERGED' && e.mergedInto ? ` · merged into ${STAGE_LABEL[e.mergedInto]}` : ''}{e?.applicability === 'SKIPPED' ? ' · skipped' : ''}</span>
        </button>
      ),
      marks: (sc) => (
        <>
          {layers.baseline && sg?.baseline && <Ghost sc={sc} span={sg.baseline} label={`${STAGE_LABEL[n.stage]} baseline ${range(sg.baseline)}`} />}
          {layers.forecast && sg?.forecast && <span className="absolute top-3 h-3 rounded-sm bg-foreground-secondary" style={pos(sc, sg.forecast)} title={`${STAGE_LABEL[n.stage]} forecast ${range(sg.forecast)}`} />}
          {e && sg && (sg.committed || sg.forecast) && (
            <Popover.Root open={milestone === n.stage} onOpenChange={(o) => setMilestone(o ? n.stage : null)}>
              {layers.committed && sg.committed && (
                <Diamond sc={sc} date={sg.committed} hollow label={`${STAGE_LABEL[n.stage]} committed milestone ${fmtShort(sg.committed)}`} onClick={() => setMilestone(n.stage)} />
              )}
              {layers.forecast && (e.actualEnd ?? e.forecastEnd) && (
                <Popover.Anchor asChild>
                  <Diamond sc={sc} date={e.actualEnd ?? e.forecastEnd} label={`${STAGE_LABEL[n.stage]} ${e.actualEnd ? 'actual' : 'forecast'} milestone ${fmtShort(e.actualEnd ?? e.forecastEnd)}`} onClick={() => setMilestone(n.stage)} />
                </Popover.Anchor>
              )}
              <Popover.Portal>
                <Popover.Content sideOffset={6} className="z-50 w-64 rounded-card border border-border bg-surface p-3 text-table shadow-popover">
                  <div className="mb-2 text-panel">{STAGE_LABEL[n.stage]} milestone</div>
                  <dl className="grid grid-cols-2 gap-y-1 tabular-nums">
                    {([['Baseline', e.baselineEnd], ['Committed', e.committedEnd], ['Forecast', e.forecastEnd], ['Actual', e.actualEnd]] as const).map(([k, v]) => (
                      <Fragment key={k}><dt className="text-foreground-secondary">{k}</dt><dd>{v ? fmtShort(v) : '–'}</dd></Fragment>
                    ))}
                    <dt className="text-foreground-secondary">Variance</dt>
                    <dd>{(() => { const v = e.actualEnd ? null : stageVarianceDays(e); return v === null ? '–' : <span className={v > 0 ? 'text-danger' : ''}>{v > 0 ? `+${v}` : v} days</span>; })()}</dd>
                  </dl>
                  <p className="mt-2 text-meta text-foreground-secondary">{BASIS_LABEL[basis]}</p>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          )}
        </>
      ),
    });
    if (!isOpen) continue;
    for (const g of n.groups) {
      const from = g.acts.map((a) => a.baselineStart).sort()[0];
      const to = g.acts.map((a) => (a.status === 'DONE' && a.actualEnd ? a.actualEnd : a.forecastEnd)).sort().at(-1)!;
      rows.push({
        key: `g:${n.stage}:${g.name}`,
        label: <span className="truncate pl-5 text-meta font-medium text-foreground-secondary" title={g.name}>{g.name}</span>,
        marks: (sc) => layers.forecast && <span className="absolute top-4 h-1 rounded-full bg-border-strong" style={pos(sc, { from, to })} title={`${g.name}: ${range({ from, to })}`} />,
      });
      for (const a of g.acts) {
        const id = `${p.id}:${a.activityId}`;
        shown.add(id);
        rows.push({ key: id, label: <ActivityLabel a={a} id={id} />, marks: (sc) => <ActivityMarks sc={sc} a={a} id={id} layers={layers} driving={layers.driving && driving.has(id)} row={sch?.result.ok ? sch.result.rows[id] : undefined} /> });
      }
    }
  }

  const links = layers.deps ? visibleLinks(deps, (id) => shown.has(id)) : [];
  const overlay = (sc: Scale, y: (k: string) => number | undefined) => (
    <>
      <defs>
        <marker id="tl-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="currentColor" /></marker>
      </defs>
      {links.map((l) => {
        const a = byId.get(l.from)!, b = byId.get(l.to)!;
        const fa = activityBars(a).forecast, fb = activityBars(b).forecast;
        const x1 = sc.bar(fa.from, fa.to).x + sc.bar(fa.from, fa.to).w, y1 = y(l.from)!, x2 = sc.x(fb.from), y2 = y(l.to)!;
        const mid = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 12));
        const d = `M${x1},${y1} H${mid} V${y2} H${x2}`;
        const drive = layers.driving && driving.has(l.from) && driving.has(l.to);
        const label = `Dependency: ${a.sNo} ${a.name} before ${b.sNo} ${b.name}. Open ${a.sNo}`;
        return (
          <g key={`${l.from}>${l.to}`} role="button" tabIndex={0} aria-label={label} className={cx('pointer-events-auto cursor-pointer outline-none focus-visible:text-focus', drive ? 'text-danger' : 'text-foreground-tertiary hover:text-foreground')}
            onClick={() => openWorkItem(l.from)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openWorkItem(l.from); } }}>
            <title>{label}</title>
            <path d={d} fill="none" stroke="transparent" strokeWidth={8} style={{ pointerEvents: 'stroke' }} />
            <path d={d} fill="none" stroke="currentColor" strokeWidth={drive ? 2 : 1} markerEnd="url(#tl-arrow)" />
          </g>
        );
      })}
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" role="toolbar" aria-label="Timeline controls">
        <ZoomControl value={zoom} onChange={setZoom} />
        <button type="button" className={button('secondary')} onClick={() => setTodaySignal((n) => n + 1)}>Today</button>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
        <LayerToggle on={layers.baseline} onChange={set('baseline')}>Baseline</LayerToggle>
        <LayerToggle on={layers.committed} onChange={set('committed')}>Committed</LayerToggle>
        <LayerToggle on={layers.forecast} onChange={set('forecast')}>Forecast</LayerToggle>
        <LayerToggle on={layers.deps} onChange={set('deps')} disabled={!deps.length} title={deps.length ? undefined : 'This project has no dependency graph'}>Dependencies</LayerToggle>
        <LayerToggle on={layers.driving && hasDriving} onChange={set('driving')} disabled={!hasDriving} title={hasDriving ? 'Critical activities and the chain driving the milestone, where the stage graph is complete' : 'No stage has a complete dependency graph'}>Driving path</LayerToggle>
        {!stageFilter && <button type="button" className={button('ghost')} onClick={() => setOpen(open.size >= tree.length ? new Set() : new Set(tree.map((n) => n.stage)))}>{open.size >= tree.length ? 'Collapse all' : 'Expand all'}</button>}
      </div>
      <Legend />
      {demo && <SimulatedTag className="self-start" label="Demo dependency graph" title={DEMO_GRAPH_NOTE} />}
      <TimelineGrid label={`${p.name} timeline`} start={r.start} end={r.end} zoom={zoom} today={today} rows={rows} overlay={overlay} todaySignal={todaySignal} focusDate={focusDate}
        nameWidth={340} nameHeader="Stage · group · activity" />
    </div>
  );
}

const pos = (sc: Scale, s: Span) => { const b = sc.bar(s.from, s.to); return { left: b.x, width: b.w }; };

function Ghost({ sc, span, label }: { sc: Scale; span: Span; label: string }) {
  return <span className="absolute top-2 h-5 rounded-sm border border-dashed border-border-strong" style={pos(sc, span)} title={label} />;
}

const Diamond = forwardRef<HTMLButtonElement, { sc: Scale; date: string; hollow?: boolean; label: string; onClick: () => void }>(function Diamond({ sc, date, hollow, label, onClick, ...rest }, ref) {
  return (
    <button ref={ref} type="button" aria-label={label} title={label} onClick={onClick} {...rest}
      className={cx('absolute z-[15] h-3 w-3 -translate-x-1/2 rotate-45 border-2 border-foreground', hollow ? 'bg-surface' : 'bg-foreground')}
      style={{ left: sc.x(date) + sc.pxPerDay, top: ROW_H / 2 - 6 }} />
  );
});

function ActivityLabel({ a, id }: { a: PlanActivity; id: string }) {
  return (
    <button type="button" onClick={() => openWorkItem(id)} className="flex min-w-0 items-baseline gap-1.5 pl-8 text-left hover:underline" title={`${a.sNo} ${a.name}`}>
      <span className="font-mono text-meta text-foreground-secondary">{a.sNo}</span>
      <span className={cx('truncate', a.status === 'DONE' && 'text-foreground-secondary')}>{a.name}</span>
    </button>
  );
}

function ActivityMarks({ sc, a, id, layers, driving, row }: { sc: Scale; a: PlanActivity; id: string; layers: Layers; driving: boolean; row?: { totalFloat: number | null; critical: boolean } }) {
  const b = activityBars(a);
  const late = a.status !== 'DONE' && a.forecastEnd > a.committedEnd;
  const tip = [
    `${a.sNo} ${a.name}`,
    `Baseline ${range(b.baseline)}`, `Committed ${fmtShort(b.committed)}`,
    a.status === 'DONE' ? `Actual ${a.actualEnd ? fmtShort(a.actualEnd) : '–'}` : `Forecast ${range(b.forecast)}`,
    row && row.totalFloat !== null ? `Float ${row.totalFloat} working days` : '',
    driving ? 'On the driving path' : '',
  ].filter(Boolean).join(' · ');
  const tone = a.status === 'DONE' ? 'bg-success-indicator' : late ? 'bg-danger-indicator' : a.status === 'BLOCKED' ? 'bg-warning-indicator' : a.status === 'IN_PROGRESS' ? 'bg-info-indicator' : 'border border-foreground-secondary bg-surface-active';
  const fb = sc.bar(b.forecast.from, b.forecast.to);
  let node: ReactNode = null;
  if (layers.forecast) node = (
    <button type="button" aria-label={tip} title={tip} onClick={() => openWorkItem(id)}
      className={cx('absolute top-2.5 z-[15] h-4 rounded-sm transition-opacity hover:opacity-80', tone, driving && 'outline outline-2 outline-offset-1 outline-danger')}
      style={{ left: fb.x, width: fb.w }} />
  );
  return (
    <>
      {layers.baseline && <Ghost sc={sc} span={b.baseline} label={`Baseline ${range(b.baseline)}`} />}
      {node}
      {layers.committed && <span aria-hidden title={`Committed ${fmtShort(b.committed)}`} className="absolute top-1.5 h-6 w-0.5 bg-foreground" style={{ left: sc.x(b.committed) + sc.pxPerDay - 1 }} />}
      {b.actual && <span aria-hidden title={`Actual ${fmtShort(b.actual)}`} className="absolute top-3.5 h-2 w-2 -translate-x-1/2 rounded-full border border-surface bg-success" style={{ left: sc.x(b.actual) + sc.pxPerDay }} />}
    </>
  );
}

function Legend() {
  const item = 'inline-flex items-center gap-1.5';
  return (
    <ul className="flex gap-x-4 gap-y-1 overflow-x-auto whitespace-nowrap text-meta text-foreground-secondary sm:flex-wrap sm:whitespace-normal" aria-label="Legend">
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm border border-dashed border-border-strong" />Baseline</li>
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm bg-info-indicator" />Forecast (in progress)</li>
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm border border-foreground-secondary bg-surface-active" />Not started</li>
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm bg-warning-indicator" />Blocked</li>
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm bg-danger-indicator" />Forecast after committed</li>
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm bg-success-indicator" />Done</li>
      <li className={item}><span aria-hidden className="h-3 w-0.5 bg-foreground" />Committed</li>
      <li className={item}><span aria-hidden className="h-2 w-2 rounded-full bg-success" />Actual</li>
      <li className={item}><span aria-hidden className="h-2.5 w-2.5 rotate-45 border-2 border-foreground bg-foreground" />Stage milestone</li>
      <li className={item}><span aria-hidden className="h-3 w-5 rounded-sm outline outline-2 outline-danger" />Driving path</li>
      <li>Scale: calendar days</li>
    </ul>
  );
}
