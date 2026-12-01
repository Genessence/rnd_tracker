// #/approvals: gate reviews. DQA (and team leads for CE / Proto / Tooling) see their co-approval queue; the R&D head
// sees gates awaiting the final decision. Queue rules: ./queue.ts. Actions go through store.decideException.
import { useMemo, useState } from 'react';
import { ReworkPicker } from '../gate/ReworkPicker';
import { ShieldCheck } from 'lucide-react';
import { approvalsBanner } from '../banners';
import { Link } from 'react-router-dom';
import { ActionBanner, Badge, button, cx, DECISION_STATUS, Drawer, EmptyState, GATE_OUTCOME, Input, PageHeader, Panel, RagDot, Segmented, Select, table, Textarea } from '../../design';
import { check } from '../../domain/access';
import { stageLabel } from '../../domain/gate';
import { addWorkingDays } from '../../lib/dates';
import { DeliverablesList } from '../gate/DeliverablesPanel';
import { ReasonList } from '../gate/GateWorkspace';
import { milestoneImpact } from '../../domain/health';
import { STAGE_LABEL, type Decision, type Exception, type ExceptionAction } from '../../domain/types';
import { fmtShort } from '../../lib/dates';
import { useExceptions, useHealthMap } from '../../store/selectors';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { approvalQueues, deliverableQueue, gateReadiness, gateState, reviewDates, validationContext, VIEWS, type ApprovalMode, type QueueView } from './queue';

