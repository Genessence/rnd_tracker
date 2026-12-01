// Gate deliverables (Phase 04, 4H): execution (Done) and technical approval side by side, simulated evidence,
// submit / approve / return per permission. Used by the project gate workspace and the Approvals drawer.
import { Check, FileText, Link2, Paperclip } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge, button, cx, DELIVERABLE_STATUS, Input, Segmented, Select, SimulatedTag, StatusBadge, Textarea } from '../../design';
import { check } from '../../domain/access';
import { BEFORE_TRACKING, deliverableOf, fmtBytes, SAMPLE_DOCS, SEED_BY } from '../../domain/deliverables';
import type { DeliverableRow } from '../../domain/gate';
import { findWorkItem } from '../../domain/workitems';
import type { Evidence, Project } from '../../domain/types';
import { fmtShort } from '../../lib/dates';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';

export const usePersonName = () => {
  const people = useStore((s) => s.people);
  return (id?: string) => (!id ? 'Unassigned' : id === SEED_BY ? BEFORE_TRACKING : people.find((p) => p.id === id)?.name ?? BEFORE_TRACKING);
};

const KIND_ICON = { file: Paperclip, link: Link2, sample: FileText } as const;

/** Current evidence (superseded items are listed in the revision history). `onRemove` / `onReplace`: per-item actions
 *  while the deliverable is pending or returned. */
export function EvidenceList({ evidence, onRemove, onReplace }: { evidence?: Evidence[]; onRemove?: (i: number) => void; onReplace?: (i: number) => void }) {
  const name = usePersonName();
  const live = (evidence ?? []).map((e, i) => ({ e, i })).filter(({ e }) => !e.supersededAt);
  if (!live.length) return <span className="text-meta text-foreground-secondary">No evidence</span>;
  return (
    <ul className="flex flex-col gap-1">
      {live.map(({ e, i }) => {
        const Icon = KIND_ICON[e.kind];
        return (
          <li key={i} className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-meta text-foreground-secondary">
            <Icon size={12} aria-hidden className="shrink-0" />
            <span className="min-w-0 truncate font-mono text-foreground" title={e.kind === 'link' ? e.ref : e.name}>{e.name}</span>
            <span className="shrink-0">{[e.kind === 'sample' ? 'sample' : e.kind, fmtBytes(e.size)].filter(Boolean).join(' · ')} · {name(e.addedById)} {fmtShort(e.addedAt)}{e.submittedRev ? ` · rev ${e.submittedRev}` : ''}</span>
            {onReplace && <button type="button" className="underline hover:no-underline" aria-label={`Replace ${e.name}`} onClick={() => onReplace(i)}>Replace</button>}
            {onRemove && <button type="button" className="underline hover:no-underline" aria-label={`${e.submittedRev ? 'Withdraw' : 'Remove'} ${e.name}`} onClick={() => onRemove(i)}>{e.submittedRev ? 'Withdraw' : 'Remove'}</button>}
          </li>
        );
      })}
    </ul>
  );
}

const EVENT_LABEL: Record<string, string> = {
  SUBMITTED: 'Submitted', APPROVED: 'Approved', RETURNED: 'Returned', EVIDENCE_ADDED: 'Evidence added',
  EVIDENCE_REMOVED: 'Evidence removed', EVIDENCE_SUPERSEDED: 'Evidence withdrawn', REWORK: 'Returned for rework',
};

/** Revision history: every review event and every piece of evidence ever submitted, including withdrawn items. */
function RevisionHistory({ d }: { d: NonNullable<ReturnType<typeof deliverableOf>> }) {
  const name = usePersonName();
  if (!d.history.length) return null;
  const old = (d.evidence ?? []).filter((e) => e.supersededAt);
  return (
    <details className="text-meta text-foreground-secondary">
      <summary className="cursor-pointer select-none text-foreground">History ({d.history.length})</summary>
      <ol className="mt-1 flex flex-col gap-0.5">
        {d.history.map((h, i) => (
          <li key={i}><span className="tabular-nums">{h.at ? fmtShort(h.at) : '–'}</span> · {EVENT_LABEL[h.action] ?? h.action}{h.revision ? ` · rev ${h.revision}` : ''} · {name(h.byId)}{h.note ? `: ${h.note}` : ''}</li>
        ))}
      </ol>
      {old.length > 0 && <p className="mt-1">Withdrawn evidence kept on record: {old.map((e) => `${e.name} (rev ${e.submittedRev})`).join(', ')}</p>}
    </details>
  );
}

