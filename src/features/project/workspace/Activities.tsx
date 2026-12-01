// Activities tab: stage → activity group → activity → child tasks, with filters in the URL. Rows open the shared
// WorkItemDrawer. Dependencies come from projectSchedule (the one dependency read); bars and dates are stored values.
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Badge, button, cx, DELIVERABLE_STATUS, PriorityBadge, Select, SimulatedTag, StatusBadge, table } from '../../../design';
import { can } from '../../../domain/access';
import { deliverableOf } from '../../../domain/deliverables';
import { DEMO_GRAPH_NOTE } from '../../../domain/demoDependencies';
import { BASIS_LABEL } from '../../../domain/schedule';
import { STAGE_LABEL, type PlanActivity, type Priority, type Project, type StageCode, type TaskStatus } from '../../../domain/types';
import { itemsByProject, WORK_STATUS_LABEL, type WorkItem } from '../../../domain/workitems';
import { fmtShort } from '../../../lib/dates';
import { useProjectSchedule, useWorkItems } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { openWorkItem } from '../../../store/ui';
import { predecessorsOf } from '../../timeline/bars';
import { AddTaskButton, RaiseRequestButton } from '../LeadActions';
import { activityTree, FILTER_PARAM, filterTree, isDeliverable, matchItem, NO_ACTIVITY_FILTER, PRIORITY_OPTIONS, type ActivityFilter, type ActivityFlag } from './model';
import { useWorkspaceParams } from './params';

const dash = <span className="text-foreground-tertiary">–</span>;
const d = (v?: string | null) => (v ? fmtShort(v) : dash);

export function useActivityFilter(): [ActivityFilter, (patch: Partial<ActivityFilter> | null) => void] {
  const { params, set } = useWorkspaceParams();
  const f = { ...NO_ACTIVITY_FILTER };
  for (const k of Object.keys(FILTER_PARAM) as (keyof ActivityFilter)[]) (f as Record<string, string>)[k] = params.get(FILTER_PARAM[k]) ?? '';
  return [f, (patch) => set(Object.fromEntries((Object.keys(FILTER_PARAM) as (keyof ActivityFilter)[])
    .filter((k) => !patch || k in patch).map((k) => [FILTER_PARAM[k], patch ? (patch[k] as string) || null : null])))];
}

