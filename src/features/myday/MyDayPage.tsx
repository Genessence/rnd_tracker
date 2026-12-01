// #/my-day: one person's work. Views Today / This week / All; groups and their precedence live in ./groups.ts.
// Each row: one-click completion, one contextual action, the rest in an overflow menu; details in the shared drawer.
// `?phone=1` renders it inside a 390 px device frame for presenting on a laptop.
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { AlertTriangle, CalendarClock, Check, Mail, MessageSquarePlus, MoreHorizontal, Smartphone, X } from 'lucide-react';
import { myDayBanner } from '../banners';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { Avatar, PageHeader } from '../../app/Shell';
import {
  ActionBanner, Badge, button, cx, DatePair, Dialog, EmptyState, Field, IconButton, Input, Panel, PriorityBadge, RagDot, Segmented, Select,
  StatusBadge, TASK_STATUS, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, WaitingChip,
} from '../../design';
import { canSeeProject, check, type Permission } from '../../domain/access';
import { stageLabel } from '../../domain/gate';
import { isRequestOpen, requestPhase } from '../../domain/requests';
import { findWorkItem, isItemOverdue, itemsByOwner, transitions, WORK_STATUS_LABEL, type WorkItem } from '../../domain/workitems';
import { ASK_LABEL, STAGE_LABEL, type AskKind, type WaitingOn } from '../../domain/types';
import { addDays, daysBetween, fmtDay, fmtLong, fmtShort } from '../../lib/dates';
import { dateChangeApprover, headId } from '../../domain/rules';
import { isRequestLive, selectExceptions, useHealthMap, useWorkItems } from '../../store/selectors';
import { openWorkItem } from '../../store/ui';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { RaiseRequestForm } from '../project/LeadActions';
import { ExceptionRow } from '../tower/TowerPage';
import { commitmentText, dependencyOf, GROUP_LABEL, GROUP_ORDER, groupMyDay, type MyDayView } from './groups';
import { requestIdOf, unitLabel } from './labels';

/** Multi-line confirmation with a follow-up link (move / waiting on). Simple confirmations use the global toast. */
interface Flash { lines: ReactNode[]; link?: { to: string; label: string } }

export function MyDayPage() {
  const [params, setParams] = useSearchParams();
  const phone = params.get('phone') === '1';
  const today = useStore((s) => s.demoToday);
  const isHead = useStore((s) => s.people.find((p) => p.id === s.currentPersonId)?.role === 'HEAD');
  const [ask, setAsk] = useState(false);

  return (
    <>
      <PageHeader
        title="My Day"
        subtitle={fmtLong(today)}
        actions={
          <>
            {!isHead && (
              <button type="button" onClick={() => setAsk(true)} className={button('secondary')}>
                <MessageSquarePlus size={14} aria-hidden /> Ask R&amp;D head
              </button>
            )}
            {phone && ( // the phone frame is opened from the presenter menu; only its exit lives here
              <button type="button" onClick={() => setParams({}, { replace: true })} className={button('secondary')}>
                <Smartphone size={14} aria-hidden /> Exit phone frame
              </button>
            )}
          </>
        }
      />
      <div className={cx('grid gap-6', phone ? 'xl:grid-cols-[430px_minmax(0,1fr)]' : 'xl:grid-cols-[minmax(0,1fr)_360px]')}>
        {phone ? (
          <div className="min-w-0 overflow-x-auto">
            <div className="mx-auto w-[414px] rounded-[44px] border border-foreground bg-foreground p-3">
              <div className="relative h-[800px] w-[390px] overflow-hidden rounded-[34px] bg-background-secondary">
                <div aria-hidden className="absolute left-1/2 top-2 z-30 h-6 w-28 -translate-x-1/2 rounded-full bg-foreground" />
                <MyWork phone />
              </div>
            </div>
          </div>
        ) : (
          <div className="relative min-w-0"><MyWork phone={false} /></div>
        )}
        <aside className="flex min-w-0 flex-col gap-6">
          <MyRequests />
          <MyProjects />
        </aside>
      </div>
      <Dialog open={ask} onOpenChange={setAsk} title="Ask R&D head" size="sm">
        {ask && <AskForm onDone={() => setAsk(false)} />}
      </Dialog>
    </>
  );
}

// ---- My work ------------------------------------------------------------------------------------------------

type Sheet = { kind: 'move' | 'commit' | 'wait' | 'request'; item: WorkItem };
const VIEWS: { value: MyDayView; label: string }[] = [{ value: 'today', label: 'Today' }, { value: 'week', label: 'This week' }, { value: 'all', label: 'All' }];
const EMPTY: Record<MyDayView, string> = { today: 'No work due today.', week: 'No work due this week.', all: 'No open work.' };