type EvKind = 'sample' | 'file' | 'link';

/** Simulated evidence: a predefined sample, a local file's name / size / type (never its content), or link text. */
export function EvidenceForm({ storeId, onDone, replaceIndex }: { storeId: string; onDone: () => void; replaceIndex?: number }) {
  const addEv = useStore((s) => s.addEvidence);
  const replaceEv = useStore((s) => s.replaceEvidence);
  const add = (id: string, ev: Parameters<typeof addEv>[1]) => (replaceIndex == null ? addEv(id, ev) : replaceEv(id, replaceIndex, ev));
  const [kind, setKind] = useState<EvKind>('sample');
  const [sample, setSample] = useState(SAMPLE_DOCS[0].id);
  const [url, setUrl] = useState('');
  const done = (ok: boolean, label: string) => { if (ok) { toast(`${replaceIndex == null ? 'Evidence added' : 'Evidence replaced'}: ${label}`); onDone(); } };
  return (
    <div className="flex w-full flex-col gap-2 rounded-input border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Evidence type" value={kind} onChange={setKind}
          options={[{ value: 'sample', label: 'Sample document' }, { value: 'file', label: 'File reference' }, { value: 'link', label: 'Link' }]} />
        <SimulatedTag label="Simulated: metadata only, nothing uploaded" />
      </div>
      {kind === 'sample' && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const d = SAMPLE_DOCS.find((x) => x.id === sample)!; done(add(storeId, { kind: 'sample', name: d.name, ref: d.id }), d.name); }}>
          <Select fieldSize="sm" aria-label="Sample document" value={sample} onChange={(e) => setSample(e.target.value)} className="min-w-0 flex-1">
            {SAMPLE_DOCS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <button type="submit" className={button('secondary')}>Add sample</button>
        </form>
      )}
      {kind === 'file' && (
        <label className="flex flex-col gap-1 text-meta text-foreground-secondary">
          Choose a local file: only its name, size and type are recorded
          <input type="file" aria-label="Choose file" className="text-table text-foreground file:mr-3 file:rounded-input file:border file:border-border file:bg-surface file:px-2 file:py-1"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) done(add(storeId, { kind: 'file', name: f.name, size: f.size, ref: f.type || 'unknown' }), f.name);
              e.target.value = '';
            }} />
        </label>
      )}
      {kind === 'link' && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); done(add(storeId, { kind: 'link', name: '', ref: url }), url); }}>
          <Input fieldSize="sm" type="url" aria-label="Document link" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} className="min-w-0 flex-1" />
          <button type="submit" disabled={!url.trim()} className={button('secondary')}>Add link</button>
        </form>
      )}
      <div><button type="button" onClick={onDone} className={button('ghost')}>Cancel</button></div>
    </div>
  );
}

/** Deliverable rows with per-permission actions. `canComplete`: show "Mark done" (project edit right, as before). */
export function DeliverablesList({ project: p, rows, canComplete = false, empty = 'No mandatory deliverables in this stage.' }: {
  project: Project; rows: DeliverableRow[]; canComplete?: boolean; empty?: ReactNode;
}) {
  if (!rows.length) return <p className="px-4 py-3 text-table text-foreground-secondary">{empty}</p>;
  return <ul>{rows.map((r) => <DeliverableItem key={r.storeId} project={p} row={r} canComplete={canComplete} />)}</ul>;
}

