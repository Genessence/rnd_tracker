// Team-leader actions: start a project (opens the Phase 04 creation wizard), add a task for an engineer, and raise a request (anyone)
// linked to the blocked work or to a new follow-up task. Used on the Team page, the Projects list and the project page.
import { FolderPlus, ListPlus, Send } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { button, cx, Dialog, Field, Input, Select, Textarea, WaitingChip } from '../../design';
import { can } from '../../domain/access';
import { isItemOpen, refFromStoreId, workItems } from '../../domain/workitems';
import { toast } from '../../store/toast';
import { RAIL_STAGES, STAGE_LABEL, type StageCode } from '../../domain/types';
import { addWorkingDays, fmtShort } from '../../lib/dates';
import { useStore } from '../../store/store';
import { unitLabel } from '../myday/labels';
import { NewProjectWizard, useCanCreateProject } from './create/NewProjectWizard';

const box = 'rounded-card border border-border bg-background-secondary px-3 py-3 text-table';

/** The current persona's team if they lead it (optionally: lead of a given team). */
export function useLeadTeam(teamId?: string) {
  return useStore((s) => {
    const me = s.people.find((p) => p.id === s.currentPersonId);
    if (!me || me.role !== 'TEAM_LEADER') return null;
    return !teamId || me.teamId === teamId ? me.teamId : null;
  });
}

/** Head has no team: pick which R&D team the project/task belongs to. */
function useTeamPick(teamId?: string) {
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const options = useMemo(() => teams.filter((t) => (t.kind === 'model' || t.kind === 'support-rnd') && people.some((p) => p.teamId === t.id && p.role === 'ENGINEER')), [teams, people]);
  const [team, setTeam] = useState(teamId ?? options[0]?.id ?? '');
  const picker = teamId ? null : (
    <Field label="Team" className="sm:col-span-2">
      <Select value={team} onChange={(e) => setTeam(e.target.value)}>
        {options.map((t) => <option key={t.id} value={t.id}>{unitLabel(teams, t.id)}</option>)}
      </Select>
    </Field>
  );
  return [team, picker] as const;
}

function useEngineers(teamId: string) {
  const people = useStore((s) => s.people);
  return useMemo(() => people.filter((p) => p.teamId === teamId && p.role === 'ENGINEER'), [people, teamId]);
}

/** Shared dialog for the lead forms. The form lives in the body; the footer's submit button targets it by id. */
function FormDialog({ title, formId, onClose, footer, children }: { title: string; formId?: string; onClose: () => void; footer?: { note?: ReactNode; submit: string; disabled: boolean }; children: ReactNode }) {
  return (
    <Dialog
      open
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={title}
      footer={footer && (
        <>
          {footer.note && <p className="mr-auto text-table text-foreground-secondary">{footer.note}</p>}
          <button type="button" className={button('secondary')} onClick={onClose}>Cancel</button>
          <button type="submit" form={formId} className={button('primary')} disabled={footer.disabled}>{footer.submit}</button>
        </>
      )}
    >
      {children}
    </Dialog>
  );
}

// ---- New project: the start of the workflow ---------------------------------------------------------------------

/** Opens the guided creation wizard (src/features/project/create). Hidden for personas who may not create projects
 *  (check('createProject')). `teamId` fixes the owning team (team lead); without it the R&D head picks one. */
export function NewProjectButton({ teamId }: { teamId?: string }) {
  const [open, setOpen] = useState(false);
  const allowed = useCanCreateProject(teamId);
  if (!allowed) return null;
  return (
    <>
      <button type="button" className={button('primary')} onClick={() => setOpen(true)}><FolderPlus size={14} aria-hidden /> New project</button>
      {open && <NewProjectWizard teamId={teamId} onDone={() => setOpen(false)} />}
    </>
  );
}

// ---- Add a task for an engineer ---------------------------------------------------------------------------------

