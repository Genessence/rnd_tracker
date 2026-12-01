// Team workspace panels that act on requests, approvals and the lead's queue. Every control is checked with the same
// check() the store action uses; refusals stay disabled with the reason as the title.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, button, cx, EmptyState, Panel, PriorityBadge, Segmented, Select, StatusBadge, table, TASK_STATUS, type Tone } from '../../design';
import { STAGE_LABEL } from '../../domain/types';
import { check, type Permission } from '../../domain/access';
import { describeException } from '../../domain/describe';
import { hasAcceptedCommitment, requestPhase } from '../../domain/requests';
import type { Exception, Person, Request } from '../../domain/types';
import { loadLabel, personLoadSummary, type PersonLoadSummary } from '../../domain/resources';
import { findWorkItem, isItemOpen, isItemOverdue, sortByPriorityThenDate, workItems, WORK_STATUS_LABEL, type WorkItem } from '../../domain/workitems';
import { useShallow } from 'zustand/react/shallow';
import { fmtShort } from '../../lib/dates';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { openWorkItem } from '../../store/ui';
import { unitLabel } from '../myday/labels';
import { MilestoneLabel } from '../project/views/ProjectList';
import type { ProjectRow } from '../project/views/rows';
import { ExceptionRow } from '../tower/TowerPage';
import {
  deliveryRejected, DEPENDENCY_FILTERS, dependencies, INCOMING_FILTERS, isCountered, matchesIncoming, recoveryActions,
  type Attention, type DependencyFilter, type IncomingFilter, type TeamView,
} from './model';

const reqLink = (id: string) => `/requests?id=${id}`;
/** '' when allowed, else the reason (a primitive, so the selector never loops). */
function useDenied(action: Permission, target: Parameters<typeof check>[3]) {
  return useStore((s) => { const v = check(s, s.currentPersonId, action, target); return v.ok ? '' : v.reason; });
}
function ActButton({ label, onClick, denied, primary }: { label: string; onClick: () => void; denied: string; primary?: boolean }) {
  return <button type="button" className={button('secondary', primary ? 'font-semibold' : undefined)} disabled={!!denied} title={denied || undefined} onClick={onClick}>{label}</button>;
}
const linkBtn = button('ghost');

// ---- Inline assignment --------------------------------------------------------------------------------------------
// Allocation context (4J): every picker shows each candidate's load this week (domain/resources personLoadSummary).
// One summary per person per state change, shared by every picker on the page.
let loadCache: { key: unknown[]; items: WorkItem[]; map: Map<string, PersonLoadSummary> } | null = null;
export function useLoadOf(): (personId: string) => PersonLoadSummary {
  const s = useStore(useShallow((st) => ({ tasks: st.tasks, projects: st.projects, requests: st.requests, demoToday: st.demoToday, settings: st.settings })));
  const key = [s.tasks, s.projects, s.requests, s.demoToday, s.settings];
  if (!loadCache || loadCache.key.some((k, i) => k !== key[i])) loadCache = { key, items: workItems(s), map: new Map() };
  const c = loadCache;
  return (id) => c.map.get(id) ?? c.map.set(id, personLoadSummary(s, id, c.items)).get(id)!;
}

/** Owner select: assigns an unassigned item, or with `from` moves that owner's share to someone else (other co-owners
 *  stay). Plain text (with the reason) when the viewer may not assign. History is recorded by the store action. */
export function AssignSelect({ w, candidates, from }: { w: WorkItem; candidates: Person[]; from?: string }) {
  const denied = useDenied('assignWorkItem', { item: w });
  const loadOf = useLoadOf();
  if (denied) return <span className={from ? 'text-foreground-secondary' : 'text-warning'} title={denied}>{from ? 'Lead only' : 'Unassigned'}</span>;
  const assign = (to: string) => {
    const st = useStore.getState();
    if (w.ref.kind === 'activity') st.assignActivity(w.ref.projectId, w.ref.activityId, to);
    else st.updateTask(w.storeId, { ownerIds: from ? [...new Set(w.ownerIds.map((o) => (o === from ? to : o)))] : [to] });
    if (findWorkItem(useStore.getState(), w.storeId)?.ownerIds.includes(to)) toast(`${from ? 'Reassigned' : 'Assigned'} to ${candidates.find((p) => p.id === to)?.name}: ${w.title}`);
  };
  return (
    <Select fieldSize="sm" aria-label={`${from ? 'Reassign' : 'Assign'} ${w.title}`} value="" className="w-auto max-w-[220px]" onClick={(e) => e.stopPropagation()} onChange={(e) => e.target.value && assign(e.target.value)}>
      <option value="">{from ? 'Reassign to…' : 'Assign…'}</option>
      {candidates.filter((p) => p.id !== from).map((p) => { const l = loadOf(p.id); return <option key={p.id} value={p.id}>{p.name} · {loadLabel(l)}{l.over ? ' · over' : ''}</option>; })}
    </Select>
  );
}