function MyWork({ phone }: { phone: boolean }) {
  const s = useStore();
  const { requests, demoToday: today, currentPersonId } = s;
  const items = useWorkItems();
  const [view, setView] = useState<MyDayView>('all'); // All by default: the groups already put blocked, overdue and today first
  const owned = useMemo(() => itemsByOwner(items, currentPersonId), [items, currentPersonId]);
  const groups = useMemo(() => groupMyDay(owned, today, view), [owned, today, view]);
  const shown = GROUP_ORDER.filter((g) => groups[g].length);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 8000);
    return () => clearTimeout(t);
  }, [flash]);

  const me = s.people.find((p) => p.id === currentPersonId);
  // Team/department leads: requests to their team are their to-do (acknowledge, commit a date, deliver).
  const myTeam = s.teams.find((x) => x.leaderId === currentPersonId);
  const incoming = useMemo(() => (myTeam ? requests.filter((r) => r.toId === myTeam.id && isRequestLive(r)) : [])
    .sort((a, b) => Number(b.status === 'OPEN') - Number(a.status === 'OPEN') || (a.committedDate ?? a.requestedDate ?? '9').localeCompare(b.committedDate ?? b.requestedDate ?? '9')),
  [requests, myTeam]);
  // Decisions the rules engine routed to me (a lead's date approvals, a co-approver's gate step): same rows as the Tower.
  const routed = useMemo(() => selectExceptions(s).filter((e) => e.routedToId === currentPersonId).sort((a, b) => a.ruleId.localeCompare(b.ruleId) || a.since.localeCompare(b.since)),
    [s, currentPersonId]);
  const person = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
  const closeWith = (f: Flash) => { setSheet(null); setFlash(f); };

  return (
    <div className={cx('flex flex-col', phone && 'h-full')}>
      {phone && (
        <div className="flex items-center gap-3 border-b border-border bg-surface px-4 pb-3 pt-10">
          <Avatar name={me?.name ?? '?'} />
          <div>
            <div className="text-panel text-foreground">My Day</div>
            <div className="text-meta text-foreground-secondary">{fmtDay(today)}</div>
          </div>
        </div>
      )}
      <div className={cx('flex flex-col gap-6', phone ? 'flex-1 overflow-y-auto px-3 pb-24 pt-3' : '')}>
        {(() => {
          // Phase 05.1: one banner from the same groups the list shows (all open work, not the current view).
          const all = groupMyDay(owned, today, 'all');
          const b = myDayBanner({ overdue: all.overdue.length, dueToday: all.today.length });
          if (!b) return null;
          const target = all.overdue.length ? 'overdue' : 'today';
          return <ActionBanner tone={b.tone} icon={b.tone === 'danger' ? AlertTriangle : CalendarClock} title={b.title} detail={b.detail}
            action={{ label: b.action, onClick: () => { setView('all'); requestAnimationFrame(() => document.getElementById(`mdg-${target}`)?.scrollIntoView({ block: 'start' })); } }} />;
        })()}
        <div className={cx('flex flex-wrap items-center gap-3', phone && 'flex-col items-stretch')}>
          <Segmented label="View" value={view} options={VIEWS} onChange={setView} className={phone ? 'self-start' : undefined} />
          <QuickAdd />
        </div>
        {routed.length > 0 && (
          <Panel id="mdg-input" title="Needs your input" count={routed.length}>
            <ul>
              {routed.map((e) => (
                <ExceptionRow key={e.id} compact={phone} ex={e} person={person} team={unitLabel(s.teams, e.teamId)} raisedBy={s.decisions.find((d) => d.id === e.entityId)?.raisedById} />
              ))}
            </ul>
          </Panel>
        )}
        {incoming.length > 0 && (
          <Panel id="mdg-req" title={`Requests to ${unitLabel(s.teams, myTeam!.id)}`} count={incoming.length}>
            <ul>
              {incoming.map((r) => {
                const due = r.committedDate ?? r.requestedDate;
                const late = !!due && due < today;
                return (
                  <li key={r.id} className="border-b border-border last:border-0">
                    <Link to={`/requests?id=${r.id}`} className="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-hover">
                      <span className="min-w-0">
                        <span className="block text-table font-medium">{r.title}</span>
                        <span className="block truncate text-meta text-foreground-secondary">from {unitLabel(s.teams, r.fromTeamId)} · <span className="font-mono">{r.id}</span></span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-meta">
                        <StatusBadge kind="phase" status={requestPhase(r)} />
                        {due && (
                          <span className={cx('tabular-nums', late ? 'text-danger' : 'text-foreground-secondary')}>
                            {r.committedDate ? '' : 'needed '}{fmtShort(due)}{late && ' · overdue'}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
        {shown.length === 0 && <div className="card"><EmptyState>{EMPTY[view]}</EmptyState></div>}
        {shown.map((g) => (
          <Panel key={g} id={`mdg-${g}`} aria-label={GROUP_LABEL[g]} title={GROUP_LABEL[g]} count={groups[g].length}>
            <ul>
              {groups[g].map((w) => <ItemRow key={w.key} item={w} phone={phone} onSheet={(kind) => setSheet({ kind, item: w })} />)}
            </ul>
          </Panel>
        ))}
      </div>
      {sheet?.kind === 'commit' && (
        <Dialog open onOpenChange={(o) => !o && setSheet(null)} title="Change commitment" size="sm">
          <AskForm item={sheet.item} kind="DATE_EXTENSION" onDone={() => setSheet(null)} />
        </Dialog>
      )}
      {sheet?.kind === 'move' && <MoveSheet item={sheet.item} onClose={() => setSheet(null)} onDone={closeWith} />}
      {sheet?.kind === 'wait' && <WaitSheet item={sheet.item} onClose={() => setSheet(null)} onDone={closeWith} />}
      {sheet?.kind === 'request' && (
        <RaiseRequestForm itemId={sheet.item.storeId} projectId={sheet.item.projectId ?? undefined} stage={sheet.item.stage ?? undefined}
          teamId={sheet.item.teamId} title={sheet.item.title} onDone={() => setSheet(null)} />
      )}
      {flash && <Notice phone={phone} flash={flash} onClose={() => setFlash(null)} />}
    </div>
  );
}

/** Permission verdicts for one item, from the same check() the store actions use. */
function usePermits(w: WorkItem) {
  return useStore(useShallow((s) => {
    const v = (a: Permission) => check(s, s.currentPersonId, a, { item: w });
    return { complete: v('completeWorkItem'), update: v('updateWorkItem'), move: v('moveForecast'), commit: v('requestCommitmentChange') };
  }));
}

const menuItem = 'flex h-8 cursor-default select-none items-center rounded-input px-2 text-table text-foreground outline-none data-[disabled]:text-foreground-tertiary data-[highlighted]:bg-surface-hover';

function ItemRow({ item: w, phone, onSheet }: { item: WorkItem; phone: boolean; onSheet: (k: Sheet['kind']) => void }) {
  const teams = useStore((s) => s.teams);
  const today = useStore((s) => s.demoToday);
  const requests = useStore((s) => s.requests);
  const dateChanges = useStore((s) => s.dateChanges);
  const navigate = useNavigate();
  const p = usePermits(w);
  const done = w.status === 'DONE';
  const late = isItemOverdue(w, today);
  const dep = dependencyOf(w, requests, teams, dateChanges);
  const tr = transitions(w, requests);
  const completion = tr.find((x) => x.to === 'DONE');
  const resume = tr.find((x) => x.label === 'Resume');
  const completeWhy = done ? (p.complete.ok ? '' : p.complete.reason) : !p.complete.ok ? p.complete.reason : !completion?.allowed ? (completion?.reason ?? 'Not allowed') : '';
  const titleId = `mdt-${w.key}`;

  const now = () => findWorkItem(useStore.getState(), w.storeId)?.status;
  const toggle = () => {
    const st = useStore.getState();
    if (done) { if (st.reopenWorkItem(w.storeId, 'IN_PROGRESS')) toast(`Reopened: ${w.title}`); return; }
    st.completeTask(w.storeId);
    if (now() !== 'DONE') return; // refused: no success toast
    toast(`Done: ${w.title}`, { undo: () => useStore.getState().reopenWorkItem(w.storeId, w.status) });
  };
  const setStatus = (to: 'IN_PROGRESS', label: string) => {
    useStore.getState().updateTask(w.storeId, { status: to });
    if (now() === to) toast(`${label}: ${w.title}`);
  };

  // One contextual action. Completion has its own control, so it is never repeated here.
  const primary: { label: string; run: () => void; why?: string } | null = done ? null
    : dep ? (resume?.allowed && w.status === 'BLOCKED' ? { label: 'Resume', run: () => setStatus('IN_PROGRESS', 'In progress'), why: p.update.ok ? undefined : p.update.reason }
      : dep.request ? { label: 'Open request', run: () => navigate(`/requests?id=${dep.request!.id}`) } : null)
    : late ? { label: 'Move forecast', run: () => onSheet('move'), why: p.move.ok ? undefined : p.move.reason }
    : w.status === 'OPEN' ? { label: 'Start', run: () => setStatus('IN_PROGRESS', 'In progress'), why: p.update.ok ? undefined : p.update.reason }
    : null;

  const menu: { label: string; run: () => void; why?: string; hide?: boolean }[] = [
    { label: 'Move forecast', run: () => onSheet('move'), why: p.move.ok ? undefined : p.move.reason, hide: done || primary?.label === 'Move forecast' },
    { label: 'Change commitment', run: () => onSheet('commit'), why: p.commit.ok ? undefined : p.commit.reason, hide: done },
    { label: 'Raise blocker', run: () => onSheet('request'), why: p.update.ok ? undefined : p.update.reason, hide: done },
    { label: 'Waiting on…', run: () => onSheet('wait'), why: p.update.ok ? undefined : p.update.reason, hide: done || w.source !== 'task' },
    { label: 'Open details', run: () => openWorkItem(w.storeId) },
  ];

  return (
    <li className={cx('flex gap-3 border-b border-border px-4 py-3 last:border-0', done && 'bg-background-secondary')}>
      <button type="button" onClick={toggle} disabled={!!completeWhy} title={completeWhy || (done ? 'Reopen' : 'Complete')}
        aria-label={done ? 'Reopen' : 'Complete'} aria-describedby={titleId}
        className={cx('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          done ? 'border-success bg-success text-primary-foreground' : 'border-border-strong text-transparent hover:border-foreground hover:text-foreground-tertiary')}>
        <Check size={14} aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <div className={cx('flex gap-x-3 gap-y-1', phone ? 'flex-col' : 'flex-col md:flex-row md:items-start md:justify-between')}>
          <div className="min-w-0">
            <button id={titleId} type="button" onClick={() => openWorkItem(w.storeId)}
              className={cx('text-left text-table font-medium hover:underline', done && 'text-foreground-secondary line-through')}>{w.title}</button>
            <div className="truncate text-meta text-foreground-secondary">
              {w.projectName ?? 'No project'}{w.stage && <> · {STAGE_LABEL[w.stage]}</>}{w.childOfActivity && <> · Sub-task</>}
            </div>
          </div>
          <div className={cx('flex shrink-0 flex-wrap items-center gap-2', !phone && 'md:justify-end')}>
            <PriorityBadge priority={w.priority} />
            {!done && <Badge tone={TASK_STATUS[w.status].tone}>{WORK_STATUS_LABEL[w.status]}</Badge>}
            {done ? <span className="text-meta tabular-nums text-foreground-secondary">done {fmtShort(w.actual ?? today)}</span> : <DatePair committed={w.committed} forecast={w.forecast} />}
            {late && <span className="text-meta font-medium text-danger">{daysBetween(w.forecast, today)}d overdue</span>}
          </div>
        </div>
        {dep && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-foreground-secondary">
            <WaitingChip to={dep.to} />
            {dep.request && <span className="font-mono">{dep.request.id}</span>}
            {dep.awaitingReceipt ? <span className="font-medium text-foreground">Delivered, awaiting receipt</span>
              : dep.phase && <StatusBadge kind="phase" status={dep.phase} />}
            {dep.commitment && <span className="tabular-nums">{dep.commitment}</span>}
          </div>
        )}
        {!done && (
          <div className="mt-2 flex items-center gap-2">
            {primary && <button type="button" onClick={primary.run} disabled={!!primary.why} title={primary.why} className={button('secondary')}>{primary.label}</button>}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild><IconButton label="More actions" aria-describedby={titleId}><MoreHorizontal size={16} aria-hidden /></IconButton></DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="start" sideOffset={6} className="z-50 w-52 rounded-card border border-border bg-surface p-1 shadow-popover">
                  {menu.filter((m) => !m.hide).map((m) => (
                    <DropdownMenu.Item key={m.label} disabled={!!m.why} title={m.why} className={menuItem} onSelect={m.run}>{m.label}</DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </div>
        )}
      </div>
    </li>
  );
}

function QuickAdd() {
  const today = useStore((s) => s.demoToday);
  const createTask = useStore((s) => s.createTask);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  useEffect(() => setDate(today), [today]);
  const submit = () => {
    if (!title.trim()) return;
    if (!createTask({ title: title.trim(), forecastDate: date })) return;
    toast(`Added: ${title.trim()} · forecast ${fmtShort(date)}`);
    setTitle('');
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex min-w-0 flex-1 basis-[320px] items-center gap-2">
      <Input fieldSize="sm" className="min-w-0 flex-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Quick add a task…" aria-label="Quick add task" />
      <div className="w-36 shrink-0">
        <Input fieldSize="sm" type="date" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Forecast date" />
      </div>
      <button type="submit" disabled={!title.trim()} className={button('primary')}>Add</button>
    </form>
  );
}

// ---- Sheets (Radix dialogs: focus trap, Esc, focus return) ----------------------------------------------------

/** Label above a group of buttons (not a single control, so not a <label>). */
const groupLabel = 'mb-1.5 block text-meta font-medium text-foreground-secondary';
/** Option button in a pick-one grid (reason, ask kind). */
const option = (on: boolean) => cx('rounded-input border px-3 py-2 text-left text-table transition-colors',
  on ? 'border-foreground bg-surface-active font-medium text-foreground' : 'border-border hover:border-border-hover hover:bg-surface-hover');

function MoveSheet({ item: t, onClose, onDone }: { item: WorkItem; onClose: () => void; onDone: (f: Flash) => void }) {
  const reasonCodes = useStore((s) => s.reasonCodes);
  const teams = useStore((s) => s.teams);
  const moveForecast = useStore((s) => s.moveForecast);
  const w = t.waitingOn;
  const [date, setDate] = useState(addDays(t.forecast, 7));
  const [reason, setReason] = useState('');
  const [blame, setBlame] = useState(w && (w.kind === 'TEAM' || w.kind === 'DEPT') ? w.id : t.teamId);
  const [note, setNote] = useState('');
  const loop = reason === 'TEST_FAIL' || reason === 'DESIGN_CHANGE';
  const ok = !!reason && !!date && date !== t.forecast && (!loop || !!note.trim());

  const submit = () => {
    if (!ok) return;
    const before = new Set(selectExceptions(useStore.getState()).map((e) => e.id));
    if (!moveForecast(t.source, t.storeId, date, reason, note.trim() || undefined, blame)) return;
    const s = useStore.getState();
    const fresh = selectExceptions(s).filter((e) => !before.has(e.id) && e.entityId === t.storeId);
    const name = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
    const slip = daysBetween(t.forecast, date);
    onDone({
      lines: [
        <><b>Forecast moved</b> {fmtShort(t.forecast)} → {fmtShort(date)} ({slip > 0 ? '+' : ''}{slip}d)</>,
        <>Reason: {reasonCodes.find((r) => r.code === reason)?.label}. Days booked to <b>{unitLabel(teams, blame)}</b> in the delay ledger.</>,
        ...[...new Set(fresh.map((e) => e.routedToId))].map((to) => {
          const ex = fresh.filter((e) => e.routedToId === to);
          return (
            <span key={to} className="text-danger-border">
              ⚠ {[...new Set(ex.map((e) => e.ruleId))].join(' + ')} → <b>{name(to)}</b>{to === headId(s) ? "'s exceptions inbox" : ''}: {ex.at(-1)!.detail}
            </span>
          );
        }),
      ],
      link: fresh.length ? { to: '/tower', label: "Open the head's inbox" } : { to: '/ledger', label: 'Open the ledger' },
    });
  };

  const units = teams.filter((x) => x.id !== 'management');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Move forecast" size="sm"
      footer={<button type="button" disabled={!ok} onClick={submit} className={button('primary', 'w-full', 'lg')}>{reason ? 'Move forecast' : 'Pick a reason to move'}</button>}>
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-body font-medium">{t.title}</p>
          <p className="mt-1 text-table text-foreground-secondary">Now <DatePair committed={t.committed} forecast={t.forecast} /></p>
        </div>

        <div>
          <span className={groupLabel}>New forecast</span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Input fieldSize="sm" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="New forecast date" />
            </div>
            {[1, 3, 7].map((n) => {
              const on = date === addDays(t.forecast, n);
              return (
                <button key={n} type="button" aria-pressed={on} onClick={() => setDate(addDays(t.forecast, n))}
                  className={button('secondary', cx('tabular-nums', on && 'border-foreground bg-surface-active'))}>
                  +{n}d
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className={groupLabel}>Reason (required)</span>
          <div role="radiogroup" aria-label="Reason" className="grid grid-cols-2 gap-2">
            {reasonCodes.filter((r) => !r.system).map((r) => (
              <button key={r.code} type="button" role="radio" aria-checked={reason === r.code} onClick={() => setReason(r.code)} className={option(reason === r.code)}>
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <Field label="Book the lost days to">
          <Select value={blame} onChange={(e) => setBlame(e.target.value)}>
            {units.map((u) => <option key={u.id} value={u.id}>{unitLabel(teams, u.id)}</option>)}
          </Select>
        </Field>

        <Field label={loop ? (reason === 'TEST_FAIL' ? 'Failure mode (required): goes to the R&D head for re-test approval' : 'What changes (required): goes to the R&D head for approval') : 'Note (optional)'}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Final 15K3S build not released" />
        </Field>
      </div>
    </Dialog>
  );
}

type WaitTab = 'DEPT' | 'TEAM' | 'PERSON' | 'HEAD';

function WaitSheet({ item: t, onClose, onDone }: { item: WorkItem; onClose: () => void; onDone: (f: Flash) => void }) {
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const me = useStore((s) => s.currentPersonId);
  const setWaitingOn = useStore((s) => s.setWaitingOn);
  const notify = useStore((s) => s.notify);
  const [tab, setTab] = useState<WaitTab>('DEPT');
  const cur = t.waitingOn;
  const curId = cur && (cur.kind === 'TEAM' || cur.kind === 'DEPT') ? cur.id : cur?.kind;

  const pick = (w: WaitingOn, who: string, notifyId?: string) => {
    const rid = setWaitingOn(t.storeId, w);
    const s = useStore.getState();
    if (notifyId) notify(notifyId, 'INFO', `${s.people.find((p) => p.id === me)?.name} is waiting on you: ${t.title}`, t.storeId, '/my-day');
    const lead = w.kind === 'TEAM' || w.kind === 'DEPT' ? s.people.find((p) => p.id === s.teams.find((x) => x.id === w.id)?.leaderId) : undefined;
    onDone({
      lines: [
        <><b>{t.title}</b> is now waiting on <b>{who}</b>.</>,
        rid ? <>Request <span className="font-mono">{rid}</span> raised in {who}'s queue. {lead?.name} notified <Mail size={12} className="inline" aria-hidden /> email in Outbox.</>
          : w.kind === 'HEAD' ? "Routed to the R&D head's exceptions inbox." : `${who} has been notified.`,
      ],
      link: rid ? { to: `/requests?id=${rid}`, label: 'Open the request' } : w.kind === 'HEAD' ? { to: '/tower', label: 'Open the tower' } : undefined,
    });
  };

  const units = (kinds: string[]) => teams.filter((x) => kinds.includes(x.kind) && x.id !== t.teamId);
  const myTeam = people.find((p) => p.id === me)?.teamId;
  const colleagues = people.filter((p) => p.id !== me && p.role !== 'HEAD' && (p.teamId === myTeam || p.role === 'TEAM_LEADER'));
  const row = (active: boolean) => cx('flex w-full items-center justify-between gap-3 rounded-input border px-3 py-2 text-left text-table transition-colors',
    active ? 'border-info-border bg-info-soft font-medium text-info' : 'border-border hover:border-border-hover hover:bg-surface-hover');
  const hint = 'shrink-0 text-meta font-normal text-foreground-secondary';
  const pane = 'flex flex-col gap-2 pt-3';

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Waiting on…" size="sm">
      <p className="mb-3 text-body font-medium">{t.title}</p>
      <Tabs value={tab} onValueChange={(v) => setTab(v as WaitTab)}>
        <TabsList label="Waiting on">
          {([['DEPT', 'Department'], ['TEAM', 'R&D team'], ['PERSON', 'Person'], ['HEAD', 'Head / TL']] as const).map(([id, l]) => (
            <TabsTrigger key={id} value={id}>{l}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="DEPT" className={pane}>
          {units(['cross-functional', 'external']).filter((x) => x.id !== 'management').map((u) => (
            <button key={u.id} type="button" className={row(curId === u.id)} onClick={() => pick({ kind: 'DEPT', id: u.id }, unitLabel(teams, u.id))}>
              {unitLabel(teams, u.id)}<span className={hint}>{curId === u.id ? (requestIdOf(cur) ?? 'no request yet') : 'raises a request'}</span>
            </button>
          ))}
        </TabsContent>
        <TabsContent value="TEAM" className={pane}>
          {units(['model', 'support-rnd']).map((u) => (
            <button key={u.id} type="button" className={row(curId === u.id)} onClick={() => pick({ kind: 'TEAM', id: u.id }, unitLabel(teams, u.id))}>
              {unitLabel(teams, u.id)}<span className={hint}>raises a request</span>
            </button>
          ))}
        </TabsContent>
        <TabsContent value="PERSON" className={pane}>
          {colleagues.map((p) => (
            <button key={p.id} type="button" className={row(false)} onClick={() => pick({ kind: 'NOTE', note: `Waiting on ${p.name}` }, p.name, p.id)}>
              <span className="flex min-w-0 items-center gap-2"><Avatar name={p.name} /><span className="truncate">{p.name}</span></span><span className={hint}>{p.title}</span>
            </button>
          ))}
        </TabsContent>
        <TabsContent value="HEAD" className="pt-3">
          <AskForm item={t} onDone={onClose} />
        </TabsContent>
      </Tabs>
      {cur && (
        <button type="button" onClick={() => { setWaitingOn(t.storeId, null); toast(`${t.title} is no longer waiting.`); onClose(); }}
          className={button('ghost', 'mt-3 w-full')}>
          Clear: not waiting any more
        </button>
      )}
    </Dialog>
  );
}

const ASK_KINDS: { kind: AskKind; hint: string }[] = [
  { kind: 'DECISION', hint: 'Choose between options' },
  { kind: 'INPUT', hint: 'Need guidance or information' },
  { kind: 'APPROVAL', hint: 'Permission to go ahead / spend' },
  { kind: 'DATE_EXTENSION', hint: 'Move a committed date' },
  { kind: 'INVOLVE', hint: 'Get someone else on this' },
];

/** Ask the head for something. Tied to a task, the task shows ⟶ R&D head until answered. */
function AskForm({ item: task, kind: kind0 = 'DECISION', onDone }: { item?: WorkItem; kind?: AskKind; onDone: () => void }) {
  const raiseAsk = useStore((s) => s.raiseAsk);
  const today = useStore((s) => s.demoToday);
  const [kind, setKind] = useState<AskKind>(kind0);
  const [title, setTitle] = useState(task?.title ?? '');
  const [ask, setAsk] = useState('');
  const [date, setDate] = useState(addDays(task?.committed && task.committed > today ? task.committed : today, 7));
  const needsDate = kind === 'DATE_EXTENSION';
  // Who decides (client Q13): date changes go to the team lead unless they pass the milestone or the project is red.
  const approver = useStore((s) => (needsDate ? dateChangeApprover(s, task, date) : headId(s)));
  const toHead = useStore((s) => approver === headId(s));
  const self = useStore((s) => approver === s.currentPersonId);
  const approverName = useStore((s) => s.people.find((p) => p.id === approver)?.name ?? '');
  const who = toHead ? 'R&D head' : `team lead (${approverName})`;
  const ok = title.trim() && (ask.trim() || kind === 'APPROVAL') && (!needsDate || (task && date));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    if (!raiseAsk({ kind, title: title.trim(), ask: ask.trim(), ...(task ? (task.source === 'task' ? { taskId: task.storeId } : { itemId: task.storeId }) : {}), proposedDate: needsDate ? date : undefined })) return;
    toast(self
      ? `New date ${fmtShort(date)} applied: ${title.trim()}. As ${toHead ? 'R&D head' : 'team lead'} your change is the approval. It is in the delay ledger.`
      : `${ASK_LABEL[kind]} asked from the ${who}: ${title.trim()}. ${task && toHead ? 'The task shows ⟶ R&D head until it is answered.' : 'It is in their inbox now.'} You will be notified.`);
    onDone();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <span className={groupLabel}>What do you need</span>
        <div className="grid grid-cols-2 gap-2">
          {ASK_KINDS.map((k) => (
            <button key={k.kind} type="button" onClick={() => setKind(k.kind)} aria-pressed={kind === k.kind} className={option(kind === k.kind)}>
              <span className="block font-medium">{ASK_LABEL[k.kind]}</span>
              <span className="block text-meta font-normal text-foreground-secondary">{k.hint}</span>
            </button>
          ))}
        </div>
      </div>
      {!task && (
        <Field label="Subject">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Second source for BLDC motor" />
        </Field>
      )}
      {needsDate && (task ? (
        <Field label={`New date (committed ${fmtShort(task.committed)})`}>
          <Input type="date" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
      ) : <p className="text-table text-danger">Open from a task</p>)}
      {needsDate && task && (
        <p className="text-table text-foreground-secondary">
          {self ? 'Applies now' : `Approver: ${toHead ? 'R&D head' : approverName}`}
        </p>
      )}
      <Field label={kind === 'INVOLVE' ? 'Who / which team, and why' : kind === 'APPROVAL' ? 'Details (optional)' : 'Details'}>
        <Textarea value={ask} onChange={(e) => setAsk(e.target.value)} rows={3}
          placeholder={kind === 'DATE_EXTENSION' ? 'Why the extra days are needed' : kind === 'INVOLVE' ? 'e.g. Need Electronics to join the DV review' : 'One or two lines the head can act on'} />
      </Field>
      <button type="submit" disabled={!ok} className={button('primary', 'w-full', 'lg')}>{self ? 'Apply new date' : `Send to ${who}`}</button>
    </form>
  );
}

/** Kept local: carries several lines and a follow-up link, which the global toast cannot show. */
function Notice({ phone, flash, onClose }: { phone: boolean; flash: Flash; onClose: () => void }) {
  return (
    <div aria-live="polite" className={cx(phone ? 'absolute inset-x-3 bottom-4' : 'fixed bottom-4 left-4 right-4 sm:right-auto sm:w-[28rem]',
      'z-50 flex gap-2 rounded-card bg-primary px-3 py-3 text-table text-primary-foreground shadow-popover')}>
      <Check size={16} className="mt-0.5 shrink-0 text-success-border" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {flash.lines.map((l, i) => <div key={i}>{l}</div>)}
        {flash.link && <Link to={flash.link.to} className="mt-1 self-start font-medium underline underline-offset-2">{flash.link.label}</Link>}
      </div>
      <button type="button" aria-label="Dismiss" onClick={onClose} className="self-start opacity-70 hover:opacity-100"><X size={14} /></button>
    </div>
  );
}

// ---- Side column: my requests and my projects ---------------------------------------------------------------

/** Next step on a request, from where it stands (requests.ts requestPhase). */
const NEXT_STEP: Record<ReturnType<typeof requestPhase>, (to: string) => string> = {
  AWAITING_ACK: (to) => `${to} to acknowledge`,
  AWAITING_COMMITMENT: (to) => `${to} to commit a date`,
  AWAITING_ACCEPTANCE: () => 'Accept or counter the date',
  ACCEPTED: (to) => `${to} to deliver`,
  AWAITING_RECEIPT: () => 'Confirm receipt',
  CLOSED: () => '',
  CANCELLED: () => '',
};

/** Open requests I raised or that hold up my work. */
function MyRequests() {
  const me = useStore((s) => s.currentPersonId);
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const dateChanges = useStore((s) => s.dateChanges);
  const items = useWorkItems();
  const mine = useMemo(() => {
    const linked = new Set(itemsByOwner(items, me).flatMap((w) => w.requestIds));
    return requests.filter((r) => isRequestOpen(r) && (r.raisedById === me || linked.has(r.id)))
      .sort((a, b) => (a.committedDate ?? a.requestedDate ?? '9').localeCompare(b.committedDate ?? b.requestedDate ?? '9'));
  }, [items, requests, me]);
  return (
    <Panel title="My requests" count={mine.length}>
      {mine.length === 0 ? <EmptyState>No open requests.</EmptyState> : (
        <ul>
          {mine.map((r) => {
            const phase = requestPhase(r);
            const to = unitLabel(teams, r.toId);
            return (
              <li key={r.id} className="border-b border-border last:border-0">
                <Link to={`/requests?id=${r.id}`} className="flex flex-col gap-1 px-4 py-3 transition-colors hover:bg-surface-hover">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-table font-medium">{r.title}</span>
                    <StatusBadge kind="phase" status={phase} className="shrink-0" />
                  </span>
                  <span className="text-meta text-foreground-secondary">
                    {to} · <span className="font-mono">{r.id}</span>{r.requestedDate && <> · needed <span className="tabular-nums">{fmtShort(r.requestedDate)}</span></>}
                    {r.committedDate && <> · <span className="tabular-nums">{commitmentText(r, dateChanges)}</span></>}
                  </span>
                  <span className="text-meta text-foreground">{NEXT_STEP[phase](to)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Projects I own, lead or have work on (and may see). */
function MyProjects() {
  const me = useStore((s) => s.currentPersonId);
  const s = useStore(useShallow((st) => ({ people: st.people, teams: st.teams, tasks: st.tasks, projects: st.projects })));
  const items = useWorkItems();
  const health = useHealthMap();
  const mine = useMemo(() => {
    const withWork = new Set(itemsByOwner(items, me).map((w) => w.projectId));
    const leads = new Set(s.teams.filter((t) => t.leaderId === me).map((t) => t.id));
    return s.projects.filter((p) => canSeeProject(s, me, p) && (p.ownerId === me || withWork.has(p.id) || leads.has(p.teamId)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [s, items, me]);
  return (
    <Panel title="My projects" count={mine.length}>
      {mine.length === 0 ? <EmptyState>No assigned projects.</EmptyState> : (
        <ul>
          {mine.map((p) => {
            const h = health.get(p.id);
            return (
              <li key={p.id} className="border-b border-border last:border-0">
                <Link to={`/projects/${p.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 transition-colors hover:bg-surface-hover">
                  <span className="min-w-0 truncate text-table font-medium">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-3 text-meta text-foreground-secondary">
                    <span>{p.stopped ? 'Stopped' : stageLabel(p)}</span>
                    {h && <RagDot rag={h.effective} showLabel />}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
