// The one work-item detail drawer (task or plan activity), mounted once in the shell.
// Any screen opens it with openWorkItem(storeId) from src/store/ui.ts.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal } from 'lucide-react';
import { Avatar, Badge, button, cx, Drawer, EmptyState, Field, IconButton, Input, PriorityBadge, Select, SimulatedTag, StatusBadge, Textarea, TASK_STATUS } from '../../design';
import { check, type Permission } from '../../domain/access';
import { hasAcceptedCommitment, isRequestBlocking, requestPhase } from '../../domain/requests';
import { dateChangeApprover, headId } from '../../domain/rules';
import { PRIORITIES, PRIORITY_LABEL, STAGE_LABEL, type Priority } from '../../domain/types';
import { findWorkItem, isItemOverdue, requestsForItem, transitions, WORK_STATUS_LABEL, type Transition, type WorkItem } from '../../domain/workitems';
import { addDays, daysBetween, fmtShort } from '../../lib/dates';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { closeWorkItem, useWorkItemDrawer } from '../../store/ui';
import { unitLabel } from '../myday/labels';
import { RaiseRequestForm } from '../project/LeadActions';
import { itemHistory } from './history';
import { DeliverableSummary } from '../gate/DeliverablesPanel';

const ORIGIN_LABEL: Record<WorkItem['origin'], string> = { template: 'Plan activity', manual: 'Manual task', meeting: 'From meeting', seed: 'Task' };

/** Permission check for the current persona; `reason` is shown as the disabled control's title. */
function usePermit(action: Permission, w: WorkItem | undefined) {
  return useStore(useShallow((s) => (w ? check(s, s.currentPersonId, action, { item: w }) : { ok: false as const, reason: '' })));
}

type Form = 'move' | 'commit' | 'assign' | 'priority' | 'request' | null;

export function WorkItemDrawer() {
  const id = useWorkItemDrawer((s) => s.id);
  const { pathname } = useLocation();
  // Close on navigation, unless the navigation itself opened a (different) item.
  const seen = useRef({ pathname, id });
  useEffect(() => {
    const cur = useWorkItemDrawer.getState().id;
    if (seen.current.pathname !== pathname && cur && cur === seen.current.id) closeWorkItem();
    seen.current = { pathname, id: useWorkItemDrawer.getState().id };
  }, [pathname, id]);

  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const w = useMemo(() => (id ? findWorkItem({ tasks, projects, requests }, id) : undefined), [id, tasks, projects, requests]);
  // The open form belongs to one item: switching items closes it.
  const [open, setOpen] = useState<{ id: string | null; form: Form }>({ id: null, form: null });
  const form = open.id === id ? open.form : null;
  const setForm = (f: Form) => setOpen({ id, form: f });

  return (
    <Drawer modal={false} open={!!id} onOpenChange={(o) => !o && closeWorkItem()} title={w?.title ?? 'Work item'}
      meta={w && <HeaderMeta w={w} />} actions={w && <MoreActions w={w} onPick={setForm} />} footer={w && <Transitions w={w} />}>
      {w ? <Body key={w.storeId} w={w} form={form} setForm={setForm} /> : <EmptyState>This work item no longer exists.</EmptyState>}
    </Drawer>
  );
}

// ---- Header ---------------------------------------------------------------------------------------------------

function HeaderMeta({ w }: { w: WorkItem }) {
  const today = useStore((s) => s.demoToday);
  const overdue = isItemOverdue(w, today);
  const demo = useStore((s) => (w.source === 'task' ? !!s.tasks.find((t) => t.id === w.storeId)?.demo : false));
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-table text-foreground-secondary">
      {w.projectId ? <Link to={`/projects/${w.projectId}`} className="font-medium text-foreground hover:underline">{w.projectName}</Link> : <span>No project</span>}
      {w.stage && <><span aria-hidden>·</span><span>{STAGE_LABEL[w.stage]}{w.subStage ? ` · ${w.subStage}` : ''}</span></>}
      <Badge tone={TASK_STATUS[w.status].tone}>{WORK_STATUS_LABEL[w.status]}</Badge>
      {overdue && <Badge tone="danger">{daysBetween(w.forecast, today)}d overdue</Badge>}
      <PriorityBadge priority={w.priority} />
      {demo && <SimulatedTag label="Demo scenario" title="Prepared demo record (Phase 05 demo data)" />}
      {w.childOfActivity && <Badge title="Execution step of a plan activity: not counted as project scope">Sub-task</Badge>}
    </div>
  );
}