function Filters({ project: p, f, set, owners }: { project: Project; f: ActivityFilter; set: (x: Partial<ActivityFilter> | null) => void; owners: [string, string][] }) {
  const stages = p.stagePlan?.map((e) => e.stage) ?? [...new Set((p.plan ?? []).map((a) => a.stage))];
  const flags: [ActivityFlag, string][] = [['blocked', 'Blocked'], ['unassigned', 'Unassigned'], ['overdue', 'Overdue']];
  const active = Object.values(f).some(Boolean);
  return (
    <div className="mb-4 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Activity filters">
      {stages.length > 0 && (
        <Select fieldSize="sm" aria-label="Stage filter" className="sm:w-auto" value={f.stage} onChange={(e) => set({ stage: e.target.value as StageCode })}>
          <option value="">All stages</option>{stages.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </Select>
      )}
      <Select fieldSize="sm" aria-label="Assignee" className="sm:w-auto sm:max-w-48" value={f.owner} onChange={(e) => set({ owner: e.target.value })}>
        <option value="">Any assignee</option><option value="-">Unassigned</option>
        {owners.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
      </Select>
      <Select fieldSize="sm" aria-label="Status" className="sm:w-auto" value={f.status} onChange={(e) => set({ status: e.target.value as TaskStatus })}>
        <option value="">Any status</option>{(Object.keys(WORK_STATUS_LABEL) as TaskStatus[]).map((s) => <option key={s} value={s}>{WORK_STATUS_LABEL[s]}</option>)}
      </Select>
      <Select fieldSize="sm" aria-label="Priority" className="sm:w-auto" value={f.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
        <option value="">Any priority</option>{PRIORITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
      {flags.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={f.flag === v} onClick={() => set({ flag: f.flag === v ? '' : v })}
          className={cx('h-8 rounded-input border px-2.5 text-table transition-colors', f.flag === v ? 'border-border-strong bg-surface-active font-medium text-foreground' : 'border-border bg-surface text-foreground-secondary hover:text-foreground')}>{label}</button>
      ))}
      {active && <button type="button" className={button('ghost', 'justify-self-start')} onClick={() => set(null)}>Clear filters</button>}
    </div>
  );
}

export function Activities({ project: p }: { project: Project }) {
  const items = useWorkItems();
  const people = useStore((s) => s.people);
  const today = useStore((s) => s.demoToday);
  const canAssign = useStore((s) => can(s, s.currentPersonId, 'assignWorkItem', { project: p }));
  const sch = useProjectSchedule(p.id);
  const [f, setF] = useActivityFilter();
  const mine = useMemo(() => itemsByProject(items, p.id), [items, p.id]);
  const byId = useMemo(() => new Map(mine.map((w) => [w.storeId, w])), [mine]);
  const children = useMemo(() => {
    const m = new Map<string, WorkItem[]>();
    for (const w of mine) if (w.childOfActivity && w.parentStoreId) m.set(w.parentStoreId, [...(m.get(w.parentStoreId) ?? []), w]);
    return m;
  }, [mine]);
  const name = (id?: string) => people.find((x) => x.id === id)?.name ?? 'Unassigned';
  const owners = useMemo(() => [...new Set(mine.flatMap((w) => w.ownerIds))].map((id) => [id, name(id)] as [string, string]).sort((a, b) => a[1].localeCompare(b[1])), [mine, people]); // eslint-disable-line react-hooks/exhaustive-deps
  const tree = useMemo(() => activityTree(p.plan ?? [], p.stagePlan?.map((e) => e.stage)), [p.plan, p.stagePlan]);
  const shown = useMemo(() => filterTree(tree, byId, p.id, f, today), [tree, byId, p.id, f, today]);
  const filtered = Object.values(f).some(Boolean);
  const current = p.stage === 'ON_HOLD' ? p.heldFromStage : p.stage;
  const [open, setOpen] = useState<Set<string>>(() => new Set(current ? [current] : []));
  const [kids, setKids] = useState<Set<string>>(new Set());
  const toggle = (set: typeof setOpen, k: string) => set((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const deps = sch?.deps ?? [];
  const sno = (id: string) => p.plan?.find((a) => `${p.id}:${a.activityId}` === id)?.sNo ?? id;
  const cols = canAssign ? 11 : 10;

  if (!p.plan?.length) {
    const tasks = mine.filter((w) => matchItem(w, f, today));
    return (
      <>
        <Filters project={p} f={f} set={setF} owners={owners} />
        <div className="card overflow-hidden"><div className={table.wrap}>
          <table className={table.table} aria-label="Project tasks">
            <thead><tr>{['Task', 'Owner', 'Status', 'Priority', 'Baseline', 'Committed', 'Forecast', 'Actual'].map((h) => <th key={h} className={table.th}>{h}</th>)}</tr></thead>
            <tbody>
              {tasks.length === 0 && <tr><td colSpan={8} className="px-4 py-8 text-center text-body text-foreground-secondary">{mine.length ? 'No tasks match the filters.' : 'No tasks logged against this project.'}</td></tr>}
              {tasks.map((w) => <ItemRow key={w.key} w={w} name={name} today={today} />)}
            </tbody>
          </table>
        </div></div>
      </>
    );
  }

  return (
    <>
      <Filters project={p} f={f} set={setF} owners={owners} />
      {deps.some((x) => x.note === 'demo') && <SimulatedTag className="mb-3" label="Demo dependency graph" title={DEMO_GRAPH_NOTE} />}
      <div className="card overflow-hidden"><div className={table.wrap}>
        <table className={table.table} aria-label="Activities">
          <thead><tr>
            <th className={table.th}>Activity</th><th className={table.th}>Owner</th><th className={table.th}>Status</th><th className={table.th}>Priority</th>
            <th className={table.th}>Baseline</th><th className={table.th}>Committed</th><th className={table.th}>Forecast</th><th className={table.th}>Actual</th>
            <th className={table.th} title="Predecessors in the dependency graph">Depends on</th><th className={table.th}>Deliverable</th>
            {canAssign && <th className={table.th}><span className="sr-only">Actions</span></th>}
          </tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={cols} className="px-4 py-8 text-center text-body text-foreground-secondary">No activities match the filters.</td></tr>}
            {shown.map((n) => {
              const isOpen = filtered || open.has(n.stage);
              const basis = sch?.stageBasis[n.stage] ?? 'none';
              const all = tree.find((t) => t.stage === n.stage)!;
              const done = all.groups.flatMap((g) => g.acts).filter((a) => a.status === 'DONE').length;
              return (
                <Fragment key={n.stage}>
                  <tr className="bg-background-secondary">
                    <td colSpan={cols} className={cx(table.td, 'py-1.5')}>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <button type="button" aria-expanded={isOpen} disabled={filtered} onClick={() => toggle(setOpen, n.stage)} className="inline-flex items-center gap-2 rounded-input text-panel disabled:cursor-default">
                          {isOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
                          {STAGE_LABEL[n.stage]}{n.stage === current && <Badge tone="info">Current</Badge>}
                        </button>
                        <span className="text-meta tabular-nums text-foreground-secondary">{filtered ? `${n.count} of ${all.count} activities` : `${done}/${all.count} done`}</span>
                        {basis !== 'none' && <span className="text-meta text-foreground-secondary">{BASIS_LABEL[basis]}{basis === 'partial' ? ' (partial: some activities have no dependency)' : ''}</span>}
                      </span>
                    </td>
                  </tr>
                  {isOpen && n.groups.map((g) => (
                    <Fragment key={g.name}>
                      <tr><td colSpan={cols} className={cx(table.td, 'h-9 pl-10 text-meta font-medium text-foreground-secondary')}>{g.name}</td></tr>
                      {g.acts.map((a) => {
                        const sid = `${p.id}:${a.activityId}`;
                        const w = byId.get(sid)!;
                        const preds = predecessorsOf(deps, sid);
                        const ch = children.get(sid) ?? [];
                        const kidsOpen = kids.has(sid);
                        return (
                          <Fragment key={a.activityId}>
                            <ActivityRow project={p} a={a} w={w} today={today} name={name} canAssign={canAssign}
                              deps={preds.length ? <span title={preds.map(sno).join(', ')} className="tabular-nums">{preds.length} <span className="text-foreground-secondary">← {preds.slice(0, 2).map(sno).join(', ')}{preds.length > 2 ? '…' : ''}</span></span> : basis === 'none' ? dash : <span className="text-foreground-secondary">None</span>}
                              childToggle={ch.length > 0 && (
                                <button type="button" aria-expanded={kidsOpen} onClick={() => toggle(setKids, sid)} className="ml-2 inline-flex items-center gap-0.5 rounded text-meta text-foreground-secondary hover:text-foreground">
                                  {kidsOpen ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}{ch.length} task{ch.length === 1 ? '' : 's'}
                                </button>
                              )} />
                            {kidsOpen && ch.map((c) => <ItemRow key={c.key} w={c} name={name} today={today} child cols={cols} />)}
                          </Fragment>
                        );
                      })}
                    </Fragment>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div></div>
    </>
  );
}

function ActivityRow({ project: p, a, w, today, name, canAssign, deps, childToggle }: {
  project: Project; a: PlanActivity; w: WorkItem; today: string; name: (id?: string) => string; canAssign: boolean; deps: React.ReactNode; childToggle: React.ReactNode;
}) {
  const sid = w.storeId;
  const overdue = a.status !== 'DONE' && a.forecastEnd < today;
  const del = isDeliverable(a) ? deliverableOf(a) : undefined;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <tr className={cx(table.tr, 'cursor-pointer')} onClick={() => openWorkItem(sid)}>
      <td className={cx(table.td, 'min-w-[260px] pl-10')}>
        <span className="font-mono text-meta text-foreground-secondary">{a.sNo}</span>{' '}
        <button type="button" onClick={(e) => { stop(e); openWorkItem(sid); }} className={cx('text-left hover:underline', a.status === 'DONE' && 'text-foreground-secondary')}>{a.name}</button>
        {childToggle && <span onClick={stop}>{childToggle}</span>}
      </td>
      <td className={cx(table.td, 'whitespace-nowrap')} onClick={stop}>{canAssign && a.status !== 'DONE' ? <OwnerSelect project={p} a={a} name={name} /> : <span className={cx(!a.ownerId && 'text-warning')}>{name(a.ownerId)}</span>}</td>
      <td className={table.td}><StatusBadge kind="task" status={a.status} /></td>
      <td className={table.td}><PriorityBadge priority={a.priority} /></td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums text-foreground-secondary')}>{d(a.baselineEnd)}</td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{d(a.committedEnd)}</td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums', a.status !== 'DONE' && a.forecastEnd > a.committedEnd && 'text-danger', overdue && 'font-semibold')}>{a.status === 'DONE' ? dash : d(a.forecastEnd)}{overdue && <span className="sr-only"> overdue</span>}</td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{d(a.actualEnd)}</td>
      <td className={cx(table.td, 'whitespace-nowrap')}>{deps}</td>
      <td className={cx(table.td, 'whitespace-nowrap')}>{del ? <span className="flex flex-col items-start gap-0.5"><Badge tone={DELIVERABLE_STATUS[del.status].tone}>{DELIVERABLE_STATUS[del.status].label}</Badge><span className="text-meta text-foreground-secondary">{del.mandatory ? 'Mandatory' : 'Optional'}</span></span> : dash}</td>
      {canAssign && (
        <td className={cx(table.td, 'whitespace-nowrap')} onClick={stop}>
          {a.status !== 'DONE' && (
            <span className="flex items-center gap-1">
              <AddTaskButton small teamId={p.teamId} projectId={p.id} stage={a.stage} title={`${a.sNo} ${a.name}`} activityId={sid} />
              {!w.waitingOn && <RaiseRequestButton small teamId={p.teamId} projectId={p.id} stage={a.stage} itemId={sid} />}
            </span>
          )}
        </td>
      )}
    </tr>
  );
}

/** A task row: project tasks (no plan) or a child task under its activity (execution detail, not plan scope). */
function ItemRow({ w, name, today, child, cols }: { w: WorkItem; name: (id?: string) => string; today: string; child?: boolean; cols?: number }) {
  const overdue = w.status !== 'DONE' && w.forecast < today;
  return (
    <tr className={cx(table.tr, 'cursor-pointer')} onClick={() => openWorkItem(w.storeId)} title={child ? 'Task under this activity; not counted in plan progress' : undefined}>
      <td className={cx(table.td, child ? 'pl-16' : 'min-w-[240px]')}>
        <button type="button" onClick={(e) => { e.stopPropagation(); openWorkItem(w.storeId); }} className={cx('text-left hover:underline', child && 'text-foreground-secondary')}>{child ? `↳ ${w.title}` : w.title}</button>
      </td>
      <td className={cx(table.td, 'whitespace-nowrap')}>{w.ownerIds.length ? w.ownerIds.map(name).join(', ') : <span className="text-warning">Unassigned</span>}</td>
      <td className={table.td}><StatusBadge kind="task" status={w.status} /></td>
      <td className={table.td}><PriorityBadge priority={w.priority} /></td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums text-foreground-secondary')}>{d(w.baseline)}</td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{d(w.committed)}</td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums', w.status !== 'DONE' && w.forecast > w.committed && 'text-danger', overdue && 'font-semibold')}>{w.status === 'DONE' ? dash : d(w.forecast)}</td>
      <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{d(w.actual)}</td>
      {child && cols && <td className={table.td} colSpan={cols - 8} />}
    </tr>
  );
}

/** Assign an activity to one of the team's engineers or leads. Accessible name "Owner of <sNo>" (e2e). */
function OwnerSelect({ project, a, name }: { project: Project; a: PlanActivity; name: (id?: string) => string }) {
  const people = useStore((s) => s.people);
  const assign = useStore((s) => s.assignActivity);
  const team = useMemo(() => people.filter((p) => p.teamId === project.teamId && (p.role === 'ENGINEER' || p.role === 'TEAM_LEADER')), [people, project.teamId]);
  const outside = a.ownerId && !team.some((p) => p.id === a.ownerId);
  return (
    <div className="w-44">
      <Select fieldSize="sm" aria-label={`Owner of ${a.sNo}`} value={a.ownerId ?? ''} onChange={(e) => e.target.value && assign(project.id, a.activityId, e.target.value)}>
        {!a.ownerId && <option value="">Unassigned</option>}
        {outside && <option value={a.ownerId}>{name(a.ownerId)}</option>}
        {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
    </div>
  );
}
