// Simulated Microsoft Teams: meetings, invites, transcript and MOM publishing. Nothing leaves the browser.
import { PHASE_LABEL, requestPhase } from '../domain/requests';
import transcriptVtt from '../../seed/demo-meeting-transcript.vtt?raw';
import { extractMom, ownerFromText, parseVtt, resolveDate } from '../domain/mom-extractor';
import { check, type Permission } from '../domain/access';
import { isOpen, isOverdue } from '../domain/metrics';
import { parseMom } from '../domain/mom-upload';
import { isRequestBlocking } from '../domain/requests';
import { STAGE_LABEL, type AgendaItem, type Decision, type DomainState, type Meeting, type Mom, type Project, type Request, type StageCode } from '../domain/types';
import { daysBetween, fmtDay, fmtShort } from '../lib/dates';
import { esc } from '../lib/html';
import { isRequestLive, shortTeam } from '../store/selectors';
import { useStore } from '../store/store';
import { toast } from '../store/toast';
import { sendEmail } from './mailer';
import { notify } from './notifications';

export const joinUrl = (id: string) => `https://teams.microsoft.com/l/meetup-join/DEMO-${id}`;
export const meetingDate = (m: Pick<Meeting, 'start'>) => m.start.slice(0, 10);
export const meetingTime = (m: Pick<Meeting, 'start'>) => m.start.slice(11, 16);

/** The one permission gate for every mutating meeting function: refused = warning toast, nothing changes. */
function allowed(action: Permission): boolean {
  const s = useStore.getState();
  const v = check(s, s.currentPersonId, action);
  if (!v.ok) toast(v.reason, { tone: 'warn' });
  return v.ok;
}

/** The seeded VTT is the 16 Oct MHI 2028 review; only meetings on that project (whole project or DV) get it. */
export const hasSeedTranscript = (m: Pick<Meeting, 'scope'>) =>
  m.scope.projectId === 'prj-rac-01' && (!m.scope.stage || m.scope.stage === 'DV');

/** For screens: the refusal reason for this persona, or undefined when allowed (disable + tooltip). */
export const useDenied = (action: Permission) =>
  useStore((s) => { const v = check(s, s.currentPersonId, action); return v.ok ? undefined : v.reason; });

const name = (id: string) => useStore.getState().people.find((p) => p.id === id)?.name ?? id;
const teamName = (id: string) => shortTeam(useStore.getState().teams.find((t) => t.id === id)?.name ?? id);

export interface ProjectReview {
  project: Project;
  stage: StageCode;
  milestone: string | null;
  committed: string | null;
  forecast: string | null;
  /** Forecast − committed, calendar days (null when either is unknown). */
  varianceDays: number | null;
  /** Open requests that still block work on the project, oldest first. */
  blockers: Request[];
  /** Pending asks on the project (gate reviews, approvals, date extensions ...). */
  decisions: Decision[];
}

/** Project review facts for a meeting scope, live from shared state (Phase 04, 4K). Pure. The milestone is the scoped
 *  stage's stagePlan entry (committed vs forecast); the current stage falls back to project.nextMilestone. */
export function projectReview(s: Pick<DomainState, 'projects' | 'requests' | 'decisions'>, projectId: string, stage?: StageCode): ProjectReview | null {
  const project = s.projects.find((p) => p.id === projectId);
  if (!project) return null;
  const st = stage ?? project.stage;
  const e = project.stagePlan?.find((x) => x.stage === st && x.applicability !== 'SKIPPED');
  const current = st === project.stage;
  const milestone = current ? project.nextMilestone ?? (e ? `${STAGE_LABEL[st]} closure` : null) : e ? `${STAGE_LABEL[st]} closure` : null;
  const committed = (current ? project.nextMilestoneDate : null) ?? e?.committedEnd ?? null;
  const forecast = e?.forecastEnd || null;
  return {
    project, stage: st, milestone, committed, forecast,
    varianceDays: committed && forecast ? daysBetween(committed, forecast) : null,
    blockers: s.requests.filter((r) => r.projectId === projectId && isRequestBlocking(r)).sort((a, b) => a.raisedAt.localeCompare(b.raisedAt)),
    decisions: s.decisions.filter((d) => d.projectId === projectId && d.status === 'PENDING'),
  };
}

