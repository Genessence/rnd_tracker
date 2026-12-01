// @vitest-environment jsdom
// Phase 04 (4J): lab capacity demo (domain/labs.ts + store lab bookings). Demo availability, not a LIMS.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { labConflicts, nextFreeSlot, requestConflicts, slotProblem } from '../src/domain/labs';
import { findWorkItem } from '../src/domain/workitems';

const s = () => useStore.getState();
const as = (id: string) => s().setPersona(id);
const LAB = 'p-deepak-kumar', HEAD = 'p-mahender', ENG = 'p-jatin-sharma';
const b = (id: string) => s().labBookings.find((x) => x.id === id)!;
const snap = () => JSON.stringify({ l: s().labBookings, p: s().projects, d: s().dateChanges, a: s().actionLog, n: s().notifications });

beforeEach(() => { s().resetDemo(); as(LAB); });

describe('seed demo bookings', () => {
  it('are linked to real work (prj-rac-01 DV psychrometric tests) and never overlap when booked', () => {
    expect(b('lb-001')).toMatchObject({ projectId: 'prj-rac-01', workItemId: 'prj-rac-01:A3_6_4', state: 'COMPLETED' });
    expect(findWorkItem(s(), b('lb-004').workItemId!)).toBeTruthy();
    for (const x of s().labBookings.filter((y) => y.state === 'BOOKED')) expect(labConflicts(s().labBookings, x.labId, x.slotStart!, x.slotEnd!, x.id)).toEqual([]);
    expect(s().labs.map((l) => l.sepBookedPct)).toEqual([100, 100, 100, 100]); // history untouched
  });

  it('one requested slot overlaps a booked one (visible conflict)', () => {
    expect(requestConflicts(s().labBookings, b('lb-005')).map((x) => x.id)).toEqual(['lb-003']);
  });
});

describe('domain', () => {
  it('next free slot skips bookings and weekends, keeping the length', () => {
    // lb-003 holds Psy Lab 4/5 Wed 14 – Fri 16 Oct; a 3-day test wanted from Thu 15 lands Mon 19 – Wed 21.
    expect(nextFreeSlot(s().labBookings, 'psy-45', '2026-10-15', 3, '2026-10-13')).toEqual({ start: '2026-10-19', end: '2026-10-21' });
    expect(slotProblem('2026-10-12', '2026-10-14', '2026-10-13')).toMatch(/before today/);
    expect(slotProblem('2026-10-17', '2026-10-19', '2026-10-13')).toMatch(/working days/);
  });
});

describe('store actions', () => {
  it('booking an overlapping slot is refused with the next free slot; nothing changes', () => {
    const before = snap();
    expect(s().bookLabSlot('lb-005')).toBe(false);
    expect(snap()).toBe(before);
    expect(s().bookLabSlot('lb-005', '2026-10-19', '2026-10-23', 'Requested slot taken')).toBe(true);
    expect(b('lb-005')).toMatchObject({ state: 'BOOKED', slotStart: '2026-10-19', slotEnd: '2026-10-23' });
    expect(b('lb-005').history.at(-1)).toMatchObject({ action: 'BOOKED', byId: LAB, from: '2026-10-15..2026-10-19', to: '2026-10-19..2026-10-23' });
  });

  it('only the lab coordinator (lead of Lab) or the head books, moves and completes', () => {
    as(ENG);
    const before = snap();
    expect(s().bookLabSlot('lb-006')).toBe(false);
    expect(s().completeLabBooking('lb-004')).toBe(false);
    expect(s().moveLabBooking('lb-004', '2026-10-26', '2026-10-28', 'x')).toBe(false);
    expect(snap()).toBe(before);
    as(HEAD);
    expect(s().bookLabSlot('lb-006')).toBe(true);
  });

  it('moving a slot later moves the linked activity through the date engine (LAB_SLOT, booked to Lab)', () => {
    expect(s().moveLabBooking('lb-004', '2026-10-26', '2026-10-28', '')).toBe(false); // reason required
    expect(s().moveLabBooking('lb-004', '2026-10-26', '2026-10-28', 'Chamber recalibration')).toBe(true);
    const a = s().projects.find((p) => p.id === 'prj-rac-01')!.plan!.find((x) => x.activityId === 'A3_7_7')!;
    expect(a.forecastEnd).toBe('2026-10-28');
    expect(s().dateChanges.at(-1) && s().dateChanges.find((c) => c.entityId === 'prj-rac-01:A3_7_7' && c.to === '2026-10-28')).toMatchObject({ reasonCode: 'LAB_SLOT', attributedTo: 'lab' });
    expect(b('lb-004').history.at(-1)).toMatchObject({ action: 'MOVED', note: 'Chamber recalibration' });
    expect(a.committedEnd).not.toBe('2026-10-28'); // a forecast move, never the commitment or baseline
  });

  it('project team requests a slot; the requester cancels (reason required); another engineer cannot', () => {
    as(ENG);
    expect(s().requestLabSlot({ labId: 'psy-7', test: 'Noise', start: '2026-10-12', end: '2026-10-12' })).toBe('');
    const id = s().requestLabSlot({ labId: 'psy-7', test: 'Noise', start: '2026-10-26', end: '2026-10-27', workItemId: 'prj-rac-01:A3_7_9' });
    expect(b(id)).toMatchObject({ state: 'REQUESTED', ownerId: ENG, projectId: 'prj-rac-01' });
    expect(s().notifications.some((n) => n.toId === LAB && n.relatedId === id)).toBe(true);
    as('p-abhishek-sharma');
    expect(s().cancelLabBooking(id, 'no longer needed')).toBe(false);
    as(ENG);
    expect(s().cancelLabBooking(id, '')).toBe(false);
    expect(s().cancelLabBooking(id, 'Merged with DV run')).toBe(true);
    expect(b(id).state).toBe('CANCELLED');
  });

  it('complete a booked test', () => {
    expect(s().completeLabBooking('lb-003')).toBe(true);
    expect(b('lb-003').state).toBe('COMPLETED');
    expect(s().completeLabBooking('lb-003')).toBe(false);
  });
});
