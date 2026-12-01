// Phase 04 (4C) guided project creation: Details → Models → Workflow → Milestones → Team → Review.
// A step Dialog (no route). Save draft → createProjectDraft (drafts stay out of active work); Publish → draft + publishProject.
// Continuing a draft (draftId) edits it with updateProjectDraft and publishes that draft.
import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, cx, Dialog, Field, IconButton, Input, Segmented, Select, table } from '../../../design';
import { STAGE_LABEL, isDraftProject, type ProjectDraftInput, type ProjectType, type StageCode } from '../../../domain/types';
import { TEMPLATE_ACTIVITY_DISCREPANCY } from '../../../domain/templates';
import { isItemBlocked, isItemOpen, itemLoad } from '../../../domain/workitems';
import { can } from '../../../domain/access';
import { fmtLong, fmtShort, weekStart } from '../../../lib/dates';
import { useWorkItems } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { toast } from '../../../store/toast';
import { unitLabel } from '../../myday/labels';
import {
  STEPS, TYPE_LABEL, activityCount, assignedCount, defaultStages, dependencyCount, draftErrors, emptyState, fromDraft, isTrackType,
  pendingApprovals, scheduleOf, stepErrors, suggestAssignments, templateOf, toDraftInput, type StageRequest, type WizardState,
} from './model';

/** 'd MMM', or 'd MMM yyyy' when the plan crosses a year. */
const fmtPlan = (iso: string, p: { start: string; end: string }) => (p.start.slice(0, 4) === p.end.slice(0, 4) ? fmtShort(iso) : fmtLong(iso).slice(4));

const TYPES: ProjectType[] = ['NPD', 'VARIANT', 'TOOLING', 'INFRA'];
const NEW_PROGRAMME = '__new__';