/** Auto agenda: upcoming milestone, pending decisions (gate reviews first), then open requests, blocked and overdue
 *  items in scope. Text is "<Kind>: <detail>". */
export function buildAgenda(scope: Meeting['scope']): AgendaItem[] {
  const s = useStore.getState();
  if (!scope.projectId) return [];
  const items: AgendaItem[] = [];
  const rv = projectReview(s, scope.projectId, scope.stage);
  if (rv?.milestone && rv.committed) {
    const slip = rv.varianceDays && rv.varianceDays > 0 ? `, forecast ${fmtShort(rv.forecast!)} (+${rv.varianceDays}d)` : '';
    items.push({ text: `Milestone: ${rv.milestone} ${fmtShort(rv.committed)}${slip}` });
  }
  for (const d of [...(rv?.decisions ?? [])].sort((a, b) => Number(b.kind === 'GATE') - Number(a.kind === 'GATE')))
    items.push({ text: `Decision: ${d.title}` });
  const tasks = s.tasks.filter((t) => t.projectId === scope.projectId && isOpen(t) && (!scope.stage || !t.stage || t.stage === scope.stage));
  for (const t of tasks) {
    const w = t.waitingOn;
    if (t.status === 'BLOCKED' || w?.kind === 'TEAM' || w?.kind === 'DEPT' || w?.kind === 'HEAD')
      items.push({ text: `Blocked: ${t.title}${w && w.kind !== 'NOTE' ? ` ⟶ ${w.kind === 'HEAD' ? 'R&D head' : teamName(w.id)}` : ''}`, refId: t.id });
  }
  for (const t of tasks) if (isOverdue(t, s.demoToday)) items.push({ text: `Overdue: ${t.title} (since ${fmtShort(t.forecastDate)})`, refId: t.id });
  for (const r of s.requests.filter((r) => r.projectId === scope.projectId && isRequestLive(r)))
    items.push({ text: `Open request: ${r.title} ⟶ ${teamName(r.toId)} (${PHASE_LABEL[requestPhase(r)].toLowerCase()})`, refId: r.id });
  const plan = s.projects.find((p) => p.id === scope.projectId)?.plan ?? [];
  const late = plan.filter((a) => (!scope.stage || a.stage === scope.stage) && a.status !== 'DONE' && a.forecastEnd < s.demoToday && a.status !== 'BLOCKED');
  // ponytail: cap plan activities so the agenda stays readable; show "+N more" if someone asks
  for (const a of late.slice(0, 3)) items.push({ text: `Overdue: ${a.sNo} ${a.name} (since ${fmtShort(a.forecastEnd)})`, refId: `${scope.projectId}:${a.activityId}` });
  return items;
}

export interface NewMeeting {
  title: string;
  projectId?: string;
  stage?: StageCode;
  attendeeIds: string[];
  date: string;
  time: string;
  durationMin?: number;
  weekly: boolean;
}

