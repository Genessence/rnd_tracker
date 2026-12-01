// #/meetings/:id: agenda, Teams link, "Simulate: meeting ended", transcript by speaker, draft MOM editor, Publish.
import { ArrowRight, Check, Copy, Mail, PenLine, Play, Plus, Send, Trash2, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Avatar, Badge, button, cx, EmptyState, IconButton, Input, PageHeader, Panel, Segmented, Select, SimulatedTag, StatusBadge, type Tone,
} from '../../design';
import { STAGE_LABEL, type Meeting, type Mom, type TranscriptLine } from '../../domain/types';
import { fmtDay, fmtShort } from '../../lib/dates';
import { decisionFollowUp, draftMom, endMeeting, meetingDate, meetingTime, projectReview, publishMom, updateMom, useDenied } from '../../sim/teams';
import { PHASE_LABEL, requestPhase } from '../../domain/requests';
import { shortTeam } from '../../store/selectors';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { UploadMom } from './UploadMom';

const textLink = 'text-foreground underline-offset-2 hover:underline';

export function MeetingPage() {
  const { id } = useParams();
  const m = useStore((s) => s.meetings.find((x) => x.id === id));
  const mom = useStore((s) => s.moms.find((x) => x.id === m?.momId));
  const project = useStore((s) => s.projects.find((p) => p.id === m?.scope.projectId));
  const [hl, setHl] = useState<number | null>(null);

  if (!m) {
    return (
      <>
        <PageHeader title="Meeting not found" />
        <div className="card">
          <EmptyState action={<Link className={button()} to="/meetings">All meetings</Link>}>This meeting does not exist. The demo may have been reset.</EmptyState>
        </div>
      </>
    );
  }
  const step = mom?.status === 'PUBLISHED' ? 3 : mom ? 2 : m.status === 'ENDED' ? 1 : 0;

  return (
    <>
      <PageHeader
        title={m.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="tabular-nums text-foreground">{fmtDay(meetingDate(m))} · {meetingTime(m)}</span>
            <span>· {m.durationMin} min{m.recurrence === 'weekly' && ', weekly'}</span>
            {project && <>· <Link to={`/projects/${project.id}`} className={textLink}>{project.name}</Link>{m.scope.stage && <span>· {STAGE_LABEL[m.scope.stage]} stage</span>}</>}
            <StatusBadge kind="meeting" status={m.status} />
          </span>
        }
        actions={<Link to="/meetings" className={button()}>All meetings</Link>}
      />
      <Stepper step={step} />
      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {m.status === 'SCHEDULED' ? (
            <ScheduledPanel m={m} />
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {mom?.upload ? <UploadedFile mom={mom} /> : <Transcript lines={m.transcript ?? []} hl={hl} refs={refLines(mom)} />}
              {mom ? <MomPanel mom={mom} m={m} hl={hl} setHl={setHl} /> : <DraftCta m={m} />}
            </div>
          )}
        </div>
        <Sidebar m={m} />
      </div>
    </>
  );
}

const refLines = (mom?: Mom) => new Set([...(mom?.decisions ?? []), ...(mom?.actions ?? [])].map((r) => r.sourceLine).filter((n): n is number => !!n));

// ---- stepper --------------------------------------------------------------------------------------------------

const STEPS = ['Scheduled & invited', 'Meeting ended · transcript', 'Draft MOM', 'Published · tasks created'];
function Stepper({ step }: { step: number }) {
  return (
    <ol className="card flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center" aria-label="Meeting progress">
      {STEPS.map((label, i) => {
        const done = i < step || step === 3;
        return (
          <li key={label} className="flex flex-1 items-center gap-2 text-table" aria-current={i === step && step !== 3 ? 'step' : undefined}>
            <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full border text-meta tabular-nums',
              done ? 'border-foreground bg-foreground text-primary-foreground' : i === step ? 'border-info bg-info text-primary-foreground' : 'border-border-strong text-foreground-secondary')}>
              {done ? <Check size={12} aria-label="done" /> : i + 1}
            </span>
            <span className={cx(i === step ? 'font-medium text-foreground' : i < step ? 'text-foreground' : 'text-foreground-secondary')}>{label}</span>
            {i < STEPS.length - 1 && <span aria-hidden className={cx('hidden h-px flex-1 md:block', i < step ? 'bg-foreground' : 'bg-border')} />}
          </li>
        );
      })}
    </ol>
  );
}

