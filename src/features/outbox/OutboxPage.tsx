// Simulated Outlook: every email the tower sent, as a mail client. Digest and assignment mails can be replied to.
import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Avatar, Badge, cx, PageHeader, Segmented, Select, SimulatedTag, type Tone } from '../../design';
import type { Email, Person } from '../../domain/types';
import { fmtDay, fmtLong } from '../../lib/dates';
import { HERO_TASK_ID } from '../../domain/seed';
import { addWorkingDays, fmtShort } from '../../lib/dates';
import { useStore } from '../../store/store';
import { useShallow } from 'zustand/react/shallow';

const KINDS: Email['kind'][] = ['DIGEST', 'ASSIGNMENT', 'REQUEST', 'COMMITMENT', 'ESCALATION', 'MOM', 'INVITE', 'REMINDER', 'WEEKLY'];
const KIND_LABEL: Record<Email['kind'], string> = {
  DIGEST: '08:30 digest', ASSIGNMENT: 'Assignment', REQUEST: 'Request', COMMITMENT: 'Commitment', REMINDER: 'Reminder',
  ESCALATION: 'Escalation', MOM: 'MOM', INVITE: 'Invite', WEEKLY: 'Weekly',
};
/** Colour only where the kind carries a status meaning; everything else stays neutral. */
const KIND_TONE: Partial<Record<Email['kind'], Tone>> = { ESCALATION: 'danger', REMINDER: 'warning', COMMITMENT: 'success', REQUEST: 'info' };
const SENDER = { name: 'R&D Control Tower', email: 'control-tower.demo@example.com' };

const when = (at: string) => {
  const [d, t] = at.split(' ');
  return `${fmtDay(d)}${t ? ` · ${t}` : ''}`;
};