/** Creates the meeting, its agenda and the INVITE email. Returns the meeting id, or '' if refused. */
export function scheduleMeeting(input: NewMeeting): string {
  if (!allowed('scheduleMeeting')) return '';
  const s = useStore.getState();
  const id = `mtg-${s.meetings.length + 1}`;
  const scope = { projectId: input.projectId || undefined, stage: input.projectId ? input.stage : undefined };
  const m: Meeting = {
    id, title: input.title, scope, organiserId: s.currentPersonId, attendeeIds: input.attendeeIds,
    start: `${input.date}T${input.time}`, durationMin: input.durationMin ?? 60, recurrence: input.weekly ? 'weekly' : null,
    teamsJoinUrl: joinUrl(id), agenda: buildAgenda(scope), status: 'SCHEDULED',
  };
  useStore.setState((st) => ({ meetings: [...st.meetings, m] }));
  sendEmail({
    kind: 'INVITE', toIds: m.attendeeIds, ccIds: [m.organiserId], relatedId: id,
    subject: `Invitation: ${m.title} · ${fmtDay(input.date)} ${input.time}${input.weekly ? ' (weekly)' : ''}`,
    // The Teams link is shown as text only: the Outbox must never open the real Teams domain.
    html: `<p>${esc(name(m.organiserId))} invited you to a Microsoft Teams meeting.</p>
<p><b>${esc(m.title)}</b><br/>${fmtDay(input.date)}, ${esc(input.time)} (${m.durationMin} min)${input.weekly ? ', repeats weekly' : ''}</p>
<p>Join the meeting: <code>${esc(m.teamsJoinUrl)}</code> (simulated)</p>
${m.agenda.length ? `<p><b>Agenda</b></p><ol>${m.agenda.map((a) => `<li>${esc(a.text)}</li>`).join('')}</ol>` : ''}`,
  });
  for (const a of m.attendeeIds) if (a !== m.organiserId) notify(a, `Meeting invite: ${m.title}`, `/meetings/${id}`);
  useStore.getState().logAction('MEETING_SCHEDULE', id);
  return id;
}