const menuItem = 'flex cursor-default select-none items-center rounded-input px-2 py-1.5 text-table text-foreground outline-none data-[disabled]:text-foreground-tertiary data-[highlighted]:bg-surface-hover';

/** Secondary actions in one overflow menu; each opens its form in the drawer body. */
function MoreActions({ w, onPick }: { w: WorkItem; onPick: (f: Form) => void }) {
  const move = usePermit('moveForecast', w);
  const commit = usePermit('requestCommitmentChange', w);
  const assign = usePermit('assignWorkItem', w);
  const update = usePermit('updateWorkItem', w);
  if (w.status === 'DONE') return null;
  const items: { form: Form; label: string; permit: { ok: boolean; reason?: string }; hide?: boolean }[] = [
    { form: 'move', label: 'Move forecast', permit: move },
    { form: 'commit', label: 'Change commitment', permit: commit },
    { form: 'assign', label: 'Reassign', permit: assign, hide: !assign.ok },
    { form: 'priority', label: 'Set priority', permit: assign, hide: !assign.ok },
    { form: 'request', label: 'Raise request', permit: update, hide: !update.ok },
  ];
  const shown = items.filter((i) => !i.hide);
  if (!shown.some((i) => i.permit.ok)) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild><IconButton label="More actions"><MoreHorizontal size={16} aria-hidden /></IconButton></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-52 rounded-card border border-border bg-surface p-1 shadow-popover">
          {shown.map((i) => (
            <DropdownMenu.Item key={i.form} disabled={!i.permit.ok} title={i.permit.ok ? undefined : i.permit.reason} className={menuItem} onSelect={() => onPick(i.form)}>
              {i.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---- Body -----------------------------------------------------------------------------------------------------

function Body({ w, form, setForm }: { w: WorkItem; form: Form; setForm: (f: Form) => void }) {
  const today = useStore((s) => s.demoToday);
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const requests = useStore((s) => s.requests);
  const dateChanges = useStore((s) => s.dateChanges);
  const actionLog = useStore((s) => s.actionLog);
  const decisions = useStore((s) => s.decisions);
  const reasonCodes = useStore((s) => s.reasonCodes);
  const name = (pid: string) => people.find((p) => p.id === pid)?.name ?? (teams.some((t) => t.id === pid) ? unitLabel(teams, pid) : pid);
  const linked = requestsForItem(w, requests);
  const supports = w.supportsRequestId ? requests.find((r) => r.id === w.supportsRequestId) : undefined;
  const history = useMemo(() => itemHistory(w, { dateChanges, actionLog, requests, decisions, reasonCodes }, name),
    [w, dateChanges, actionLog, requests, decisions, reasonCodes]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => setForm(null);
  const slip = daysBetween(w.committed, w.forecast);

  return (
    <div className="flex flex-col gap-6">
      {w.status !== 'DONE' && form === 'move' && <MoveForm w={w} onDone={done} onCancel={done} />}
      {w.status !== 'DONE' && form === 'commit' && <CommitForm w={w} onDone={done} onCancel={done} />}
      {w.status !== 'DONE' && form === 'assign' && <AssignForm w={w} onDone={done} onCancel={done} />}
      {w.status !== 'DONE' && form === 'priority' && <PriorityForm w={w} onDone={done} onCancel={done} />}
      {form === 'request' && <RaiseRequestForm itemId={w.storeId} projectId={w.projectId ?? undefined} stage={w.stage ?? undefined} teamId={w.teamId} title={w.title} onDone={done} />}

      <Section title="Details">
        <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-2 text-table">
          <Row label={w.ownerIds.length > 1 ? 'Assignees' : 'Assignee'}>
            <span className="flex flex-wrap gap-2">
              {w.ownerIds.length ? w.ownerIds.map((o) => (
                <span key={o} className="inline-flex items-center gap-1.5"><Avatar name={name(o)} className="h-6 w-6" />{name(o)}</span>
              )) : <span className="text-warning">Unassigned</span>}
            </span>
          </Row>
          <Row label="Team">{unitLabel(teams, w.teamId)}</Row>
          <Row label="Type">{ORIGIN_LABEL[w.origin]}{w.deliverableKind && <span className="text-foreground-secondary"> · <span className="capitalize">{w.deliverableKind}</span></span>}</Row>
          <Row label="Size"><span className="tabular-nums">{w.source === 'activity' ? 'Activity' : w.size} · {w.points} pt</span></Row>
          <Row label="Priority">{PRIORITY_LABEL[w.priority]}</Row>
          {w.parentStoreId && (
            <Row label="Parent"><button type="button" className="text-left hover:underline" onClick={() => useWorkItemDrawer.setState({ id: w.parentStoreId })}>Plan activity</button></Row>
          )}
          {supports && <Row label="Fulfils"><Link to={`/requests?id=${supports.id}`} className="hover:underline"><span className="font-mono">{supports.id}</span> {supports.title}</Link></Row>}
          <Row label="Baseline"><span className="tabular-nums">{fmtShort(w.baseline)}</span></Row>
          <Row label="Committed"><span className="tabular-nums">{fmtShort(w.committed)}</span></Row>
          <Row label="Forecast">
            <span className="tabular-nums">{fmtShort(w.forecast)}</span>
            {slip !== 0 && <span className={cx('ml-2 text-meta tabular-nums', slip > 0 ? 'text-danger' : 'text-foreground-secondary')}>{slip > 0 ? `+${slip}` : slip}d vs committed</span>}
          </Row>
          <Row label="Actual"><span className="tabular-nums">{w.actual ? fmtShort(w.actual) : '—'}</span></Row>
        </dl>
      </Section>

      {w.source === 'activity' && <DeliverableSummary storeId={w.storeId} />}

      <Section title="Dependencies" count={linked.length}>
        {linked.length === 0 ? (
          // Seed items can be marked "waiting on" a department without a request record; say so instead of "none".
          w.waitingOn && (w.waitingOn.kind === 'TEAM' || w.waitingOn.kind === 'DEPT')
            ? <p className="text-table text-foreground-secondary">Waiting on {unitLabel(teams, w.waitingOn.id)}. No request recorded{w.status !== 'DONE' ? ': raise one from More actions to track a commitment' : ''}.</p>
            : w.waitingOn?.kind === 'HEAD' ? <p className="text-table text-foreground-secondary">Waiting on the R&amp;D head.</p>
            : <p className="text-table text-foreground-secondary">No linked requests.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {linked.map((r) => (
              <li key={r.id}>
                <Link to={`/requests?id=${r.id}`} className="card flex flex-col gap-1 px-3 py-2 transition-colors hover:border-border-hover hover:bg-surface-hover">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-table font-medium">{r.title}</span>
                    <StatusBadge kind="phase" status={requestPhase(r)} className="shrink-0" />
                  </span>
                  <span className="text-meta text-foreground-secondary">
                    <span className="font-mono">{r.id}</span> · {unitLabel(teams, r.toId)}
                    {r.requestedDate && <> · needed {fmtShort(r.requestedDate)}</>}
                    {hasAcceptedCommitment(r) ? <> · accepted {fmtShort(r.committedDate!)}</> : r.committedDate ? <> · proposed {fmtShort(r.committedDate)}</> : null}
                    {r.requestedDate && r.committedDate && r.committedDate > r.requestedDate && <span className="text-danger"> · {daysBetween(r.requestedDate, r.committedDate)}d late</span>}
                    {!r.committedDate && r.requestedDate && r.requestedDate < today && isRequestBlocking(r) && <span className="text-danger"> · past needed date</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="History" count={history.length}>
        {history.length === 0 ? <p className="text-table text-foreground-secondary">No changes recorded.</p> : (
          <ol className="flex flex-col">
            {history.map((h) => (
              <li key={h.key} className="border-l border-border py-1.5 pl-3">
                <div className="text-table"><span className="font-medium">{h.text}</span>{h.detail && <span className="text-foreground-secondary"> · {h.detail}</span>}</div>
                <div className="text-meta text-foreground-secondary">{name(h.byId)} · <span className="tabular-nums">{fmtShort(h.at)}</span></div>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <><dt className="text-foreground-secondary">{label}</dt><dd className="min-w-0">{children}</dd></>;
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-panel text-foreground">{title}{count !== undefined && <span className="tabular-nums ml-2 font-normal text-foreground-tertiary">{count}</span>}</h3>
      {children}
    </section>
  );
}

// ---- Footer: explicit status transitions ------------------------------------------------------------------------

function Transitions({ w }: { w: WorkItem }) {
  const requests = useStore((s) => s.requests);
  const complete = usePermit('completeWorkItem', w);
  const update = usePermit('updateWorkItem', w);
  const list = transitions(w, requests);
  const run = (t: Transition) => {
    const st = useStore.getState();
    const prev = w.status;
    const now = () => findWorkItem(useStore.getState(), w.storeId)?.status;
    if (t.to === 'DONE') {
      st.completeTask(w.storeId);
      if (now() !== 'DONE') return;
      toast(`Completed: ${w.title}`, { undo: () => useStore.getState().reopenWorkItem(w.storeId, prev) });
    } else if (prev === 'DONE') {
      if (!st.reopenWorkItem(w.storeId, t.to)) return;
      toast(`Reopened: ${w.title}`);
    } else {
      st.updateTask(w.storeId, { status: t.to });
      if (now() !== t.to) return;
      toast(`${WORK_STATUS_LABEL[t.to]}: ${w.title}`);
    }
  };
  return (
    <>
      {list.map((t, i) => {
        const permit = t.to === 'DONE' || w.status === 'DONE' ? complete : update;
        const why = !permit.ok ? permit.reason : !t.allowed ? t.reason : undefined;
        return (
          <button key={t.to} type="button" disabled={!!why} title={why} onClick={() => run(t)} className={button(i === 0 ? 'primary' : 'secondary', undefined, 'md')}>
            {t.label}
          </button>
        );
      })}
    </>
  );
}

// ---- Forms --------------------------------------------------------------------------------------------------------

const groupLabel = 'mb-1.5 block text-meta font-medium text-foreground-secondary';
const chip = (on: boolean) => cx('rounded-input border px-2.5 py-1.5 text-left text-table transition-colors',
  on ? 'border-foreground bg-surface-active font-medium text-foreground' : 'border-border hover:border-border-hover hover:bg-surface-hover');

function FormCard({ title, children, problem, submit, onSubmit, onCancel }: { title: string; children: ReactNode; problem: string | null; submit: string; onSubmit: () => void; onCancel: () => void }) {
  return (
    <form aria-label={title} className="card flex flex-col gap-3 p-3" onSubmit={(e) => { e.preventDefault(); if (!problem) onSubmit(); }}>
      <h3 className="text-panel text-foreground">{title}</h3>
      {children}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {problem && <span className="text-meta text-foreground-secondary" role="status">{problem}</span>}
        <button type="button" className={button('ghost')} onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={!!problem} className={button('primary')}>{submit}</button>
      </div>
    </form>
  );
}

type FormProps = { w: WorkItem; onDone: () => void; onCancel: () => void };

function MoveForm({ w, onDone, onCancel }: FormProps) {
  const reasonCodes = useStore((s) => s.reasonCodes);
  const teams = useStore((s) => s.teams);
  const wo = w.waitingOn;
  const [date, setDate] = useState(addDays(w.forecast, 7));
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [blame, setBlame] = useState(wo && (wo.kind === 'TEAM' || wo.kind === 'DEPT') ? wo.id : w.teamId);
  const loop = reason === 'TEST_FAIL' || reason === 'DESIGN_CHANGE';
  const problem = !date ? 'Pick a date' : date === w.forecast ? 'Pick a different date' : !reason ? 'Pick a reason' : loop && !note.trim() ? 'Note required for this reason' : null;
  const submit = () => {
    if (!useStore.getState().moveForecast(w.source, w.storeId, date, reason, note.trim() || undefined, blame)) return;
    toast(`Forecast ${fmtShort(w.forecast)} → ${fmtShort(date)}: ${w.title}`);
    onDone();
  };
  return (
    <FormCard title="Move forecast" problem={problem} submit="Move forecast" onSubmit={submit} onCancel={onCancel}>
      <Field label="New forecast">
        <Input fieldSize="sm" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <div>
        <span className={groupLabel}>Reason</span>
        <div role="radiogroup" aria-label="Reason" className="flex flex-wrap gap-1.5">
          {reasonCodes.filter((r) => !r.system).map((r) => (
            <button key={r.code} type="button" role="radio" aria-checked={reason === r.code} onClick={() => setReason(r.code)} className={chip(reason === r.code)}>{r.label}</button>
          ))}
        </div>
      </div>
      <Field label={loop ? 'Note (required, goes to the R&D head)' : 'Note'}>
        <Input fieldSize="sm" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Field label="Book the days to">
        <Select fieldSize="sm" value={blame} onChange={(e) => setBlame(e.target.value)}>
          {teams.filter((t) => t.id !== 'management').map((t) => <option key={t.id} value={t.id}>{unitLabel(teams, t.id)}</option>)}
        </Select>
      </Field>
    </FormCard>
  );
}

/** Commitment change on a task or plan activity: a DATE_EXTENSION ask to the approver the rules pick (team lead or R&D head). */
function CommitForm({ w, onDone, onCancel }: FormProps) {
  const today = useStore((s) => s.demoToday);
  const [date, setDate] = useState(addDays(w.committed > today ? w.committed : today, 7));
  const [why, setWhy] = useState('');
  const approver = useStore((s) => dateChangeApprover(s, w, date));
  const self = useStore((s) => approver === s.currentPersonId);
  const approverName = useStore((s) => (approver === headId(s) ? 'R&D head' : s.people.find((p) => p.id === approver)?.name ?? ''));
  const problem = !date ? 'Pick a date' : date < today ? 'Date is in the past' : date === w.committed ? 'Same as committed' : !why.trim() ? 'Say why' : null;
  const submit = () => {
    const id = useStore.getState().raiseAsk({ kind: 'DATE_EXTENSION', title: w.title, ask: why.trim(), itemId: w.storeId, proposedDate: date });
    if (!id) return;
    toast(self ? `Committed date moved to ${fmtShort(date)}: ${w.title}` : `Date change to ${fmtShort(date)} sent to ${approverName}`);
    onDone();
  };
  return (
    <FormCard title="Change commitment" problem={problem} submit={self ? 'Apply new date' : 'Send for approval'} onSubmit={submit} onCancel={onCancel}>
      <Field label={`New committed date (now ${fmtShort(w.committed)})`} hint={self ? 'Applies now' : `Approver: ${approverName}`}>
        <Input fieldSize="sm" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Why">
        <Textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />
      </Field>
    </FormCard>
  );
}

function AssignForm({ w, onDone, onCancel }: FormProps) {
  const people = useStore((s) => s.people);
  const candidates = people.filter((p) => p.teamId === w.teamId && p.role !== 'HEAD');
  const [to, setTo] = useState(w.ownerIds[0] ?? '');
  const problem = !to ? 'Pick a person' : w.ownerIds.length === 1 && w.ownerIds[0] === to ? 'Already assigned' : null;
  const submit = () => {
    const st = useStore.getState();
    if (w.ref.kind === 'activity') st.assignActivity(w.ref.projectId, w.ref.activityId, to);
    else st.updateTask(w.storeId, { ownerIds: [to] });
    const after = findWorkItem(useStore.getState(), w.storeId);
    if (!after || after.ownerIds.join() !== to) return;
    toast(`Assigned to ${people.find((p) => p.id === to)?.name}: ${w.title}`);
    onDone();
  };
  return (
    <FormCard title="Reassign" problem={problem} submit="Reassign" onSubmit={submit} onCancel={onCancel}>
      <Field label="Assignee">
        <Select fieldSize="sm" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Choose…</option>
          {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
    </FormCard>
  );
}

function PriorityForm({ w, onDone, onCancel }: FormProps) {
  const [to, setTo] = useState<Priority>(w.priority);
  const [note, setNote] = useState('');
  const problem = to === w.priority ? 'Pick a different priority' : null;
  const submit = () => {
    if (!useStore.getState().setPriority(w.storeId, to, note.trim() || undefined)) return;
    toast(`Priority ${PRIORITY_LABEL[to].toLowerCase()}: ${w.title}`);
    onDone();
  };
  return (
    <FormCard title="Set priority" problem={problem} submit="Set priority" onSubmit={submit} onCancel={onCancel}>
      <div role="radiogroup" aria-label="Priority" className="flex flex-wrap gap-1.5">
        {PRIORITIES.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={to === p} onClick={() => setTo(p)} className={chip(to === p)}>{PRIORITY_LABEL[p]}</button>
        ))}
      </div>
      <Field label="Note">
        <Input fieldSize="sm" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormCard>
  );
}