function DeliverableItem({ project: p, row: { a, d, storeId }, canComplete }: { project: Project; row: DeliverableRow; canComplete: boolean }) {
  const name = usePersonName();
  const today = useStore((s) => s.demoToday);
  const complete = useStore((s) => s.completeTask);
  const submit = useStore((s) => s.submitDeliverable);
  const review = useStore((s) => s.reviewDeliverable);
  const removeEv = useStore((s) => s.removeEvidence);
  const allTasks = useStore((s) => s.tasks);
  const meId = useStore((s) => s.currentPersonId);
  const corrective = allTasks.filter((t) => t.followUpOf === storeId && t.activityId === storeId);
  const [replaceIndex, setReplaceIndex] = useState<number | undefined>();
  // Primitive selectors only ('' = allowed, else the reason).
  const editWhy = useStore((s) => { const v = check(s, s.currentPersonId, 'updateWorkItem', { item: findWorkItem(s, storeId) }); return v.ok ? '' : v.reason; });
  const reviewWhy = useStore((s) => { const v = check(s, s.currentPersonId, 'reviewDeliverable', { item: findWorkItem(s, storeId), project: p }); return v.ok ? '' : v.reason; });
  const [form, setForm] = useState<'evidence' | 'return' | null>(null);
  const [obs, setObs] = useState('');
  const done = a.status === 'DONE';
  const late = !done && a.forecastEnd < today;
  const label = `${a.sNo} ${a.name}`;
  const st = DELIVERABLE_STATUS[d.status];
  const canEvidence = !p.stopped && !editWhy && (d.status === 'PENDING' || d.status === 'RETURNED');
  const canSubmit = canEvidence && !!d.evidence?.some((e) => !e.supersededAt);
  const openCorr = corrective.filter((t) => t.status !== 'DONE');
  const canReview = !p.stopped && !reviewWhy && d.status === 'SUBMITTED';

  return (
    <li className="flex flex-col gap-2 border-b border-border px-4 py-3 last:border-0">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <span className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border', done ? 'border-success bg-success text-primary-foreground' : 'border-border-strong')}>
          {done && <Check size={12} aria-hidden />}
          <span className="sr-only">{done ? 'Done' : 'Open'}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-table font-medium"><span className="font-mono font-normal">{a.sNo}</span> {a.name}</span>
          <span className="block text-meta text-foreground-secondary">{name(a.ownerId)} · {a.kind}</span>
        </span>
        <span className={cx('shrink-0 text-meta tabular-nums', late ? 'text-danger' : 'text-foreground-secondary')}>{done ? `done ${fmtShort(a.actualEnd ?? a.forecastEnd)}` : `due ${fmtShort(a.forecastEnd)}`}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-8">
        <StatusBadge kind="task" status={a.status} />
        <Badge tone={st.tone}>{st.label}{d.revision > 0 && <span className="ml-1 font-normal tabular-nums">rev {d.revision}</span>}</Badge>
        {d.demo && <SimulatedTag label="Demo scenario" title="Prepared demo record (Phase 05 demo data)" />}
        {d.reviewedById && d.status !== 'SUBMITTED' && <span className="text-meta text-foreground-secondary">{d.reviewedById === SEED_BY ? 'Approved before tracking' : <>Reviewed by {name(d.reviewedById)}{d.reviewedAt ? ` ${fmtShort(d.reviewedAt)}` : ''}</>}</span>}
        {d.status === 'SUBMITTED' && d.submittedById && <span className="text-meta text-foreground-secondary">Submitted by {name(d.submittedById)} {d.submittedAt ? fmtShort(d.submittedAt) : ''}</span>}
      </div>
      {d.status === 'RETURNED' && d.observation && <p className="pl-8 text-meta text-warning">Observation: {d.observation}</p>}
      <div className="pl-8"><EvidenceList evidence={d.evidence}
        onRemove={canEvidence ? (i) => removeEv(storeId, i) && toast('Evidence updated') : undefined}
        onReplace={canEvidence ? (i) => { setReplaceIndex(i); setForm('evidence'); } : undefined} /></div>
      {corrective.length > 0 && (
        <ul className="flex flex-col gap-1 pl-8">
          {corrective.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 text-meta text-foreground-secondary">
              <StatusBadge kind="task" status={t.status} />
              <span className="min-w-0 flex-1 truncate" title={t.title}>Corrective work · {name(t.ownerIds[0])}{t.status === 'DONE' && t.doneDate ? ` · closed ${fmtShort(t.doneDate)}` : ` · due ${fmtShort(t.forecastDate)}`}</span>
              {t.status !== 'DONE' && t.ownerIds.includes(meId) && d.status !== 'APPROVED' && (
                <button type="button" className={button('ghost', '', 'sm')} onClick={() => { complete(t.id); toast('Correction confirmed'); }}>Confirm corrected</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {d.status === 'SUBMITTED' && openCorr.length > 0 && <p className="pl-8 text-meta text-foreground-secondary">Resubmitted with corrective work still open; approval closes it.</p>}
      <div className="pl-8"><RevisionHistory d={d} /></div>
      {form === 'evidence' ? <div className="pl-8"><EvidenceForm storeId={storeId} replaceIndex={replaceIndex} onDone={() => { setForm(null); setReplaceIndex(undefined); }} /></div>
        : form === 'return' ? (
          <form className="flex flex-col gap-2 pl-8" onSubmit={(e) => { e.preventDefault(); if (review(storeId, 'RETURN', obs)) { toast(`Returned: ${label}`); setForm(null); setObs(''); } }}>
            <Textarea rows={2} autoFocus aria-label={`Observation for ${label}`} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="What must be corrected (required)" />
            <div className="flex gap-2">
              <button type="submit" disabled={!obs.trim()} className={button('primary')}>Return for correction</button>
              <button type="button" onClick={() => setForm(null)} className={button('ghost')}>Cancel</button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2 pl-8">
            {canComplete && !done && <button type="button" className={button('ghost')} onClick={() => { complete(storeId); toast(`Done: ${label}`); }}>Mark done</button>}
            {canEvidence && <button type="button" aria-label={`Add evidence: ${label}`} className={button('secondary')} onClick={() => { setReplaceIndex(undefined); setForm('evidence'); }}>Add evidence</button>}
            {canEvidence && (
              <button type="button" aria-label={`${d.status === 'RETURNED' ? 'Resubmit' : 'Submit for review'}: ${label}`} disabled={!canSubmit} title={canSubmit ? undefined : 'Add evidence before submitting'}
                className={button('secondary')} onClick={() => submit(storeId) && toast(`Submitted for review: ${label}`)}>{d.status === 'RETURNED' ? 'Resubmit' : 'Submit for review'}</button>
            )}
            {canReview && <button type="button" aria-label={`Approve deliverable: ${label}`} className={button('primary')} onClick={() => review(storeId, 'APPROVE') && toast(`Deliverable approved: ${label}`)}>Approve</button>}
            {canReview && <button type="button" aria-label={`Return deliverable: ${label}`} className={button('secondary')} onClick={() => setForm('return')}>Return</button>}
          </div>
        )}
    </li>
  );
}

/** Compact deliverable state for the work-item drawer (gate items only); actions live in the gate workspace. */
export function DeliverableSummary({ storeId }: { storeId: string }) {
  const [pid, aid] = storeId.split(':');
  const a = useStore((s) => s.projects.find((p) => p.id === pid)?.plan?.find((x) => x.activityId === aid));
  const d = a ? deliverableOf(a) : undefined;
  if (!a || !d) return null;
  const st = DELIVERABLE_STATUS[d.status];
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-panel text-foreground">Deliverable</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={st.tone}>{st.label}{d.revision > 0 && <span className="ml-1 font-normal tabular-nums">rev {d.revision}</span>}</Badge>
        {d.mandatory && <span className="text-meta text-foreground-secondary">Mandatory for the gate (POC rule)</span>}
      </div>
      {d.status === 'RETURNED' && d.observation && <p className="text-meta text-warning">Observation: {d.observation}</p>}
      <EvidenceList evidence={d.evidence} />
      <Link to={`/projects/${pid}?tab=gate`} className="text-table text-foreground underline hover:no-underline">Open gate workspace</Link>
    </section>
  );
}
