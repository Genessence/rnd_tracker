// Decision detail for the Control Tower: structured facts and only the decisions that fit the issue (describe.ts).
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { MoreHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { button, cx, Drawer, EXCEPTION_ACTION_LABEL, field, IconButton } from '../../design';
import { check } from '../../domain/access';
import { actionsFor, describeException, type ActionSpec, type DescribeState } from '../../domain/describe';
import { milestoneImpact } from '../../domain/health';
import { hasAcceptedCommitment, PHASE_LABEL, requestPhase } from '../../domain/requests';
import { STAGE_LABEL, type Exception } from '../../domain/types';
import { findWorkItem } from '../../domain/workitems';
import { fmtShort } from '../../lib/dates';
import { shortTeam } from '../../store/selectors';
import { useStore, type BulkResult, type ClearedException } from '../../store/store';
import { toast } from '../../store/toast';
import { openWorkItem } from '../../store/ui';

const menuItem = 'flex h-8 cursor-default select-none items-center rounded-input px-2 text-table text-foreground outline-none data-[disabled]:text-foreground-tertiary data-[highlighted]:bg-surface-hover';

export interface Selection { lead: Exception; siblings: Exception[]; title?: string }

/** Bulk decisions report every refusal, not just the first. */
export function reportBulk(r: BulkResult, done: string) {
  if (!r.failed.length) { toast(`${done}: ${r.ok.length}`); return; }
  const f = r.failed[0];
  toast(`${done}: ${r.ok.length}. Refused ${r.failed.length}: ${f.title.split(' · ')[0]} (${f.reason})${r.failed.length > 1 ? ` and ${r.failed.length - 1} more` : ''}`, { tone: 'warn' });
}

export const signed = (n: number | null | undefined) => (n === null || n === undefined ? '–' : n > 0 ? `+${n}d` : `${n}d`);

/** Readable action-log line: EXCEPTION_ACCEPT_DATE -> "Date accepted", GATE_GO -> "Gate go". */
const logLabel = (a: string) => {
  const ex = a.startsWith('EXCEPTION_') ? EXCEPTION_ACTION_LABEL[a.slice(10) as keyof typeof EXCEPTION_ACTION_LABEL] : undefined;
  if (ex) return ex;
  const t = a.toLowerCase().replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-table text-foreground-secondary">{label}</dt>
      <dd className="min-w-0 text-table text-foreground">{children ?? '–'}</dd>
    </>
  );
}
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-b border-border py-4 first:pt-0 last:border-0">
    <h3 className="mb-2 text-panel text-foreground">{title}</h3>
    <dl className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-x-4 gap-y-2">{children}</dl>
  </section>
);

export function DecisionDrawer({ sel, ds, recorded, onClose }: {
  sel: Selection | null; ds: DescribeState; recorded?: ClearedException; onClose: () => void;
}) {
  if (!sel) return <Drawer open={false} onOpenChange={() => {}} modal={false} title="">{null}</Drawer>;
  return <DecisionDetail key={sel.lead.id} sel={sel} ds={ds} recorded={recorded} onDone={onClose} />;
}