/** Persona-aware: the head gets the final-decision queue, everyone else their co-approval queue. */
export function ApprovalsPage() {
  const me = useStore((s) => s.currentPersonId);
  const mode: ApprovalMode = useStore((s) => (s.people.find((p) => p.id === s.currentPersonId)?.role === 'HEAD' ? 'final' : 'co'));
  const decisions = useStore((s) => s.decisions);
  const projects = useStore((s) => s.projects);
  const people = useStore((s) => s.people);
  const cleared = useStore((s) => s.clearedExceptions);
  const teams = useStore((s) => s.teams);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const queues = useMemo(() => approvalQueues({ decisions }, me, mode), [decisions, me, mode]);
  const toReview = useMemo(() => deliverableQueue({ people, teams, tasks, projects, requests }, me), [people, teams, tasks, projects, requests, me]);
  const [picked, setPicked] = useState<QueueView | null>(null);
  const view = picked && (picked === 'deliverables' || queues[picked]) ? picked : VIEWS[mode][0].value;
  const [open, setOpen] = useState<string | null>(null);
  const rows = queues[view] ?? [];
  const name = (id?: string) => people.find((p) => p.id === id)?.name ?? '—';
  const openDecision = decisions.find((d) => d.id === open);

  return (
    <>
      <PageHeader title="Approvals" />
      {(() => {
        // Phase 05.1: co-approvers (DQA, team leads) see what waits for them; the head decides from the Control Tower.
        const b = mode === 'co' ? approvalsBanner({ deliverables: toReview.length, gates: queues.pending?.length ?? 0 }) : null;
        return b && <ActionBanner className="mb-4" tone={b.tone} icon={ShieldCheck} title={b.title} detail={b.detail}
          action={{ label: b.action, onClick: () => setPicked(toReview.length ? 'deliverables' : 'pending') }} />;
      })()}
      <div className="mb-4 overflow-x-auto">
        <Segmented label="Queue" value={view} onChange={setPicked}
          options={VIEWS[mode].map((v) => ({ value: v.value, label: <>{v.label} <span className="tabular-nums text-foreground-tertiary">{v.value === 'deliverables' ? toReview.length : queues[v.value]?.length ?? 0}</span></> }))} />
      </div>
      {view === 'deliverables' ? (
        toReview.length === 0 ? <Panel><EmptyState>{EMPTY.deliverables}</EmptyState></Panel> : (
          <div className="flex flex-col gap-4">
            {[...new Set(toReview.map((x) => x.project.id))].map((pid) => {
              const list = toReview.filter((x) => x.project.id === pid);
              const p = list[0].project;
              return (
                <Panel key={pid} title={<Link to={`/projects/${pid}?tab=gate`} className="hover:underline">{p.name}</Link>} count={list.length}>
                  <DeliverablesList project={p} rows={list.map((x) => x.row)} />
                </Panel>
              );
            })}
          </div>
        )
      ) : <Panel>
        {rows.length === 0 ? <EmptyState>{EMPTY[view]}</EmptyState> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead>
                <tr>
                  {['Project', 'Stage', 'Requested by', 'Requested', 'Reviewed', 'Readiness', 'Outstanding', 'Status'].map((h) => <th key={h} className={table.th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const p = projects.find((x) => x.id === d.projectId);
                  if (!p) return null;
                  const r = gateReadiness(d, p, { decisions, requests, tasks, teams, people });
                  const dates = reviewDates(d, cleared);
                  const reviewed = mode === 'co' ? dates.co : dates.final ?? dates.co;
                  return (
                    <tr key={d.id} className={cx(table.tr, 'cursor-pointer')} onClick={() => setOpen(d.id)}>
                      <td className={table.td}>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(d.id); }} className="text-left font-medium text-foreground hover:underline">{p.name}</button>
                      </td>
                      <td className={cx(table.td, 'whitespace-nowrap')}>{d.stage ? STAGE_LABEL[d.stage] : stageLabel(p)}{d.stage && p.stage !== d.stage && <span className="text-foreground-secondary"> · now {stageLabel(p)}</span>}</td>
                      <td className={cx(table.td, 'whitespace-nowrap')}>{name(d.raisedById)}</td>
                      <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{fmtShort(d.raisedOn)}</td>
                      <td className={cx(table.td, 'whitespace-nowrap tabular-nums text-foreground-secondary')}>{reviewed ? fmtShort(reviewed) : '—'}</td>
                      <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{r.total ? `${r.approved} / ${r.total} approved` : 'No checklist'}</td>
                      <td className={cx(table.td, 'tabular-nums')}>{r.outstanding}</td>
                      <td className={table.td}><GateStatus d={d} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>}
      <Drawer open={!!openDecision} onOpenChange={(o) => !o && setOpen(null)} title={openDecision?.title ?? 'Gate review'}
        meta={openDecision && <div><GateStatus d={openDecision} /></div>}
        footer={openDecision && <GateActions d={openDecision} mode={mode} />}>
        {openDecision && <GateDetail d={openDecision} />}
      </Drawer>
    </>
  );
}

const EMPTY: Record<QueueView, string> = {
  pending: 'No gates awaiting your approval.', returned: 'No gates returned for correction.', approved: 'No gates approved yet.',
  awaiting: 'No gates awaiting your decision.', withCo: 'No gates with a co-approver.', decided: 'No gate decisions yet.',
  deliverables: 'No deliverables awaiting your review.',
};

function GateStatus({ d }: { d: Decision }) {
  const g = gateState(d);
  return g.outcome ? <Badge tone={GATE_OUTCOME[g.outcome].tone}>{GATE_OUTCOME[g.outcome].label}</Badge> : <Badge tone={DECISION_STATUS[g.decision!].tone}>{g.label}</Badge>;
}

// ---- Detail -------------------------------------------------------------------------------------------------

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="flex flex-col gap-2"><h3 className="text-panel text-foreground">{title}</h3>{children}</section>;
}

function GateDetail({ d }: { d: Decision }) {
  const p = useStore((s) => s.projects.find((x) => x.id === d.projectId));
  const people = useStore((s) => s.people);
  const decisions = useStore((s) => s.decisions);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const today = useStore((s) => s.demoToday);
  const health = useHealthMap();
  if (!p) return <EmptyState>This project no longer exists.</EmptyState>;
  const r = gateReadiness(d, p, { decisions, requests, tasks, teams, people });
  const tests = validationContext(d, p);
  const previous = decisions.filter((x) => x.kind === 'GATE' && x.projectId === p.id && x.id !== d.id && x.status !== 'PENDING');
  const h = health.get(p.id);
  const impact = milestoneImpact(p, { tasks, requests, demoToday: today });
  const name = (id?: string) => people.find((x) => x.id === id)?.name ?? 'Unassigned';
  const row = 'flex min-h-9 items-start gap-2 border-b border-border py-2 text-table last:border-0';

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2 text-table">
        <dt className="text-foreground-secondary">Project</dt><dd><Link to={`/projects/${p.id}?tab=gate`} className="font-medium hover:underline">{p.name}</Link></dd>
        <dt className="text-foreground-secondary">Stage</dt><dd>{d.stage ? STAGE_LABEL[d.stage] : stageLabel(p)}{d.skipStage && ' · skip next stage'}</dd>
        <dt className="text-foreground-secondary">Requested</dt><dd><span className="tabular-nums">{fmtShort(d.raisedOn)}</span> by {name(d.raisedById)}</dd>
        {d.coApprovedBy && <><dt className="text-foreground-secondary">Co-approved</dt><dd>{name(d.coApprovedBy)}</dd></>}
        {d.outcome && <><dt className="text-foreground-secondary">Note</dt><dd>{d.outcome}</dd></>}
      </dl>

      <Section title={`Deliverables · ${r.approved} / ${r.total} approved`}>
        {r.total === 0 ? <p className="text-table text-foreground-secondary">No mandatory deliverables for this stage.</p> : (
          <div className="-mx-4"><DeliverablesList project={p} rows={r.deliverables} /></div>
        )}
        {r.missing.length > 0 && <ReasonList title="Missing" items={r.missing} />}
        {r.warnings.length > 0 && <ReasonList title="Also open (not blocking)" items={r.warnings} muted />}
      </Section>

      {tests.length > 0 && (
        <Section title="Validation and testing this stage">
          <ul>
            {tests.map((a) => (
              <li key={a.activityId} className={row}>
                <span className="min-w-0 flex-1"><span className="font-mono">{a.sNo}</span> {a.name}</span>
                <span className="shrink-0 text-meta tabular-nums text-foreground-secondary">{a.status === 'DONE' ? `done ${fmtShort(a.actualEnd ?? a.forecastEnd)}` : `due ${fmtShort(a.forecastEnd)}`}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Lessons and observations">
        {d.lessons ? <p className="whitespace-pre-wrap text-table">{d.lessons}</p> : <p className="text-table text-foreground-secondary">None recorded.</p>}
      </Section>

      <Section title="Previous gate decisions">
        {previous.length === 0 ? <p className="text-table text-foreground-secondary">None.</p> : (
          <ul>
            {previous.map((x) => (
              <li key={x.id} className={row}>
                <span className="min-w-0 flex-1">{x.stage ? STAGE_LABEL[x.stage] : x.title}{x.outcome && <span className="block text-meta text-foreground-secondary">{x.outcome}</span>}</span>
                <span className="shrink-0 text-meta tabular-nums text-foreground-secondary">{fmtShort(x.raisedOn)}</span>
                <GateStatus d={x} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Project">
        <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2 text-table">
          <dt className="text-foreground-secondary">Health</dt>
          <dd>{h ? <><RagDot rag={h.effective} showLabel /><span className="block text-meta text-foreground-secondary">{h.reason}</span></> : '—'}</dd>
          <dt className="text-foreground-secondary">Milestone</dt>
          <dd>
            {impact.milestone ?? '—'}
            {impact.committed && <span className="block text-meta tabular-nums text-foreground-secondary">
              Committed {fmtShort(impact.committed)}{impact.forecast && <> · forecast {fmtShort(impact.forecast)}</>}{impact.varianceDays ? ` · ${impact.varianceDays > 0 ? '+' : ''}${impact.varianceDays}d` : ''}
            </span>}
          </dd>
        </dl>
      </Section>
    </div>
  );
}

// ---- Actions ------------------------------------------------------------------------------------------------

type Act = { action: ExceptionAction; label: string; note: boolean; conditional?: boolean; danger?: boolean };
const CO_ACTS: Act[] = [{ action: 'DECIDE', label: 'Approve', note: false }, { action: 'PUSH_BACK', label: 'Return for correction', note: true }];
const HEAD_ACTS: Act[] = [
  { action: 'DECIDE', label: 'Go', note: false },
  { action: 'DECIDE', label: 'Conditional go', note: true, conditional: true },
  { action: 'HOLD', label: 'Hold', note: true },
  { action: 'RECYCLE', label: 'Recycle', note: true },
  { action: 'STOP', label: 'Stop', note: true, danger: true },
];

function GateActions({ d, mode }: { d: Decision; mode: ApprovalMode }) {
  const me = useStore((s) => s.currentPersonId);
  const decide = useStore((s) => s.decideException);
  const exceptions = useExceptions();
  // The R3 exception for this step (rules.ts): `R3:<id>:<approver>` for a co-approver, `R3:<id>` for the head.
  const ex: Exception | undefined = exceptions.find((e) => e.entityId === d.id && e.routedToId === me);
  // Primitive selector: '' allowed, otherwise the reason (a fresh verdict object per render would loop and blank the app).
  const why0 = useStore((s) => { if (!ex) return 'Not routed to you'; const v = check(s, me, 'resolveException', { exception: ex }); return v.ok ? '' : v.reason; });
  const verdict = why0 ? { ok: false as const, reason: why0 } : { ok: true as const };
  const stopOk = useStore((s) => check(s, me, 'stopProject').ok);
  const [pick, setPick] = useState<Act | null>(null);
  const [note, setNote] = useState('');
  const [rework, setRework] = useState<string[]>([]);
  if (!ex || d.status !== 'PENDING') return null;
  const acts = (mode === 'co' ? CO_ACTS : HEAD_ACTS).filter((a) => a.action !== 'STOP' || stopOk);
  const run = (a: Act, n: string) => {
    if (!decide(ex, a.action, n, a.conditional ? { conditional: true } : a.action === 'RECYCLE' ? { rework } : undefined)) return;
    toast(`${a.label}: ${d.title}`);
    setPick(null); setNote('');
  };
  const why = verdict.ok ? undefined : verdict.reason;

  if (pick?.conditional) return <ConditionsForm d={d} onCancel={() => setPick(null)} onSubmit={(conditions) => {
    if (!decide(ex, 'DECIDE', conditions.map((c) => c.text).join('; '), { conditional: true, conditions })) return;
    toast(`${pick.label}: ${d.title}`);
    setPick(null);
  }} />;
  if (pick) return (
    <form className="flex w-full flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) run(pick, note.trim()); }}>
      <Textarea rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note"
        placeholder={pick.action === 'PUSH_BACK' ? 'What must be corrected (required)' : pick.action === 'RECYCLE' ? 'What must be reworked? (required)' : 'Reason (required)'} />
      {pick.action === 'RECYCLE' && <ReworkPicker projectId={d.projectId} value={rework} onChange={setRework} />}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setPick(null); setNote(''); }} className={button('ghost')}>Cancel</button>
        <button type="submit" disabled={!note.trim()} className={button(pick.danger ? 'danger' : 'primary')}>{pick.label}</button>
      </div>
    </form>
  );
  return (
    <>
      {acts.map((a, i) => (
        <button key={a.label} type="button" disabled={!!why} title={why} onClick={() => (a.note ? setPick(a) : run(a, ''))}
          className={button(i === 0 ? 'primary' : a.danger ? 'danger' : 'secondary', undefined, 'md')}>{a.label}</button>
      )).reverse()}
    </>
  );
}

type Cond = { text: string; ownerId: string; due: string };
/** Conditional go: each condition becomes a follow-up task with an owner and due date, linked to the gate. */
function ConditionsForm({ d, onCancel, onSubmit }: { d: Decision; onCancel: () => void; onSubmit: (c: Cond[]) => void }) {
  const p = useStore((s) => s.projects.find((x) => x.id === d.projectId));
  const people = useStore((s) => s.people);
  const today = useStore((s) => s.demoToday);
  const fresh = (): Cond => ({ text: '', ownerId: p?.ownerId ?? '', due: addWorkingDays(today, 5) });
  const [rows, setRows] = useState<Cond[]>([fresh()]);
  const team = people.filter((x) => x.teamId === p?.teamId || x.id === p?.ownerId);
  const valid = rows.filter((r) => r.text.trim());
  const patch = (i: number, c: Partial<Cond>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...c } : r)));
  return (
    <form className="flex w-full flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (valid.length) onSubmit(valid.map((r) => ({ ...r, text: r.text.trim() }))); }}>
      {rows.map((r, i) => (
        <fieldset key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px_140px]">
          <legend className="sr-only">Condition {i + 1}</legend>
          <Input fieldSize="sm" autoFocus={i === rows.length - 1} aria-label={`Condition ${i + 1}`} placeholder="Condition to close (required)" value={r.text} onChange={(e) => patch(i, { text: e.target.value })} />
          <Select fieldSize="sm" aria-label={`Owner of condition ${i + 1}`} value={r.ownerId} onChange={(e) => patch(i, { ownerId: e.target.value })}>
            {team.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <Input fieldSize="sm" type="date" aria-label={`Due date of condition ${i + 1}`} value={r.due} min={today} onChange={(e) => patch(i, { due: e.target.value })} />
        </fieldset>
      ))}
      <div className="flex flex-wrap justify-between gap-2">
        <button type="button" onClick={() => setRows([...rows, fresh()])} className={button('ghost')}>Add condition</button>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={button('ghost')}>Cancel</button>
          <button type="submit" disabled={!valid.length} title={valid.length ? undefined : 'Record at least one condition'} className={button('primary')}>Conditional go</button>
        </div>
      </div>
    </form>
  );
}
