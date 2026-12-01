// Manufacturing stage-gate workspace (Phase 04, 4I): stage inspection, readiness with exact reasons, mandatory
// deliverables, request review, approval history. Rules come from src/domain/gate.ts (gateReadiness, gateTimeline);
// the screen computes none itself. The stage selector only inspects: the lifecycle stage moves through the gate engine.
import { useMemo, useState } from 'react';
import { Badge, button, cx, EmptyState, Field, GATE_OUTCOME, Panel, StatusBadge, Textarea } from '../../design';
import { canEditProject } from '../../domain/access';
import { canSkip, gateReadiness, gateTimeline, inspectableStages, isTrack, nextStage, stageLabel, type GateReadiness } from '../../domain/gate';
import { daysLostByReason } from '../../domain/ledger';
import { STAGE_LABEL, type Decision, type Project, type StageCode } from '../../domain/types';
import { fmtShort } from '../../lib/dates';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { DeliverablesList, usePersonName } from './DeliverablesPanel';

/** `stageFilter`: the header's "Inspect stage" choice (?stage=); one inspector for the whole workspace (Phase 05). */
export function GateWorkspace({ project: p, stageFilter }: { project: Project; stageFilter?: StageCode | '' }) {
  const s = useStore();
  const name = usePersonName();
  const stages = inspectableStages(p);
  const current = p.stage === 'ON_HOLD' ? p.heldFromStage ?? stages[0] : p.stage;
  const stage = stageFilter && stages.includes(stageFilter) ? stageFilter : current;
  const canEdit = canEditProject(s, s.currentPersonId, p) && !p.stopped;
  if (!stage) return <EmptyState>No stage to inspect on this project.</EmptyState>;
  const r = gateReadiness(p, stage, s);
  const isCurrent = stage === current;
  const pending = s.decisions.some((d) => d.kind === 'GATE' && d.projectId === p.id && d.status === 'PENDING');
  // The review panel lists what is missing next to its button; the overview does not repeat it then.
  const reviewListsMissing = isCurrent && canEdit && !pending && p.nextMilestone !== 'Project closed';

  if (!p.plan && !isTrack(p.stage)) return (
    <section className="card">
      <EmptyState action={canEdit && <button type="button" className={button('secondary')} onClick={() => s.instantiateProjectPlan(p.id)}>Build plan from template</button>}>
        No stage-gate plan on this project yet.
      </EmptyState>
    </section>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Overview r={r} name={name} showMissing={!reviewListsMissing} />
          <Panel title={`${r.label} gate deliverables`}
            actions={<span className="text-table tabular-nums"><span className={cx('font-semibold', r.mandatory.approved === r.mandatory.total && r.mandatory.total ? 'text-success' : 'text-foreground')}>{r.mandatory.approved}</span> / {r.mandatory.total} approved</span>}>
            <DeliverablesList project={p} rows={r.deliverables} canComplete={canEdit && isCurrent} />
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {isCurrent ? <ReviewPanel project={p} r={r} canEdit={canEdit} /> : (
            <Panel title="Gate review" bodyClassName="p-4 text-table text-foreground-secondary">{STAGE_LABEL[stage]} is not the current stage.</Panel>
          )}
          <History project={p} stage={stage} />
        </div>
      </div>
    </div>
  );
}

// ---- Overview: closures, readiness checklist, approvers, observations, previous decisions ---------------------