// ---- before the meeting ---------------------------------------------------------------------------------------

function ScheduledPanel({ m }: { m: Meeting }) {
  const denied = useDenied('scheduleMeeting');
  return (
    <div className="flex flex-col gap-6">
      <Agenda m={m} large />
      <section className="card flex flex-wrap items-center justify-between gap-4 p-4">
        <h2 className="flex flex-wrap items-center gap-2 text-panel text-foreground">
          <Video size={16} className="text-foreground-secondary" aria-hidden /> The meeting runs in Microsoft Teams <SimulatedTag />
        </h2>
        <button type="button" className={button('primary', undefined, 'md')} disabled={!!denied} title={denied} onClick={() => endMeeting(m.id)}>
          <Play size={14} aria-hidden /> Simulate: meeting ended
        </button>
      </section>
    </div>
  );
}

const AGENDA_TONE: Record<string, Tone> = { Blocked: 'warning', Overdue: 'danger', 'Open request': 'info', Decision: 'warning', Milestone: 'neutral' };

function Agenda({ m, large = false }: { m: Meeting; large?: boolean }) {
  const kindOf = (t: string) => t.split(': ')[0];
  const link = (ref?: string) => (ref?.startsWith('req-') ? `/requests?id=${ref}` : ref?.includes(':') ? `/projects/${ref.split(':')[0]}` : m.scope.projectId ? `/projects/${m.scope.projectId}` : undefined);
  return (
    <Panel title="Auto agenda" count={m.agenda.length}>
      {m.agenda.length ? (
        <ol className="divide-y divide-border">
          {m.agenda.map((a, i) => {
            const kind = kindOf(a.text);
            const to = link(a.refId);
            const body = (
              <>
                <span className="w-5 shrink-0 tabular-nums text-foreground-tertiary">{i + 1}.</span>
                <Badge tone={AGENDA_TONE[kind] ?? 'neutral'}>{kind}</Badge>
                <span className={cx('min-w-0 flex-1 text-foreground', !large && 'truncate')}>{a.text.slice(kind.length + 2)}</span>
                {a.refId && <span className="num shrink-0 text-meta text-foreground-secondary">{a.refId.split(':').pop()}</span>}
              </>
            );
            const row = cx('flex items-center gap-3 px-4', large ? 'min-h-11 py-2 text-body' : 'min-h-10 py-1.5 text-table');
            return (
              <li key={i}>
                {to ? <Link to={to} className={cx(row, 'transition-colors hover:bg-surface-hover')}>{body}</Link> : <div className={row}>{body}</div>}
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState>No open items.</EmptyState>
      )}
    </Panel>
  );
}

// ---- transcript -----------------------------------------------------------------------------------------------

function Transcript({ lines, hl, refs }: { lines: TranscriptLine[]; hl: number | null; refs: Set<number> }) {
  if (!lines.length) {
    return (
      <Panel title="Transcript" actions={<SimulatedTag label="Simulated Teams transcript" />} className="min-w-0">
        <EmptyState>No transcript for this meeting.</EmptyState>
      </Panel>
    );
  }
  return <TranscriptLines lines={lines} hl={hl} refs={refs} />;
}

function TranscriptLines({ lines, hl, refs }: { lines: TranscriptLine[]; hl: number | null; refs: Set<number> }) {
  const speakers = [...new Set(lines.map((l) => l.speaker))];
  const [only, setOnly] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hl == null) return;
    setOnly(null);
    box.current?.querySelector(`[data-line="${hl}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [hl]);
  return (
    <Panel
      title="Transcript"
      actions={<SimulatedTag label="Simulated Teams transcript" />}
      className="flex max-h-[680px] min-w-0 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col"
    >
      <div className="overflow-x-auto border-b border-border px-4 py-2">
        <Segmented
          label="Speaker"
          value={only ?? ''}
          onChange={(v) => setOnly(!v || v === only ? null : v)}
          options={[
            { value: '', label: 'All speakers' },
            ...speakers.map((sp) => ({ value: sp, label: <>{sp} <span className="tabular-nums text-foreground-secondary">{lines.filter((l) => l.speaker === sp).length}</span></> })),
          ]}
        />
      </div>
      <div ref={box} className="min-h-0 flex-1 overflow-y-auto py-1">
        {lines.filter((l) => !only || l.speaker === only).map((l) => (
          <div key={l.n} data-line={l.n}
            className={cx('grid grid-cols-[48px_minmax(0,1fr)] gap-2 border-l-2 px-3 py-1.5 transition-colors',
              hl === l.n ? 'border-l-foreground bg-surface-active' : refs.has(l.n) ? 'border-l-border-strong' : 'border-l-transparent')}>
            <span className="pt-0.5 text-meta tabular-nums text-foreground-secondary">{l.start.slice(3)}</span>
            <div>
              <div className="text-meta font-medium text-foreground-secondary">{l.speaker}</div>
              <p className="text-table text-foreground">{l.text}</p>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function UploadedFile({ mom }: { mom: Mom }) {
  const by = useStore((s) => s.people.find((p) => p.id === mom.upload!.byId)?.name);
  return (
    <Panel
      title="Uploaded MOM"
      actions={<SimulatedTag label="Simulated upload" />}
      className="flex max-h-[680px] min-w-0 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col"
    >
      <p className="flex flex-wrap items-center gap-x-2 border-b border-border px-4 py-2 text-meta text-foreground-secondary">
        <span className="num text-foreground">{mom.upload!.fileName}</span>
        <span>{by} · {fmtShort(mom.upload!.at)}</span>
      </p>
      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-meta text-foreground">{mom.upload!.text}</pre>
    </Panel>
  );
}

// ---- MOM -------------------------------------------------------------------------------------------------------

function DraftCta({ m }: { m: Meeting }) {
  const denied = useDenied('scheduleMeeting');
  const lines = m.transcript?.length ?? 0;
  return (
    <section className="card flex flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <h2 className="text-section text-foreground">
        {lines ? <>Transcript received: <span className="tabular-nums">{lines}</span> lines</> : 'No transcript for this meeting'}
      </h2>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {lines ? (
          <>
            <button type="button" className={button('primary', undefined, 'md')} disabled={!!denied} title={denied} onClick={() => draftMom(m.id)}><PenLine size={14} aria-hidden /> Draft MOM</button>
            <SimulatedTag label="Simulated draft" />
          </>
        ) : (
          <button type="button" className={button('secondary', undefined, 'md')} disabled={!!denied} title={denied} onClick={() => draftMom(m.id)}><PenLine size={14} aria-hidden /> Write MOM</button>
        )}
      </div>
      <div className="flex w-full items-center gap-3 text-meta text-foreground-secondary"><span className="h-px flex-1 bg-border" />or upload the minutes<span className="h-px flex-1 bg-border" /></div>
      <UploadMom m={m} />
    </section>
  );
}

function MomPanel({ mom, m, hl, setHl }: { mom: Mom; m: Meeting; hl: number | null; setHl: (n: number | null) => void }) {
  const people = useStore((s) => s.people);
  const tasks = useStore((s) => s.tasks);
  const momMail = useStore((s) => s.emails.find((e) => e.kind === 'MOM' && e.relatedId === mom.id));
  const editDenied = useDenied('scheduleMeeting');
  const publishDenied = useDenied('publishMom');
  // Read-only for personas who may not edit (e.g. Management): the draft shows as text.
  const draft = mom.status === 'DRAFT' && !editDenied;
  const name = (id?: string) => people.find((p) => p.id === id)?.name ?? 'Unassigned';
  const title = (id?: string) => people.find((p) => p.id === id)?.title;
  const momTasks = tasks.filter((t) => t.momId === mom.id);
  const owners = [...new Set(m.attendeeIds.concat(mom.actions.map((a) => a.ownerId).filter((x): x is string => !!x)))];
  const setAction = (i: number, patch: Partial<Mom['actions'][number]>) => updateMom(mom.id, { actions: mom.actions.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const setDecision = (i: number, text: string) => updateMom(mom.id, { decisions: mom.decisions.map((d, j) => (j === i ? { ...d, text } : d)) });
  const followUps = mom.decisions.filter((d) => decisionFollowUp(d.text, m)).length;
  const unassigned = mom.actions.filter((a) => !a.ownerId).length;
  const blank = [...mom.decisions, ...mom.actions].some((x) => !x.text.trim());
  const FollowUp = ({ text }: { text: string }) => {
    const f = decisionFollowUp(text, m);
    if (!f) return null;
    const task = momTasks.find((t) => t.title === text);
    return (
      <div className={cx('mt-1.5 flex items-center gap-1.5 pl-6 text-meta', task ? 'text-success' : 'text-foreground-secondary')}>
        {task ? <Check size={12} aria-hidden /> : <ArrowRight size={12} aria-hidden />}
        <span>{task ? <>Follow-up task <span className="num">{task.id}</span></> : 'Follow-up task'} for <span className="font-medium">{name(f.ownerId)}</span>, due <span className="tabular-nums">{fmtShort(f.due)}</span></span>
      </div>
    );
  };
  const rowCls = (n?: number) => cx('group rounded-input border px-3 py-2 transition-colors', hl === n && n ? 'border-foreground bg-surface-active' : 'border-border hover:border-border-hover');
  const inline = 'w-full resize-none rounded-input border border-transparent bg-transparent px-1 py-0.5 text-table text-foreground hover:border-border-strong focus:border-foreground focus:bg-surface focus:outline-none';
  const src = (n?: number) => n && (
    <button type="button" onClick={(e) => { e.stopPropagation(); setHl(n); }} title="Show in transcript"
      className="h-5 shrink-0 rounded border border-border px-1.5 text-meta tabular-nums text-foreground-secondary transition-colors hover:border-border-hover hover:text-foreground">
      line {n}
    </button>
  );
  const subhead = 'mb-2 text-table font-medium text-foreground-secondary';

  return (
    <Panel
      title="Minutes of meeting"
      actions={<StatusBadge kind="mom" status={mom.status}>{draft ? undefined : <>Published{mom.publishedAt && ` ${fmtShort(mom.publishedAt)}`}</>}</StatusBadge>}
      className="flex min-w-0 flex-col"
      bodyClassName="flex flex-1 flex-col"
    >
      {draft && (
        <p className="flex items-center gap-1.5 border-b border-border px-4 py-2 text-meta text-foreground-secondary">
          <PenLine size={12} aria-hidden /> {mom.upload ? 'Read from the uploaded file' : m.transcript?.length ? 'Generated from the transcript' : 'No transcript: add decisions and actions by hand'}. Review before publishing.
        </p>
      )}

      <div className="flex flex-col gap-6 p-4">
        <div>
          <h3 className={subhead}>Decisions <span className="ml-1 tabular-nums text-foreground-tertiary">{mom.decisions.length}</span></h3>
          <div className="flex flex-col gap-2">
            {mom.decisions.map((d, i) => (
              <div key={i} className={rowCls(d.sourceLine)} onClick={() => setHl(d.sourceLine ?? null)}>
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 w-5 shrink-0 text-meta tabular-nums text-foreground-tertiary">D{i + 1}</span>
                  {draft ? <textarea rows={2} aria-label={`Decision ${i + 1}`} className={cx(inline, 'font-medium')} value={d.text} onChange={(e) => setDecision(i, e.target.value)} onFocus={() => setHl(d.sourceLine ?? null)} />
                    : <p className="flex-1 text-table font-medium text-foreground">{d.text}</p>}
                  {src(d.sourceLine)}
                  {draft && (
                    <IconButton label="Remove decision" className="-my-1 h-7 w-7 opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100" onClick={(e) => { e.stopPropagation(); updateMom(mom.id, { decisions: mom.decisions.filter((_, j) => j !== i) }); }}>
                      <Trash2 size={14} />
                    </IconButton>
                  )}
                </div>
                <FollowUp text={d.text} />
              </div>
            ))}
            {!mom.decisions.length && <p className="text-table text-foreground-secondary">No decisions found.</p>}
            {draft && <button type="button" className={button('ghost', 'self-start')} onClick={() => updateMom(mom.id, { decisions: [...mom.decisions, { text: '' }] })}><Plus size={14} aria-hidden /> Add decision</button>}
          </div>
        </div>

        <div>
          <h3 className={subhead}>Actions <span className="ml-1 tabular-nums text-foreground-tertiary">{mom.actions.length}</span></h3>
          <div className="flex flex-col gap-2">
            {mom.actions.map((a, i) => {
              const task = tasks.find((t) => t.id === a.taskId);
              return (
                <div key={i} className={rowCls(a.sourceLine)} onClick={() => setHl(a.sourceLine ?? null)}>
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 w-5 shrink-0 text-meta tabular-nums text-foreground-tertiary">A{i + 1}</span>
                    {draft ? <textarea rows={2} aria-label={`Action ${i + 1}`} className={inline} value={a.text} onChange={(e) => setAction(i, { text: e.target.value })} onFocus={() => setHl(a.sourceLine ?? null)} />
                      : <p className="flex-1 text-table text-foreground">{a.text}</p>}
                    {src(a.sourceLine)}
                    {draft && (
                      <IconButton label="Remove action" className="-my-1 h-7 w-7 opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100" onClick={(e) => { e.stopPropagation(); updateMom(mom.id, { actions: mom.actions.filter((_, j) => j !== i) }); }}>
                        <Trash2 size={14} />
                      </IconButton>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-7 text-table">
                    <Avatar name={name(a.ownerId)} className="!h-5 !w-5" />
                    {draft ? (
                      <Select fieldSize="sm" aria-label="Owner" className="min-w-0 flex-1 basis-40" value={a.ownerId ?? ''} onChange={(e) => setAction(i, { ownerId: e.target.value || undefined })} onClick={(e) => e.stopPropagation()}>
                        <option value="">Unassigned</option>
                        {owners.map((id) => <option key={id} value={id}>{name(id)} · {title(id)}</option>)}
                      </Select>
                    ) : <span className="flex-1"><span className="font-medium text-foreground">{name(a.ownerId)}</span> <span className="text-foreground-secondary">· {title(a.ownerId)}</span></span>}
                    {draft ? (
                      <Input type="date" fieldSize="sm" className="!w-auto" value={a.dueDate ?? ''} onChange={(e) => setAction(i, { dueDate: e.target.value || undefined })} onClick={(e) => e.stopPropagation()} aria-label="Due date" />
                    ) : <span className="tabular-nums text-foreground-secondary">due {a.dueDate ? fmtShort(a.dueDate) : '-'}</span>}
                    {draft && a.dueDate && <span className="text-meta tabular-nums text-foreground-secondary">{fmtShort(a.dueDate)}</span>}
                  </div>
                  {task && (
                    <div className="mt-2 flex items-center gap-1.5 pl-7 text-meta text-success">
                      <Check size={12} aria-hidden /> Task <span className="num">{task.id}</span> created{m.scope.stage && <> on the {STAGE_LABEL[m.scope.stage]} stage</>}
                      <Link to={m.scope.projectId ? `/projects/${m.scope.projectId}` : '/my-day'} className={cx(textLink, 'ml-auto inline-flex items-center gap-1')} onClick={(e) => e.stopPropagation()}>Open <ArrowRight size={12} aria-hidden /></Link>
                    </div>
                  )}
                </div>
              );
            })}
            {!mom.actions.length && <p className="text-table text-foreground-secondary">No actions found.</p>}
            {draft && <button type="button" className={button('ghost', 'self-start')} onClick={() => updateMom(mom.id, { actions: [...mom.actions, { text: '' }] })}><Plus size={14} aria-hidden /> Add action</button>}
          </div>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-meta">
        {mom.status === 'DRAFT' ? (
          <>
            <span className="text-foreground-secondary">
              {unassigned > 0 && <span className="mr-1 font-medium text-danger">{unassigned} unassigned.</span>}
              Publishing creates {mom.actions.length + followUps} tasks and emails {m.attendeeIds.length} attendees.
            </span>
            <button type="button" className={button('primary')} disabled={unassigned > 0 || blank || !!publishDenied} title={publishDenied ?? (unassigned ? 'Assign an owner to every action first' : blank ? 'Fill in or remove empty items' : undefined)} onClick={() => publishMom(mom.id)}>
              <Send size={14} aria-hidden /> Publish MOM
            </button>
          </>
        ) : (
          <>
            <span className="flex items-center gap-1.5 text-success"><Check size={14} aria-hidden /> {momTasks.length} tasks created · MOM emailed to {m.attendeeIds.length} attendees</span>
            {momMail && <Link to={`/outbox?id=${momMail.id}`} className={cx(textLink, 'inline-flex items-center gap-1')}><Mail size={12} aria-hidden /> View in Outbox</Link>}
          </>
        )}
      </div>
    </Panel>
  );
}

// ---- sidebar ---------------------------------------------------------------------------------------------------

function Sidebar({ m }: { m: Meeting }) {
  const people = useStore((s) => s.people);
  const invite = useStore((s) => s.emails.find((e) => e.kind === 'INVITE' && e.relatedId === m.id));
  const [copied, setCopied] = useState(false);
  const person = (id: string) => people.find((p) => p.id === id);
  return (
    <aside className="flex min-w-0 flex-col gap-6">
      <Panel title="Teams meeting" actions={<SimulatedTag />} bodyClassName="p-4">
        <p className="truncate rounded-input bg-background-secondary px-2 py-1.5 font-mono text-meta text-foreground-secondary" title={m.teamsJoinUrl}>{m.teamsJoinUrl}</p>
        <div className="mt-3 flex gap-2">
          <button type="button" className={button('primary', 'flex-1')} disabled={m.status === 'ENDED'} onClick={() => toast('Simulated: no Teams call is started')}>
            <Video size={14} aria-hidden /> {m.status === 'ENDED' ? 'Meeting ended' : 'Join'}
          </button>
          <button type="button" className={button()} onClick={() => { navigator.clipboard?.writeText(m.teamsJoinUrl).catch(() => {}); setCopied(true); }}>
            <Copy size={14} aria-hidden /> {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        {invite && (
          <Link to={`/outbox?id=${invite.id}`} className="mt-3 flex items-center gap-1.5 text-meta text-foreground-secondary hover:text-foreground">
            <Mail size={12} aria-hidden /> Invite sent to {invite.toIds.length} attendees on <span className="tabular-nums">{fmtShort(invite.at.slice(0, 10))}</span> <ArrowRight size={12} aria-hidden />
          </Link>
        )}
      </Panel>

      {m.scope.projectId && <ProjectReviewPanel projectId={m.scope.projectId} stage={m.scope.stage} />}

      <Panel title="Attendees" count={m.attendeeIds.length} bodyClassName="p-4">
        <ul className="flex flex-col gap-3">
          {m.attendeeIds.map((id) => (
            <li key={id} className="flex items-center gap-2">
              <Avatar name={person(id)?.name ?? id} />
              <span className="min-w-0">
                <span className="block truncate text-table font-medium text-foreground">{person(id)?.name ?? id}{id === m.organiserId && <span className="ml-1 text-meta font-normal text-foreground-secondary">organiser</span>}</span>
                <span className="block truncate text-meta text-foreground-secondary">{person(id)?.title}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      {m.status === 'ENDED' && <Agenda m={m} />}
    </aside>
  );
}

/** Live project facts for a project review (the agenda is a snapshot from when the meeting was scheduled). */
function ProjectReviewPanel({ projectId, stage }: { projectId: string; stage?: Meeting['scope']['stage'] }) {
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const teams = useStore((s) => s.teams);
  const rv = projectReview({ projects, requests, decisions }, projectId, stage);
  if (!rv) return null;
  const team = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const late = (rv.varianceDays ?? 0) > 0;
  const dt = 'text-table text-foreground-secondary';
  const dd = 'min-w-0 text-table text-foreground';
  return (
    <Panel title="Project review" bodyClassName="p-4">
      <dl className="grid grid-cols-[minmax(0,112px)_minmax(0,1fr)] gap-x-3 gap-y-2">
        <dt className={dt}>Project</dt><dd className={dd}><Link to={`/projects/${rv.project.id}`} className={textLink}>{rv.project.name}</Link></dd>
        <dt className={dt}>Stage</dt><dd className={dd}>{rv.project.onHold ? 'On hold' : STAGE_LABEL[rv.stage]}</dd>
        <dt className={dt}>Milestone</dt>
        <dd className={dd}>{rv.milestone ? <>{rv.milestone}{rv.committed && <span className="tabular-nums"> · {fmtShort(rv.committed)}</span>}</> : '–'}</dd>
        <dt className={dt}>Forecast</dt>
        <dd className={cx(dd, 'tabular-nums', late && 'text-danger')}>{rv.forecast ? <>{fmtShort(rv.forecast)}{rv.varianceDays !== null && ` (${rv.varianceDays > 0 ? '+' : ''}${rv.varianceDays}d)`}</> : '–'}</dd>
      </dl>
      <h3 className="mt-4 text-table font-medium text-foreground">Open blockers <span className="tabular-nums font-normal text-foreground-tertiary">{rv.blockers.length}</span></h3>
      {rv.blockers.length ? (
        <ul className="mt-1 flex flex-col gap-1">
          {rv.blockers.slice(0, 4).map((r) => (
            <li key={r.id} className="min-w-0 text-table">
              <Link to={`/requests?id=${r.id}`} className={cx(textLink, 'block truncate')} title={r.title}>{r.title}</Link>
              <span className="text-meta text-foreground-secondary">{team(r.toId)} · {PHASE_LABEL[requestPhase(r)]}</span>
            </li>
          ))}
          {rv.blockers.length > 4 && <li className="text-meta text-foreground-secondary">and {rv.blockers.length - 4} more</li>}
        </ul>
      ) : <p className="mt-1 text-table text-foreground-secondary">No open blockers.</p>}
      <h3 className="mt-4 text-table font-medium text-foreground">Pending decisions <span className="tabular-nums font-normal text-foreground-tertiary">{rv.decisions.length}</span></h3>
      {rv.decisions.length ? (
        <ul className="mt-1 flex flex-col gap-1">
          {rv.decisions.map((d) => <li key={d.id} className="truncate text-table text-foreground" title={d.title}>{d.title}</li>)}
        </ul>
      ) : <p className="mt-1 text-table text-foreground-secondary">No pending decisions.</p>}
    </Panel>
  );
}