// ---- Rebalance (4J): one person's open work, reassigned item by item ------------------------------------------------
export function RebalancePanel({ person, members, items, onClose }: { person: Person; members: Person[]; items: WorkItem[]; onClose: () => void }) {
  const today = useStore((s) => s.demoToday);
  const l = useLoadOf()(person.id);
  const mine = sortByPriorityThenDate(items.filter((w) => isItemOpen(w) && w.ownerIds.includes(person.id)));
  return (
    <Panel title={`${person.name}: open work`} count={mine.length} aria-label="Rebalance" actions={
      <>
        <span className={cx('text-meta tabular-nums', l.over ? 'text-danger' : 'text-foreground-secondary')}>{l.points}/{l.capacity} pts this week · {l.projects} projects</span>
        <button type="button" className={button('ghost')} onClick={onClose}>Close</button>
      </>
    }>
      {mine.length === 0 ? <EmptyState>No open work.</EmptyState> : (
        <div className={cx(table.wrap, 'max-h-[640px] overflow-y-auto')}>
          <table className={table.table} aria-label={`${person.name}'s open work`}>
            <thead>
              <tr>
                <th className={table.th}>Work item</th>
                <th className={table.th}>Due</th>
                <th className={cx(table.th, 'text-right')}>Points</th>
                <th className={table.th}>Reassign</th>
              </tr>
            </thead>
            <tbody className="[&>tr:last-child>td]:border-b-0">
              {mine.map((w) => (
                <tr key={w.key} className={table.tr}>
                  <td className={cx(table.td, 'min-w-[220px]')}>
                    <button type="button" onClick={() => openWorkItem(w.storeId)} className="text-left font-medium hover:underline">{w.title}</button>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-foreground-secondary">
                      <span>{w.projectName ?? (w.supportsRequestId ? 'Support work' : 'No project')}{w.stage && ` · ${STAGE_LABEL[w.stage]}`}</span>
                      <PriorityBadge priority={w.priority} />
                      {w.status !== 'OPEN' && <Badge tone={TASK_STATUS[w.status].tone}>{WORK_STATUS_LABEL[w.status]}</Badge>}
                    </div>
                  </td>
                  <td className={cx(table.td, 'whitespace-nowrap tabular-nums', isItemOverdue(w, today) && 'text-danger')}>{fmtShort(w.forecast)}</td>
                  <td className={cx(table.td, 'text-right tabular-nums')}>{w.points}</td>
                  <td className={cx(table.td, 'whitespace-nowrap')}><AssignSelect w={w} candidates={members} from={person.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

// ---- Request actions ----------------------------------------------------------------------------------------------
/** One-click steps run here; steps that need a date or a reason open the request drawer. */
export function RequestActions({ r, side }: { r: Request; side: 'receiver' | 'requester' }) {
  const st = useStore.getState;
  const ack = useDenied('acknowledgeRequest', { request: r });
  const deliver = useDenied('deliverRequest', { request: r });
  const accept = useDenied('acceptRequest', { request: r });
  const confirm = useDenied('confirmDelivery', { request: r });
  const ph = requestPhase(r);
  const run = (ok: boolean, text: string) => { if (ok) toast(text); };
  const open = (label: string) => <Link to={reqLink(r.id)} className={button('secondary')}>{label}</Link>;
  if (side === 'receiver') {
    if (ph === 'AWAITING_ACK') return <ActButton primary label="Acknowledge" denied={ack} onClick={() => run(st().acknowledgeRequest(r.id), `Acknowledged: ${r.title}`)} />;
    if (deliveryRejected(r)) return open('Review rejection');
    if (ph === 'AWAITING_COMMITMENT') return open(isCountered(r) ? 'Respond to counter' : 'Propose date');
    if (ph === 'AWAITING_ACCEPTANCE') return open('Propose again');
    if (ph === 'ACCEPTED') return (
      <>
        <ActButton label="Mark delivered" denied={deliver} onClick={() => run(st().deliverRequest(r.id), `Delivered: ${r.title}`)} />
        {open('Revise')}
      </>
    );
    return open('Open');
  }
  if (ph === 'AWAITING_ACCEPTANCE') return (
    <>
      <ActButton primary label="Accept" denied={accept} onClick={() => run(st().acceptRequest(r.id), `Accepted ${fmtShort(r.committedDate!)}: ${r.title}`)} />
      {open('Counter')}
    </>
  );
  if (ph === 'AWAITING_RECEIPT') return (
    <>
      <ActButton primary label="Confirm receipt" denied={confirm} onClick={() => run(st().confirmDelivery(r.id, true), `Received: ${r.title}`)} />
      {open('Not received')}
    </>
  );
  return open('Open');
}

/** Receiving lead turns the request into an internal task for one engineer (allocateSupportWork). */
function AllocateControl({ r, engineers }: { r: Request; engineers: Person[] }) {
  const denied = useDenied('assignWorkItem', { teamId: r.toId });
  const [picking, setPicking] = useState(false);
  if (!picking) return <ActButton label="Allocate" denied={denied} onClick={() => setPicking(true)} />;
  return (
    <Select fieldSize="sm" autoFocus aria-label={`Allocate ${r.title}`} value="" className="w-auto max-w-[160px]" onBlur={() => setPicking(false)}
      onChange={(e) => {
        const id = e.target.value && useStore.getState().allocateSupportWork(r.id, e.target.value);
        if (id) toast(`Allocated to ${engineers.find((p) => p.id === e.target.value)?.name}: ${r.title}`);
        setPicking(false);
      }}>
      <option value="">Allocate to…</option>
      {engineers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </Select>
  );
}

/** Proposed or accepted date (a proposal is not a commitment), else what was asked for. */
function CommitmentCell({ r }: { r: Request }) {
  if (!r.committedDate) return <span className="text-foreground-secondary">None yet</span>;
  return (
    <span className="flex flex-col">
      <span className="tabular-nums">{fmtShort(r.committedDate)}</span>
      <span className="text-meta text-foreground-secondary">{hasAcceptedCommitment(r) ? 'Accepted' : 'Proposed'}</span>
    </span>
  );
}

// ---- Incoming requests (supporting R&D lead's main queue) ----------------------------------------------------------
export function IncomingRequests({ teamId, requests, items, rows, compact }: {
  teamId: string; requests: Request[]; items: WorkItem[]; rows: Map<string, ProjectRow>; compact?: boolean;
}) {
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const today = useStore((s) => s.demoToday);
  const [f, setF] = useState<IncomingFilter>('open');
  const engineers = useMemo(() => people.filter((p) => p.teamId === teamId && p.role === 'ENGINEER'), [people, teamId]);
  const count = (x: IncomingFilter) => requests.filter((r) => matchesIncoming(r, x, today)).length;
  const shown = requests.filter((r) => matchesIncoming(r, f, today));
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  return (
    <Panel title="Incoming requests" count={count('open')} aria-label="Incoming requests">
      <div className="border-b border-border px-4 py-2">
        <Select fieldSize="sm" aria-label="Incoming filter" className="w-auto sm:hidden" value={f} onChange={(e) => setF(e.target.value as IncomingFilter)}>
          {INCOMING_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label} ({count(o.value)})</option>)}
        </Select>
        <Segmented<IncomingFilter> label="Incoming filter" className="hidden max-w-full overflow-x-auto sm:inline-flex" value={f} onChange={setF}
          options={INCOMING_FILTERS.map((o) => ({ value: o.value, label: <>{o.label} <span className="tabular-nums text-foreground-tertiary">{count(o.value)}</span></> }))} />
      </div>
      {shown.length === 0 ? <EmptyState>No requests in this view.</EmptyState> : (
        <div className={cx(table.wrap, compact && 'max-h-[480px] overflow-y-auto')}>
          <table className={table.table} aria-label="Incoming requests">
            <thead>
              <tr>
                <th className={table.th}>Request</th>
                <th className={table.th}>From</th>
                <th className={table.th}>Needed by</th>
                <th className={table.th}>Commitment</th>
                <th className={table.th}>Phase</th>
                <th className={table.th}>Milestone</th>
                <th className={cx(table.th, 'text-right')}>Next step</th>
              </tr>
            </thead>
            <tbody className="[&>tr:last-child>td]:border-b-0">
              {shown.map((r) => {
                const row = r.projectId ? rows.get(r.projectId) : undefined;
                const work = items.filter((w) => w.supportsRequestId === r.id);
                const open = requestPhase(r) !== 'CLOSED' && requestPhase(r) !== 'CANCELLED';
                return (
                  <tr key={r.id} className={table.tr}>
                    <td className={cx(table.td, 'min-w-[220px] max-w-[320px]')}>
                      <Link to={reqLink(r.id)} className="block truncate font-medium hover:underline" title={r.title}>{r.title}</Link>
                      <div className="truncate text-meta text-foreground-secondary" title={r.blocks}><span className="font-mono">{r.id}</span> · Blocks {r.blocks}</div>
                      {work.map((w) => (
                        <button key={w.key} type="button" onClick={() => openWorkItem(w.storeId)} className="mt-1 flex max-w-full items-center gap-2 text-left text-meta hover:underline" title="Support work">
                          <span className="truncate">Support: {w.ownerIds.map(name).join(', ') || 'Unassigned'}</span>
                          <Badge tone={TASK_STATUS[w.status].tone}>{WORK_STATUS_LABEL[w.status]}</Badge>
                        </button>
                      ))}
                    </td>
                    <td className={cx(table.td, 'min-w-[120px] max-w-[180px]')}>
                      <div className="truncate">{unitLabel(teams, r.fromTeamId)}</div>
                      {row && <Link to={`/projects/${row.p.id}`} className="block truncate text-meta text-foreground-secondary hover:underline">{row.p.name}</Link>}
                    </td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{r.requestedDate ? fmtShort(r.requestedDate) : <span className="text-foreground-secondary">Not set</span>}</td>
                    <td className={cx(table.td, 'whitespace-nowrap')}><CommitmentCell r={r} /></td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>
                      <StatusBadge kind="phase" status={requestPhase(r)} />
                      {isCountered(r) && <div className="text-meta text-foreground-secondary">Countered</div>}
                      {deliveryRejected(r) && <div className="text-meta text-danger">Delivery rejected</div>}
                    </td>
                    <td className={cx(table.td, 'min-w-[140px] max-w-[180px]')}>{row ? <MilestoneLabel r={row} /> : <span className="text-foreground-secondary">No project</span>}</td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>
                      <div className="flex items-center justify-end gap-2">
                        <RequestActions r={r} side="receiver" />
                        {open && r.status !== 'DONE' && <AllocateControl r={r} engineers={engineers} />}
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

// ---- Dependencies -------------------------------------------------------------------------------------------------
export function Dependencies({ teamId }: { teamId: string }) {
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const today = useStore((s) => s.demoToday);
  const [f, setF] = useState<DependencyFilter>('waiting');
  const lists = useMemo(() => new Map(DEPENDENCY_FILTERS.map((o) => [o.value, dependencies(requests, teamId, o.value, today)])), [requests, teamId, today]);
  const shown = lists.get(f)!;
  return (
    <Panel title="Dependencies" aria-label="Dependencies" actions={
      <Select fieldSize="sm" aria-label="Dependency filter" className="w-auto" value={f} onChange={(e) => setF(e.target.value as DependencyFilter)}>
        {DEPENDENCY_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label} ({lists.get(o.value)!.length})</option>)}
      </Select>
    }>
      {shown.length === 0 ? <EmptyState>No requests in this view.</EmptyState> : (
        <ul className="max-h-[420px] overflow-y-auto">
          {shown.map((r) => {
            const other = r.fromTeamId === teamId ? r.toId : r.fromTeamId;
            return (
              <li key={r.id} className="flex items-start gap-3 border-b border-border px-4 py-2 last:border-0">
                <div className="min-w-0 flex-1">
                  <Link to={reqLink(r.id)} className="block truncate text-table font-medium hover:underline" title={r.title}>{r.title}</Link>
                  <div className="flex flex-wrap items-center gap-x-2 text-meta text-foreground-secondary">
                    <span>{r.fromTeamId === teamId ? 'To' : 'From'} {unitLabel(teams, other)}</span>
                    {r.committedDate && <span className="tabular-nums">{hasAcceptedCommitment(r) ? 'Accepted' : 'Proposed'} {fmtShort(r.committedDate)}</span>}
                  </div>
                </div>
                <StatusBadge kind="phase" status={requestPhase(r)} className="shrink-0" />
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ---- Approvals ----------------------------------------------------------------------------------------------------
export function Approvals({ teamId, approvals }: { teamId: string; approvals: Exception[] }) {
  const s = useStore();
  const recovery = recoveryActions(s.tasks, teamId);
  const person = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
  const team = (id: string) => unitLabel(s.teams, id);
  return (
    <Panel title="Approvals" count={approvals.length} aria-label="Approvals">
      {approvals.length === 0 ? <EmptyState>No pending approvals.</EmptyState> : (
        <ul>
          {approvals.map((e) => {
            const f = describeException(e, s);
            return <ExceptionRow key={e.id} ex={{ ...e, title: f.title }} team={team(f.teamId)} raisedBy={f.decision?.raisedById} person={person} compact />;
          })}
        </ul>
      )}
      {recovery.length > 0 && (
        <>
          <h3 className="border-y border-border bg-background-secondary px-4 py-2 text-table font-medium">Recovery actions <span className="tabular-nums font-normal text-foreground-tertiary">{recovery.length}</span></h3>
          <ul>
            {recovery.map((t) => (
              <li key={t.id} className="flex items-center gap-3 border-b border-border px-4 py-2 last:border-0">
                <button type="button" onClick={() => openWorkItem(t.id)} className="min-w-0 flex-1 truncate text-left text-table font-medium hover:underline">{t.title}</button>
                <span className="shrink-0 text-meta tabular-nums text-foreground-secondary">Due {fmtShort(t.forecastDate)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

// ---- Needs attention ----------------------------------------------------------------------------------------------
const KIND: Record<Attention['kind'], { label: string; tone: Tone }> = {
  approval: { label: 'Approval', tone: 'warning' }, recovery: { label: 'Recovery plan', tone: 'warning' },
  incoming: { label: 'Incoming', tone: 'info' }, accept: { label: 'Date proposed', tone: 'info' }, receipt: { label: 'Delivered', tone: 'info' },
  gate: { label: 'Gate ready', tone: 'success' }, overload: { label: 'Overload', tone: 'danger' },
  overdue: { label: 'Overdue', tone: 'danger' }, unassigned: { label: 'Unassigned', tone: 'warning' },
};
/** Long kinds are capped here; the full list is one click away in Team tasks. */
const CAP = 5;
const CAPPED: Attention['kind'][] = ['overdue', 'unassigned', 'accept', 'incoming'];

export function NeedsAttention({ queue, candidates, go }: { queue: Attention[]; candidates: Person[]; go: (view: TeamView, patch?: Record<string, string>) => void }) {
  const s = useStore();
  const teams = s.teams;
  const shown: Attention[] = [];
  const seen: Partial<Record<Attention['kind'], number>> = {};
  for (const a of queue) {
    const n = (seen[a.kind] = (seen[a.kind] ?? 0) + 1);
    if (CAPPED.includes(a.kind) && n > CAP) continue;
    shown.push(a);
  }
  const more = (k: Attention['kind']) => Math.max(0, (seen[k] ?? 0) - CAP);
  const decide = useStore((x) => x.decideException);

  const row = (a: Attention) => {
    let title: string; let meta: string | null = null; let actions: JSX.Element;
    switch (a.kind) {
      case 'approval': {
        const f = describeException(a.exception, s);
        title = f.title; meta = f.ask;
        const d = a.decision;
        actions = d.kind === 'DATE_EXTENSION' && d.proposedDate
          ? <><ApproveButton ex={a.exception} label={`Approve ${fmtShort(d.proposedDate)}`} onApprove={() => decide(a.exception, 'DECIDE', '') && toast(`Approved ${fmtShort(d.proposedDate!)}: ${f.title}`)} />
            <button type="button" className={linkBtn} onClick={() => go('approvals')}>Review</button></>
          : <button type="button" className={button('secondary')} onClick={() => go('approvals')}>Review</button>;
        break;
      }
      case 'recovery': {
        title = a.task.title; meta = `Due ${fmtShort(a.task.forecastDate)}`;
        // A rebalance follow-up (REBALANCE) points at a person: open their work in Workload.
        const pid = a.task.followUpOf && s.people.some((p) => p.id === a.task.followUpOf) ? a.task.followUpOf : '';
        actions = pid
          ? <><button type="button" className={button('secondary')} onClick={() => go('workload', { assignee: pid })}>Rebalance</button>
            <button type="button" className={linkBtn} onClick={() => openWorkItem(a.task.id)}>Open follow-up</button></>
          : <button type="button" className={button('secondary')} onClick={() => openWorkItem(a.task.id)}>Open follow-up</button>;
        break;
      }
      case 'incoming': case 'accept': case 'receipt': {
        const r = a.request;
        title = r.title;
        meta = a.kind === 'incoming' ? `From ${unitLabel(teams, r.fromTeamId)}${r.requestedDate ? ` · needed ${fmtShort(r.requestedDate)}` : ''}`
          : `${unitLabel(teams, r.toId)}${r.committedDate ? ` · ${a.kind === 'accept' ? 'proposes' : 'committed'} ${fmtShort(r.committedDate)}` : ''}`;
        actions = <RequestActions r={r} side={a.kind === 'incoming' ? 'receiver' : 'requester'} />;
        break;
      }
      case 'gate':
        title = `${a.project.name}: gate checklist complete`;
        actions = <Link to={`/projects/${a.project.id}?tab=gate`} className={button('secondary')}>Request gate review</Link>;
        break;
      case 'overload':
        title = describeException(a.exception, s).title;
        meta = a.exception.detail;
        actions = <button type="button" className={button('secondary')} onClick={() => go('workload', { assignee: a.exception.entityId })}>Rebalance</button>;
        break;
      case 'overdue': case 'unassigned': {
        const w = a.item;
        title = w.title;
        meta = `${w.projectName ?? 'No project'} · due ${fmtShort(w.forecast)}`;
        actions = (
          <>
            {a.kind === 'unassigned' && <AssignSelect w={w} candidates={candidates} />}
            <button type="button" className={a.kind === 'overdue' ? button('secondary') : linkBtn} onClick={() => openWorkItem(w.storeId)}>Open</button>
          </>
        );
        break;
      }
    }
    return (
      <li key={a.key} className="flex flex-col gap-2 border-b border-border px-4 py-2 last:border-0 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Badge tone={KIND[a.kind].tone} className="mt-0.5 shrink-0">{KIND[a.kind].label}</Badge>
          <div className="min-w-0">
            <div className="truncate text-table font-medium" title={title}>{title}</div>
            {meta && <div className="truncate text-meta text-foreground-secondary">{meta}</div>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      </li>
    );
  };

  return (
    <Panel title="Needs attention" count={queue.length} aria-label="Needs attention">
      {shown.length === 0 ? <EmptyState>Nothing needs attention.</EmptyState> : <ul>{shown.map(row)}</ul>}
      {CAPPED.some((k) => more(k) > 0) && (
        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-2">
          {more('incoming') > 0 && <button type="button" className={linkBtn} onClick={() => go('requests')}>All {seen.incoming} incoming</button>}
          {more('accept') > 0 && <button type="button" className={linkBtn} onClick={() => go('requests')}>All {seen.accept} proposed dates</button>}
          {more('overdue') > 0 && <button type="button" className={linkBtn} onClick={() => go('tasks', { win: 'overdue' })}>All {seen.overdue} overdue</button>}
          {more('unassigned') > 0 && <button type="button" className={linkBtn} onClick={() => go('tasks', { win: 'all', unassigned: '1' })}>All {seen.unassigned} unassigned</button>}
        </div>
      )}
    </Panel>
  );
}

function ApproveButton({ ex, label, onApprove }: { ex: Exception; label: string; onApprove: () => void }) {
  const denied = useDenied('resolveException', { exception: ex });
  return <ActButton primary label={label} denied={denied} onClick={onApprove} />;
}