function Overview({ r, name, showMissing }: { r: GateReadiness; name: (id?: string) => string; showMissing: boolean }) {
  const passed = r.decisions.some((d) => d.outcomeKind === 'GO' || d.outcomeKind === 'CONDITIONAL_GO' || (!d.outcomeKind && d.status === 'DECIDED' && !d.approverId));
  const dates: [string, string | undefined][] = [['Planned', r.closure.planned], ['Committed', r.closure.committed], ['Forecast', r.closure.forecast], ['Actual', r.closure.actual]];
  const checks: [string, boolean, string][] = [
    ['Activities', r.activities.total > 0 && r.activities.done === r.activities.total, `${r.activities.done} / ${r.activities.total} done`],
    ['Deliverables done', r.mandatory.done === r.mandatory.total, `${r.mandatory.done} / ${r.mandatory.total}`],
    ['Deliverables approved', r.mandatory.approved === r.mandatory.total, `${r.mandatory.approved} / ${r.mandatory.total}`],
    ['Critical blockers', r.blockers.length === 0, r.blockers.length ? `${r.blockers.length} open` : 'None'],
  ];
  const coLabel = r.approvers.coApprover === 'dqa' ? 'DQA' : r.approvers.coApprover === 'TEAM_LEAD' ? 'Team lead' : null;
  return (
    <Panel title={`${r.label} gate readiness`} actions={<Badge tone={passed || r.ready ? 'success' : 'warning'}>{passed ? 'Gate passed' : r.ready ? 'Ready for review' : 'Not ready'}</Badge>} bodyClassName="flex flex-col gap-4 p-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {dates.map(([k, v]) => (
          <div key={k}><dt className="text-meta text-foreground-secondary">{k} closure</dt><dd className="text-table font-medium tabular-nums">{v ? fmtShort(v) : '–'}</dd></div>
        ))}
      </dl>
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2" aria-label="Readiness checklist">
        {checks.map(([k, ok, v]) => (
          <li key={k} className="flex min-h-8 items-center justify-between gap-2 border-b border-border text-table">
            <span>{k}</span><span className={cx('tabular-nums', ok ? 'text-success' : 'text-foreground')}>{v}</span>
          </li>
        ))}
      </ul>
      {showMissing && !passed && r.missing.length > 0 && <ReasonList title="Missing before review" items={r.missing} />}
      {r.warnings.length > 0 && <ReasonList title="Also open (not blocking)" items={r.warnings} muted />}
      <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2 text-table">
        <dt className="text-foreground-secondary">Approvers</dt>
        <dd>{coLabel ? <>{name(r.approvers.coApproverId)} ({coLabel}), then </> : null}{name(r.approvers.headId)} (R&amp;D head)</dd>
        <dt className="text-foreground-secondary">Observations</dt>
        <dd>{r.observations.length ? (
          <ul className="flex flex-col gap-1">{r.observations.map((o) => <li key={o.storeId}><span className="font-mono">{o.a.sNo}</span> {o.d.observation}</li>)}</ul>
        ) : <span className="text-foreground-secondary">None open</span>}</dd>
        <dt className="text-foreground-secondary">Previous decisions</dt>
        <dd>{r.decisions.filter((d) => d.status !== 'PENDING').length ? (
          <ul className="flex flex-col gap-1">{r.decisions.filter((d) => d.status !== 'PENDING').map((d) => <li key={d.id} className="flex flex-wrap items-center gap-2"><span className="tabular-nums">Requested {fmtShort(d.raisedOn)}</span><Outcome d={d} /></li>)}</ul>
        ) : <span className="text-foreground-secondary">None</span>}</dd>
      </dl>
    </Panel>
  );
}

export function ReasonList({ title, items, muted = false }: { title: string; items: string[]; muted?: boolean }) {
  return (
    <div>
      <h3 className="text-meta font-medium text-foreground-secondary">{title}</h3>
      <ul className={cx('mt-1 list-disc pl-5 text-table', muted ? 'text-foreground-secondary' : 'text-foreground')}>{items.map((m) => <li key={m}>{m}</li>)}</ul>
    </div>
  );
}

/** True outcome of a gate review (Recycle and Stop are not Hold); older reviews show Go / Not approved. */
export function Outcome({ d }: { d: Decision }) {
  if (d.outcomeKind) return <Badge tone={GATE_OUTCOME[d.outcomeKind].tone}>{GATE_OUTCOME[d.outcomeKind].label}</Badge>;
  if (d.status === 'PUSHED_BACK' && d.approverId) return <StatusBadge kind="decision" status={d.status}>Returned</StatusBadge>;
  return <StatusBadge kind="decision" status={d.status}>{d.status === 'PENDING' ? 'Pending' : d.status === 'DECIDED' ? 'Go' : 'Not approved'}</StatusBadge>;
}

// ---- Request review (team lead / owner / head) -------------------------------------------------------------------