export function OutboxPage() {
  const emails = useStore((s) => s.emails);
  const people = useStore((s) => s.people);
  const [params, setParams] = useSearchParams();
  const kind = params.get('kind') as Email['kind'] | null;
  const person = params.get('to') ?? '';
  const selId = params.get('id');
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k !== 'id') next.delete('id');
    setParams(next, { replace: true });
  };

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const recipients = useMemo(() => {
    const ids = new Set(emails.flatMap((e) => [...e.toIds, ...(e.ccIds ?? [])]));
    return people.filter((p) => ids.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [emails, people]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of emails) m.set(e.kind, (m.get(e.kind) ?? 0) + 1);
    return m;
  }, [emails]);
  const list = useMemo(
    () => emails
      // A linked email (?id=) always stays in the list, whatever the filters.
      .filter((e) => e.id === selId || ((!kind || e.kind === kind) && (!person || e.toIds.includes(person) || e.ccIds?.includes(person))))
      .slice().reverse(),
    [emails, kind, person, selId],
  );
  const catalogue = useCatalogue();
  const selected = [...catalogue, ...list].find((e) => e.id === selId) ?? catalogue[0];
  useEffect(() => { if (selId) document.querySelector(`[data-email="${CSS.escape(selId)}"]`)?.scrollIntoView?.({ block: 'nearest' }); }, [selId]);
  const count = (n: number) => <span className="ml-1.5 tabular-nums text-foreground-secondary">{n}</span>;
  const group = 'border-b border-border bg-background-secondary px-4 py-1.5 text-meta font-medium text-foreground-secondary';
  const rowCls = (id: string) => cx('flex w-full flex-col gap-1 border-b border-l-2 border-b-border px-4 py-3 text-left transition-colors',
    id === selected?.id ? 'border-l-foreground bg-surface-active' : 'border-l-transparent hover:bg-surface-hover');

  return (
    <>
      <PageHeader title="Outbox" subtitle={<SimulatedTag label="Simulated Outlook" />} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 max-w-full overflow-x-auto">
          <Segmented
            label="Email type"
            value={kind ?? ''}
            onChange={(v) => set('kind', !v || v === kind ? null : v)}
            options={[
              { value: '', label: <>All{count(emails.length)}</> },
              ...KINDS.filter((k) => counts.get(k)).map((k) => ({ value: k, label: <>{KIND_LABEL[k]}{count(counts.get(k) ?? 0)}</> })),
            ]}
          />
        </div>
        <label className="flex items-center gap-2 text-table text-foreground-secondary lg:ml-auto">
          Person
          <Select fieldSize="sm" className="!w-auto" value={person} onChange={(e) => set('to', e.target.value || null)}>
            <option value="">Everyone ({recipients.length})</option>
            {recipients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </label>
      </div>

      <div className="card grid overflow-hidden lg:h-[calc(100vh-15rem)] lg:min-h-[520px] lg:grid-cols-[380px_minmax(0,1fr)]">
        <ul className="max-h-80 overflow-y-auto border-b border-border lg:max-h-none lg:border-b-0 lg:border-r" aria-label="Emails">
          <li className={group}>Email types · <span className="tabular-nums">{catalogue.length}</span></li>
          {catalogue.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => set('id', e.id)} className={rowCls(e.id)}>
                <span className="flex items-center gap-2"><KindTag kind={e.kind} /><span className="min-w-0 flex-1 truncate text-table font-medium text-foreground">{e.label}</span></span>
                <span className="truncate text-meta text-foreground-secondary">{e.trigger}</span>
              </button>
            </li>
          ))}
          <li className={group}>Sent in this demo · <span className="tabular-nums">{list.length}</span></li>
          {list.length === 0 && (
            <li className="px-4 py-8 text-center text-table text-foreground-secondary">
              {emails.length ? 'No emails match these filters.' : 'No emails sent yet.'}
            </li>
          )}
          {list.map((e) => (
            <li key={e.id}>
              <button type="button" data-email={e.id} onClick={() => set('id', e.id)} className={rowCls(e.id)}>
                <span className="flex items-center gap-2">
                  <KindTag kind={e.kind} />
                  <span className="min-w-0 flex-1 truncate text-meta font-medium text-foreground">{names(e.toIds, byId)}</span>
                  <span className="shrink-0 text-meta tabular-nums text-foreground-secondary">{when(e.at)}</span>
                </span>
                <span className="truncate text-table text-foreground">{e.subject}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0 overflow-y-auto bg-surface">
          {selected ? <EmailView key={selected.id} email={selected} byId={byId} /> : <div className="grid h-full place-items-center p-8 text-table text-foreground-secondary">Select an email.</div>}
        </div>
      </div>
    </>
  );
}

function names(ids: string[], byId: Map<string, Person>) {
  return ids.map((id) => byId.get(id)?.name ?? id).join(', ');
}

function KindTag({ kind }: { kind: Email['kind'] }) {
  return <Badge tone={KIND_TONE[kind] ?? 'neutral'}>{KIND_LABEL[kind]}</Badge>;
}

function EmailView({ email, byId }: { email: Email; byId: Map<string, Person> }) {
  const addr = (ids: string[]) => ids.map((id) => {
    const p = byId.get(id);
    return p ? `${p.name} <${p.email}>` : id;
  }).join('; ');
  return (
    <article className="max-w-[760px] p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <h2 className="min-w-0 text-section text-foreground">{email.subject}</h2>
        <span className="flex items-center gap-2"><KindTag kind={email.kind} /><SimulatedTag label="Simulated Outlook" /></span>
      </div>
      <div className="mb-4 flex gap-3 border-b border-border pb-4">
        <Avatar name={SENDER.name} className="!h-9 !w-9" />
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-table">
          <dt className="text-foreground-secondary">From</dt><dd className="break-words"><span className="font-medium text-foreground">{SENDER.name}</span> <span className="text-foreground-secondary">&lt;{SENDER.email}&gt;</span></dd>
          <dt className="text-foreground-secondary">To</dt><dd className="break-words text-foreground">{addr(email.toIds)}</dd>
          {!!email.ccIds?.length && <><dt className="text-foreground-secondary">Cc</dt><dd className="break-words text-foreground">{addr(email.ccIds)}</dd></>}
          <dt className="text-foreground-secondary">Sent</dt><dd className="tabular-nums text-foreground">{fmtLong(email.at.split(' ')[0])}{email.at.includes(' ') ? ` · ${email.at.split(' ')[1]}` : ''}</dd>
        </dl>
      </div>
      <div
        className="overflow-x-auto text-body text-foreground [&_a]:text-foreground [&_a]:underline [&_h4]:mb-1 [&_h4]:mt-4 [&_h4]:text-meta [&_h4]:font-semibold [&_h4]:text-foreground-secondary [&_li]:mb-1.5 [&_p]:mb-2 [&_table]:my-2 [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-border [&_th]:bg-background-secondary [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
        // Self-generated by src/sim and the store, never user HTML from outside the demo.
        dangerouslySetInnerHTML={{ __html: email.html }}
      />
      {'trigger' in email && <p className="mt-4 rounded-input border border-border bg-background-secondary px-3 py-2 text-table text-foreground-secondary"><span className="font-medium text-foreground">When it is sent:</span> {(email as Sample).trigger}</p>}
    </article>
  );
}

type Sample = Email & { label: string; trigger: string };

/** One sample of every email type, built from the live demo data so the client sees real names and dates. */
function useCatalogue(): Sample[] {
  const st = useStore(useShallow((s) => ({ demoToday: s.demoToday, people: s.people, tasks: s.tasks, projects: s.projects })));
  return useMemo(() => {
    const today = st.demoToday, P = (id: string) => st.people.find((p) => p.id === id);
    const head = 'p-mahender', lead = 'p-satbir-singh', eng = 'p-jatin-sharma';
    const t = st.tasks.find((x) => x.id === HERO_TASK_ID) ?? st.tasks[0];
    const proj = st.projects.find((p) => p.id === t.projectId) ?? st.projects[0];
    const mine = st.tasks.filter((x) => x.status !== 'DONE' && x.ownerIds.includes(eng)).slice(0, 4);
    const first = (id: string) => P(id)?.name.split(' ')[0] ?? '';
    const row = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    const at = (time: string) => `${today} ${time}`;
    const mk = (id: string, kind: Email['kind'], label: string, trigger: string, toIds: string[], ccIds: string[], subject: string, html: string, time = '09:00'): Sample =>
      ({ id: `sample-${id}`, kind, label, trigger, toIds, ccIds, subject, html, at: at(time) });
    return [
      mk('assign', 'ASSIGNMENT', 'Task assigned', 'As soon as a team leader submits a new task for someone. To the assignee, copy to the leader.', [eng], [lead],
        `New task: ${t.title} (due ${fmtShort(t.forecastDate)})`,
        `<p>Hi ${first(eng)},</p><p>${P(lead)?.name} has assigned you a task.</p><table>${row('Task', t.title)}${row('Project', proj.name)}${row('Stage', t.stage ?? proj.stage)}${row('Due', fmtShort(t.forecastDate))}</table><p>It is on your My Day now.</p>`),
      mk('project', 'ASSIGNMENT', 'Added to a new project', 'When a team leader starts a project. To every engineer picked for it.', [eng], [lead],
        `New project: ${proj.name}`,
        `<p>Hi ${first(eng)},</p><p>You have been added to <b>${proj.name}</b>${proj.customer ? ` for ${proj.customer}` : ''}.</p><p>The stage-gate plan (CE → Proto → DV → PP → MP) is set up and your activities are on My Day.</p>`),
      mk('reminder', 'REMINDER', 'Due-date reminder', 'Two working days before a task is due, if it is still open. To the owner.', [eng], [],
        `Reminder: ${t.title} is due ${fmtShort(addWorkingDays(today, 2))}`,
        `<p>Hi ${first(eng)},</p><p>This task is due in 2 working days.</p><table>${row('Task', t.title)}${row('Due', fmtShort(addWorkingDays(today, 2)))}</table><p>If the date will move, update it on My Day with a reason.</p>`, '08:00'),
      mk('digest', 'DIGEST', 'Daily 08:30 digest', 'Every working day at 08:30. To each person with open tasks.', [eng], [],
        `Your 08:30 digest: ${mine.length} open tasks`,
        `<p>Good morning ${first(eng)},</p><p>Here is what is on your plate today.</p><ul>${mine.map((x) => `<li>${x.title} · due ${fmtShort(x.forecastDate)}</li>`).join('')}</ul>`, '08:30'),
      mk('moved', 'REMINDER', 'Date moved', 'When someone moves a task date. Always with the reason and the department the delay is booked to. To the team leader.', [lead], [],
        `Date moved: ${t.title} ${fmtShort(t.committedDate)} → ${fmtShort(addWorkingDays(t.committedDate, 3))}`,
        `<p>Hi ${first(lead)},</p><p>${P(eng)?.name} moved a date.</p><table>${row('Task', t.title)}${row('From → to', `${fmtShort(t.committedDate)} → ${fmtShort(addWorkingDays(t.committedDate, 3))}`)}${row('Reason', 'Waiting on another department')}${row('Booked to', 'DQA')}</table>`),
      mk('escalation', 'ESCALATION', 'Escalation', 'When a rule fires, e.g. a date slips more than 7 days or lands after the project milestone. To the team leader, and the head for red projects.', [head], [lead],
        `Needs you: ${t.title} lands after ${proj.nextMilestone ?? 'the milestone'}`,
        `<p>Hi ${first(head)},</p><p>A forecast now lands after the project's milestone.</p><table>${row('Task', t.title)}${row('Project', proj.name)}${row('Milestone', `${proj.nextMilestone ?? ''} ${proj.nextMilestoneDate ? fmtShort(proj.nextMilestoneDate) : ''}`)}${row('Owner', P(eng)?.name ?? '')}</table><p>Open the Control Tower to decide, push back or accept the new date.</p>`),
      mk('invite', 'INVITE', 'Meeting invite', 'When a meeting is scheduled from a project stage. To every attendee, with the agenda and the Teams link.', [eng, lead], [],
        `Invitation: Weekly review · ${proj.name}`,
        `<p>You are invited to the weekly review for <b>${proj.name}</b>.</p><p>Agenda: overdue and blocked items for the current stage.</p><p><a href="#">Join Microsoft Teams meeting</a> (simulated)</p>`, '10:00'),
      mk('mom', 'MOM', 'Minutes of meeting', 'When the organiser publishes the MOM. To every attendee, with decisions and the tasks created.', [eng, lead, head], [],
        `MOM: Weekly review · ${proj.name}`,
        `<p>The minutes are published.</p><h4>Decisions</h4><ul><li>Electronics releases the final 15K3S build to DQA by Monday the 19th</li></ul><h4>Actions (now tasks)</h4><ul><li>R&amp;D Head: Megmeet escalation</li><li>Sourcing: PO terms by 20 Oct</li><li>RAC: Thailand dispatch date by Monday</li></ul>`, '16:00'),
      mk('weekly', 'WEEKLY', 'Weekly summary', 'Every Monday at 09:00. To the head of R&D, copy to all team leaders.', [head], [lead],
        'R&D weekly summary',
        `<p>Hi ${first(head)},</p><p>The week in numbers.</p><table>${row('Open tasks', String(st.tasks.filter((x) => x.status !== 'DONE').length))}${row('Projects', String(st.projects.length))}${row('Projects at red', String(st.projects.filter((p) => p.rag === 'red').length))}</table>`),
    ];
  }, [st]);
}
