// Shared timeline foundation (Phase 04, 4G): sticky name column, calendar-day scale, week / month ticks, today marker,
// rows of absolutely positioned marks and an optional SVG overlay (dependency links). Scrolls inside its own box only.
// No library; screens pass rows and draw their own marks with the Scale.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cx, Segmented } from '../../design';
import { makeScale, type Scale, type Zoom } from './scale';

export const ROW_H = 36;
const HEAD_H = 32;

export interface TimelineRow {
  key: string;
  /** Sticky left cell (name, team, toggles). */
  label: ReactNode;
  /** Marks for this row, positioned with the scale (absolute, inside a ROW_H-tall box). */
  marks: (sc: Scale) => ReactNode;
  className?: string;
}

export interface TimelineGridProps {
  start: string;
  end: string;
  zoom: Zoom;
  today: string;
  rows: TimelineRow[];
  /** SVG content drawn over the rows; `y(key)` is the vertical centre of a row (undefined when not shown). */
  overlay?: (sc: Scale, y: (key: string) => number | undefined) => ReactNode;
  label: string;
  nameHeader?: ReactNode;
  nameWidth?: number;
  /** Increment to scroll today into view. */
  todaySignal?: number;
  /** Date to show at the left edge on open and on zoom change (default: today centred). */
  focusDate?: string;
  empty?: ReactNode;
}

export function TimelineGrid({ start, end, zoom, today, rows, overlay, label, nameHeader, nameWidth: maxName = 280, todaySignal = 0, focusDate, empty }: TimelineGridProps) {
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(1000);
  const [scrollX, setScrollX] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof ResizeObserver === 'undefined') return; // jsdom
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Narrow screens: the name column gives way (never more than 45% of the box) so the bars stay visible.
  const nameWidth = Math.round(Math.min(maxName, Math.max(140, boxW * 0.45)));
  const avail = Math.max(200, boxW - nameWidth - 2);
  const sc = useMemo(() => makeScale(start, end, zoom, avail), [start, end, zoom, avail]);
  const index = useMemo(() => new Map(rows.map((r, i) => [r.key, i])), [rows]);
  const y = (key: string) => { const i = index.get(key); return i === undefined ? undefined : i * ROW_H + ROW_H / 2; };
  const inRange = today >= start && today <= end;

  // Focus date (or today) into view on mount and on zoom change; today when asked.
  const focus = focusDate && focusDate >= start && focusDate <= end ? focusDate : undefined;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (focus && !todaySignal) el.scrollLeft = Math.max(0, sc.x(focus) - 24);
    else if (inRange) el.scrollLeft = Math.max(0, sc.x(today) - (el.clientWidth - nameWidth) / 2);
  }, [todaySignal, zoom, sc, today, inRange, nameWidth, focus]);

  return (
    <div ref={box} role="region" aria-label={label} tabIndex={0} onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)} className="relative max-h-[70vh] overflow-auto rounded-card border border-border bg-surface">
      <div className="relative" style={{ width: nameWidth + sc.width }}>
        <div className="sticky top-0 z-30 flex border-b border-border bg-surface" style={{ height: HEAD_H }}>
          <div className="sticky left-0 z-40 flex shrink-0 items-center border-r border-border bg-surface px-3 text-meta text-foreground-secondary" style={{ width: nameWidth }}>{nameHeader}</div>
          <div className="relative shrink-0" style={{ width: sc.width }} aria-hidden>
            {sc.ticks.map((t) => <span key={t.date} className="absolute top-0 flex h-full items-center whitespace-nowrap border-l border-border pl-1 text-meta tabular-nums text-foreground-secondary" style={{ left: t.x }}>{t.x < scrollX || (inRange && Math.abs(t.x - sc.x(today)) < 56) ? '' : t.label}</span>)}
            {inRange && <span className="absolute top-0 z-10 flex h-full items-center bg-surface px-1 text-meta font-medium text-foreground" style={{ left: sc.x(today) + 2 }}>Today</span>}
          </div>
        </div>
        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: nameWidth, width: sc.width }}>
            {sc.ticks.map((t) => <span key={t.date} className="absolute inset-y-0 border-l border-border" style={{ left: t.x }} />)}
            {inRange && <span className="absolute inset-y-0 z-20 w-0.5 bg-foreground" style={{ left: sc.x(today) }} title="Today" />}
          </div>
          {rows.length === 0 && empty && <div className="sticky left-0 px-4 py-8 text-body text-foreground-secondary" style={{ width: 'min(100%, 600px)' }}>{empty}</div>}
          {rows.map((r) => (
            <div key={r.key} className={cx('flex border-b border-border', r.className)} style={{ height: ROW_H }}>
              <div className="sticky left-0 z-20 flex min-w-0 shrink-0 items-center gap-1.5 border-r border-border bg-surface px-3 text-table" style={{ width: nameWidth }}>{r.label}</div>
              <div className="relative shrink-0" style={{ width: sc.width }}>{r.marks(sc)}</div>
            </div>
          ))}
          {overlay && (
            <svg className="pointer-events-none absolute top-0 z-10" style={{ left: nameWidth }} width={sc.width} height={rows.length * ROW_H} aria-hidden={false}>
              <Fragment>{overlay(sc, y)}</Fragment>
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

/** Week / Month / Fit. */
export function ZoomControl({ value, onChange }: { value: Zoom; onChange: (z: Zoom) => void }) {
  return <Segmented<Zoom> label="Timeline scale" value={value} onChange={onChange} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'fit', label: 'Fit' }]} />;
}

/** On / off toggle for a timeline layer (aria-pressed). */
export function LayerToggle({ on, onChange, children, disabled, title }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean; title?: string }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} title={title} onClick={() => onChange(!on)}
      className={cx('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-input border px-2.5 text-table transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        on ? 'border-border-strong bg-surface-active font-medium text-foreground' : 'border-border bg-surface text-foreground-secondary hover:text-foreground')}>
      {children}
    </button>
  );
}