function ReviewPanel({ project: p, r, canEdit }: { project: Project; r: GateReadiness; canEdit: boolean }) {
  const s = useStore();
  const name = usePersonName();
  const [skip, setSkip] = useState(false);
  const pending = r.decisions.find((d) => d.status === 'PENDING') ?? s.decisions.find((d) => d.kind === 'GATE' && d.projectId === p.id && d.status === 'PENDING');
  const next = nextStage(p.stage, p.stagePlan);
  const closed = p.nextMilestone === 'Project closed';
  // Lessons learned: pre-filled with this stage's top delay reasons from the ledger.
  const top = useMemo(() => {
    const inStage = new Set((p.plan ?? []).filter((a) => a.stage === p.stage).map((a) => `${p.id}:${a.activityId}`));
    const mine = s.dateChanges.filter((c) => inStage.has(c.entityId) || (c.entity === 'task' && s.tasks.find((t) => t.id === c.entityId)?.projectId === p.id));
    return daysLostByReason(mine).slice(0, 3).map((b) => `- ${s.reasonCodes.find((x) => x.code === b.key)?.label ?? b.key}: ${b.days}d over ${b.count} move${b.count === 1 ? '' : 's'}`).join('\n');
  }, [s.dateChanges, s.tasks, s.reasonCodes, p]);
  const [edited, setLessons] = useState<string | null>(null);
  const lessons = edited ?? (top ? `Top delays:\n${top}\nWhat we change next stage: ` : 'What we change next stage: ');
  const open = canEdit && !closed && !pending;

  return (
    <Panel title="Gate review" bodyClassName="p-4">
      <div className="text-table">
        {closed ? <p className="text-success">Closed</p>
          : p.stopped ? <p className="text-danger">Stopped by the R&amp;D head.</p>
          : p.onHold ? <p className="text-danger">On hold</p>
          : pending ? <p>Waiting for {pending.approverId ? name(pending.approverId) : 'R&D head'} since <span className="tabular-nums">{fmtShort(pending.raisedOn)}</span>.{pending.coApprovedBy && <> Approved by {name(pending.coApprovedBy)}.</>}</p>
          : r.ready ? <p className="text-success">Ready · next: {next ? STAGE_LABEL[next] : isTrack(p.stage) ? 'next step' : 'close project'}</p>
          : <p className="text-foreground-secondary">Not ready: {r.missing.length} {r.missing.length === 1 ? 'item' : 'items'} missing</p>}
      </div>
      {open && !r.ready && r.missing.length > 0 && <div className="mt-3"><ReasonList title="Missing before review" items={r.missing} /></div>}
      {open && r.ready && (
        <Field label="Lessons learned this stage" className="mt-4">
          <Textarea rows={5} value={lessons} onChange={(e) => setLessons(e.target.value)} />
        </Field>
      )}
      {open && r.ready && canSkip(p) && (
        <label className="mt-3 flex items-center gap-2 text-table">
          <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} className="accent-foreground" />
          Skip {next ? STAGE_LABEL[next] : ''} (R&amp;D head approves)
        </label>
      )}
      {open && (
        <button type="button" disabled={!r.ready} title={r.ready ? undefined : r.missing.join('; ')} className={button('primary', 'mt-4 w-full', 'md')}
          onClick={() => s.requestGate(p.id, lessons.replace(/(^|\n)What we change next stage: $/, ''), { skip }) && toast(`Gate review asked: ${stageLabel(p)}`)}>
          {p.onHold ? 'Fixed: ask for review again' : 'Request gate review'}
        </button>
      )}
    </Panel>
  );
}

// ---- Approval history -----------------------------------------------------------------------------------------

const DOT = { success: 'bg-success-indicator', warning: 'bg-warning-indicator', danger: 'bg-danger-indicator', neutral: 'bg-neutral-indicator' } as const;

export function History({ project: p, stage }: { project: Project; stage: StageCode }) {
  const decisions = useStore((s) => s.decisions);
  const tasks = useStore((s) => s.tasks);
  const cleared = useStore((s) => s.clearedExceptions);
  const name = usePersonName();
  const events = useMemo(() => gateTimeline(p, stage, { decisions, tasks }, cleared), [p, stage, decisions, tasks, cleared]);
  return (
    <Panel title="Approval history" bodyClassName="px-4 py-3">
      {events.length === 0 ? <p className="text-table text-foreground-secondary">No gate activity yet.</p> : (
        <ol className="flex flex-col gap-3">
          {[...events].reverse().map((e, i) => (
            <li key={i} className="flex gap-2 text-table">
              <span aria-hidden className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[e.tone ?? 'neutral'])} />
              <span className="min-w-0">
                <span className="block">{e.text}</span>
                <span className="block text-meta text-foreground-secondary"><span className="tabular-nums">{e.at ? fmtShort(e.at) : '–'}</span>{e.byId ? ` · ${name(e.byId)}` : ''}</span>
                {e.detail && <span className="mt-0.5 block whitespace-pre-wrap text-meta text-foreground-secondary">{e.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
