// #/labs: lab capacity (Phase 04, 4J). A documented POC demo, not a LIMS: demo availability comes from a fixed rule
// (src/domain/labs.ts), never from the seed's September booked %, which is shown as history only.
import { AlertTriangle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { labBanner } from '../banners';
import { Link } from 'react-router-dom';
import {
  ActionBanner, Badge, button, cx, Dialog, EmptyState, Field, Input, LAB_BOOKING_STATUS, PageHeader, Panel, Segmented, Select, SimulatedTag, table, Textarea,
} from '../../design';
import { canSeeProject, check, type Permission, type Target } from '../../domain/access';
import { bookingOn, demoWindow, nextFreeSlot, requestConflicts, slotDays, slotText } from '../../domain/labs';
import type { LabBooking } from '../../domain/types';
import { findWorkItem } from '../../domain/workitems';
import { addWorkingDays, fmtDay, fmtShort, nextWorkingDay } from '../../lib/dates';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { openWorkItem } from '../../store/ui';

const COORD: [Permission, Target] = ['assignWorkItem', { teamId: 'lab' }];
const useDenied = (action: Permission, target?: Target) => useStore((s) => { const v = check(s, s.currentPersonId, action, target); return v.ok ? '' : v.reason; });
const ORDER: LabBooking['state'][] = ['REQUESTED', 'BOOKED', 'COMPLETED', 'CANCELLED'];

type Form = { kind: 'request' } | { kind: 'move' | 'cancel'; b: LabBooking };

export function LabsPage() {
  const raiseDenied = useDenied('raiseRequest');
  const coordDenied = useDenied(...COORD);
  const conflicts = useStore((s) => s.labBookings.filter((b) => b.state === 'REQUESTED' && requestConflicts(s.labBookings, b).length).length);
  const [form, setForm] = useState<Form | null>(null);
  // Phase 05.1: the lab coordinator's one banner: requested slots that overlap a booking.
  const banner = coordDenied ? null : labBanner(conflicts);
  return (
    <>
      <PageHeader title="Labs" subtitle={<SimulatedTag label="Demo availability" />}
        actions={<button type="button" className={button('primary')} disabled={!!raiseDenied} title={raiseDenied || undefined} onClick={() => setForm({ kind: 'request' })}>Request slot</button>} />
      {banner && <ActionBanner className="mb-4" tone={banner.tone} icon={AlertTriangle} title={banner.title}
        action={{ label: banner.action, onClick: () => document.getElementById('lab-bookings')?.scrollIntoView({ block: 'start' }) }} />}
      <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <BookingGrid />
          <div id="lab-bookings" className="scroll-mt-20"><Bookings onForm={setForm} /></div>
        </div>
        <LabHistory />
      </div>
      {form?.kind === 'request' && <RequestDialog onClose={() => setForm(null)} />}
      {form && form.kind !== 'request' && <ChangeDialog kind={form.kind} b={form.b} onClose={() => setForm(null)} />}
    </>
  );
}

// ---- Grid: next two weeks, one row per lab ---------------------------------------------------------------------
function BookingGrid() {
  const labs = useStore((s) => s.labs);
  const bookings = useStore((s) => s.labBookings);
  const projects = useStore((s) => s.projects);
  const today = useStore((s) => s.demoToday);
  const days = useMemo(() => demoWindow(today), [today]);
  const pname = (id?: string) => projects.find((p) => p.id === id)?.name ?? '';
  return (
    <Panel title="Next two weeks" aria-label="Lab booking grid" actions={<span className="text-meta text-foreground-secondary">Working days, one test per lab</span>}>
      <div className={table.wrap}>
        <table className={cx(table.table, 'table-fixed')} aria-label="Lab booking grid">
          <thead>
            <tr>
              <th className={cx(table.th, 'w-28')}>Lab</th>
              {days.map((d) => <th key={d} title={fmtDay(d)} className={cx(table.th, 'w-20 whitespace-nowrap px-2 tabular-nums', d === today && 'text-foreground')}>{fmtDay(d).replace(/ \S+$/, '')}</th>)}
            </tr>
          </thead>
          <tbody className="[&>tr:last-child>td]:border-b-0">
            {labs.map((l) => (
              <tr key={l.id} className={table.tr}>
                <td className={cx(table.td, 'whitespace-nowrap font-medium')}>{l.name}</td>
                {days.map((d) => {
                  const b = bookingOn(bookings, l.id, d);
                  const asked = bookings.filter((x) => x.labId === l.id && x.state === 'REQUESTED' && x.requestedStart <= d && d <= x.requestedEnd);
                  const conflict = !!b && asked.length > 0;
                  return (
                    <td key={d} className={cx(table.td, 'px-2 align-top', conflict && 'bg-danger-soft')}>
                      {b && <div className="truncate text-meta text-foreground" title={`${b.test} · ${pname(b.projectId)}`}>{b.test}</div>}
                      {conflict ? <Badge tone="danger" title={asked.map((x) => x.test).join(', ')}>Conflict</Badge>
                        : asked.length ? <Badge tone="warning" title={asked.map((x) => x.test).join(', ')}>Requested</Badge>
                        : !b && <span className="text-meta text-foreground-tertiary">Free</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ---- Bookings list ----------------------------------------------------------------------------------------------
function Bookings({ onForm }: { onForm: (f: Form) => void }) {
  const s = useStore();
  const coordDenied = useDenied(...COORD);
  const [view, setView] = useState<'open' | 'all'>('open');
  const lab = (id: string) => s.labs.find((l) => l.id === id)?.name ?? id;
  const person = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
  const open = (b: LabBooking) => b.state === 'REQUESTED' || b.state === 'BOOKED';
  const shown = s.labBookings.filter((b) => view === 'all' || open(b))
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.slotStart ?? a.requestedStart).localeCompare(b.slotStart ?? b.requestedStart));
  const count = s.labBookings.filter(open).length;
  const done = (ok: boolean, text: string) => { if (ok) toast(text); };
  return (
    <Panel title="Bookings" count={view === 'open' ? count : s.labBookings.length} aria-label="Lab bookings"
      actions={<Segmented label="Bookings view" value={view} onChange={setView} options={[{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }]} />}>
      {shown.length === 0 ? <EmptyState>No open lab bookings.</EmptyState> : (
        <div className={table.wrap}>
          <table className={table.table} aria-label="Lab bookings">
            <thead>
              <tr>
                <th className={table.th}>Test</th>
                <th className={table.th}>Lab</th>
                <th className={table.th}>Requested</th>
                <th className={table.th}>Slot</th>
                <th className={table.th}>State</th>
                <th className={cx(table.th, 'text-right')}>Next step</th>
              </tr>
            </thead>
            <tbody className="[&>tr:last-child>td]:border-b-0">
              {shown.map((b) => {
                const p = s.projects.find((x) => x.id === b.projectId);
                const w = b.workItemId ? findWorkItem(s, b.workItemId) : undefined;
                const clash = requestConflicts(s.labBookings, b)[0];
                const next = clash ? nextFreeSlot(s.labBookings, b.labId, b.requestedStart, slotDays(b.requestedStart, b.requestedEnd), s.demoToday, b.id) : null;
                const canCancel = open(b) && (b.ownerId === s.currentPersonId || !coordDenied);
                return (
                  <tr key={b.id} className={table.tr}>
                    <td className={cx(table.td, 'min-w-[220px]')}>
                      <div className="font-medium">{b.test}</div>
                      <div className="flex flex-wrap gap-x-2 text-meta text-foreground-secondary">
                        {p && <Link to={`/projects/${p.id}`} className="hover:underline">{p.name}</Link>}
                        {w && <button type="button" onClick={() => openWorkItem(w.storeId)} className="max-w-[220px] truncate text-left hover:underline" title={w.title}>{w.title}</button>}
                        {b.requestId && <Link to={`/requests?id=${b.requestId}`} className="font-mono hover:underline">{b.requestId}</Link>}
                        <span>{person(b.ownerId)}</span>
                      </div>
                      {clash && <div className="text-meta text-danger">Overlaps {clash.test} ({slotText(clash.slotStart, clash.slotEnd)})</div>}
                    </td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>{lab(b.labId)}</td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{slotText(b.requestedStart, b.requestedEnd)}</td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{slotText(b.slotStart, b.slotEnd)}</td>
                    <td className={table.td}><Badge tone={LAB_BOOKING_STATUS[b.state].tone}>{LAB_BOOKING_STATUS[b.state].label}</Badge></td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>
                      <div className="flex items-center justify-end gap-2">
                        {b.state === 'REQUESTED' && (next
                          ? <button type="button" className={button('secondary')} disabled={!!coordDenied} title={coordDenied || 'The requested slot is taken'}
                              onClick={() => done(useStore.getState().bookLabSlot(b.id, next.start, next.end, 'Requested slot taken'), `Booked ${slotText(next.start, next.end)}: ${b.test}`)}>Book {slotText(next.start, next.end)}</button>
                          : <button type="button" className={button('secondary')} disabled={!!coordDenied} title={coordDenied || undefined}
                              onClick={() => done(useStore.getState().bookLabSlot(b.id), `Booked ${slotText(b.requestedStart, b.requestedEnd)}: ${b.test}`)}>Book</button>)}
                        {b.state === 'BOOKED' && (
                          <>
                            <button type="button" className={button('secondary')} disabled={!!coordDenied} title={coordDenied || undefined} onClick={() => onForm({ kind: 'move', b })}>Move</button>
                            <button type="button" className={button('secondary')} disabled={!!coordDenied} title={coordDenied || undefined}
                              onClick={() => done(useStore.getState().completeLabBooking(b.id), `Completed: ${b.test}`)}>Complete</button>
                          </>
                        )}
                        {open(b) && <button type="button" className={button('ghost')} disabled={!canCancel} title={canCancel ? undefined : 'Only the lab coordinator or the requester can cancel'} onClick={() => onForm({ kind: 'cancel', b })}>Cancel</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ---- History: the client's seed facts (13 Oct deck), not availability ------------------------------------------
function LabHistory() {
  const labs = useStore((s) => s.labs);
  return (
    <Panel title="Lab history" aria-label="Lab history" actions={<span className="text-meta text-foreground-secondary">13 Oct deck</span>}>
      <div className={table.wrap}>
        <table className={table.table} aria-label="Lab history">
          <thead>
            <tr>
              <th className={table.th}>Lab</th>
              <th className={cx(table.th, 'text-right')}>Sep booked</th>
              <th className={cx(table.th, 'text-right')}>Sep loss</th>
              <th className={cx(table.th, 'text-right')}>Oct tests</th>
            </tr>
          </thead>
          <tbody className="[&>tr:last-child>td]:border-b-0">
            {labs.map((l) => (
              <tr key={l.id} className={table.tr}>
                <td className={table.td}><div className="whitespace-nowrap font-medium">{l.name}</div>{l.note && <div className="text-meta text-foreground-secondary">{l.note}</div>}</td>
                <td className={cx(table.td, 'text-right tabular-nums')}>{l.sepBookedPct}%</td>
                <td className={cx(table.td, 'whitespace-nowrap text-right tabular-nums')}>{l.sepLossHours} h</td>
                <td className={cx(table.td, 'text-right tabular-nums')}>{l.octPlannedTests}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

// ---- Dialogs ----------------------------------------------------------------------------------------------------
const DateField = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <Field label={label} hint={value ? fmtDay(value) : undefined}>
    <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} required />
  </Field>
);

function RequestDialog({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const projects = s.projects.filter((p) => p.status !== 'DRAFT' && canSeeProject(s, s.currentPersonId, p));
  const [labId, setLabId] = useState(s.labs[0]?.id ?? '');
  const [test, setTest] = useState('');
  const [projectId, setProjectId] = useState('');
  const [itemId, setItemId] = useState('');
  const first = nextWorkingDay(addWorkingDays(s.demoToday, 1));
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(addWorkingDays(first, 1));
  const activities = (projects.find((p) => p.id === projectId)?.plan ?? []).filter((a) => a.status !== 'DONE');
  const ok = start && end && end >= start;
  const free = ok ? nextFreeSlot(s.labBookings, labId, start, slotDays(start, end), s.demoToday) : null;
  const taken = !!free && free.start !== start;
  const submit = () => {
    const id = s.requestLabSlot({ labId, test, start, end, projectId: projectId || undefined, workItemId: itemId || undefined });
    if (id) { toast(`Lab slot requested: ${test.trim()}`); onClose(); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Request lab slot" footer={
      <>
        <button type="button" className={button()} onClick={onClose}>Cancel</button>
        <button type="submit" form="lab-request" className={button('primary')} disabled={!test.trim() || !ok}>Request slot</button>
      </>
    }>
      <form id="lab-request" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Test" className="sm:col-span-2"><Input value={test} onChange={(e) => setTest(e.target.value)} required placeholder="e.g. DV psychrometric performance" /></Field>
        <Field label="Lab">
          <Select value={labId} onChange={(e) => setLabId(e.target.value)}>{s.labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
        </Field>
        <Field label="Project">
          <Select value={projectId} onChange={(e) => { setProjectId(e.target.value); setItemId(''); }}>
            <option value="">No project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Linked activity" className="sm:col-span-2">
          <Select value={itemId} onChange={(e) => setItemId(e.target.value)} disabled={!activities.length}>
            <option value="">None</option>
            {activities.map((a) => <option key={a.activityId} value={`${projectId}:${a.activityId}`}>{a.sNo} {a.name} · due {fmtShort(a.forecastEnd)}</option>)}
          </Select>
        </Field>
        <DateField label="Start" value={start} onChange={setStart} />
        <DateField label="End" value={end} onChange={setEnd} />
        {taken && free && (
          <p className="flex flex-wrap items-center gap-2 text-table text-foreground-secondary sm:col-span-2">
            Booked then. Next free: <span className="font-medium tabular-nums text-foreground">{slotText(free.start, free.end)}</span>
            <button type="button" className={button('ghost')} onClick={() => { setStart(free.start); setEnd(free.end); }}>Use</button>
          </p>
        )}
      </form>
    </Dialog>
  );
}

function ChangeDialog({ kind, b, onClose }: { kind: 'move' | 'cancel'; b: LabBooking; onClose: () => void }) {
  const s = useStore();
  const [start, setStart] = useState(b.slotStart ?? b.requestedStart);
  const [end, setEnd] = useState(b.slotEnd ?? b.requestedEnd);
  const [note, setNote] = useState('');
  const free = start && end && end >= start ? nextFreeSlot(s.labBookings, b.labId, start, slotDays(start, end), s.demoToday, b.id) : null;
  const move = kind === 'move';
  const submit = () => {
    const ok = move ? s.moveLabBooking(b.id, start, end, note) : s.cancelLabBooking(b.id, note);
    if (ok) { toast(move ? `Moved to ${slotText(start, end)}: ${b.test}` : `Cancelled: ${b.test}`); onClose(); }
  };
  return (
    <Dialog open size="sm" onOpenChange={(o) => !o && onClose()} title={move ? `Move ${b.test}` : `Cancel ${b.test}`} footer={
      <>
        <button type="button" className={button()} onClick={onClose}>Back</button>
        <button type="submit" form="lab-change" className={button(move ? 'primary' : 'danger')} disabled={!note.trim()}>{move ? `Move to ${slotText(start, end)}` : 'Cancel booking'}</button>
      </>
    }>
      <form id="lab-change" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {move && (
          <>
            <DateField label="Start" value={start} onChange={setStart} />
            <DateField label="End" value={end} onChange={setEnd} />
            {free && free.start !== start && (
              <p className="flex flex-wrap items-center gap-2 text-table text-foreground-secondary sm:col-span-2">
                Booked then. Next free: <span className="font-medium tabular-nums text-foreground">{slotText(free.start, free.end)}</span>
                <button type="button" className={button('ghost')} onClick={() => { setStart(free.start); setEnd(free.end); }}>Use</button>
              </p>
            )}
          </>
        )}
        <Field label={move ? 'Reason' : 'Reason for cancelling'} className="sm:col-span-2" hint={move && b.workItemId ? 'A later end moves the linked work item (lab slot, booked to Lab).' : undefined}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} required />
        </Field>
      </form>
    </Dialog>
  );
}
