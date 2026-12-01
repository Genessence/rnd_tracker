// Project header actions by permission (check() from src/domain/access.ts): Add task, Raise request, Hold / Resume,
// Request rebaseline. No primary button: none of these is the one obvious next step for every viewer.
// Gate review is requested in the Gates tab.
import { useState } from 'react';
import { button, Dialog, Field, Input, Select, Textarea } from '../../../design';
import { check } from '../../../domain/access';
import { RESUMABLE, suggestResumeStage } from '../../../domain/gate';
import { STAGE_LABEL, type Project, type StageCode } from '../../../domain/types';
import { fmtShort } from '../../../lib/dates';
import { useStore } from '../../../store/store';
import { toast } from '../../../store/toast';
import { AddTaskButton, RaiseRequestButton } from '../LeadActions';

const why = (v: { ok: boolean; reason?: string }) => (v.ok ? '' : v.reason ?? 'Not allowed');

export function HeaderActions({ project: p }: { project: Project }) {
  const assignWhy = useStore((s) => why(check(s, s.currentPersonId, 'assignWorkItem', { project: p })));
  const holdWhy = useStore((s) => why(check(s, s.currentPersonId, 'holdProject', { project: p })));
  const resumeWhy = useStore((s) => why(check(s, s.currentPersonId, 'resumeProject', { project: p })));
  const planWhy = useStore((s) => why(check(s, s.currentPersonId, 'buildPlan', { project: p })));
  const [dialog, setDialog] = useState<'hold' | 'resume' | 'rebaseline' | null>(null);
  const held = p.onHold || p.stage === 'ON_HOLD';
  const closed = p.stopped || p.nextMilestone === 'Project closed';
  return (
    <>
      {!assignWhy && !closed && <AddTaskButton teamId={p.teamId} projectId={p.id} stage={held ? p.heldFromStage : p.stage} />}
      {!closed && <RaiseRequestButton projectId={p.id} stage={held ? p.heldFromStage : p.stage} />}
      {!closed && held && !resumeWhy && <button type="button" className={button('secondary')} onClick={() => setDialog('resume')}>Resume project</button>}
      {!closed && !held && !holdWhy && <button type="button" className={button('secondary')} onClick={() => setDialog('hold')}>Put on hold</button>}
      {!closed && p.stagePlan && !planWhy && <button type="button" className={button('ghost')} onClick={() => setDialog('rebaseline')}>Request rebaseline</button>}
      {dialog === 'hold' && <HoldDialog project={p} onClose={() => setDialog(null)} />}
      {dialog === 'resume' && <ResumeDialog project={p} onClose={() => setDialog(null)} />}
      {dialog === 'rebaseline' && <RebaselineDialog project={p} onClose={() => setDialog(null)} />}
    </>
  );
}

function HoldDialog({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const hold = useStore((s) => s.holdProject);
  const [note, setNote] = useState('');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Put on hold" size="sm"
      footer={<><button type="button" className={button('secondary')} onClick={onClose}>Cancel</button>
        <button type="submit" form="hold-form" disabled={!note.trim()} className={button('primary')}>Put on hold</button></>}>
      <form id="hold-form" onSubmit={(e) => { e.preventDefault(); if (hold(p.id, note.trim())) { toast(`On hold: ${p.name}`); onClose(); } }}>
        <Field label="Reason"><Textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why is it on hold? (required)" /></Field>
      </form>
    </Dialog>
  );
}

function ResumeDialog({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const resume = useStore((s) => s.resumeProject);
  const suggested = suggestResumeStage(p);
  const [stage, setStage] = useState<StageCode | ''>(suggested ?? '');
  const [note, setNote] = useState('');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Resume project" size="sm"
      footer={<><button type="button" className={button('secondary')} onClick={onClose}>Cancel</button>
        <button type="submit" form="resume-form" disabled={!stage} className={button('primary')}>Resume</button></>}>
      <form id="resume-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (stage && resume(p.id, stage, note.trim() || undefined)) { toast(`Resumed at ${STAGE_LABEL[stage]}`); onClose(); } }}>
        <Field label="Resume at" hint={p.heldFromStage ? `Held from ${STAGE_LABEL[p.heldFromStage]}` : 'Stage before the hold was not recorded: choose it'}>
          <Select value={stage} onChange={(e) => setStage(e.target.value as StageCode)}>
            {!suggested && <option value="">Choose a stage</option>}
            {RESUMABLE.map((c) => <option key={c} value={c}>{STAGE_LABEL[c]}</option>)}
          </Select>
        </Field>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
      </form>
    </Dialog>
  );
}

/** Proposes the current forecast as the new baseline per stage (store default); the R&D head approves it (or it applies when the head asks). */
function RebaselineDialog({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const ask = useStore((s) => s.requestRebaseline);
  const [reason, setReason] = useState('');
  const stages = (p.stagePlan ?? []).filter((e) => e.applicability !== 'SKIPPED');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Request rebaseline"
      footer={<><button type="button" className={button('secondary')} onClick={onClose}>Cancel</button>
        <button type="submit" form="rebaseline-form" disabled={!reason.trim()} className={button('primary')}>Send to R&amp;D head</button></>}>
      <form id="rebaseline-form" className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        const r = ask(p.id, reason.trim());
        if (r) { toast(r === 'applied' ? 'New baseline applied' : 'Rebaseline sent to the R&D head'); onClose(); }
      }}>
        <Field label="Reason"><Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why the baseline must change (required)" /></Field>
        <table className="w-full text-table">
          <caption className="mb-2 text-left text-meta text-foreground-secondary">Proposed baseline: current forecast per stage</caption>
          <thead><tr className="text-left text-meta text-foreground-secondary"><th className="py-1 font-medium">Stage</th><th className="py-1 font-medium">Baseline now</th><th className="py-1 font-medium">Proposed</th></tr></thead>
          <tbody>
            {stages.map((e) => (
              <tr key={e.stage} className="border-t border-border">
                <td className="py-1.5">{STAGE_LABEL[e.stage]}</td>
                <td className="py-1.5 tabular-nums text-foreground-secondary">{e.baselineStart ? `${fmtShort(e.baselineStart)} → ${fmtShort(e.baselineEnd)}` : '–'}</td>
                <td className="py-1.5 tabular-nums">{e.baselineStart ? `${fmtShort(e.baselineStart)} → ${fmtShort(e.forecastEnd || e.baselineEnd)}` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </form>
    </Dialog>
  );
}
