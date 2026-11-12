// #/tower: the head's one screen. Exceptions inbox, projects at red, blocker heatmap.
import { AlertTriangle, Bell, CalendarCheck, CalendarPlus, Check, ChevronRight, CornerUpLeft, Reply, ShieldCheck, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { cx, DatePair, WaitingChip } from '../../design';
import { isOpen } from '../../domain/metrics';
import { headId } from '../../domain/rules';
import { ASK_LABEL, type Decision, type Exception, type ExceptionAction, type RuleId } from '../../domain/types';
import { addWorkingDays, daysBetween, fmtLong, fmtShort } from '../../lib/dates';
import { scheduleMeeting } from '../../sim/teams';
import { AGE_BUCKETS, blockerHeatmap, isRequestLive, shortTeam, useExceptions } from '../../store/selectors';
import { useStore } from '../../store/store';

export function TowerPage() {
  const today = useStore((s) => s.demoToday);
  const [filter, setFilter] = useState<Group>('ALL');
  return (
    <>
      <PageHeader
        title="Control Tower"
        subtitle={<>As of <span className="font-mono text-ink">{fmtLong(today)}</span>. What needs you, and what is going wrong.</>}
      />
      <div className="grid grid-cols-[minmax(0,1fr)_420px] gap-6">
        <ExceptionsInbox filter={filter} setFilter={setFilter} />
        <div className="flex flex-col gap-6">
          <RedProjects />
          <BlockerHeatmap />
        </div>
      </div>
    </>
  );
}

// ---- Action cards: the four things to look at first -------------------------------------------------------

type Group = 'ALL' | 'DECIDE' | 'APPROVAL' | 'DATES' | 'PEOPLE' | 'STUCK';
const GROUPS: Record<Exclude<Group, 'ALL'>, { label: string }> = {
  DECIDE: { label: 'Decisions & input' },
  APPROVAL: { label: 'Approvals & gates' },
  DATES: { label: 'Date extensions' },
  PEOPLE: { label: 'Involve people' },
  STUCK: { label: 'Stuck / overloaded' },
};
/** Which bucket an inbox item sits in: by the ask's kind for decisions, by rule otherwise. */
function groupOf(e: Exception, decisions: Decision[]): Exclude<Group, 'ALL'> {
  if (e.ruleId === 'R1' || e.ruleId === 'R2') return 'DATES';
  if (e.ruleId !== 'R3') return 'STUCK';
  const k = decisions.find((d) => d.id === e.entityId)?.kind;
  return k === 'APPROVAL' || k === 'GATE' ? 'APPROVAL' : k === 'DATE_EXTENSION' ? 'DATES' : k === 'INVOLVE' || k === 'SUPPORT' ? 'PEOPLE' : 'DECIDE';
}
function useInGroup() {
  const decisions = useStore((s) => s.decisions);
  return (e: Exception, g: Group) => g === 'ALL' || groupOf(e, decisions) === g;
}

function useHeadInbox() {
  const all = useExceptions();
  const people = useStore((s) => s.people);
  const head = headId({ people });
  return useMemo(
    () => all.filter((e) => e.routedToId === head).sort((a, b) => a.ruleId.localeCompare(b.ruleId) || a.since.localeCompare(b.since)),
    [all, head],
  );
}

// ---- Red projects: what is going wrong, where ---------------------------------------------------------------

function RedProjects() {
  const projects = useStore((s) => s.projects);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const name = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const red = useMemo(() => projects.filter((p) => p.rag === 'red').map((p) => {
    const forecast = tasks.filter((t) => t.projectId === p.id && isOpen(t)).reduce((m, t) => (t.forecastDate > m ? t.forecastDate : m), p.nextMilestoneDate ?? '');
    const waitingOn = requests.find((r) => r.projectId === p.id && isRequestLive(r))?.toId;
    return { p, forecast, waitingOn };
  }).sort((a, b) => b.forecast.localeCompare(a.forecast)), [projects, tasks, requests]);
  return (
    <section className="card border-l-4 border-l-late" aria-label="Projects at red">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><AlertTriangle size={16} className="text-late" aria-hidden />Projects at red</h2>
        <span className="num text-kpi font-medium text-late">{red.length}</span>
      </div>
      <ul className="max-h-[320px] overflow-y-auto">
        {red.length === 0 && <li className="px-4 py-6 text-center text-ink-2">No project is at red.</li>}
        {red.map(({ p, forecast, waitingOn }) => (
          <li key={p.id} className="border-b border-line last:border-0">
            <Link to={`/projects/${p.id}`} className="block px-4 py-2.5 hover:bg-canvas">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] font-medium">{p.name}</span>
                <span className="shrink-0 text-[11px] text-ink-2">{name(p.teamId)} · {p.stage === 'PROTO' ? 'Proto' : p.stage}</span>
              </div>
              {p.nextMilestoneDate && (
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-2">
                  <span className="truncate">{p.nextMilestone}</span>
                  <DatePair committed={p.nextMilestoneDate} forecast={forecast} className="ml-auto shrink-0 text-[11px]" />
                </div>
              )}
              {waitingOn && <WaitingChip to={name(waitingOn)} className="mt-1" />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- Exceptions inbox --------------------------------------------------------------------------------------

const RULE_LABEL: Record<RuleId, string> = {
  R1: 'Slip', R2: 'Past milestone', R3: 'Needs decision', R4: 'Stale', R5: 'Overload', R6: 'Not acknowledged', R7: 'Overdue',
};
const RULE_TONE: Record<RuleId, string> = {
  R1: 'bg-late-soft text-late', R2: 'bg-late-soft text-late', R3: 'bg-accent-soft text-accent',
  R4: 'bg-hold-soft text-ink-2', R5: 'bg-risk-soft text-risk', R6: 'bg-wait-soft text-wait', R7: 'bg-late-soft text-late',
};

function ExceptionsInbox({ filter, setFilter }: { filter: Group; setFilter: (g: Group) => void }) {
  const inbox = useHeadInbox();
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const decisions = useStore((s) => s.decisions);
  const log = useStore((s) => s.actionLog);
  const inGroup = useInGroup();
  const groups = (Object.keys(GROUPS) as Group[]).filter((g) => inbox.some((e) => inGroup(e, g)));
  const shown = inbox.filter((e) => inGroup(e, filter));
  const cleared = log.filter((l) => l.action.startsWith('EXCEPTION_')).slice(-4).reverse();
  const teamName = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const person = (id: string) => people.find((p) => p.id === id)?.name ?? id;
  const tasks = useStore((s) => s.tasks);
  const titleOf = (id: string) => decisions.find((d) => d.id === id)?.title ?? tasks.find((t) => t.id === id)?.title ?? id;

  return (
    <section id="inbox" className="card flex scroll-mt-4 flex-col" aria-label="Exceptions inbox">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <h2 className="text-[15px] font-semibold">Your input needed</h2>
          <p className="text-table text-ink-2">Clear each one with an action. Every action is logged.</p>
        </div>
        <span className="num text-kpi font-medium text-accent">{inbox.length}</span>
      </div>
      <div className="flex gap-1.5 border-b border-line px-4 py-2">
        {(['ALL', ...groups] as Group[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setFilter(r)}
            className={cx('rounded-full border px-2.5 py-0.5 text-[12px]', filter === r ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-2 hover:text-ink')}
          >
            {r === 'ALL' ? 'All' : GROUPS[r].label}
            <span className="num ml-1.5">{inbox.filter((e) => inGroup(e, r)).length}</span>
          </button>
        ))}
      </div>
      <ul className="relative max-h-[560px] flex-1 overflow-y-auto">
        {shown.length === 0 && <li className="px-4 py-12 text-center text-ink-2">Inbox clear. Nothing needs you right now.</li>}
        {rollup(shown, tasks).map((x) => ('items' in x
          ? <ProjectRollup key={x.projectId} projectId={x.projectId} items={x.items} row={(e) => <ExceptionRow key={e.id} ex={e} team={teamName(e.teamId)} person={person} />} />
          : <ExceptionRow key={x.id} ex={x} team={teamName(x.teamId)} raisedBy={decisions.find((d) => d.id === x.entityId)?.raisedById} person={person} />))}
      </ul>
      {cleared.length > 0 && (
        <div className="border-t border-line bg-canvas px-4 py-2.5">
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-2">Recently cleared · logged</div>
          <ul className="flex flex-col gap-0.5">
            {cleared.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-table">
                <Check size={12} className="text-ok" aria-hidden />
                <span className="font-mono text-ink-2">{fmtShort(l.at)}</span>
                <span className="font-medium">{l.action.replace('EXCEPTION_', '').replace('_', ' ').toLowerCase()}</span>
                <span className="truncate text-ink-2">{titleOf(l.entityId.split(':')[1])}{l.note ? ` · “${l.note}”` : ''}</span>
                <span className="ml-auto shrink-0 text-ink-2">{person(l.byId)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function ExceptionRow({ ex, team, raisedBy, person, compact }: { ex: Exception; team: string; raisedBy?: string; person: (id: string) => string; compact?: boolean }) {
  const decide = useStore((s) => s.decideException);
  const [mode, setMode] = useState<ExceptionAction | null>(null);
  const [note, setNote] = useState('');
  const dateRule = ex.ruleId === 'R1' || ex.ruleId === 'R2';
  const submit = () => {
    if (!mode || (needsNote && !note.trim()) || (mode === 'REASSIGN' && !who)) return;
    if (!decide(ex, mode, note.trim(), mode === 'REASSIGN' ? { ownerId: who } : cond ? { conditional: true } : undefined)) return;
    if (mode === 'REASSIGN' && meet) {
      scheduleMeeting({ title: `${d?.title ?? ex.title}: discussion`, attendeeIds: [...new Set([who, d?.raisedById].filter((x): x is string => !!x))],
        projectId: linkedProject, date: meetDate, time: meetTime, durationMin: 30, weekly: false });
    }
  };
  const href = useStore((s) => {
    const id = ex.entityId;
    if (id.includes(':')) return `/projects/${id.split(':')[0]}`;
    if (s.requests.some((r) => r.id === id)) return `/requests?id=${id}`;
    const t = s.tasks.find((x) => x.id === id);
    if (t) return t.projectId ? `/projects/${t.projectId}` : `/team/${t.teamId}`;
    return `/team/${ex.teamId}`;
  });
  const allChanges = useStore((s) => s.dateChanges);
  const trail = useMemo(() => allChanges.filter((c) => c.entityId === ex.entityId).slice(-3), [allChanges, ex.entityId]);
  const projectId = useStore((s) => s.tasks.find((t) => t.id === ex.entityId)?.projectId);
  const meetings = useStore((s) => s.meetings);
  const moms = useStore((s) => s.moms);
  const mom = useMemo(() => {
    const m = [...moms].reverse().find((x) => x.status === 'PUBLISHED' && meetings.find((mt) => mt.id === x.meetingId)?.scope.projectId === projectId);
    return m && projectId ? { mom: m, meeting: meetings.find((mt) => mt.id === m.meetingId)! } : null;
  }, [moms, meetings, projectId]);
  const reasons = useStore((s) => s.reasonCodes);
  const teams = useStore((s) => s.teams);
  const reasonLabel = (code: string) => reasons.find((r) => r.code === code)?.label ?? code;
  const teamLabel = (id?: string) => (id ? shortTeam(teams.find((t) => t.id === id)?.name ?? id) : '');
  const d = useStore((s) => s.decisions.find((x) => x.id === ex.entityId));
  const people = useStore((s) => s.people);
  const [who, setWho] = useState('');
  const today = useStore((s) => s.demoToday);
  const [meet, setMeet] = useState(false);
  const [meetDate, setMeetDate] = useState(() => addWorkingDays(today, 1));
  const [meetTime, setMeetTime] = useState('11:00');
  const linkedProject = useStore((s) => s.tasks.find((t) => t.id === (d?.taskId ?? ex.entityId))?.projectId ?? undefined);
  const k = d?.kind;
  const involve = k === 'INVOLVE' || k === 'SUPPORT';
  const [cond, setCond] = useState(false);
  const gate = k === 'GATE';
  const dispute = !!d?.changeId;
  const primary: { action: ExceptionAction; label: string; icon: JSX.Element } = gate
    ? { action: 'DECIDE', label: 'Go', icon: <Check size={13} aria-hidden /> }
    : dispute ? { action: 'DECIDE', label: 'Uphold dispute', icon: <Check size={13} aria-hidden /> }
    : dateRule
    ? { action: 'ACCEPT_DATE', label: 'Accept date', icon: <CalendarCheck size={13} aria-hidden /> }
    : involve ? { action: 'REASSIGN', label: 'Bring in…', icon: <UserPlus size={13} aria-hidden /> }
    : k === 'APPROVAL' ? { action: 'DECIDE', label: 'Approve', icon: <ShieldCheck size={13} aria-hidden /> }
    : k === 'DATE_EXTENSION' ? { action: 'DECIDE', label: d?.proposedDate ? `Approve ${fmtShort(d.proposedDate)}` : 'Approve', icon: <CalendarCheck size={13} aria-hidden /> }
    : k === 'INPUT' ? { action: 'DECIDE', label: 'Reply', icon: <Reply size={13} aria-hidden /> }
    : ex.ruleId === 'R7' ? { action: 'DECIDE', label: 'Nudge owner', icon: <Bell size={13} aria-hidden /> }
    : { action: 'DECIDE', label: 'Decide', icon: <Check size={13} aria-hidden /> };
  const rejectLabel = dispute ? 'Keep booking' : gate ? 'Hold' : k === 'APPROVAL' || k === 'DATE_EXTENSION' ? 'Reject' : 'Push back';
  const badge = dispute ? 'Dispute' : d ? ASK_LABEL[d.kind] : RULE_LABEL[ex.ruleId];
  const needsNote = mode === 'PUSH_BACK' || (mode === 'DECIDE' && (k === 'INPUT' || cond));

  return (
    <li className={cx('border-b border-line px-4 py-3 last:border-0', mode && 'bg-accent-soft/40')}>
      <div className={cx('flex gap-3', compact ? 'flex-col gap-1.5' : 'items-start')}>
        <span className={cx('mt-0.5 shrink-0 rounded px-1.5 py-px text-center text-[11px] font-medium', compact ? 'self-start' : 'w-[92px]', RULE_TONE[ex.ruleId])} title={`Rule ${ex.ruleId}`}>
          {badge}
        </span>
        <div className="min-w-0 flex-1">
          <Link to={d?.projectId ? `/projects/${d.projectId}${d.kind === 'GATE' ? '?tab=gate' : ''}` : href} className="font-medium hover:text-accent hover:underline">{ex.title}</Link>
          <div className="text-table text-ink-2">{ex.detail}</div>
          {d?.lessons && <pre className="mt-1 whitespace-pre-wrap rounded-input bg-canvas px-2 py-1 font-mono text-[11px] leading-4 text-ink-2">{d.lessons}</pre>}
          {d?.kind === 'DATE_EXTENSION' && d.proposedDate && (
            <div className="mt-0.5 text-table">Asks to move {d.taskId && <TaskDates id={d.taskId} />} → <b className="font-mono">{fmtShort(d.proposedDate)}</b></div>
          )}
          {(trail.length > 0 || (mom && dateRule)) && (
            <ul className="mt-1.5 flex flex-col gap-0.5 border-l-2 border-line pl-2 text-[11px] text-ink-2" aria-label="Trail">
              {trail.map((c) => (
                <li key={c.id}>
                  <span className="font-mono">{fmtShort(c.at)}</span> · {person(c.byId)} moved {c.field} <span className="font-mono text-ink">{fmtShort(c.from)} → {fmtShort(c.to)}</span> · {reasonLabel(c.reasonCode)}{c.attributedTo ? ` · booked to ${teamLabel(c.attributedTo)}` : ''}
                </li>
              ))}
              {mom && dateRule && mom.mom.decisions.map((d, i) => (
                <li key={i}>
                  <span className="font-mono">{fmtShort(mom.meeting.start.slice(0, 10))}</span> · <Link to={`/meetings/${mom.meeting.id}`} className="text-accent hover:underline">{mom.meeting.title}</Link> decided: “{d.text}”
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-2">
            <span className="rounded border border-line px-1">{team}</span>
            {raisedBy && <span>raised by {person(raisedBy)}</span>}
            <span className="font-mono">since {fmtShort(ex.since)}</span>
          </div>
        </div>
        {!mode && (
          <div className={cx('flex shrink-0 gap-1.5', compact && '[&>button]:h-9 [&>button]:flex-1 [&>button]:justify-center')}>
            {gate && (
              <button type="button" onClick={() => { setCond(true); setMode('DECIDE'); }} className="inline-flex h-7 items-center gap-1 rounded-input border border-accent bg-surface px-2.5 text-[12px] font-medium text-accent hover:bg-accent-soft">
                Conditional go
              </button>
            )}
            <button type="button" onClick={() => { setCond(false); setMode(primary.action); }} className="inline-flex h-7 items-center gap-1 rounded-input bg-accent px-2.5 text-[12px] font-medium text-surface hover:brightness-110">
              {primary.icon}{primary.label}
            </button>
            {d && !involve && d.status === 'PENDING' && (
              <button type="button" onClick={() => setMode('REASSIGN')} title="Bring someone in" className="inline-flex h-7 items-center gap-1 rounded-input border border-line bg-surface px-2.5 text-[12px] font-medium hover:border-accent">
                <UserPlus size={13} aria-hidden />{compact ? 'Bring in' : ''}
              </button>
            )}
            <button type="button" onClick={() => setMode('PUSH_BACK')} className="inline-flex h-7 items-center gap-1 rounded-input border border-line bg-surface px-2.5 text-[12px] font-medium hover:border-accent">
              <CornerUpLeft size={13} aria-hidden />{rejectLabel}
            </button>
          </div>
        )}
      </div>
      {mode && (
        <form className={cx('mt-2 flex flex-wrap gap-1.5', compact ? '[&>input]:basis-full' : 'ml-[104px] [&>input]:min-w-[180px]')} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {mode === 'REASSIGN' && (
            <select autoFocus value={who} onChange={(e) => setWho(e.target.value)} aria-label="Person to bring in"
              className="h-8 rounded-input border border-line bg-surface px-2 text-[13px] outline-none focus:border-accent">
              <option value="">Bring in who?</option>
              {people.filter((p) => p.role !== 'HEAD').map((p) => <option key={p.id} value={p.id}>{p.name} · {p.title}</option>)}
            </select>
          )}
          <input
            autoFocus={mode !== 'REASSIGN'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={cond ? 'Conditions to close (required): becomes a task for the project owner' : mode === 'PUSH_BACK' && gate ? 'What must be fixed before the next review? (required)' : mode === 'PUSH_BACK' ? `Why? (required)` : needsNote ? 'Your reply (required)' : mode === 'REASSIGN' ? 'What should they do? (optional)' : 'One-line note (optional)'}
            className="h-8 flex-1 rounded-input border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-accent"
          />
          <button type="submit" disabled={(needsNote && !note.trim()) || (mode === 'REASSIGN' && !who)} className="h-8 rounded-input bg-accent px-3 text-[12px] font-medium text-surface disabled:opacity-40">
            {cond ? 'Conditional go' : mode === 'PUSH_BACK' ? rejectLabel : mode === 'REASSIGN' ? (meet ? 'Bring in & invite' : 'Bring in') : primary.label}
          </button>
          <button type="button" onClick={() => { setMode(null); setNote(''); setCond(false); }} className="h-8 rounded-input px-2 text-[12px] text-ink-2 hover:text-ink">Cancel</button>
          {mode === 'REASSIGN' && (
            <div className="flex basis-full flex-wrap items-center gap-2 text-[12px]">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={meet} onChange={(e) => setMeet(e.target.checked)} className="accent-[var(--accent)]" />
                <CalendarPlus size={13} className="text-accent" aria-hidden /> Also schedule a meeting
              </label>
              {meet && (
                <>
                  <input type="date" value={meetDate} min={today} onChange={(e) => e.target.value && setMeetDate(e.target.value)} aria-label="Meeting date" className="h-7 rounded-input border border-line bg-surface px-1.5 font-mono" />
                  <input type="time" value={meetTime} onChange={(e) => e.target.value && setMeetTime(e.target.value)} aria-label="Meeting time" className="h-7 rounded-input border border-line bg-surface px-1.5 font-mono" />
                  <span className="text-ink-2">30 min Teams invite to them{d ? ' and the raiser' : ''}</span>
                </>
              )}
            </div>
          )}
        </form>
      )}
    </li>
  );
}

function TaskDates({ id }: { id: string }) {
  const t = useStore((s) => s.tasks.find((x) => x.id === id));
  return t ? <span className="font-mono">{fmtShort(t.committedDate)}</span> : null;
}

// ---- Roll-up: one row per project for its slipped dates (R1/R2), instead of one row per task or activity ---------

const projectOf = (e: Exception, tasks: { id: string; projectId?: string | null }[]) =>
  e.entityId.includes(':') ? e.entityId.split(':')[0] : tasks.find((t) => t.id === e.entityId)?.projectId ?? undefined;

/** Keeps order; date exceptions of a project with 2+ of them collapse into one group at the first one's position. */
function rollup(list: Exception[], tasks: { id: string; projectId?: string | null }[]): (Exception | { projectId: string; items: Exception[] })[] {
  const byProject = new Map<string, Exception[]>();
  for (const e of list) {
    const pid = (e.ruleId === 'R1' || e.ruleId === 'R2') && projectOf(e, tasks);
    if (pid) byProject.set(pid, [...(byProject.get(pid) ?? []), e]);
  }
  const out: (Exception | { projectId: string; items: Exception[] })[] = [];
  const placed = new Set<string>();
  for (const e of list) {
    const pid = (e.ruleId === 'R1' || e.ruleId === 'R2') && projectOf(e, tasks);
    const group = pid ? byProject.get(pid)! : null;
    if (!pid || !group || group.length < 2) out.push(e);
    else if (!placed.has(pid)) { placed.add(pid); out.push({ projectId: pid, items: group }); }
  }
  return out;
}

function ProjectRollup({ projectId, items, row }: { projectId: string; items: Exception[]; row: (e: Exception) => JSX.Element }) {
  const p = useStore((s) => s.projects.find((x) => x.id === projectId));
  const tasks = useStore((s) => s.tasks);
  const teams = useStore((s) => s.teams);
  const decide = useStore((s) => s.decideException);
  const [open, setOpen] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [note, setNote] = useState('');
  // Worst slip: latest forecast among the items (tasks by id, activities from the plan).
  const forecastOf = (e: Exception) => e.entityId.includes(':')
    ? p?.plan?.find((a) => `${projectId}:${a.activityId}` === e.entityId)?.forecastEnd ?? ''
    : tasks.find((t) => t.id === e.entityId)?.forecastDate ?? '';
  const worst = items.reduce((w, e) => (forecastOf(e) > forecastOf(w) ? e : w), items[0]);
  const worstDate = forecastOf(worst);
  const over = p?.nextMilestoneDate && worstDate ? daysBetween(p.nextMilestoneDate, worstDate) : 0;
  const team = shortTeam(teams.find((t) => t.id === p?.teamId)?.name ?? '');
  return (
    <li className="border-b border-line px-4 py-3 last:border-0">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 w-[92px] shrink-0 rounded bg-late-soft px-1.5 py-px text-center text-[11px] font-medium text-late">Project at risk</span>
        <div className="min-w-0 flex-1">
          <Link to={`/projects/${projectId}`} className="font-medium hover:text-accent hover:underline">{p?.name ?? projectId}</Link>
          <div className="text-table text-ink-2">
            <b className="text-ink">{items.length} items</b> land after “{p?.nextMilestone}” ({p?.nextMilestoneDate ? fmtShort(p.nextMilestoneDate) : '–'})
            {over > 0 && <>, worst <b className="text-late">+{over}d</b>: {worst.title.split(' · ')[0]}</>}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-2">
            <span className="rounded border border-line px-1">{team}</span>
            <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-0.5 font-medium text-accent hover:underline">
              <ChevronRight size={12} className={cx('transition', open && 'rotate-90')} aria-hidden />{open ? 'Hide' : 'Show'} items
            </button>
          </div>
        </div>
        {!pushing && (
          <div className="flex shrink-0 gap-1.5">
            <button type="button" onClick={() => items.forEach((e) => decide(e, (e.ruleId === 'R1' || e.ruleId === 'R2') ? 'ACCEPT_DATE' : 'DECIDE', 'Accepted for the whole project'))}
              className="inline-flex h-7 items-center gap-1 rounded-input bg-accent px-2.5 text-[12px] font-medium text-surface hover:brightness-110">
              <CalendarCheck size={13} aria-hidden />Accept all dates
            </button>
            <button type="button" onClick={() => setPushing(true)} className="inline-flex h-7 items-center gap-1 rounded-input border border-line bg-surface px-2.5 text-[12px] font-medium hover:border-accent">
              <CornerUpLeft size={13} aria-hidden />Push back
            </button>
          </div>
        )}
      </div>
      {pushing && (
        <form className="ml-[104px] mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (note.trim()) items.forEach((x) => decide(x, 'PUSH_BACK', note.trim())); }}>
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should the team do to hold the milestone? (required)"
            className="h-8 flex-1 rounded-input border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-accent" />
          <button type="submit" disabled={!note.trim()} className="h-8 rounded-input bg-accent px-3 text-[12px] font-medium text-surface disabled:opacity-40">Push back all</button>
          <button type="button" onClick={() => { setPushing(false); setNote(''); }} className="h-8 rounded-input px-2 text-[12px] text-ink-2 hover:text-ink">Cancel</button>
        </form>
      )}
      {open && <ul className="ml-[104px] mt-2 rounded-input border border-line bg-canvas">{items.map(row)}</ul>}
    </li>
  );
}

// ---- Department blocker heatmap ----------------------------------------------------------------------------

function BlockerHeatmap() {
  const navigate = useNavigate();
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const today = useStore((s) => s.demoToday);
  const rows = useMemo(() => blockerHeatmap(requests, today), [requests, today]);
  const max = Math.max(1, ...rows.flatMap((r) => r.cells));
  const name = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const top = rows[0];

  return (
    <section className="card p-4" aria-label="Department blocker heatmap">
      <h2 className="text-[15px] font-semibold">Who is holding work</h2>
      <p className="mb-3 text-table text-ink-2">
        Open requests by receiving team, by age.{top && <> <span className="font-medium text-wait">{name(top.toId)}</span> holds the most: <span className="num text-ink">{top.total}</span>.</>}
      </p>
      <table className="w-full table-fixed text-table">
        <thead>
          <tr className="text-[11px] text-ink-2">
            <th className="w-[38%] pb-1 text-left font-medium">Receiving</th>
            {AGE_BUCKETS.map((b) => <th key={b} className="pb-1 font-mono font-medium">{b}d</th>)}
            <th className="pb-1 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.toId} className="cursor-pointer hover:bg-canvas" onClick={() => navigate(`/requests?to=${r.toId}`)} title={`Open ${name(r.toId)} queue`}>
              <td className="truncate py-0.5 pr-2">{name(r.toId)}</td>
              {r.cells.map((n, i) => {
                const pct = n ? 12 + Math.round((n / max) * 78) : 0;
                return (
                  <td key={i} className="p-0.5">
                    <div
                      className={cx('num grid h-7 place-items-center rounded-[4px] text-[12px]', pct > 50 ? 'text-surface' : n ? 'text-wait' : 'text-line')}
                      style={{ background: n ? `color-mix(in srgb, var(--wait) ${pct}%, var(--surface))` : 'var(--canvas)' }}
                    >
                      {n || '·'}
                    </div>
                  </td>
                );
              })}
              <td className="num py-0.5 text-right font-medium">{r.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
