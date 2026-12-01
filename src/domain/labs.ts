// Phase 04 (4J): lab capacity. A documented POC demo, not a LIMS. Pure.
//
// Demo availability rule (simulated, labelled in the UI): every lab is bookable on every working day (Mon–Fri) from
// the demo date on, one test at a time (labs are exclusive). A booked slot occupies its working days; nothing else
// limits availability. The seed's Sep booked % / loss hours / Oct planned tests are historical facts, never availability.
import { addDays, addWorkingDays, fmtShort, isWorkingDay, nextWorkingDay, workingDaysBetween } from '../lib/dates';
import type { DomainState, LabBooking } from './types';

export const slotText = (start?: string, end?: string) => (start && end ? (start === end ? fmtShort(start) : `${fmtShort(start)}–${fmtShort(end)}`) : '–');
/** Working days in an inclusive range (1 for a single day). */
export const slotDays = (start: string, end: string) => Math.max(1, workingDaysBetween(start, end) + 1);
const overlaps = (a0: string, a1: string, b0: string, b1: string) => a0 <= b1 && b0 <= a1;

/** BOOKED bookings on `labId` that overlap the range (the lab is exclusive). */
export function labConflicts(bookings: LabBooking[], labId: string, start: string, end: string, ignoreId?: string): LabBooking[] {
  return bookings.filter((b) => b.id !== ignoreId && b.labId === labId && b.state === 'BOOKED' && b.slotStart && b.slotEnd && overlaps(start, end, b.slotStart, b.slotEnd));
}

/** First free slot of the same length (working days) on `labId`, starting no earlier than `from` and today. */
export function nextFreeSlot(bookings: LabBooking[], labId: string, from: string, days: number, today: string, ignoreId?: string): { start: string; end: string } {
  let start = nextWorkingDay(from > today ? from : today);
  // ponytail: linear scan; fine for a handful of demo bookings per lab.
  for (let i = 0; i < 200; i++) {
    const end = addWorkingDays(start, days - 1);
    const hit = labConflicts(bookings, labId, start, end, ignoreId);
    if (!hit.length) return { start, end };
    start = nextWorkingDay(addDays(hit.reduce((m, b) => (b.slotEnd! > m ? b.slotEnd! : m), ''), 1));
  }
  return { start, end: addWorkingDays(start, days - 1) };
}

/** Problem with a proposed slot, or '' when it can be booked. */
export function slotProblem(start: string, end: string, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return 'Pick the start and end dates';
  if (end < start) return 'The end is before the start';
  if (start < today) return 'The slot starts before today';
  if (!isWorkingDay(start) || !isWorkingDay(end)) return 'Slots start and end on working days';
  return '';
}

/** A requested booking that overlaps a booked one on the same lab: shown as a conflict until it is placed. */
export const requestConflicts = (bookings: LabBooking[], b: LabBooking) =>
  b.state === 'REQUESTED' ? labConflicts(bookings, b.labId, b.requestedStart, b.requestedEnd, b.id) : [];

/** Working days of the demo window (two weeks from the demo date) for the booking grid. */
export const demoWindow = (today: string, days = 10) => {
  const out: string[] = [];
  for (let d = nextWorkingDay(today); out.length < days; d = addWorkingDays(d, 1)) out.push(d);
  return out;
};

/** Booking that occupies `labId` on `day` (booked or completed), else undefined. */
export const bookingOn = (bookings: LabBooking[], labId: string, day: string) =>
  bookings.find((b) => b.labId === labId && (b.state === 'BOOKED' || b.state === 'COMPLETED') && b.slotStart! <= day && day <= b.slotEnd!);

/** Deterministic demo bookings linked to real seed work (prj-rac-01 DV psychrometric tests etc.). Not in the client seed. */
export function seedLabBookings(s: Pick<DomainState, 'projects' | 'requests' | 'teams'>): LabBooking[] {
  const lab = s.teams.find((t) => t.id === 'lab')?.leaderId ?? '';
  const owner = (pid: string, fallback?: string) => fallback ?? s.projects.find((p) => p.id === pid)?.ownerId ?? lab;
  const has = (pid: string) => s.projects.some((p) => p.id === pid);
  const mk = (id: string, labId: string, projectId: string, test: string, start: string, end: string, state: LabBooking['state'], extra: Partial<LabBooking> = {}): LabBooking => {
    const by = extra.ownerId ?? owner(projectId);
    const history: LabBooking['history'] = [{ at: addDays(start, -7), byId: by, action: 'REQUESTED', to: `${start}..${end}` }];
    if (state !== 'REQUESTED') history.push({ at: addDays(start, -5), byId: lab, action: 'BOOKED', to: `${start}..${end}` });
    if (state === 'COMPLETED') history.push({ at: end, byId: lab, action: 'COMPLETED' });
    return { id, labId, projectId, test, requestedStart: start, requestedEnd: end, ...(state === 'REQUESTED' ? {} : { slotStart: start, slotEnd: end }), ownerId: by, state, history, ...extra };
  };
  const req = s.requests.find((r) => r.id === 'req-009');
  return [
    mk('lb-001', 'psy-45', 'prj-rac-01', 'DV psychrometric performance (5 models)', '2026-09-16', '2026-09-21', 'COMPLETED', { workItemId: 'prj-rac-01:A3_6_4', ownerId: 'p-pawan-kumar' }),
    mk('lb-002', 'psy-3', 'prj-rac-01', 'DV manual lab tests', '2026-09-25', '2026-09-30', 'COMPLETED', { workItemId: 'prj-rac-01:A3_6_8', ownerId: 'p-sanjeev-kumar' }),
    ...(req ? [mk('lb-003', 'psy-45', 'prj-cac-07', 'Stress test (4Tr 3S INV)', '2026-10-14', '2026-10-16', 'BOOKED', { requestId: req.id, ownerId: req.raisedById })] : []),
    mk('lb-004', 'psy-7', 'prj-rac-01', 'Reliability lab alignment run', '2026-10-20', '2026-10-22', 'BOOKED', { workItemId: 'prj-rac-01:A3_7_7', ownerId: 'p-suraj-mehta' }),
    mk('lb-005', 'psy-45', 'prj-rac-04', 'DV PSY test (SAC 12K 5S H&C)', '2026-10-15', '2026-10-19', 'REQUESTED', { ownerId: 'p-suraj-mehta' }),
    mk('lb-006', 'psy-3', 'prj-rac-08', 'PSY + noise confirmation', '2026-10-14', '2026-10-15', 'REQUESTED', { ownerId: 'p-sanjeev-kumar' }),
  ].filter((b) => has(b.projectId!));
}
