// #/meetings: week view + list, and the schedule dialog (pre-filled from ?project=&stage=).
import { CalendarPlus, ChevronLeft, ChevronRight, Repeat, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Avatar, Badge, button, cx, Dialog, StatusBadge as DsStatusBadge, EmptyState, Field, IconButton, Input, PageHeader, Panel, Select,
  SimulatedTag, table,
} from '../../design';
import { leaderOf, headId } from '../../domain/rules';
import { RAIL_STAGES, STAGE_LABEL, type Meeting, type StageCode } from '../../domain/types';
import { addDays, daysBetween, fmtDay, fmtShort, weekStart } from '../../lib/dates';
import { meetingDate, meetingTime, projectReview, scheduleMeeting, useDenied } from '../../sim/teams';
import { isRequestLive } from '../../store/selectors';
import { useStore } from '../../store/store';
import { useShallow } from 'zustand/react/shallow';

/** Does meeting m occur on day d (weekly meetings repeat on the same weekday)? */
const occursOn = (m: Meeting, d: string) => {
  const diff = daysBetween(meetingDate(m), d);
  return diff === 0 || (m.recurrence === 'weekly' && diff > 0 && diff % 7 === 0);
};

export function MeetingsPage() {
  const [params, setParams] = useSearchParams();
  const prefill = params.get('project') ? { projectId: params.get('project')!, stage: (params.get('stage') ?? undefined) as StageCode | undefined } : null;
  const denied = useDenied('scheduleMeeting');
  const [open, setOpen] = useState(!!prefill && !denied);
  const close = (o: boolean) => {
    setOpen(o);
    if (!o && prefill) setParams({}, { replace: true });
  };
  return (
    <>
      <PageHeader
        title="Meetings"
        subtitle={<SimulatedTag label="Simulated Teams" />}
        actions={<button type="button" className={button('primary')} disabled={!!denied} title={denied} onClick={() => setOpen(true)}><CalendarPlus size={14} aria-hidden /> Schedule meeting</button>}
      />
      <div className="flex flex-col gap-6">
        <WeekView />
        <MeetingList />
      </div>
      {open && <ScheduleDialog prefill={prefill} onOpenChange={close} />}
    </>
  );
}

// ---- week view -------------------------------------------------------------------------------------------------