/** `teamId`: the lead's own team (fixed). Without it (R&D head) the team is picked. `draftId`: continue that draft. */
export function NewProjectWizard({ teamId: fixedTeam, draftId, onDone }: { teamId?: string; draftId?: string; onDone: () => void }) {
  const navigate = useNavigate();
  const meId = useStore((s) => s.currentPersonId);
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const projects = useStore((s) => s.projects);
  const programmes = useStore((s) => s.programmes) ?? [];
  const today = useStore((s) => s.demoToday);
  const cap = useStore((s) => s.settings.r5WeeklyCapacity);
  const createProjectDraft = useStore((s) => s.createProjectDraft);
  const updateProjectDraft = useStore((s) => s.updateProjectDraft);
  const publishProject = useStore((s) => s.publishProject);
  const items = useWorkItems();
  const draft = draftId ? projects.find((p) => p.id === draftId && isDraftProject(p))?.draft : undefined;

  const teamOptions = useMemo(() => teams.filter((t) => (t.kind === 'model' || t.kind === 'support-rnd') && people.some((p) => p.teamId === t.id && p.role === 'ENGINEER')), [teams, people]);
  const leadOf = (teamId: string) => teams.find((t) => t.id === teamId)?.leaderId || people.find((p) => p.teamId === teamId && p.role === 'TEAM_LEADER')?.id || '';
  const dqaPeople = people.filter((p) => p.teamId === 'dqa');
  const dqaDefault = teams.find((t) => t.id === 'dqa')?.leaderId ?? dqaPeople[0]?.id ?? '';

  const [w, setW] = useState<WizardState>(() => {
    const teamId = draft?.teamId ?? fixedTeam ?? teamOptions[0]?.id ?? '';
    const me = people.find((p) => p.id === meId);
    const base = emptyState({ teamId, ownerId: me?.teamId === teamId ? meId : leadOf(teamId), today, dqaApproverId: dqaDefault });
    return draft ? fromDraft(draft, base) : base;
  });
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(draft ? STEPS.length - 1 : 0);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string[]>([]);

  const leadId = leadOf(w.teamId);
  const members = people.filter((p) => p.teamId === w.teamId && (p.role === 'ENGINEER' || p.role === 'TEAM_LEADER'));
  const engineers = members.filter((p) => p.role === 'ENGINEER');
  const name = (id: string | null | undefined) => people.find((p) => p.id === id)?.name ?? 'Unassigned';
  const t = templateOf(w);
  const track = isTrackType(w.projectType);

  /** One update path: owner / engineer / type changes refresh suggested owners until the lead edits them by hand. */
  const set = (patch: Partial<WizardState>) => setW((prev) => {
    const next = { ...prev, ...patch };
    if (('projectType' in patch && patch.projectType !== prev.projectType)) { next.stages = defaultStages(next.projectType); next.stageDurations = {}; next.assignments = {}; next.assignmentsCustom = false; }
    if (!next.assignmentsCustom && Object.keys(prev.assignments).length && ('ownerId' in patch || 'engineerIds' in patch || 'teamId' in patch)) next.assignments = suggestAssignments(next, leadOf(next.teamId));
    return next;
  });

  const current = STEPS[step];
  const errs = stepErrors(w, current);
  const go = (i: number) => {
    if (i > step && errs.length) { setTried(true); return; }
    setTried(false); setError([]);
    if (STEPS[i] === 'Team' && !Object.keys(w.assignments).length) set({ assignments: suggestAssignments(w, leadId) });
    setStep(i); setReached((r) => Math.max(r, i));
  };

  const input = (): ProjectDraftInput => {
    const all = Object.keys(w.assignments).length ? w : { ...w, assignments: suggestAssignments(w, leadId) };
    return toDraftInput(all);
  };
  /** Changed keys only: updateProjectDraft merges, and an unchanged name must not overwrite a model draft's "name · model". */
  const patchFor = (next: ProjectDraftInput): Partial<ProjectDraftInput> => {
    const out: Record<string, unknown> = {};
    const prev = draft as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
      const v = (next as unknown as Record<string, unknown>)[k];
      if (JSON.stringify(prev[k]) !== JSON.stringify(v)) out[k] = v;
    }
    return out;
  };

  const save = () => {
    const e = draftErrors(w);
    if (e.length) { setError(e); return; }
    if (draftId) {
      const patch = patchFor(input());
      if (Object.keys(patch).length && !updateProjectDraft(draftId, patch)) return;
      toast('Draft saved'); onDone();
      return;
    }
    const r = createProjectDraft(input());
    if (!r || !r.ok) { setError(r ? r.errors : ['Draft refused']); return; }
    toast(r.projectIds.length > 1 ? `${r.projectIds.length} drafts saved` : 'Draft saved');
    onDone();
  };

  const publish = () => {
    const e = stepErrors(w, 'Review');
    if (e.length) { setError(e); return; }
    let ids: string[];
    if (draftId) {
      const patch = patchFor(input());
      if (Object.keys(patch).length && !updateProjectDraft(draftId, patch)) { setError(['The draft could not be updated']); return; }
      ids = [draftId];
    } else {
      const r = createProjectDraft(input());
      if (!r || !r.ok) { setError(r ? r.errors : ['Project refused']); return; }
      ids = r.projectIds;
    }
    const published = ids.filter((id) => publishProject(id));
    if (!published.length) { setError([draftId ? 'Publish refused; the draft is unchanged.' : 'Publish refused; saved as draft.']); return; }
    toast(published.length > 1 ? `${published.length} projects published` : 'Project published');
    if (published.length < ids.length) toast(`${ids.length - published.length} kept as draft`, { tone: 'warn' });
    onDone();
    navigate(`/projects/${published[0]}?started=1`);
  };

  // The milestones step already shows the feasibility gap inline; do not repeat it in the error list.
  const inline = current === 'Milestones' ? scheduleOf(w).warnings.at(-1) : undefined;
  const shownErrors = (error.length ? error : tried ? errs : []).filter((e) => e !== inline);

  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => { if (!o) onDone(); }}
      title={draftId ? `Edit draft: ${projects.find((p) => p.id === draftId)?.name ?? ''}` : 'New project'}
      footer={(
        <>
          <span className="mr-auto text-meta tabular-nums text-foreground-secondary max-sm:hidden">Step {step + 1} of {STEPS.length}</span>
          {step === 0 ? <Button onClick={onDone}>Cancel</Button> : <Button onClick={() => go(step - 1)}>Back</Button>}
          {current === 'Review' ? (
            <>
              <Button onClick={save}>Save draft</Button>
              <Button variant="primary" onClick={publish}>Publish project</Button>
            </>
          ) : <Button variant="primary" onClick={() => go(step + 1)}>Next</Button>}
        </>
      )}
    >
      <nav aria-label="Steps" className="-mx-1 mb-4 overflow-x-auto px-1">
        <ol className="flex gap-1">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" aria-current={i === step ? 'step' : undefined} disabled={i > reached} onClick={() => go(i)}
                className={cx('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-input px-2 text-table transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  i === step ? 'bg-surface-active font-medium text-foreground' : 'text-foreground-secondary hover:bg-surface-hover hover:text-foreground')}>
                <span className="tabular-nums text-foreground-tertiary">{i + 1}</span><span className={cx(i !== step && 'max-sm:sr-only')}>{s}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {current === 'Details' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project name" className="sm:col-span-2">
            <Input value={w.name} onChange={(e) => set({ name: e.target.value })} autoFocus />
          </Field>
          <Field label="Customer"><Input value={w.customer} onChange={(e) => set({ customer: e.target.value })} /></Field>
          <Field label="Product family"><Input value={w.productFamily} onChange={(e) => set({ productFamily: e.target.value })} /></Field>
          <Field label="Owning team">
            <Select value={w.teamId} disabled={!!fixedTeam || w.structureLocked} onChange={(e) => set({ teamId: e.target.value, ownerId: leadOf(e.target.value), engineerIds: [] })}>
              {teamOptions.map((x) => <option key={x.id} value={x.id}>{unitLabel(teams, x.id)}</option>)}
            </Select>
          </Field>
          <Field label="Project type">
            <Select value={w.projectType} onChange={(e) => set({ projectType: e.target.value as ProjectType })}>
              {TYPES.map((x) => <option key={x} value={x}>{TYPE_LABEL[x]}</option>)}
            </Select>
          </Field>
          <OwnerField w={w} set={set} members={members} />
          <Field label="Programme">
            <Select value={w.programmeMode === 'new' ? NEW_PROGRAMME : w.programmeMode === 'existing' ? w.programmeId : ''} disabled={w.structureLocked}
              onChange={(e) => { const v = e.target.value; set(v === NEW_PROGRAMME ? { programmeMode: 'new' } : v ? { programmeMode: 'existing', programmeId: v } : { programmeMode: 'none', programmeId: '' }); }}>
              <option value="">None</option>
              {programmes.filter((x) => x.teamId === w.teamId || x.id === w.programmeId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              <option value={NEW_PROGRAMME}>New programme</option>
            </Select>
          </Field>
          {w.programmeMode === 'new' && (
            <Field label="Programme name" className="sm:col-span-2"><Input value={w.programmeName} onChange={(e) => set({ programmeName: e.target.value })} disabled={w.structureLocked} /></Field>
          )}
        </div>
      )}

      {current === 'Models' && (track ? (
        <p className="text-body text-foreground-secondary">{TYPE_LABEL[w.projectType]} projects have no models.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <Segmented label="Structure" value={w.modelMode} className="self-start" onChange={(v) => { if (!w.structureLocked) set({ modelMode: v }); }}
            options={[{ value: 'standalone', label: 'Standalone' }, { value: 'mother', label: 'Mother project' }, { value: 'variant', label: 'Variant' }]} />
          {w.modelMode === 'mother' && (
            <div className="flex flex-col gap-3">
              {w.models.map((m, i) => {
                const upd = (patch: Partial<typeof m>) => set({ models: w.models.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <fieldset key={i} className="grid gap-3 rounded-card border border-border p-3 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1.4fr)_auto] sm:items-end">
                    <legend className="sr-only">Model {i + 1}</legend>
                    <Field label="Model name"><Input fieldSize="sm" value={m.name} onChange={(e) => upd({ name: e.target.value })} /></Field>
                    <Field label="Capacity"><Input fieldSize="sm" value={m.capacity} onChange={(e) => upd({ capacity: e.target.value })} /></Field>
                    <Field label="Variant description"><Input fieldSize="sm" value={m.description} onChange={(e) => upd({ description: e.target.value })} /></Field>
                    {!w.structureLocked && (
                      <IconButton label={`Remove model ${i + 1}`} disabled={w.models.length <= 1} onClick={() => set({ models: w.models.filter((_, j) => j !== i) })}><Trash2 size={14} /></IconButton>
                    )}
                  </fieldset>
                );
              })}
              {!w.structureLocked && (
                <Button className="self-start" onClick={() => set({ models: [...w.models, { name: '', capacity: '', description: '' }] })}><Plus size={14} aria-hidden /> Add model</Button>
              )}
            </div>
          )}
          {w.modelMode === 'variant' && (
            <Field label="Base project" className="sm:max-w-md">
              <Select value={w.variantOfProjectId} onChange={(e) => set({ variantOfProjectId: e.target.value })}>
                <option value="">Select a project</option>
                {projects.filter((p) => !isDraftProject(p) && p.teamId === w.teamId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          )}
        </div>
      ))}

      {current === 'Workflow' && (
        <div className="flex flex-col gap-3">
          <p className="text-table">
            <span className="font-medium">{t.name}</span>
            <span className="text-foreground-secondary"> · v{t.version} · <span className="tabular-nums">{t.stages.length}</span> {t.stages.length === 1 ? 'stage' : 'stages'} · <span className="tabular-nums">{activityCount(w)}</span> activities</span>
            {(t.id === 'FULL_NPD' || t.id === 'VARIANT') && <Badge tone="warning" className="ml-2" title={TEMPLATE_ACTIVITY_DISCREPANCY}>To confirm</Badge>}
          </p>
          <ul className="divide-y divide-border rounded-card border border-border">
            {t.stages.map((s, i) => {
              const r = w.stages[s.code] ?? { request: 'INCLUDED' as StageRequest };
              const neighbours = [t.stages[i - 1]?.code, t.stages[i + 1]?.code].filter((x): x is StageCode => !!x);
              const value = r.request === 'MERGED' ? `MERGE:${r.mergeInto ?? ''}` : r.request;
              const acts = s.groups.reduce((n, g) => n + g.activities.length, 0);
              return (
                <li key={s.code} className="flex flex-col gap-2 px-3 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-panel">{STAGE_LABEL[s.code]}</span>
                    {s.skippable && <Badge>Skippable</Badge>}
                    {r.request !== 'INCLUDED' && <Badge tone="warning">Needs R&amp;D head approval</Badge>}
                    {i > 0 && (
                      <Select fieldSize="sm" aria-label={`${STAGE_LABEL[s.code]} plan`} className="sm:ml-auto sm:w-52" value={value}
                        onChange={(e) => {
                          const v = e.target.value;
                          set({ stages: { ...w.stages, [s.code]: v.startsWith('MERGE:') ? { request: 'MERGED', mergeInto: v.slice(6) as StageCode } : { request: v as StageRequest } } });
                        }}>
                        <option value="INCLUDED">Keep</option>
                        {s.skippable && <option value="SKIPPED">Skip</option>}
                        {neighbours.map((n) => <option key={n} value={`MERGE:${n}`}>Merge into {STAGE_LABEL[n]}</option>)}
                      </Select>
                    )}
                  </div>
                  <p className="text-meta text-foreground-secondary">
                    <span className="tabular-nums">{s.groups.length}</span> {s.groups.length === 1 ? 'group' : 'groups'} · <span className="tabular-nums">{acts}</span> activities · <span className="tabular-nums">{s.deliverables.length}</span> deliverables ·{' '}
                    {s.coApprover ? `Co-approver: ${s.coApprover === 'dqa' ? 'DQA' : 'Team lead'}` : 'R&D head only'}
                  </p>
                  <details className="text-table">
                    <summary className="cursor-pointer text-meta text-foreground-secondary hover:text-foreground">Gate requirements</summary>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="text-meta font-medium text-foreground-secondary">Activity groups</p>
                        <ul className="mt-1 list-disc pl-5">{s.groups.map((g) => <li key={g.sNo}>{g.name} <span className="tabular-nums text-foreground-tertiary">{g.activities.length}</span></li>)}</ul>
                      </div>
                      <div>
                        <p className="text-meta font-medium text-foreground-secondary">Gate conditions</p>
                        <ul className="mt-1 list-disc pl-5">{s.gateConditions.map((c) => <li key={c}>{c}</li>)}</ul>
                        {s.deliverables.length > 0 && (
                          <>
                            <p className="mt-2 text-meta font-medium text-foreground-secondary">Deliverables</p>
                            <ul className="mt-1 list-disc pl-5">{s.deliverables.map((d) => <li key={d.id}>{d.name}</li>)}</ul>
                          </>
                        )}
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {current === 'Milestones' && <MilestonesStep w={w} set={set} />}

      {current === 'Team' && (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <OwnerField w={w} set={set} members={members} />
            <Field label="DQA approver">
              <Select value={w.dqaApproverId} onChange={(e) => set({ dqaApproverId: e.target.value })}>
                {dqaPeople.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-meta font-medium text-foreground-secondary">Participating engineers · load this week / capacity</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {engineers.map((p) => {
                const on = w.engineerIds.includes(p.id);
                const load = itemLoad(items, p.id, weekStart(today));
                const mine = items.filter((x) => x.ownerIds.includes(p.id) && isItemOpen(x));
                const blocked = mine.filter(isItemBlocked).length;
                return (
                  <label key={p.id} className={cx('flex min-h-9 cursor-pointer items-center gap-2 rounded-input border px-2 py-1.5 text-table transition-colors', on ? 'border-foreground bg-surface-active' : 'border-border hover:border-border-hover')}>
                    <input type="checkbox" checked={on} className="accent-foreground"
                      onChange={() => set({ engineerIds: on ? w.engineerIds.filter((x) => x !== p.id) : [...w.engineerIds, p.id] })} />
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <span className="shrink-0 text-meta tabular-nums text-foreground-secondary" title={`${mine.length} open, ${blocked} blocked`}>{mine.length} open · {blocked} blocked</span>
                    <span className={cx('shrink-0 text-meta tabular-nums', load > cap ? 'font-medium text-danger' : 'text-foreground-secondary')} title={`Load this week: ${load} of ${cap} pts`}>{load}/{cap}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1.5 text-meta font-medium text-foreground-secondary">Supporting R&amp;D teams</legend>
            <div className="flex flex-wrap gap-2">
              {teams.filter((x) => (x.kind === 'model' || x.kind === 'support-rnd') && x.id !== w.teamId).map((x) => {
                const on = w.supportTeams.includes(x.id);
                return (
                  <label key={x.id} className={cx('inline-flex h-8 cursor-pointer items-center gap-2 rounded-input border px-2 text-table transition-colors', on ? 'border-foreground bg-surface-active' : 'border-border hover:border-border-hover')}>
                    <input type="checkbox" checked={on} className="accent-foreground" onChange={() => set({ supportTeams: on ? w.supportTeams.filter((y) => y !== x.id) : [...w.supportTeams, x.id] })} />
                    {unitLabel(teams, x.id)}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <AssignmentsBlock w={w} set={set} options={[...members]} leadId={leadId} name={name} />
        </div>
      )}

      {current === 'Review' && <ReviewStep w={w} teams={teams} name={name} programmeName={programmes.find((x) => x.id === w.programmeId)?.name} baseName={projects.find((p) => p.id === w.variantOfProjectId)?.name} />}

      {shownErrors.length > 0 && (
        <ul role="alert" className="mt-4 flex flex-col gap-1 rounded-card border border-danger-border bg-danger-soft px-3 py-2 text-table text-danger">
          {shownErrors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
    </Dialog>
  );
}

type SetW = (patch: Partial<WizardState>) => void;

function OwnerField({ w, set, members }: { w: WizardState; set: SetW; members: { id: string; name: string; role: string }[] }) {
  return (
    <Field label="Owner (project incharge)">
      <Select value={w.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>
        {!members.some((p) => p.id === w.ownerId) && <option value="">Select an owner</option>}
        {members.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role === 'TEAM_LEADER' ? ' (team lead)' : ''}</option>)}
      </Select>
    </Field>
  );
}

function MilestonesStep({ w, set }: { w: WizardState; set: SetW }) {
  const p = scheduleOf(w);
  const t = templateOf(w);
  const proposals = p.warnings.filter((x) => !/earlier than the planned schedule allows/.test(x));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Project start"><Input type="date" value={w.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field>
        <Field label="Target production release"><Input type="date" value={w.targetReleaseDate} min={w.startDate} onChange={(e) => set({ targetReleaseDate: e.target.value })} /></Field>
      </div>
      <div className={cx(table.wrap, 'rounded-card border border-border')}>
        <table className={table.table}>
          <thead><tr><th className={table.th}>Stage</th><th className={table.th}>Working days</th><th className={table.th}>Start</th><th className={table.th}>End</th></tr></thead>
          <tbody>
            {p.stages.map((s) => {
              const planned = t.stages.find((x) => x.code === s.stage)?.plannedDays ?? s.days;
              const v = w.stageDurations[s.stage];
              return (
                <tr key={s.stage}>
                  <td className={table.td}>
                    <span className="flex flex-wrap items-center gap-2">{STAGE_LABEL[s.stage]}{s.applicability !== 'INCLUDED' && <Badge tone="warning">Needs R&amp;D head approval</Badge>}</span>
                  </td>
                  <td className={table.td}>
                    <Input type="number" min={1} fieldSize="sm" className="w-20 tabular-nums" aria-label={`${STAGE_LABEL[s.stage]} working days`} value={v ?? planned}
                      onChange={(e) => set({ stageDurations: { ...w.stageDurations, [s.stage]: e.target.value === '' ? 0 : Number(e.target.value) } })} />
                  </td>
                  <td className={cx(table.td, 'tabular-nums')}>{fmtPlan(s.start, p)}</td>
                  <td className={cx(table.td, 'tabular-nums')}>{fmtPlan(s.end, p)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {p.feasible ? (
        <p className="text-table text-foreground-secondary">Production release <span className="tabular-nums text-foreground">{fmtPlan(p.end, p)}</span> · target <span className="tabular-nums">{w.targetReleaseDate ? fmtPlan(w.targetReleaseDate, p) : 'Not set'}</span></p>
      ) : (
        <p role="alert" className="rounded-card border border-danger-border bg-danger-soft px-3 py-2 text-table text-danger">{p.warnings.at(-1)}</p>
      )}
      {proposals.map((x) => <p key={x} className="text-meta text-foreground-secondary">{x}</p>)}
    </div>
  );
}

function AssignmentsBlock({ w, set, options, leadId, name }: { w: WizardState; set: SetW; options: { id: string; name: string }[]; leadId: string; name: (id: string | null) => string }) {
  const t = templateOf(w);
  const total = Object.keys(w.assignments).length;
  const assigned = assignedCount(w.assignments);
  const pick = (id: string, owner: string) => set({ assignments: { ...w.assignments, [id]: owner || null }, assignmentsCustom: true });
  const extra = [...new Set(Object.values(w.assignments).filter((x): x is string => !!x && !options.some((o) => o.id === x)))];
  return (
    <section aria-label="Activity owners" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-panel">Activity owners</span>
        <span className="text-table tabular-nums text-foreground-secondary">{assigned} assigned · {total - assigned} unassigned</span>
        <span className="ml-auto flex gap-2">
          <Button onClick={() => set({ assignments: suggestAssignments(w, leadId), assignmentsCustom: false })}>Use suggestions</Button>
          <Button variant="ghost" onClick={() => set({ assignments: Object.fromEntries(Object.keys(w.assignments).map((k) => [k, null])), assignmentsCustom: true })}>Leave all unassigned</Button>
        </span>
      </div>
      {t.stages.map((s) => {
        const acts = s.groups.flatMap((g) => g.activities);
        const n = acts.filter((a) => w.assignments[a.id]).length;
        return (
          <details key={s.code} className="rounded-card border border-border">
            <summary className="flex min-h-10 cursor-pointer items-center gap-2 px-3 text-table">
              <span className="font-medium">{STAGE_LABEL[s.code]}</span>
              <span className="tabular-nums text-foreground-secondary">{n}/{acts.length} assigned</span>
            </summary>
            <ul className="divide-y divide-border border-t border-border">
              {acts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-table">
                  <span className="min-w-0 flex-1">{a.name.replace(/\s+/g, ' ').trim()}<span className="ml-2 text-meta text-foreground-tertiary">{a.responsibility ?? '–'}</span></span>
                  <Select fieldSize="sm" className="w-full sm:w-48" aria-label={`Owner: ${a.name}`} value={w.assignments[a.id] ?? ''} onChange={(e) => pick(a.id, e.target.value)}>
                    <option value="">Unassigned</option>
                    {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    {extra.map((id) => <option key={id} value={id}>{name(id)}</option>)}
                  </Select>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

function ReviewStep({ w, teams, name, programmeName, baseName }: { w: WizardState; teams: { id: string; name: string }[]; name: (id: string | null) => string; programmeName?: string; baseName?: string }) {
  const p = scheduleOf(w);
  const t = templateOf(w);
  const track = isTrackType(w.projectType);
  const models = w.models.filter((m) => m.name.trim());
  const assigned = assignedCount(w.assignments);
  const total = activityCount(w);
  const pending = pendingApprovals(w);
  const deps = dependencyCount(w);
  const rows: [string, ReactNode][] = [
    ['Project', <>{w.name || '–'}{w.customer && <span className="text-foreground-secondary"> · {w.customer}</span>}{w.productFamily && <span className="text-foreground-secondary"> · {w.productFamily}</span>}</>],
    ['Team', <>{unitLabel(teams as never, w.teamId)} · {name(w.ownerId)}</>],
    ['Programme', w.programmeMode === 'existing' ? programmeName ?? '–' : w.programmeMode === 'new' ? `${w.programmeName} (new)` : !track && w.modelMode === 'mother' ? `${w.name} (new)` : 'None'],
    ['Models', track || w.modelMode === 'standalone' ? 'Standalone' : w.modelMode === 'variant' ? `Variant of ${baseName ?? '–'}` : models.map((m) => [m.name, m.capacity].filter(Boolean).join(' · ')).join(', ')],
    ['Workflow', <>{t.name} · {t.stages.map((s) => STAGE_LABEL[s.code]).join(' → ')}</>],
    ['Milestones', <span className="tabular-nums">{fmtPlan(p.start, p)} → {fmtPlan(p.end, p)} · target {w.targetReleaseDate ? fmtPlan(w.targetReleaseDate, p) : 'Not set'}{!p.feasible && <Badge tone="danger" className="ml-2">Target not feasible</Badge>}</span>],
    ['Activities', <span className="tabular-nums">{total} · {assigned} assigned · {total - assigned} unassigned{!track && w.modelMode === 'mother' && models.length > 1 && ` · per model (${models.length} projects)`}</span>],
    ['Pending approvals', pending.length ? <span className="flex flex-wrap items-center gap-2">{pending.join(', ')}<Badge tone="warning">Needs R&amp;D head approval</Badge></span> : 'None'],
    ['Dependencies', deps ? <><span className="tabular-nums">{deps}</span> activities need another team; raise requests from the plan</> : 'None in the template'],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-2 text-table sm:grid-cols-[160px_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-foreground-secondary">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Can the current persona start a project (for this team)? Same check the store applies. */
export function useCanCreateProject(teamId?: string) {
  return useStore((s) => can(s, s.currentPersonId, 'createProject', teamId ? { teamId } : {}));
}