function DecisionDetail({ sel, ds, recorded, onDone }: { sel: Selection; ds: DescribeState; recorded?: ClearedException; onDone: () => void }) {
  const { lead, siblings } = sel;
  const f = useMemo(() => describeException(lead, ds), [lead, ds]);
  const actions = useMemo(() => actionsFor(lead, ds.decisions), [lead, ds.decisions]);
  const decide = useStore((s) => s.decideException);
  const decideAll = useStore((s) => s.decideExceptions);
  const actionLog = useStore((s) => s.actionLog);
  const cleared = useStore((s) => s.clearedExceptions);
  const dateChanges = useStore((s) => s.dateChanges);
  const reasonCodes = useStore((s) => s.reasonCodes);
  // Primitive selectors only: a fresh verdict object per render would loop.
  const denied = useStore((s) => { const v = check(s, s.currentPersonId, 'resolveException', { exception: lead }); return v.ok ? '' : v.reason; });
  const stopDenied = useStore((s) => { const v = check(s, s.currentPersonId, 'stopProject'); return v.ok ? '' : v.reason; });
  const [mode, setMode] = useState<ActionSpec | null>(null);
  const [note, setNote] = useState('');
  const [who, setWho] = useState('');

  const person = (id?: string) => (id ? ds.people.find((p) => p.id === id)?.name ?? id : undefined);
  const team = (id?: string) => (id ? shortTeam(ds.teams.find((t) => t.id === id)?.name ?? id) : undefined);
  const p = f.project;
  const impact = useMemo(() => (p ? milestoneImpact(p, ds) : null), [p, ds]);
  const r = f.request;
  const w = f.item;
  const support = r ? team(r.toId) : w?.waitingOn && 'id' in w.waitingOn ? team(w.waitingOn.id) : undefined;
  const lastChange = w ? [...dateChanges].reverse().find((c) => c.entityId === w.storeId) : undefined;
  const reason = lastChange && (reasonCodes.find((c) => c.code === lastChange.reasonCode)?.label ?? lastChange.reasonCode);
  const affected = useMemo(() => {
    const ids = [...new Set([...(w ? [w.storeId] : []), ...siblings.map((e) => e.entityId), ...(impact?.affected ?? [])])];
    return ids.map((id) => findWorkItem(ds, id)).filter((x): x is NonNullable<typeof x> => !!x);
  }, [w, siblings, impact, ds]);
  const history = useMemo(() => {
    const ids = new Set([lead.id, lead.entityId, ...siblings.flatMap((e) => [e.id, e.entityId])]);
    const followUps = Object.values(cleared).filter((c) => c.entityId && ids.has(c.entityId) && c.followUpTaskId).map((c) => c.followUpTaskId!);
    followUps.forEach((id) => ids.add(id));
    return actionLog.filter((l) => ids.has(l.entityId)).slice(-6).reverse();
  }, [actionLog, cleared, lead, siblings]);
  const followUp = recorded?.followUpTaskId ? findWorkItem(ds, recorded.followUpTaskId) : undefined;

  const why = (a: ActionSpec) => (a.headOnly && stopDenied) || denied || (recorded?.action === a.action && !a.conditional ? 'Already recorded' : '');
  const needsNote = mode?.note === 'required';
  const ready = !!mode && (!needsNote || !!note.trim()) && (!mode.person || !!who);
  const submit = () => {
    if (!mode || !ready) return;
    const opts = mode.person ? { ownerId: who } : mode.conditional ? { conditional: true } : undefined;
    if (!decide(lead, mode.action, note.trim(), opts)) return; // the store toasts its refusal reason
    if (siblings.length) { const res = decideAll(siblings, mode.action, note.trim(), opts); if (res.failed.length) reportBulk(res, 'Also applied'); }
    toast(`${mode.label}: ${f.title}${siblings.length ? ` (${siblings.length + 1} items)` : ''}`);
    onDone();
  };
  const ownerCandidates = ds.people.filter((x) => x.role !== 'HEAD' && x.teamId !== 'management');

  // Primary first, then the first secondary (from sm up); every other decision sits in the overflow menu so the footer
  // stays one line in the 560px drawer and on phones.
  const pick = (a: ActionSpec) => { setMode(a); setNote(''); setWho(''); };
  const [first, second, ...more] = actions;
  const actBtn = (a: ActionSpec, className?: string) => (
    <button key={a.label} type="button" disabled={!!why(a)} title={why(a) || undefined} onClick={() => pick(a)}
      className={button(a.tone === 'primary' ? 'primary' : a.tone === 'danger' ? 'danger' : 'secondary', className)}>{a.label}</button>
  );
  const menu = [...(second ? [{ a: second, className: 'sm:hidden' }] : []), ...more.map((a) => ({ a, className: '' }))];
  const footer = !mode ? (
    <div className="flex w-full flex-wrap items-center gap-2">
      {first && actBtn(first)}
      {second && actBtn(second, 'hidden sm:inline-flex')}
      {menu.length > 0 && (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild disabled={!!denied}>
            <IconButton label="More actions" className={cx(!more.length && 'sm:hidden')} disabled={!!denied} title={denied || 'More actions'}><MoreHorizontal size={16} aria-hidden /></IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="start" side="top" sideOffset={6} className="z-50 w-56 rounded-card border border-border bg-surface p-1 shadow-popover">
              {menu.map(({ a, className }) => (
                <DropdownMenu.Item key={a.label} disabled={!!why(a)} title={why(a) || undefined} onSelect={() => pick(a)}
                  className={cx(menuItem, a.tone === 'danger' && 'text-danger', className)}>{a.label}</DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
      {denied && <p className="basis-full text-meta text-foreground-secondary">{denied}</p>}
    </div>
  ) : (
    <form className="flex w-full flex-col gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {mode.person && (
        <select autoFocus value={who} onChange={(e) => setWho(e.target.value)} aria-label={mode.action === 'PRIORITISE' ? 'Action owner' : 'Person'} className={field('', 'sm')}>
          <option value="">{mode.action === 'PRIORITISE' ? 'Action owner' : 'Choose a person'}</option>
          {ownerCandidates.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.title}</option>)}
        </select>
      )}
      <textarea autoFocus={!mode.person} value={note} onChange={(e) => setNote(e.target.value)} rows={2} aria-label="Note"
        placeholder={mode.conditional ? 'Conditions to close (required)' : needsNote ? 'Note (required)' : 'Note (optional)'} className={field('h-auto py-1.5')} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!ready} title={!ready ? (needsNote && !note.trim() ? 'A note is required' : 'Choose a person') : undefined}
          className={button(mode.tone === 'danger' ? 'danger' : 'primary')}>{mode.label}</button>
        <button type="button" onClick={() => setMode(null)} className={button('ghost')}>Cancel</button>
      </div>
    </form>
  );

  return (
    <Drawer open onOpenChange={(o) => !o && onDone()} modal={false} title={sel.title ?? f.title} footer={footer}>
    <div className="flex flex-col">
      <Section title="Issue">
        <Row label="Decision requested">{f.ask}</Row>
        <Row label="Detail">{lead.detail}</Row>
        {w && <Row label="Work item"><button type="button" onClick={() => openWorkItem(w.storeId)} className="text-left font-medium underline-offset-2 hover:underline">{w.title}</button></Row>}
        {siblings.length > 0 && <Row label="Applies to">{siblings.length + 1} exceptions on {affected.length || 1} items</Row>}
        <Row label="Age">{f.ageDays} days</Row>
      </Section>

      {recorded && (
        <Section title="Following up">
          <Row label="Decision recorded">{EXCEPTION_ACTION_LABEL[recorded.action]} · {fmtShort(recorded.at)} · {person(recorded.byId)}{recorded.note ? ` · “${recorded.note}”` : ''}</Row>
          <Row label="Follow-up owner">{person(recorded.ownerId ?? f.ownerId)}</Row>
          <Row label="Follow-up task">{followUp
            ? <button type="button" onClick={() => openWorkItem(followUp.storeId)} className="text-left font-medium underline-offset-2 hover:underline">{followUp.title}</button>
            : undefined}</Row>
        </Section>
      )}

      <Section title="Project">
        <Row label="Project">{p ? <Link to={`/projects/${p.id}`} className="font-medium underline-offset-2 hover:underline">{p.name}</Link> : undefined}</Row>
        <Row label="Current stage">{p ? (p.onHold ? 'On hold' : STAGE_LABEL[p.stage]) : undefined}</Row>
        <Row label="Committed milestone">{p?.nextMilestone ? <>{p.nextMilestone}{p.nextMilestoneDate && <span className="tabular-nums"> · {fmtShort(p.nextMilestoneDate)}</span>}</> : undefined}</Row>
        <Row label="Forecast milestone">{impact?.forecast ? <span className="tabular-nums">{fmtShort(impact.forecast)}</span> : undefined}</Row>
        <Row label="Variance">{impact?.varianceDays != null ? <span className={impact.varianceDays > 0 ? 'tabular-nums text-danger' : 'tabular-nums'}>{signed(impact.varianceDays)}</span> : undefined}</Row>
      </Section>

      <Section title="Responsibility">
        <Row label="Responsible person">{person(f.ownerId)}</Row>
        <Row label="Responsible team">{team(f.teamId)}</Row>
        <Row label="Supporting department">{support}</Row>
        <Row label="Linked request">{r
          ? <Link to={`/requests?id=${r.id}`} className="underline-offset-2 hover:underline"><span className="font-mono text-meta">{r.id}</span> {r.title}</Link>
          : undefined}</Row>
        {r && <Row label="Request phase">{PHASE_LABEL[requestPhase(r)]}{hasAcceptedCommitment(r) && r.committedDate ? <span className="tabular-nums"> · accepted for {fmtShort(r.committedDate)}</span> : ''}</Row>}
        <Row label="Delay reason">{reason ? <>{reason}{lastChange?.note ? ` · ${lastChange.note}` : ''}</> : undefined}</Row>
      </Section>

      {affected.length > 0 && (
        <section className="border-b border-border py-4">
          <h3 className="mb-2 text-panel text-foreground">Affected work items <span className="tabular-nums font-normal text-foreground-tertiary">{affected.length}</span></h3>
          <ul className="flex flex-col">
            {affected.slice(0, 8).map((x) => (
              <li key={x.storeId} className="flex min-w-0 items-center justify-between gap-3 py-1 text-table">
                <button type="button" onClick={() => openWorkItem(x.storeId)} className="min-w-0 truncate text-left text-foreground underline-offset-2 hover:underline">{x.title}</button>
                <span className="shrink-0 tabular-nums text-foreground-secondary">{fmtShort(x.committed)} → {fmtShort(x.forecast)}</span>
              </li>
            ))}
          </ul>
          {affected.length > 8 && <p className="mt-1 text-meta text-foreground-secondary">and {affected.length - 8} more on the project page</p>}
        </section>
      )}

      <section className="border-b border-border py-4">
        <h3 className="mb-2 text-panel text-foreground">Previous actions</h3>
        {history.length === 0 && !f.decision?.outcome ? <p className="text-table text-foreground-secondary">No actions recorded.</p> : (
          <ul className="flex flex-col gap-1 text-table">
            {history.map((l) => (
              <li key={l.id} className="flex min-w-0 gap-2">
                <span className="shrink-0 tabular-nums text-foreground-secondary">{fmtShort(l.at)}</span>
                <span className="min-w-0">{logLabel(l.action)} · {person(l.byId)}{l.note ? <span className="text-foreground-secondary"> · {l.note}</span> : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="py-4 text-meta text-foreground-secondary">
        <summary className="cursor-pointer text-table">Technical details</summary>
        <dl className="mt-2 grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-x-4 gap-y-1">
          <dt>Rule</dt><dd className="font-mono">{[lead, ...siblings].map((e) => e.ruleId).filter((x, i, a) => a.indexOf(x) === i).join(', ')}</dd>
          <dt>Exception</dt><dd className="break-all font-mono">{lead.id}</dd>
          <dt>Raised</dt><dd className="tabular-nums">{fmtShort(lead.since)}</dd>
        </dl>
      </details>

    </div>
    </Drawer>
  );
}
