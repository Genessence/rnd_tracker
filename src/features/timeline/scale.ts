// Timeline scale (Phase 04, 4G): calendar-day date → x mapping, ticks and bar geometry. Pure; no store, no "today".
// Calendar days (not working days): weekends take space, so a bar's length reads as elapsed time. Screens say so.
import { addDays, daysBetween } from '../../lib/dates';

export type Zoom = 'week' | 'month' | 'fit';
/** Pixels per calendar day for the fixed zooms. */
export const PX_PER_DAY: Record<Exclude<Zoom, 'fit'>, number> = { week: 16, month: 4 };
/** Fit never squeezes below this, so long plans still scroll instead of collapsing to nothing. */
export const MIN_FIT_PX = 0.5;

export interface Tick { date: string; x: number; label: string }
export interface Scale {
  start: string;
  end: string;
  pxPerDay: number;
  /** Total canvas width in px (end day inclusive). */
  width: number;
  /** Left edge of the day `date`. */
  x: (date: string) => number;
  /** Bar from the start of `from` to the end of `to` (both inclusive). Width at least 2px. */
  bar: (from: string, to: string) => { x: number; w: number };
  ticks: Tick[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `start`..`end` inclusive. `fitWidth` is the canvas width available for 'fit'. Week ticks on Mondays, month ticks on the 1st. */
export function makeScale(start: string, end: string, zoom: Zoom, fitWidth = 800): Scale {
  const days = Math.max(1, daysBetween(start, end) + 1);
  const pxPerDay = zoom === 'fit' ? Math.max(MIN_FIT_PX, fitWidth / days) : PX_PER_DAY[zoom];
  const x = (d: string) => daysBetween(start, d) * pxPerDay;
  const bar = (from: string, to: string) => {
    const a = x(from), b = x(to) + pxPerDay;
    return { x: a, w: Math.max(2, b - a) };
  };
  const weekly = zoom === 'week' || (zoom === 'fit' && pxPerDay >= 8);
  const ticks: Tick[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i);
    const [y, m, dd] = d.split('-').map(Number);
    const monday = new Date(Date.UTC(y, m - 1, dd)).getUTCDay() === 1;
    if (weekly ? monday : dd === 1) ticks.push({ date: d, x: i * pxPerDay, label: weekly ? `${dd} ${MONTHS[m - 1]}` : `${MONTHS[m - 1]}${m === 1 ? ` ${y}` : ''}` });
  }
  return { start, end, pxPerDay, width: days * pxPerDay, x, bar, ticks };
}

/** Earliest and latest of the given dates, padded by `pad` days each side (null when there are none). */
export function dateRange(dates: (string | undefined | null)[], pad = 7): { start: string; end: string } | null {
  const ds = dates.filter((d): d is string => !!d).sort();
  return ds.length ? { start: addDays(ds[0], -pad), end: addDays(ds.at(-1)!, pad) } : null;
}