const patchMeeting = (id: string, patch: Partial<Meeting>) =>
  useStore.setState((s) => ({ meetings: s.meetings.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
const patchMom = (id: string, patch: Partial<Mom>) =>
  useStore.setState((s) => ({ moms: s.moms.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));

/** "Simulate: meeting ended". Only the MHI 2028 review has a (seeded) transcript; other meetings end without one. */
export function endMeeting(id: string) {
  if (!allowed('scheduleMeeting')) return;
  const m = useStore.getState().meetings.find((x) => x.id === id);
  if (!m) return;
  patchMeeting(id, { status: 'ENDED', transcript: hasSeedTranscript(m) ? parseVtt(transcriptVtt) : undefined });
  useStore.getState().logAction('MEETING_END', id);
}

/** Runs the rule-based extractor and stores a DRAFT MOM (empty, to fill by hand, when there is no transcript). '' if refused. */
export function draftMom(meetingId: string): string {
  if (!allowed('scheduleMeeting')) return '';
  const s = useStore.getState();
  const m = s.meetings.find((x) => x.id === meetingId)!;
  const id = `mom-${s.moms.length + 1}`;
  const mom: Mom = { id, meetingId, status: 'DRAFT', points: m.agenda.map((a) => a.text), ...extractMom(m.transcript ?? [], meetingDate(m), s) };
  useStore.setState((st) => ({ moms: [...st.moms, mom] }));
  patchMeeting(meetingId, { momId: id });
  return id;
}

/** An ended meeting's MOM from an uploaded file (domain/mom-upload format) -> a draft to review and publish. */
export function uploadMom(meetingId: string, text: string, fileName = 'MOM.txt'): string[] {
  if (!allowed('scheduleMeeting')) return ['Not allowed.'];
  const s = useStore.getState();
  const m = s.meetings.find((x) => x.id === meetingId)!;
  const p = parseMom(s, text);
  if (!p.actions.length && !p.decisions.length) return p.errors.length ? p.errors : ['Nothing to import.'];
  const id = `mom-${s.moms.length + 1}`;
  const date = meetingDate(m);
  const mom: Mom = {
    id, meetingId, status: 'DRAFT',
    points: p.points.length ? p.points : m.agenda.map((a) => a.text),
    decisions: p.decisions.map((text) => ({ text })),
    actions: p.actions.map((a) => ({ text: a.text, ownerId: a.ownerId, dueDate: a.dueDate && a.dueDate >= date ? a.dueDate : undefined })),
    upload: { fileName, text, at: s.demoToday, byId: s.currentPersonId },
  };
  useStore.setState((st) => ({ moms: [...st.moms, mom] }));
  patchMeeting(meetingId, { momId: id });
  s.logAction('MOM_UPLOADED', id, fileName);
  return [];
}

export function updateMom(id: string, patch: Partial<Mom>) {
  if (allowed('scheduleMeeting')) patchMom(id, patch);
}

/** A decision that names a team and a date gets a follow-up task for that team's leader (e.g. Electronics, by the 19th). */
export function decisionFollowUp(text: string, m: Pick<Meeting, 'start'>) {
  const ownerId = ownerFromText(useStore.getState(), text);
  const due = resolveDate(text, meetingDate(m));
  return ownerId && due ? { ownerId, due } : null;
}

/** Publishes: one task per action (and per decision with an owner), the MOM record, an email and a notification to attendees.
 *  All or nothing: if the persona may not create any one of the tasks, nothing is created, published or sent. */
export function publishMom(momId: string): boolean {
  if (!allowed('publishMom')) return false;
  const s = useStore.getState();
  const mom = s.moms.find((x) => x.id === momId);
  const m = s.meetings.find((x) => x.id === mom?.meetingId);
  if (!mom || !m || mom.status === 'PUBLISHED') return false;
  const { projectId, stage } = m.scope;
  const toCreate = [
    ...mom.actions.filter((a) => !a.taskId).map((a) => ({ title: a.text, ownerIds: a.ownerId ? [a.ownerId] : undefined, forecastDate: a.dueDate })),
    ...mom.decisions.flatMap((d) => {
      const f = decisionFollowUp(d.text, m);
      return f ? [{ title: d.text, ownerIds: [f.ownerId], forecastDate: f.due }] : [];
    }),
  ];
  // Same check the store's createTask guard runs, done up front so a refusal half-way cannot leave a partial publish.
  const refused = toCreate.map((t) => check(s, s.currentPersonId, 'createWorkItem', { ownerIds: t.ownerIds })).find((v) => !v.ok);
  if (refused && !refused.ok) { toast(`MOM not published: ${refused.reason}`, { tone: 'warn' }); return false; }
  const ids = toCreate.map((t) => s.createTask({ ...t, projectId, stage, source: 'mom', momId, size: 'S' }));
  let i = 0;
  const actions = mom.actions.map((a) => ({ ...a, taskId: a.taskId ?? ids[i++] }));
  patchMom(momId, { actions, status: 'PUBLISHED', publishedAt: useStore.getState().demoToday });
  const row = (a: Mom['actions'][number]) =>
    `<tr><td>${esc(a.text)}</td><td>${a.ownerId ? esc(name(a.ownerId)) : 'Unassigned'}</td><td>${a.dueDate ? fmtShort(a.dueDate) : '-'}</td></tr>`;
  sendEmail({
    kind: 'MOM', toIds: m.attendeeIds, ccIds: [m.organiserId], relatedId: momId,
    subject: `MOM: ${m.title} · ${fmtDay(meetingDate(m))}`,
    html: `<p>Minutes of the meeting held on ${fmtDay(meetingDate(m))}.</p>
<p><b>Decisions</b></p><ul>${mom.decisions.map((d) => `<li>${esc(d.text)}</li>`).join('')}</ul>
<p><b>Actions</b> (added as tasks in the Control Tower)</p>
<table><thead><tr><th>Action</th><th>Owner</th><th>Due</th></tr></thead><tbody>${actions.map(row).join('')}</tbody></table>`,
  });
  for (const a of m.attendeeIds) notify(a, `MOM published: ${m.title}`, `/meetings/${m.id}`, 'MOM', momId);
  useStore.getState().logAction('MOM_PUBLISH', momId, `${actions.length} tasks`);
  return true;
}