function WeekView() {
  const today = useStore((s) => s.demoToday);
  const meetings = useStore((s) => s.meetings);
  const projects = useStore((s) => s.projects);
  const [offset, setOffset] = useState(0);
  const mon = addDays(weekStart(today), offset * 7);
  const days = [0, 1, 2, 3, 4].map((i) => addDays(mon, i));
  return (
    <Panel
      title={<>Week of <span className="tabular-nums">{fmtShort(mon)}</span></>}
      actions={
        <>
          <IconButton label="Previous week" variant="secondary" onClick={() => setOffset(offset - 1)}><ChevronLeft size={14} /></IconButton>
          <button type="button" className={button()} onClick={() => setOffset(0)}>This week</button>
          <IconButton label="Next week" variant="secondary" onClick={() => setOffset(offset + 1)}><ChevronRight size={14} /></IconButton>
        </>
      }
      bodyClassName="overflow-x-auto"
    >
      <div role="group" aria-label="Week view" className="grid min-w-[640px] grid-cols-5 divide-x divide-border md:min-w-0">
        {days.map((d) => {
          const ms = meetings.filter((m) => occursOn(m, d)).sort((a, b) => meetingTime(a).localeCompare(meetingTime(b)));
          return (
            <div key={d} className={cx('min-h-[152px] p-2', d === today && 'bg-background-secondary')}>
              <div className={cx('mb-2 flex items-center justify-between text-meta tabular-nums', d === today ? 'font-medium text-foreground' : 'text-foreground-secondary')}>
                <span>{fmtDay(d)}</span>
                {d === today && <Badge>Today</Badge>}
              </div>
              <div className="flex flex-col gap-2">
                {ms.map((m) => (
                  <Link key={m.id} to={`/meetings/${m.id}`} className="block rounded-input border border-border bg-surface px-2 py-1.5 transition-colors hover:border-border-hover hover:bg-surface-hover">
                    <div className="flex items-center gap-1 text-meta tabular-nums text-foreground-secondary">
                      {meetingTime(m)} {m.recurrence === 'weekly' && <Repeat size={12} aria-label="weekly" />}
                      {m.status === 'ENDED' && d === meetingDate(m) && <span className="ml-auto">Ended</span>}
                    </div>
                    <div className="line-clamp-2 text-table font-medium text-foreground">{m.title}</div>
                    {m.scope.projectId && (
                      <div className="truncate text-meta text-foreground-secondary">{projects.find((p) => p.id === m.scope.projectId)?.name}{m.scope.stage && ` · ${STAGE_LABEL[m.scope.stage]}`}</div>
                    )}
                  </Link>
                ))}
                {!ms.length && <span className="text-meta text-foreground-tertiary">No meetings</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ---- list ------------------------------------------------------------------------------------------------------

function MeetingList() {
  const meetings = useStore((s) => s.meetings);
  const moms = useStore((s) => s.moms);
  const projects = useStore((s) => s.projects);
  const people = useStore((s) => s.people);
  const navigate = useNavigate();
  const sorted = [...meetings].sort((a, b) => b.start.localeCompare(a.start));
  return (
    <Panel title="All meetings" count={meetings.length}>
      {sorted.length ? (
        <div className={table.wrap}>
          <table className={table.table}>
            <thead>
              <tr>
                <th className={table.th}>When</th><th className={table.th}>Meeting</th><th className={table.th}>Project</th>
                <th className={table.th}>Attendees</th><th className={table.th}>Status</th><th className={table.th}>MOM</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((m) => {
                const mom = moms.find((x) => x.id === m.momId);
                return (
                  <tr key={m.id} className={cx(table.tr, 'cursor-pointer [&:last-child>td]:border-b-0')} onClick={() => navigate(`/meetings/${m.id}`)}>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{fmtDay(meetingDate(m))} {meetingTime(m)}</td>
                    <td className={cx(table.td, 'min-w-[220px]')}>
                      <Link to={`/meetings/${m.id}`} className="font-medium text-foreground hover:underline">{m.title}</Link>
                      {m.recurrence === 'weekly' && <span className="ml-2 inline-flex items-center gap-1 text-meta text-foreground-secondary"><Repeat size={12} aria-hidden /> weekly</span>}
                    </td>
                    <td className={cx(table.td, 'min-w-[160px] text-foreground-secondary')}>
                      {projects.find((p) => p.id === m.scope.projectId)?.name ?? '-'}{m.scope.stage && ` · ${STAGE_LABEL[m.scope.stage]}`}
                      <ReviewMeta m={m} />
                    </td>
                    <td className={table.td}>
                      <div className="flex -space-x-1.5">
                        {m.attendeeIds.slice(0, 6).map((id) => <Avatar key={id} name={people.find((p) => p.id === id)?.name ?? id} className="ring-2 ring-surface" />)}
                        {m.attendeeIds.length > 6 && <span className="pl-2 tabular-nums text-foreground-secondary">+{m.attendeeIds.length - 6}</span>}
                      </div>
                    </td>
                    <td className={table.td}><DsStatusBadge kind="meeting" status={m.status} /></td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>
                      {mom ? <span className="inline-flex items-center gap-2"><DsStatusBadge kind="mom" status={mom.status} />{mom.upload && <span className="text-meta text-foreground-secondary">Uploaded</span>}</span>
                        : <span className="text-foreground-tertiary">-</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState>No meetings scheduled.</EmptyState>
      )}
    </Panel>
  );
}

// ---- schedule dialog -------------------------------------------------------------------------------------------

function ScheduleDialog({ prefill, onOpenChange }: { prefill: { projectId: string; stage?: StageCode } | null; onOpenChange: (open: boolean) => void }) {
  const s = useStore(useShallow((st) => ({
    projects: st.projects, requests: st.requests, people: st.people, teams: st.teams, demoToday: st.demoToday, currentPersonId: st.currentPersonId,
  })));
  const navigate = useNavigate();
  const [projectId, setProjectId] = useState(prefill?.projectId ?? '');
  const [stage, setStage] = useState<StageCode | ''>(prefill?.stage ?? s.projects.find((p) => p.id === prefill?.projectId)?.stage ?? '');
  const project = s.projects.find((p) => p.id === projectId);
  const defaultTitle = project ? `Weekly cross-functional review · ${project.name}` : '';
  const [title, setTitle] = useState(defaultTitle);
  const [date, setDate] = useState(s.demoToday);
  const [time, setTime] = useState('11:00');
  const [weekly, setWeekly] = useState(true);

  // Default attendees: head, project owner, the leads of every team holding a live request, plus the organiser.
  const defaultsFor = (pid: string) => {
    const p = s.projects.find((x) => x.id === pid);
    const reqTeams = s.requests.filter((r) => r.projectId === pid && isRequestLive(r)).map((r) => r.toId);
    const ids = [s.currentPersonId, headId(s), p?.ownerId, ...['dqa', 'electronics', 'sourcing', ...reqTeams].map((t) => leaderOf(s, t))];
    return [...new Set(ids.filter((x): x is string => !!x))];
  };
  const [attendees, setAttendees] = useState<string[]>(prefill ? defaultsFor(prefill.projectId) : [s.currentPersonId]);
  const [pick, setPick] = useState('');
  const pickable = useMemo(() => s.people.filter((p) => !attendees.includes(p.id) && !p.placeholder).concat(s.people.filter((p) => p.placeholder && !attendees.includes(p.id))), [s.people, attendees]);
  const name = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;

  const changeProject = (pid: string) => {
    setProjectId(pid);
    const p = s.projects.find((x) => x.id === pid);
    setStage(p?.stage ?? '');
    if (!title || title === defaultTitle) setTitle(p ? `Weekly cross-functional review · ${p.name}` : '');
    if (pid) setAttendees(defaultsFor(pid));
  };

  const submit = () => {
    const id = scheduleMeeting({ title: title.trim(), projectId: projectId || undefined, stage: stage || undefined, attendeeIds: attendees, date, time, weekly });
    onOpenChange(false);
    if (id) navigate(`/meetings/${id}`);
  };

  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={<span className="flex flex-wrap items-center gap-2">Schedule a Teams meeting <SimulatedTag /></span>}
      footer={
        <>
          <button type="button" className={button()} onClick={() => onOpenChange(false)}>Cancel</button>
          <button type="submit" form="schedule-meeting" className={button('primary')} disabled={!title.trim() || !attendees.length}>Schedule &amp; send invite</button>
        </>
      }
    >
      <form id="schedule-meeting" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Title" className="sm:col-span-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Weekly cross-functional review" />
        </Field>
        <Field label="Project">
          <Select value={projectId} onChange={(e) => changeProject(e.target.value)}>
            <option value="">No project</option>
            {s.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Stage">
          <Select value={stage} onChange={(e) => setStage(e.target.value as StageCode)} disabled={!projectId}>
            <option value="">Whole project</option>
            {RAIL_STAGES.map((st) => <option key={st} value={st}>{STAGE_LABEL[st]}</option>)}
          </Select>
        </Field>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
          <Field label="Time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></Field>
          <label className="flex h-9 items-center gap-1.5 text-body text-foreground">
            <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} className="h-4 w-4 accent-foreground" /> Weekly
          </label>
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <span className="text-meta font-medium text-foreground-secondary">Attendees <span className="tabular-nums">({attendees.length})</span></span>
          <div className="flex flex-wrap gap-2 rounded-input border border-border-strong p-2">
            {attendees.map((id) => (
              <span key={id} className="inline-flex h-7 items-center gap-1.5 rounded border border-border bg-background-secondary pl-1 pr-1 text-table text-foreground">
                <Avatar name={name(id)} className="!h-5 !w-5" /> {name(id)}
                <button type="button" aria-label={`Remove ${name(id)}`} className="grid h-6 w-6 place-items-center rounded text-foreground-secondary hover:bg-surface-active hover:text-foreground" onClick={() => setAttendees(attendees.filter((a) => a !== id))}><X size={12} /></button>
              </span>
            ))}
            <Select fieldSize="sm" className="!w-auto" value={pick} onChange={(e) => { if (e.target.value) setAttendees([...attendees, e.target.value]); setPick(''); }} aria-label="Add attendee">
              <option value="">+ Add attendee</option>
              {pickable.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.title}</option>)}
            </Select>
          </div>
          <span className="flex flex-wrap items-center gap-2 text-meta text-foreground-secondary">Attendees receive an Outlook invite with the Teams link. <SimulatedTag label="Simulated Outlook" /></span>
        </div>
        {project && (
          <p className="text-table text-foreground-secondary sm:col-span-2">
            The agenda is built from the overdue items, blockers and open requests on <span className="font-medium text-foreground">{project.name}</span>{stage && ` (${STAGE_LABEL[stage]} stage)`}.
          </p>
        )}
      </form>
    </Dialog>
  );
}

/** Upcoming milestone, open blockers and pending decisions of a project review, live from shared state. */
function ReviewMeta({ m }: { m: Meeting }) {
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const rv = m.scope.projectId ? projectReview({ projects, requests, decisions }, m.scope.projectId, m.scope.stage) : null;
  if (!rv) return null;
  return (
    <div className="text-meta text-foreground-secondary">
      {rv.milestone && rv.committed && <span className={cx('tabular-nums', (rv.varianceDays ?? 0) > 0 && 'text-danger')}>{rv.milestone} {fmtShort(rv.committed)} · </span>}
      <span className="tabular-nums">{rv.blockers.length} blockers · {rv.decisions.length} decisions</span>
    </div>
  );
}