/** `activityId` (a `${projectId}:${activityId}` store id) makes the new task a child of that plan activity. */
export function AddTaskButton({ teamId, projectId, stage, title, small, activityId }: { teamId?: string; projectId?: string; stage?: StageCode; title?: string; small?: boolean; activityId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={button(small ? 'ghost' : 'secondary')} onClick={() => setOpen(true)}>
        {small ? '+ Task' : <><ListPlus size={14} aria-hidden /> Add task</>}
      </button>
      {open && <AddTaskForm teamId={teamId} projectId={projectId} stage={stage} title={title} activityId={activityId} onDone={() => setOpen(false)} />}
    </>
  );
}

function AddTaskForm({ teamId: fixedTeam, projectId, stage, title: t0, activityId, onDone }: { teamId?: string; projectId?: string; stage?: StageCode; title?: string; activityId?: string; onDone: () => void }) {
  const [teamId, teamPicker] = useTeamPick(fixedTeam);
  const today = useStore((s) => s.demoToday);
  const allProjects = useStore((s) => s.projects);
  const createTask = useStore((s) => s.createTask);
  const people = useStore((s) => s.people);
  const engineers = useEngineers(teamId);
  const teams = useStore((s) => s.teams);
  const otherTeams = teams.filter((t) => t.id !== teamId && t.id !== 'rnd-head' && people.some((p) => p.teamId === t.id));
  const projects = useMemo(() => allProjects.filter((p) => p.teamId === teamId), [allProjects, teamId]);
  const [title, setTitle] = useState(t0 ?? '');
  const [owner, setOwner] = useState(engineers[0]?.id ?? '');
  const [pid, setPid] = useState(projectId ?? '');
  const [st, setSt] = useState<StageCode | ''>(stage ?? (projectId ? projects.find((p) => p.id === projectId)?.stage ?? '' : ''));
  const [due, setDue] = useState(addWorkingDays(today, 3));
  const [size, setSize] = useState<'S' | 'M' | 'L'>('M');
  useEffect(() => { if (!fixedTeam) { setOwner(engineers[0]?.id ?? ''); setPid(''); setSt(''); } }, [teamId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [done, setDone] = useState<string | null>(null);
  const formId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // The parent link only holds while the task stays on the activity's project.
    createTask({ title: title.trim(), ownerIds: [owner], teamId, projectId: pid || null, stage: st || undefined, forecastDate: due, size, activityId: activityId && pid === projectId ? activityId : undefined });
    setDone(people.find((p) => p.id === owner)?.name ?? 'the engineer');
  };

  if (done) return (
    <FormDialog title="Add a task" onClose={onDone}>
      <div className="py-2 text-center">
        <p className="text-section">Task assigned to {done}</p>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" className={button('secondary')} onClick={() => { setDone(null); setTitle(''); }}>Add another</button>
          <button type="button" className={button('primary')} onClick={onDone}>Done</button>
        </div>
      </div>
    </FormDialog>
  );

  return (
    <FormDialog title="Add a task" formId={formId} onClose={onDone} footer={{ submit: 'Assign task', disabled: !title.trim() || !owner, note: 'The assignee is emailed and sees it on their My Day.' }}>
      <form id={formId} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {teamPicker}
        <Field label="Task" className="sm:col-span-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Proto testing balancing, Psy lab" autoFocus />
        </Field>
        <Field label="Assign to">
          <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <optgroup label={fixedTeam ? "My team" : unitLabel(teams, teamId)}>{engineers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.deckNoTasksLogged ? ' (no tasks logged)' : ''}</option>)}</optgroup>
            {otherTeams.map((t) => (
              <optgroup key={t.id} label={unitLabel(teams, t.id)}>
                {people.filter((p) => p.teamId === t.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Due date">
          <Input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value || today)} />
        </Field>
        <Field label="Project">
          <Select value={pid} onChange={(e) => { setPid(e.target.value); setSt(projects.find((p) => p.id === e.target.value)?.stage ?? ''); }}>
            <option value="">No project (team work)</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Stage">
            <Select value={st} onChange={(e) => setSt(e.target.value as StageCode)} disabled={!pid}>
              <option value="">–</option>
              {RAIL_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </Select>
          </Field>
          <Field label="Size">
            <Select value={size} onChange={(e) => setSize(e.target.value as 'S' | 'M' | 'L')}>
              <option value="S">S · 1 pt</option><option value="M">M · 2 pts</option><option value="L">L · 4 pts</option>
            </Select>
          </Field>
        </div>
      </form>
    </FormDialog>
  );
}

// ---- Raise a request (cross-department blocker) -----------------------------------------------------------------

/** Known context so the form does not ask for it again. `itemId` is a work-item store id: a task id or
 *  `${projectId}:${activityId}`; the request is linked to it and it waits. Without an item a follow-up task is created. */
export interface RaiseRequestContext {
  teamId?: string; // requesting team (default: my team; the head picks one)
  projectId?: string;
  stage?: StageCode;
  itemId?: string;
  title?: string;
  toId?: string; // receiving team / department
}

export function RaiseRequestButton({ small, ...ctx }: RaiseRequestContext & { small?: boolean }) {
  const [open, setOpen] = useState(false);
  const allowed = useStore((s) => can(s, s.currentPersonId, 'raiseRequest'));
  if (!allowed) return null;
  return (
    <>
      <button type="button" className={button(small ? 'ghost' : 'secondary')} onClick={() => setOpen(true)}>
        {small ? 'Request' : <><Send size={14} aria-hidden /> Raise request</>}
      </button>
      {open && <RaiseRequestForm {...ctx} onDone={() => setOpen(false)} />}
    </>
  );
}

const NEW_TASK = '';

export function RaiseRequestForm({ teamId: ctxTeam, projectId, stage, itemId, title: t0, toId: to0, onDone }: RaiseRequestContext & { onDone: () => void }) {
  const today = useStore((s) => s.demoToday);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const tasks = useStore((s) => s.tasks);
  const allProjects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const meId = useStore((s) => s.currentPersonId);
  const raiseRequest = useStore((s) => s.raiseRequest);
  const me = people.find((p) => p.id === meId);
  const myTeam = me && teams.some((t) => t.id === me.teamId) ? me.teamId : undefined;
  const [teamId, teamPicker] = useTeamPick(ctxTeam ?? myTeam);
  const engineers = useEngineers(teamId);
  const navigate = useNavigate();
  const formId = useId();
  const items = useMemo(() => workItems({ tasks, projects: allProjects, requests }), [tasks, allProjects, requests]);
  const fixedItem = itemId ? items.find((w) => w.storeId === itemId) : undefined;
  const projects = useMemo(() => allProjects.filter((p) => p.teamId === teamId || p.id === (projectId ?? fixedItem?.projectId)), [allProjects, teamId, projectId, fixedItem]);
  const units = teams.filter((t) => t.id !== teamId && t.id !== 'management');
  const followers = useMemo(() => (me && !engineers.some((p) => p.id === me.id) ? [me, ...engineers] : engineers), [me, engineers]);

  const [toId, setToId] = useState(to0 ?? units.find((t) => t.kind === 'cross-functional')?.id ?? units[0]?.id ?? '');
  const [title, setTitle] = useState(t0 ?? '');
  const [pid, setPid] = useState(projectId ?? fixedItem?.projectId ?? '');
  const [link, setLink] = useState(itemId ?? NEW_TASK);
  const [owner, setOwner] = useState(me?.role === 'ENGINEER' ? me.id : engineers[0]?.id ?? meId);
  const [due, setDue] = useState(addWorkingDays(today, 5));
  const [description, setDescription] = useState('');
  useEffect(() => { if (!itemId) setLink(NEW_TASK); }, [pid, itemId]);

  const to = teams.find((t) => t.id === toId);
  const toLead = people.find((p) => p.id === to?.leaderId);
  const project = allProjects.find((p) => p.id === pid);
  const linkable = useMemo(() => items.filter((w) => w.projectId === pid && isItemOpen(w) && !w.childOfActivity), [items, pid]);
  const linked = fixedItem ?? items.find((w) => w.storeId === link);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const toKind = to && (to.kind === 'model' || to.kind === 'support-rnd') ? 'TEAM' : 'DEPT';
    const ref = linked ? refFromStoreId(linked.storeId) : null;
    const rid = raiseRequest({
      toId, toKind, title: title.trim(), teamId, neededBy: due, description: description.trim() || undefined,
      projectId: (linked?.projectId ?? pid) || null, stage: stage ?? linked?.stage ?? project?.stage,
      ...(ref?.kind === 'task' ? { taskId: ref.id } : ref ? { activityId: ref.activityId } : { ownerId: owner }),
    });
    if (!rid) return;
    toast(`Request raised to ${unitLabel(teams, toId)}`);
    onDone();
    navigate(`/requests?id=${rid}`);
  };

  const group = (kinds: string[], heading: string) => (
    <optgroup label={heading}>{units.filter((u) => kinds.includes(u.kind)).map((u) => <option key={u.id} value={u.id}>{unitLabel(teams, u.id)}</option>)}</optgroup>
  );

  return (
    <FormDialog title="Raise request" formId={formId} onClose={onDone} footer={{ submit: 'Raise request', disabled: !title.trim() || !toId || !due || (!linked && !owner) }}>
      <form id={formId} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {teamPicker}
        <Field label="What do you need" className="sm:col-span-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DV software validation for 15K3S" autoFocus />
        </Field>
        <Field label="Send to">
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            {group(['cross-functional'], 'Departments')}
            {group(['model', 'support-rnd'], 'R&D teams')}
            {group(['external'], 'External')}
          </Select>
        </Field>
        <Field label="Needed by">
          <Input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value || today)} />
        </Field>
        <Field label="Project">
          <Select value={pid} onChange={(e) => setPid(e.target.value)} disabled={!!fixedItem || !!projectId}>
            <option value="">No project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Blocked work">
          {fixedItem
            ? <p className="flex min-h-9 items-center text-table">{fixedItem.title}</p>
            : (
              <Select value={link} onChange={(e) => setLink(e.target.value)}>
                <option value={NEW_TASK}>New follow-up task</option>
                {linkable.map((w) => <option key={w.storeId} value={w.storeId}>{w.title}</option>)}
              </Select>
            )}
        </Field>
        {!linked && (
          <Field label="Follow-up owner">
            <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
              {followers.map((p) => <option key={p.id} value={p.id}>{p.id === meId ? `${p.name} (me)` : p.name}</option>)}
            </Select>
          </Field>
        )}
        {project?.nextMilestone && (
          <Field label="Impacted milestone">
            <p className="flex min-h-9 items-center text-table">
              {project.nextMilestone}{project.nextMilestoneDate && <span className="ml-1 tabular-nums text-foreground-secondary">· {fmtShort(project.nextMilestoneDate)}</span>}
            </p>
          </Field>
        )}
        <Field label="Details (optional)" className="sm:col-span-2">
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. final build with the EMI fix, test report attached" />
        </Field>
        <div className={cx(box, 'text-foreground-secondary sm:col-span-2')}>
          Lands in <span className="font-medium text-foreground">{unitLabel(teams, toId)}</span>'s queue{toLead ? <> and emails <span className="font-medium text-foreground">{toLead.name}</span></> : null}.
          {' '}{linked ? 'The blocked work' : 'The follow-up task'} shows <WaitingChip to={unitLabel(teams, toId)} /> until receipt is confirmed.
        </div>
      </form>
    </FormDialog>
  );
}
