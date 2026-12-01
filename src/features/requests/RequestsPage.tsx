// #/requests: Incoming queue (departments / support teams) and Outgoing (model teams), with a detail drawer.
// Lifecycle and phases come from src/domain/requests.ts; every step is a store action that validates, refuses with a
// toast, and sends its own notifications/emails. This screen only renders and calls them.
import { PackageCheck, ArrowRight, Check, CornerUpLeft, MessageSquare, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Avatar, Badge, button, cx, DatePair, Drawer, EmptyState, Field, Input, PageHeader, Panel, Segmented, Select, StatusBadge, table, SimulatedTag } from '../../design';
import { isOfflineTeam, leaderOf, recordsOnBehalf } from '../../domain/rules';
import { isRequestOpen, isRequestOverdue, PHASE_LABEL, requestPhase, type RequestPhase } from '../../domain/requests';
import type { HistoryEvent, Request } from '../../domain/types';
import { addWorkingDays, daysBetween, fmtDay, fmtShort } from '../../lib/dates';
import { shortTeam } from '../../store/selectors';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { RaiseRequestButton } from '../project/LeadActions';
import { openWorkItem } from '../../store/ui';

type Tab = 'incoming' | 'outgoing' | 'all';
const TAB_LABEL: Record<Tab, string> = { incoming: 'Incoming', outgoing: 'Outgoing', all: 'All departments' };
// Phase filter: every open request, one phase, or overdue (open, undelivered, past the committed date).
type PhaseFilter = 'OPEN' | 'OVERDUE' | RequestPhase;
const PHASE_ORDER: RequestPhase[] = ['AWAITING_ACK', 'AWAITING_COMMITMENT', 'AWAITING_ACCEPTANCE', 'ACCEPTED', 'AWAITING_RECEIPT', 'CLOSED', 'CANCELLED'];
// Toggle chips (reason codes, quick dates): secondary button, pressed = selected.
const chip = button('secondary', 'aria-pressed:border-foreground aria-pressed:bg-surface-active');

export function RequestsPage() {
  const [params, setParams] = useSearchParams();
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const meId = useStore((s) => s.currentPersonId);
  const today = useStore((s) => s.demoToday);
  const me = people.find((p) => p.id === meId);
  const myTeam = me?.teamId ?? '';
  const isHead = me?.role === 'HEAD';
  const isModel = teams.find((t) => t.id === myTeam)?.kind === 'model';

  const toFilter = params.get('to');
  const openId = params.get('id');
  // The chosen tab sticks per persona; switching persona falls back to that persona's natural queue.
  const [picked, setPicked] = useState<{ by: string; tab: Tab } | null>(null);
  // ?queue=incoming|outgoing|all deep-links a queue (sidebar "Incoming requests"); a pick on the page wins after that.
  const queueParam = params.get('queue') as Tab | null;
  useEffect(() => setPicked(null), [queueParam]); // following a queue link again resets a manual pick
  const tab: Tab = picked?.by === meId ? picked.tab
    : queueParam === 'incoming' || queueParam === 'outgoing' || queueParam === 'all' ? queueParam
    : isHead || toFilter ? 'all' : isModel ? 'outgoing' : 'incoming';
  const setTab = (t: Tab) => setPicked({ by: meId, tab: t });
  const [phase, setPhase] = useState<PhaseFilter>('OPEN');

  const inQueue = (r: Request, t: Tab) => (t === 'incoming' ? r.toId === myTeam : t === 'outgoing' ? r.fromTeamId === myTeam : true);
  const counts = useMemo(() => ({
    incoming: requests.filter((r) => inQueue(r, 'incoming') && isRequestOpen(r)).length,
    outgoing: requests.filter((r) => inQueue(r, 'outgoing') && isRequestOpen(r)).length,
    all: requests.filter(isRequestOpen).length,
  }), [requests, myTeam]); // eslint-disable-line react-hooks/exhaustive-deps

  const queue = useMemo(() => requests.filter((r) => inQueue(r, tab) && (!toFilter || r.toId === toFilter)), [requests, tab, myTeam, toFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const matches = (r: Request, f: PhaseFilter) => (f === 'OPEN' ? isRequestOpen(r) : f === 'OVERDUE' ? isRequestOverdue(r, today) : requestPhase(r) === f);
  const phaseCount = (f: PhaseFilter) => queue.filter((r) => matches(r, f)).length;
  const rows = useMemo(() => queue
    .filter((r) => matches(r, phase))
    .sort((a, b) => PHASE_ORDER.indexOf(requestPhase(a)) - PHASE_ORDER.indexOf(requestPhase(b)) || a.raisedAt.localeCompare(b.raisedAt)),
  [queue, phase, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const team = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const open = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('id', id); else next.delete('id');
    setParams(next);
  };
  const selected = requests.find((r) => r.id === openId);

  return (
    <>
      <PageHeader
        title="Requests"
        subtitle={<><span className="font-medium text-foreground">{me?.name}</span>{teams.some((t) => t.id === myTeam) && <> · {team(myTeam)}</>}</>}
        actions={<RaiseRequestButton />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented
          label="Queue"
          value={tab}
          onChange={setTab}
          options={(['incoming', 'outgoing', 'all'] as Tab[]).map((t) => ({
            value: t,
            label: <span className="inline-flex items-center gap-1.5">{TAB_LABEL[t]}<span className="tabular-nums text-foreground-tertiary">{counts[t]}</span></span>,
          }))}
        />
        <Select fieldSize="sm" aria-label="Phase" className="w-auto" value={phase} onChange={(e) => setPhase(e.target.value as PhaseFilter)}>
          <option value="OPEN">All open ({phaseCount('OPEN')})</option>
          {PHASE_ORDER.slice(0, 4).map((p) => <option key={p} value={p}>{PHASE_LABEL[p]} ({phaseCount(p)})</option>)}
          <option value="OVERDUE">Overdue ({phaseCount('OVERDUE')})</option>
          {PHASE_ORDER.slice(4).map((p) => <option key={p} value={p}>{PHASE_LABEL[p]} ({phaseCount(p)})</option>)}
        </Select>
        {toFilter && (
          <button className={button()} onClick={() => { const n = new URLSearchParams(params); n.delete('to'); setParams(n); }}>
            To: {team(toFilter)} <X size={12} aria-hidden />
          </button>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={table.th}>ID</th>
                <th className={table.th}>Request</th>
                <th className={table.th}>From → To</th>
                <th className={cx(table.th, 'text-right')}>Age</th>
                <th className={cx(table.th, 'text-right')}>TAT</th>
                <th className={table.th}>Needed by</th>
                <th className={table.th}>Committed</th>
                <th className={table.th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={8}><EmptyState>{phase === 'OPEN' ? 'No open requests.' : 'No requests in this phase.'}</EmptyState></td></tr>
              )}
              {rows.map((r) => {
                const age = daysBetween(r.raisedAt, today);
                return (
                  <tr key={r.id} onClick={() => open(r.id)} className={cx(table.tr, 'cursor-pointer', r.id === openId && 'bg-surface-active')}>
                    <td className={cx(table.td, 'whitespace-nowrap font-mono text-foreground-secondary')}>{r.id}</td>
                    <td className={cx(table.td, 'min-w-[240px]')}>
                      <button type="button" onClick={(e) => { e.stopPropagation(); open(r.id); }} aria-current={r.id === openId || undefined}
                        className="text-left font-medium text-foreground hover:underline">
                        {r.title}
                      </button>
                      <div className="text-meta text-foreground-secondary">Blocks: {r.blocks}</div>
                    </td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>{team(r.fromTeamId)} <span className="text-foreground-tertiary">→</span> <span className="font-medium">{team(r.toId)}</span></td>
                    <td className={cx(table.td, 'text-right tabular-nums', isRequestOpen(r) && age > 14 && 'text-danger')}>{age}d</td>
                    <td className={cx(table.td, 'text-right tabular-nums')}>{r.plannedTatDays ? `${r.plannedTatDays}d` : '–'}</td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{r.requestedDate ? fmtShort(r.requestedDate) : '–'}</td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{r.committedDate ? fmtShort(r.committedDate) : <span className="text-foreground-tertiary">–</span>}</td>
                    <td className={table.td}><PhaseBadges r={r} today={today} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Non-modal, so the page behind stays usable with the drawer open. */}
      <Drawer modal={false} open={!!selected} onOpenChange={(o) => !o && open(null)} title={selected?.title ?? ''}>
        {selected && <RequestDetail r={selected} />}
      </Drawer>
    </>
  );
}

function PhaseBadges({ r, today }: { r: Request; today: string }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <StatusBadge kind="phase" status={requestPhase(r)} />
      {isRequestOverdue(r, today) && <Badge tone="danger">Overdue</Badge>}
    </span>
  );
}

// ---- detail drawer -------------------------------------------------------------------------------------------

const STEPS = ['Raised', 'Acknowledged', 'Date proposed', 'Accepted', 'Delivered', 'Received'];
// The step each phase is waiting for (all done when closed).
const CURRENT_STEP: Record<RequestPhase, number> = { AWAITING_ACK: 1, AWAITING_COMMITMENT: 2, AWAITING_ACCEPTANCE: 3, ACCEPTED: 4, AWAITING_RECEIPT: 5, CLOSED: 6, CANCELLED: -1 };

const HISTORY_LABEL: Record<HistoryEvent['type'], string> = {
  RAISED: 'Raised', ACKNOWLEDGED: 'Acknowledged', COMMITTED: 'Date proposed', ACCEPTED: 'Accepted', COUNTERED: 'Counter-proposed',
  COMMENTED: 'Commented', DONE: 'Delivered', REJECTED: 'Rejected', RECEIVED: 'Receipt confirmed', DELIVERY_REJECTED: 'Not received', CANCELLED: 'Cancelled',
};

function RequestDetail({ r }: { r: Request }) {
  const s = useStore();
  const { teams, people, currentPersonId: meId, demoToday: today, reasonCodes } = s;
  const me = people.find((p) => p.id === meId);
  const team = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const isRequester = r.raisedById === meId || me?.teamId === r.fromTeamId || me?.role === 'HEAD';
  // Departments outside R&D do not log in: the requesting R&D team enters their steps for them.
  const behalf = recordsOnBehalf(s, r, meId);
  // If the department itself proposed the date (its own persona, no on-behalf marker), the requesting side answers it
  // as requester (Accept / Counter) instead of acting for the department.
  const lastCommit = [...r.history].reverse().find((h) => h.type === 'COMMITTED');
  const deptProposed = r.status === 'COMMITTED' && !!lastCommit && !lastCommit.onBehalfOf;
  const isReceiver = me?.teamId === r.toId || leaderOf(s, r.toId) === meId || (behalf && !deptProposed);
  const project = s.projects.find((p) => p.id === r.projectId);
  const task = s.tasks.find((t) => t.id === r.taskId);
  const activity = project?.plan?.find((a) => a.requestId === r.id || a.activityId === r.activityId);
  const phase = requestPhase(r);
  const current = CURRENT_STEP[phase];
  const reason = (code: string) => reasonCodes.find((c) => c.code === code)?.label ?? code;
  const historyText = (h: HistoryEvent) => {
    const parts: string[] = [];
    if (h.from && h.to) parts.push(`${fmtShort(h.from)} → ${fmtShort(h.to)}`);
    else if (h.to) parts.push(fmtShort(h.to));
    if (h.reasonCode) parts.push(reason(h.reasonCode));
    if (h.attributedTo) parts.push(`booked to ${team(h.attributedTo)}`);
    if (h.detail) parts.push(/^\d{4}-\d\d-\d\d$/.test(h.detail) ? fmtShort(h.detail) : h.detail);
    return parts.join(' · ');
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-table text-foreground-secondary">
          <span className="font-mono">{r.id}</span>
          <PhaseBadges r={r} today={today} />
          {r.demo && <SimulatedTag label="Demo scenario" title="Prepared demo record (Phase 05 demo data), not imported history" />}
        </div>
        <p className="mt-1 text-table text-foreground-secondary">
          {team(r.fromTeamId)} <ArrowRight size={12} className="inline" aria-label="to" /> <span className="font-medium text-foreground">{team(r.toId)}</span>
          {' '}· raised by {name(r.raisedById)} on <span className="tabular-nums">{fmtShort(r.raisedAt)}</span>
        </p>
      </div>

      {phase !== 'CANCELLED' && (
        // Compact single-line stepper (fits the 560px drawer and phones): last step done, next step, and a segment per step.
        <div>
          <div className="flex items-baseline justify-between gap-3 text-meta">
            <span className="font-medium text-foreground">{current >= STEPS.length ? 'Received' : STEPS[current - 1] ?? STEPS[0]}</span>
            <span className="text-foreground-secondary">{current >= STEPS.length ? 'Complete' : <>Next: {STEPS[current]} <span className="tabular-nums">· {current + 1}/{STEPS.length}</span></>}</span>
          </div>
          <ol className="mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${STEPS.length}, minmax(0, 1fr))` }} aria-label="Progress">
            {STEPS.map((label, i) => (
              <li key={label} title={label} aria-current={i === current ? 'step' : undefined}
                className={cx('h-1.5 rounded-full', i < current ? 'bg-success-indicator' : i === current ? 'bg-info-indicator' : 'bg-border')}>
                <span className="sr-only">{label}: {i < current ? 'done' : i === current ? 'next' : 'to do'}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-4 rounded-card border border-border bg-background-secondary p-4 sm:grid-cols-4">
        <Fact label="Blocks">{r.blocks}</Fact>
        <Fact label="Planned TAT"><span className="tabular-nums">{r.plannedTatDays ? `${r.plannedTatDays} days` : '–'}</span></Fact>
        <Fact label="Needed by"><span className="tabular-nums">{r.requestedDate ? fmtDay(r.requestedDate) : '–'}</span></Fact>
        <Fact label={phase === 'AWAITING_ACCEPTANCE' || phase === 'AWAITING_COMMITMENT' ? 'Proposed' : 'Committed'}>
          <span className={cx('tabular-nums', r.committedDate && 'font-medium')}>{r.committedDate ? fmtDay(r.committedDate) : 'not yet'}</span>
        </Fact>
        {r.description && <div className="col-span-2 sm:col-span-4"><Fact label="Details">{r.description}</Fact></div>}
        {project?.nextMilestone && (
          <div className="col-span-2 sm:col-span-4">
            <Fact label="Impacted milestone">{project.nextMilestone}{project.nextMilestoneDate && <span className="tabular-nums text-foreground-secondary"> · {fmtDay(project.nextMilestoneDate)}</span>}</Fact>
          </div>
        )}
      </dl>

      {(task || activity) && (
        <section>
          <H>What this unblocks</H>
          <div className="card divide-y divide-border">
            {task && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{task.title}</div>
                  <div className="text-meta text-foreground-secondary">Task · {task.ownerIds.map(name).join(', ')}{phase === 'AWAITING_RECEIPT' && ' · awaiting receipt'}</div>
                </div>
                <span className="flex items-center gap-2">
                  <DatePair committed={task.committedDate} forecast={task.forecastDate} />
                  <button type="button" className={button('ghost')} onClick={() => openWorkItem(task.id)}>Open</button>
                </span>
              </div>
            )}
            {activity && project && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
                <div className="min-w-0">
                  <Link to={`/projects/${project.id}`} className="truncate font-medium hover:underline">
                    <span className="font-mono text-foreground-secondary">{activity.sNo}</span> {activity.name}
                  </Link>
                  <div className="text-meta text-foreground-secondary">Plan activity · {project.name}{phase === 'AWAITING_RECEIPT' && ' · awaiting receipt'}</div>
                </div>
                <span className="flex items-center gap-2">
                  <DatePair committed={activity.committedEnd} forecast={activity.forecastEnd} />
                  <button type="button" className={button('ghost')} onClick={() => openWorkItem(`${project.id}:${activity.activityId}`)}>Open</button>
                </span>
              </div>
            )}
          </div>
        </section>
      )}

      <Actions key={r.id} r={r} isReceiver={isReceiver} isRequester={isRequester} behalf={behalf} today={today} reasonCodes={reasonCodes} />

      <section>
        <H>Comments</H>
        <Comments r={r} />
      </section>

      <section>
        <H>History</H>
        <ol className="relative space-y-3 border-l border-border pl-4">
          {[...r.history].reverse().map((h, i) => {
            const text = historyText(h);
            return (
              <li key={i} className="relative">
                <span aria-hidden className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-surface bg-foreground-secondary" />
                <div className="text-table">
                  <span className="font-medium">{h.type === 'COMMITTED' && h.reasonCode ? 'Commitment revised' : HISTORY_LABEL[h.type]}</span>
                  {h.onBehalfOf ? <> · entered by {name(h.byId)} for {team(h.onBehalfOf)}</> : <> by {name(h.byId)}</>}
                  {text && <span className="tabular-nums text-foreground-secondary"> · {text}</span>}
                </div>
                <div className="text-meta tabular-nums text-foreground-secondary">{fmtDay(h.at)}</div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

const H = ({ children }: { children: ReactNode }) => <h3 className="mb-3 text-panel text-foreground">{children}</h3>;
const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-meta text-foreground-secondary">{label}</dt>
    <dd className="mt-1 text-table">{children}</dd>
  </div>
);

function Actions({ r, isReceiver, isRequester, behalf, today, reasonCodes }: {
  r: Request; isReceiver: boolean; isRequester: boolean; behalf: boolean; today: string; reasonCodes: { code: string; label: string; system?: boolean }[];
}) {
  const st = useStore();
  const phase = requestPhase(r);
  const [date, setDate] = useState(r.requestedDate ?? addWorkingDays(today, r.plannedTatDays ?? 3));
  const [reason, setReason] = useState('');
  const [blame, setBlame] = useState('');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'none' | 'propose' | 'revise' | 'counter' | 'reject' | 'cancel'>('none');
  const team = (id: string) => shortTeam(st.teams.find((t) => t.id === id)?.name ?? id);
  const blameTeams = st.teams.filter((t) => t.kind !== 'model' || t.id === r.fromTeamId);
  const reset = () => { setMode('none'); setReason(''); setBlame(''); setNote(''); };
  // Store actions return false (and toast why) when refused; only then is nothing confirmed here.
  const run = (ok: boolean, msg: string) => { if (ok) { toast(msg); reset(); } };

  const card = (title: string, body: ReactNode) => <Panel title={title} bodyClassName="p-4">{body}</Panel>;
  const row = 'flex flex-wrap items-center justify-between gap-3';
  const formRow = 'flex flex-wrap items-end gap-2';
  const primary = button('primary');
  const btn = button();
  const cancelBtn = isRequester && isRequestOpen(r) && phase !== 'AWAITING_RECEIPT'
    ? <button className={button('ghost')} onClick={() => setMode('cancel')}>Cancel request</button> : null;

  if (mode === 'cancel') {
    return card('Cancel request', <div className={formRow}>
      <Field label="Why" className="min-w-[200px] flex-1">
        <Input fieldSize="sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. resolved inside the team" autoFocus />
      </Field>
      <button className={btn} onClick={reset}>Back</button>
      <button className={button('danger')} disabled={!note.trim()} onClick={() => run(st.cancelRequest(r.id, note.trim()), `Cancelled: ${r.title}`)}>Cancel request</button>
    </div>);
  }

  const proposeForm = (title: string) => card(title, <div className={formRow}>
    <Field label={behalf ? `${team(r.toId)} commits to` : 'Proposed date'}>
      <Input type="date" fieldSize="sm" className="tabular-nums" value={date} onChange={(e) => setDate(e.target.value)} />
    </Field>
    <QuickDates base={today} value={date} onPick={setDate} extra={r.requestedDate ? [['Needed by', r.requestedDate]] : []} />
    <div className="ml-auto flex gap-2">
      {mode === 'propose' && <button className={btn} onClick={reset}>Back</button>}
      <button className={primary} disabled={!date} onClick={() => run(st.commitRequest(r.id, date), `${behalf ? 'Recorded' : 'Proposed'} ${fmtShort(date)}: ${r.title}`)}>
        {behalf ? 'Record' : 'Propose'} {date ? fmtShort(date) : ''}
      </button>
    </div>
  </div>);

  // Receiving team (or R&D for an offline department)
  if (isReceiver && phase !== 'AWAITING_RECEIPT' && phase !== 'CLOSED' && phase !== 'CANCELLED') {
    const deliver = <button className={primary} onClick={() => run(st.deliverRequest(r.id), `Delivered: ${r.title}`)}><PackageCheck size={14} aria-hidden /> Mark delivered</button>;
    if (phase === 'AWAITING_ACK') {
      return card(behalf ? `${team(r.toId)} reply` : 'Your move · acknowledge', <div className={row}>
        <p className="text-table text-foreground-secondary">Raised <span className="tabular-nums">{fmtShort(r.raisedAt)}</span></p>
        <div className="flex flex-wrap gap-2">
          {cancelBtn}
          <button className={primary} onClick={() => run(st.acknowledgeRequest(r.id), `Acknowledged: ${r.title}`)}>
            <Check size={14} aria-hidden /> {behalf ? `${team(r.toId)} acknowledged` : 'Acknowledge'}
          </button>
        </div>
      </div>);
    }
    if (phase === 'AWAITING_COMMITMENT' || mode === 'propose') {
      return proposeForm(behalf ? `${team(r.toId)} committed date` : r.committedDate ? 'Your move · propose a new date' : 'Your move · propose a date');
    }
    if (phase === 'AWAITING_ACCEPTANCE') {
      return card('Proposed date', <div className={row}>
        <p className="text-table text-foreground-secondary">
          Proposed <span className="font-medium tabular-nums text-foreground">{fmtDay(r.committedDate!)}</span> · awaiting acceptance
        </p>
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => { setMode('propose'); setDate(r.committedDate!); }}>Propose another date</button>
          {deliver}
        </div>
      </div>);
    }
    // ACCEPTED: a change is a revision of the promise (reason + booking, logged as a slip).
    return mode !== 'revise'
      ? card('Commitment', <div className={row}>
        <p className="text-table text-foreground-secondary">
          Accepted for <span className={cx('font-medium tabular-nums', isRequestOverdue(r, today) ? 'text-danger' : 'text-foreground')}>{fmtDay(r.committedDate!)}</span>
          {behalf && ' · entered by R&D'}
        </p>
        <div className="flex flex-wrap gap-2">
          {cancelBtn}
          <button className={btn} onClick={() => { setMode('revise'); setDate(addWorkingDays(r.committedDate!, 3)); }}>Revise commitment…</button>
          {deliver}
        </div>
      </div>)
      : card('Revise commitment · a reason is required', <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New date">
            <Input type="date" fieldSize="sm" className="tabular-nums" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <span id={`reason-${r.id}`} className="text-meta font-medium text-foreground-secondary">Reason</span>
            <div role="group" aria-labelledby={`reason-${r.id}`} className="flex flex-wrap gap-2">
              {reasonCodes.filter((c) => !c.system).map((c) => (
                <button key={c.code} type="button" aria-pressed={reason === c.code} onClick={() => setReason(c.code)} className={chip}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <Field label="Days lost are booked to">
            <Select fieldSize="sm" value={blame} onChange={(e) => setBlame(e.target.value)}>
              <option value="">Choose a department…</option>
              {blameTeams.map((t) => <option key={t.id} value={t.id}>{shortTeam(t.name)}</option>)}
            </Select>
          </Field>
          <Field label="Note (optional)">
            <Input fieldSize="sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. final build not yet released" />
          </Field>
        </div>
        <div className={row}>
          <span className="text-table tabular-nums text-foreground-secondary">
            {fmtShort(r.committedDate!)} → <span className="text-danger">{date ? fmtShort(date) : '?'}</span>
            {date && <span className="text-danger"> ({daysBetween(r.committedDate!, date) > 0 ? '+' : ''}{daysBetween(r.committedDate!, date)}d)</span>}
          </span>
          <div className="flex gap-2">
            <button className={btn} onClick={reset}>Back</button>
            <button
              className={primary}
              disabled={!date || !reason || !blame || date === r.committedDate}
              onClick={() => run(st.commitRequest(r.id, date, reason, note || undefined, blame), `Moved to ${fmtShort(date)}: ${r.title}`)}
            >Move to {date ? fmtShort(date) : '…'}</button>
          </div>
        </div>
      </div>);
  }

  if (r.status === 'DONE') {
    const late = r.committedDate && r.deliveredAt && r.deliveredAt > r.committedDate ? daysBetween(r.committedDate, r.deliveredAt) : 0;
    const summary = <>Delivered <span className="font-medium tabular-nums text-foreground">{r.deliveredAt ? fmtDay(r.deliveredAt) : ''}</span>{late ? <span className="text-danger"> · {late}d after the commitment</span> : r.committedDate ? <span className="text-success"> · on time</span> : null}</>;
    if (isRequester && phase === 'AWAITING_RECEIPT') {
      return mode !== 'reject'
        ? card('Your move · confirm you received it', <div className={row}>
          <p className="text-table text-foreground-secondary">{summary}.</p>
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => setMode('reject')}><CornerUpLeft size={14} aria-hidden /> Not received</button>
            <button className={primary} onClick={() => run(st.confirmDelivery(r.id, true), `Received: ${r.title}`)}><Check size={14} aria-hidden /> Confirm received</button>
          </div>
        </div>)
        : card('Not received', <div className={formRow}>
          <Field label="What is missing" className="min-w-[200px] flex-1">
            <Input fieldSize="sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. report received but software build missing" />
          </Field>
          <button className={btn} onClick={reset}>Back</button>
          <button className={primary} disabled={!note.trim()} onClick={() => run(st.confirmDelivery(r.id, false, note.trim()), `Sent back: ${r.title}`)}>Send back</button>
        </div>);
    }
    return card(phase === 'CLOSED' ? 'Closed' : 'Delivered', <p className="text-table text-foreground-secondary">{summary}{r.receivedAt ? <>, receipt confirmed <span className="tabular-nums">{fmtShort(r.receivedAt)}</span>.</> : ', waiting for the requester to confirm receipt.'}</p>);
  }

  if (phase === 'CANCELLED') {
    const h = [...r.history].reverse().find((x) => x.type === 'CANCELLED');
    return card('Cancelled', <p className="text-table text-foreground-secondary">{h ? <>Cancelled <span className="tabular-nums">{fmtShort(h.at)}</span>{h.detail && <>: {h.detail}</>}</> : 'Cancelled.'}</p>);
  }

  if (!isRequester) {
    return card('Status', <p className="text-table text-foreground-secondary">
      {isOfflineTeam(st, r.toId)
        ? <>Entered by the requesting R&amp;D team</>
        : <>With <span className="font-medium text-foreground">{team(r.toId)}</span></>}
    </p>);
  }

  // Requester (R&D owner)
  if (phase === 'AWAITING_ACCEPTANCE') {
    return mode !== 'counter'
      ? card('Your move · accept the date', <div className={row}>
        <p className="text-table text-foreground-secondary">{team(r.toId)} proposed <span className="font-medium tabular-nums text-foreground">{fmtDay(r.committedDate!)}</span></p>
        <div className="flex flex-wrap gap-2">
          {cancelBtn}
          <button className={btn} onClick={() => { setMode('counter'); setDate(r.requestedDate ?? today); }}><CornerUpLeft size={14} aria-hidden /> Counter</button>
          <button className={primary} onClick={() => run(st.acceptRequest(r.id), `Accepted ${fmtShort(r.committedDate!)}: ${r.title}`)}><Check size={14} aria-hidden /> Accept</button>
        </div>
      </div>)
      : card('Counter-propose', <div className={formRow}>
        <Field label="Needed by">
          <Input type="date" fieldSize="sm" className="tabular-nums" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Why" className="min-w-[200px] flex-1">
          <Input fieldSize="sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. customer sample ships Friday" />
        </Field>
        <button className={btn} onClick={reset}>Back</button>
        <button className={primary} disabled={!date || !note.trim()} onClick={() => run(st.counterRequest(r.id, date, note.trim()), `Counter sent: ${fmtShort(date)}`)}>Send</button>
      </div>);
  }
  const waiting = phase === 'AWAITING_ACK' ? 'acknowledge' : phase === 'AWAITING_COMMITMENT' ? 'propose a date' : null;
  return card('Status', <div className={row}>
    <p className="text-table text-foreground-secondary">
      {waiting ? <>Waiting for <span className="font-medium text-foreground">{team(r.toId)}</span> to {waiting}.</>
        : <>Agreed for <span className="font-medium tabular-nums text-foreground">{r.committedDate ? fmtDay(r.committedDate) : '–'}</span>.</>}
    </p>
    {cancelBtn}
  </div>);
}

/** One-tap dates next to the date input: +3 working days, +1 week, +2 weeks, or a known date. */
function QuickDates({ base, value, onPick, extra = [] }: { base: string; value: string; onPick: (d: string) => void; extra?: [string, string][] }) {
  const opts: [string, string][] = [...extra, ['+3d', addWorkingDays(base, 3)], ['+1w', addWorkingDays(base, 5)], ['+2w', addWorkingDays(base, 10)]];
  return (
    <div className="flex flex-wrap gap-2">
      {opts.map(([label, d]) => (
        <button key={label} type="button" aria-pressed={value === d} onClick={() => onPick(d)} title={fmtDay(d)} className={chip}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Comments({ r }: { r: Request }) {
  const comment = useStore((s) => s.commentRequest);
  const people = useStore((s) => s.people);
  const [text, setText] = useState('');
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  return (
    <div className="space-y-3">
      {r.comments.length === 0 && <p className="text-table text-foreground-secondary">No comments yet.</p>}
      {r.comments.map((c) => (
        <div key={c.id} className="flex gap-2">
          <Avatar name={name(c.byId)} />
          <div className="min-w-0 flex-1 rounded-card border border-border bg-background-secondary px-3 py-2">
            <div className="text-meta text-foreground-secondary"><span className="font-medium text-foreground">{name(c.byId)}</span> · <span className="tabular-nums">{fmtShort(c.at)}</span></div>
            <div className="text-table">{c.text}</div>
          </div>
        </div>
      ))}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (comment(r.id, text)) setText(''); }}>
        <Input fieldSize="sm" className="min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment…" aria-label="Comment" />
        <button className={button()} disabled={!text.trim()}><MessageSquare size={14} aria-hidden /> Comment</button>
      </form>
    </div>
  );
}
