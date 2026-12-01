// #/tower: the head's decision screen, decision-first (Phase 05.1). Action banner, decision KPIs (Needs action,
// Following up, Resolved), the decision inbox and its drawer. Portfolio analytics live on the Dashboard.
// Wording and actions: src/domain/describe.ts.
import { ReworkPicker } from '../gate/ReworkPicker';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { AlertTriangle, CalendarPlus, Check, ChevronRight, Inbox, CornerUpLeft, Download, FileSpreadsheet, MoreHorizontal, Presentation, UserPlus, Bell, CalendarCheck, Reply, ShieldCheck } from 'lucide-react';
import { AddTaskButton, NewProjectButton } from '../project/LeadActions';
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { ActionBanner, Badge, button, cx, IconButton, DECISION_STATUS, EXCEPTION_ACTION_LABEL, field, GATE_OUTCOME, KpiStrip, KpiTile, RULE_LABEL, RULE_TONE, Segmented, SimulatedTag, StatusDot, table, Tabs, TabsContent, TabsList, TabsTrigger } from '../../design';
import { check } from '../../domain/access';
import { findWorkItem } from '../../domain/workitems';
import { openWorkItem } from '../../store/ui';
import { evaluate, groupInbox, headId, type InboxGroup } from '../../domain/rules';
import { categoryOf, describeException, describeGroup, INBOX_FILTER_LABEL, INBOX_FILTERS, type DescribeState, type InboxFilter } from '../../domain/describe';
import { PHASE_LABEL, requestPhase } from '../../domain/requests';
import { ASK_LABEL, type Exception, type ExceptionAction } from '../../domain/types';
import { addWorkingDays, fmtLong, fmtShort } from '../../lib/dates';
import { scheduleMeeting } from '../../sim/teams';
import { shortTeam, useInbox } from '../../store/selectors';
import { useStore, type ClearedException, type DecideOpts } from '../../store/store';
import { toast } from '../../store/toast';
import { DecisionDrawer, reportBulk, signed, type Selection } from './DecisionDrawer';

type View = 'needs' | 'following' | 'resolved';

function useDescribeState(): DescribeState {
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const demoToday = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  return useMemo(() => ({ tasks, projects, requests, decisions, people, teams, demoToday, settings }), [tasks, projects, requests, decisions, people, teams, demoToday, settings]);
}

/** The head's open exceptions and the ones under follow-up (management sees the head's view, read-only). */
function useHeadInbox() {
  const { open, following } = useInbox();
  const head = useStore((s) => headId(s));
  return useMemo(() => ({ open: open.filter((e) => e.routedToId === head), following: following.filter((e) => e.routedToId === head) }), [open, following, head]);
}

export function TowerPage() {
  const today = useStore((s) => s.demoToday);
  const ds = useDescribeState();
  const { open, following } = useHeadInbox();
  const groups = useMemo(() => groupInbox(open, ds), [open, ds]);
  const cat = (g: InboxGroup) => categoryOf(g.lead, ds.decisions);
  const resolved = useResolvedRows(ds);
  const [view, setView] = useState<View>('needs');
  const [filter, setFilter] = useState<InboxFilter>('ALL');
  const [sel, setSel] = useState<Selection | null>(null);
  const cleared = useStore((s) => s.clearedExceptions);
  const inbox = useRef<HTMLElement>(null);
  const go = (v: View, f: InboxFilter = 'ALL') => { setView(v); setFilter(f); setSel(null); };
  const by = (f: InboxFilter) => groups.filter((g) => cat(g) === f).length;
  const review = () => { go('needs'); inbox.current?.scrollIntoView({ block: 'start' }); inbox.current?.focus({ preventScroll: true }); };
  return (
    <>
      <PageHeader title="Control Tower" subtitle={<span className="tabular-nums">{fmtLong(today)}</span>} actions={<><ExportMenu /><AddTaskButton /><NewProjectButton /></>} />
      <div className="flex flex-col gap-6">
        <NeedsActionBanner groups={groups.length} milestones={by('MILESTONE')} dates={by('DATES')} gates={by('GATES')} resource={by('RESOURCE')} other={by('OTHER')} onReview={review} />
        <KpiStrip label="Decision summary">
          <KpiTile label="Needs action" value={groups.length} tone={groups.length ? (by('MILESTONE') ? 'late' : 'risk') : 'ok'} emphasis={groups.length > 0}
            selected={view === 'needs' && filter === 'ALL'} onClick={() => go('needs')} hint={groups.length ? 'Decisions waiting for you' : 'Nothing waiting'} />
          <KpiTile label="Following up" value={following.length} tone={following.length ? 'risk' : 'default'} selected={view === 'following'} onClick={() => go('following')} hint="Decided, problem still open" />
          <KpiTile label="Resolved" value={resolved.length} tone={resolved.length ? 'ok' : 'default'} selected={view === 'resolved'} onClick={() => go('resolved')} hint="Decisions now history" />
        </KpiStrip>
        <section ref={inbox} tabIndex={-1} aria-label="Decision inbox" className="card min-w-0 scroll-mt-20 focus:outline-none">
          <Tabs value={view} onValueChange={(v) => go(v as View)}>
            <TabsList label="Inbox view" className="px-4">
              <TabsTrigger value="needs">Needs action <Count n={groups.length} /></TabsTrigger>
              <TabsTrigger value="following">Following up <Count n={following.length} /></TabsTrigger>
              <TabsTrigger value="resolved">Resolved <Count n={resolved.length} /></TabsTrigger>
            </TabsList>
            <TabsContent value="needs">
              <div className="overflow-x-auto border-b border-border px-4 py-3">
                <Segmented label="Filter decisions" value={filter} onChange={setFilter}
                  options={INBOX_FILTERS.map((f) => ({ value: f, label: <>{INBOX_FILTER_LABEL[f]}<span className="ml-1.5 tabular-nums text-foreground-tertiary">{f === 'ALL' ? groups.length : by(f)}</span></> }))} />
              </div>
              <NeedsAction groups={filter === 'ALL' ? groups : groups.filter((g) => cat(g) === filter)} ds={ds} selected={sel?.lead.id} onSelect={setSel} />
            </TabsContent>
            <TabsContent value="following"><FollowingUp list={following} ds={ds} selected={sel?.lead.id} onSelect={setSel} /></TabsContent>
            <TabsContent value="resolved"><Resolved ds={ds} rows={resolved} /></TabsContent>
          </Tabs>
        </section>
      </div>
      <DecisionDrawer sel={sel} ds={ds} recorded={sel ? cleared[sel.lead.id] : undefined} onClose={() => setSel(null)} />
    </>
  );
}

/** One banner, counted from the same grouped, permission-scoped queue as the Needs action list (an issue with several
 *  rules firing counts once). Danger when a milestone is at risk; warning for routine decisions; none when empty. */
export function bannerModel(c: { groups: number; milestones: number; dates: number; gates: number; resource: number; other: number }) {
  if (!c.groups) return null;
  const parts = [[c.milestones, 'milestone risk', 'milestone risks'], [c.dates, 'date approval', 'date approvals'], [c.gates, 'gate review', 'gate reviews'],
    [c.resource, 'resource intervention', 'resource interventions'], [c.other, 'other decision', 'other decisions']] as const;
  return {
    tone: c.milestones ? 'danger' as const : 'warning' as const,
    title: `${c.groups} ${c.groups === 1 ? 'decision needs' : 'decisions need'} your attention`,
    detail: parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(' · '),
  };
}

function NeedsActionBanner({ onReview, ...c }: { groups: number; milestones: number; dates: number; gates: number; resource: number; other: number; onReview: () => void }) {
  const m = bannerModel(c);
  if (!m) return null;
  return <ActionBanner tone={m.tone} icon={m.tone === 'danger' ? AlertTriangle : Inbox} title={m.title} detail={m.detail} action={{ label: 'Review decisions', onClick: onReview }} />;
}

const Count = ({ n }: { n: number }) => <span className="tabular-nums text-foreground-tertiary">{n}</span>;
const TH = ({ children, className }: { children?: ReactNode; className?: string }) => <th className={cx(table.th, className)}>{children}</th>;

// ---- Needs action: one row per issue (rules.groupInbox), grouped issues expandable ---------------------------

function NeedsAction({ groups, ds, selected, onSelect }: { groups: InboxGroup[]; ds: DescribeState; selected?: string; onSelect: (s: Selection) => void }) {
  const [openKeys, setOpen] = useState<Set<string>>(new Set());
  if (!groups.length) return <p className="px-4 py-3 text-table text-foreground-secondary">No pending decisions.</p>;
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div className={table.wrap}>
      <table className={cx(table.table, 'min-w-[880px]')}>
        <thead><tr><TH>Decision</TH><TH>Project</TH><TH>Responsible</TH><TH>Milestone</TH><TH className="text-right">Delay</TH><TH className="text-right">Age</TH><TH>Status</TH></tr></thead>
        <tbody>
          {groups.map((g) => {
            const multi = g.kind === 'project' || g.kind === 'request';
            const isOpen = openKeys.has(g.key);
            return (
              <Fragment key={g.key}>
                <DecisionRow ex={g.lead} ds={ds} selected={selected === g.lead.id}
                  title={multi ? describeGroup(g, ds) : undefined}
                  onSelect={() => onSelect({ lead: g.lead, siblings: g.items.slice(1), title: multi ? describeGroup(g, ds) : undefined })}
                  toggle={multi ? { open: isOpen, onClick: () => toggle(g.key) } : undefined} />
                {multi && isOpen && g.items.map((e) => (
                  <DecisionRow key={e.id} ex={e} ds={ds} nested selected={selected === e.id} onSelect={() => onSelect({ lead: e, siblings: [] })} />
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DecisionRow({ ex, ds, title, selected, nested, toggle, onSelect }: {
  ex: Exception; ds: DescribeState; title?: string; selected?: boolean; nested?: boolean;
  toggle?: { open: boolean; onClick: () => void }; onSelect: () => void;
}) {
  const f = describeException(ex, ds);
  const person = (id?: string) => (id ? ds.people.find((p) => p.id === id)?.name ?? id : '–');
  const team = shortTeam(ds.teams.find((t) => t.id === f.teamId)?.name ?? f.teamId);
  return (
    <tr className={cx(table.tr, 'cursor-pointer', selected && 'bg-surface-active hover:bg-surface-active')} onClick={onSelect}>
      <td className={table.td}>
        <span className={cx('flex min-w-0 items-center gap-2', nested && 'pl-8')}>
          {toggle && (
            <IconButton aria-expanded={toggle.open} label={toggle.open ? 'Hide items' : 'Show items'} onClick={(e) => { e.stopPropagation(); toggle.onClick(); }} className="-my-1 -ml-2">
              <ChevronRight size={14} className={cx('transition-transform', toggle.open && 'rotate-90')} aria-hidden />
            </IconButton>
          )}
          {!toggle && !nested && <span aria-hidden className="w-6 shrink-0" />}
          {f.critical ? <StatusDot tone="danger" label="Critical: milestone breach or red project" /> : !nested && <span aria-hidden className="w-2 shrink-0" />}
          <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(); }} className="line-clamp-2 min-w-[200px] text-left font-medium text-foreground underline-offset-2 hover:underline">
            {title ?? (nested ? f.item?.title ?? f.title : f.title)}
            {!title && !nested && ex.ruleId === 'R2' && f.item && <span className="block truncate text-meta font-normal text-foreground-secondary">{f.item.title}</span>}
          </button>
        </span>
      </td>
      <td className={cx(table.td, 'max-w-[180px] truncate')} title={f.project?.name}>{f.project?.name ?? '–'}</td>
      <td className={cx(table.td, 'max-w-[180px]')}>
        <span className="block truncate">{person(f.ownerId)}</span>
        <span className="block truncate text-meta text-foreground-secondary">{team}</span>
      </td>
      <td className={cx(table.td, 'max-w-[200px]')} title={f.milestone ?? undefined}>{f.milestone ? <>
        <span className="block truncate">{f.milestone}</span>
        {f.milestoneDate && <span className="block text-meta tabular-nums text-foreground-secondary">{fmtShort(f.milestoneDate)}</span>}</> : '–'}</td>
      <td className={cx(table.td, 'text-right tabular-nums', f.delayDays && f.delayDays > 0 && 'text-danger')}>{signed(f.delayDays)}</td>
      <td className={cx(table.td, 'text-right tabular-nums text-foreground-secondary')}>{f.ageDays}d</td>
      <td className={cx(table.td, 'whitespace-nowrap text-foreground-secondary')}>{f.status || '–'}</td>
    </tr>
  );
}

// ---- Following up: decisions recorded while the condition persists ------------------------------------------

function FollowingUp({ list, ds, selected, onSelect }: { list: Exception[]; ds: DescribeState; selected?: string; onSelect: (s: Selection) => void }) {
  const cleared = useStore((s) => s.clearedExceptions);
  if (!list.length) return <p className="px-4 py-3 text-table text-foreground-secondary">No decisions under follow-up.</p>;
  const person = (id?: string) => (id ? ds.people.find((p) => p.id === id)?.name ?? id : '–');
  const team = (id: string) => shortTeam(ds.teams.find((t) => t.id === id)?.name ?? id);
  return (
    <div className={table.wrap}>
      <table className={cx(table.table, 'min-w-[960px]')}>
        <thead><tr><TH className="w-[28%]">Issue</TH><TH>Decision recorded</TH><TH>Follow-up owner</TH><TH>Follow-up task</TH><TH>Current blocker</TH><TH>Milestone</TH><TH>Latest status</TH></tr></thead>
        <tbody>
          {list.map((e) => {
            const f = describeException(e, ds);
            const c = cleared[e.id];
            const task = c?.followUpTaskId ? findWorkItem(ds, c.followUpTaskId) : undefined;
            const w = f.item;
            const blocker = f.request ? `${team(f.request.toId)} · ${PHASE_LABEL[requestPhase(f.request)]}` : w?.waitingOn && 'id' in w.waitingOn ? team(w.waitingOn.id) : '–';
            return (
              <tr key={e.id} className={cx(table.tr, 'cursor-pointer', selected === e.id && 'bg-surface-active hover:bg-surface-active')} onClick={() => onSelect({ lead: e, siblings: [] })}>
                <td className={table.td}>
                  <button type="button" onClick={(ev) => { ev.stopPropagation(); onSelect({ lead: e, siblings: [] }); }} className="max-w-full text-left font-medium text-foreground underline-offset-2 hover:underline">
                    <span className="line-clamp-2">{f.title}</span>
                    {(e.ruleId === 'R2' || e.ruleId === 'R1') && f.item && <span className="block truncate text-meta font-normal text-foreground-secondary">{f.item.title}</span>}
                  </button>
                </td>
                <td className={cx(table.td, 'whitespace-nowrap')}>{c ? <>{EXCEPTION_ACTION_LABEL[c.action]} <span className="tabular-nums text-foreground-secondary">· {fmtShort(c.at)}</span></> : '–'}</td>
                <td className={cx(table.td, 'whitespace-nowrap')}>{person(c?.ownerId ?? f.ownerId)}</td>
                <td className={cx(table.td, 'max-w-[220px] truncate')}>{task
                  ? <button type="button" onClick={(ev) => { ev.stopPropagation(); openWorkItem(task.storeId); }} className="max-w-full truncate text-left underline-offset-2 hover:underline">{task.title}</button>
                  : '–'}</td>
                <td className={cx(table.td, 'whitespace-nowrap')}>{blocker}</td>
                <td className={cx(table.td, 'max-w-[200px] truncate')}>{f.milestone ?? '–'}</td>
                <td className={cx(table.td, 'whitespace-nowrap text-foreground-secondary')}>
                  {task ? `Task ${task.status === 'DONE' ? 'done' : 'open'}` : f.status || 'Open'}{f.delayDays ? <span className={cx('tabular-nums', f.delayDays > 0 && 'text-danger')}> · {signed(f.delayDays)}</span> : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---- Resolved: decisions closed by the head, plus answered asks --------------------------------------------

/** The head's decisions that are history: decided asks and recorded decisions whose rule no longer fires. */
function useResolvedRows(ds: DescribeState) {
  const cleared = useStore((s) => s.clearedExceptions);
  const actionLog = useStore((s) => s.actionLog);
  const head = headId(ds);
  const rows = useMemo(() => {
    const out: { key: string; title: string; outcome: ReactNode; byId?: string; at?: string; projectId?: string; itemId?: string }[] = [];
    const seen = new Set<string>();
    const askTitle = (id: string) => {
      const d = ds.decisions.find((x) => x.id === id)!;
      return describeException({ id: `R3:${d.id}`, ruleId: 'R3', entityId: d.id, teamId: d.teamId, title: d.title, detail: '', since: d.raisedOn, routedToId: head }, ds).title;
    };
    const where = (entityId?: string) => {
      const d = ds.decisions.find((x) => x.id === entityId);
      const w = entityId ? findWorkItem(ds, d?.taskId ?? entityId) : undefined;
      return { projectId: w?.projectId ?? d?.projectId ?? undefined, itemId: w?.storeId };
    };
    // A follow-up (monitor) decision moves to Resolved once its rule stops firing: the decision is history either way.
    const firing = new Set(evaluate(ds, ds.demoToday).map((e) => e.id));
    for (const [id, c] of Object.entries(cleared)) {
      if (c.byId !== head || (c.mode === 'monitor' && firing.has(id))) continue;
      const d = ds.decisions.find((x) => x.id === c.entityId);
      if (d) seen.add(d.id);
      out.push({ key: id, title: d ? askTitle(d.id) : (c.title ?? id).split(' · ')[0],
        outcome: d?.outcomeKind ? GATE_OUTCOME[d.outcomeKind].label : EXCEPTION_ACTION_LABEL[c.action], byId: c.byId, at: c.at, ...where(c.entityId) });
    }
    for (const d of ds.decisions) {
      if (d.status === 'PENDING' || seen.has(d.id) || (d.approverId && d.approverId !== head)) continue;
      const log = [...actionLog].reverse().find((l) => l.entityId === d.id && l.action.startsWith('DECISION_'));
      out.push({ key: d.id, title: askTitle(d.id), outcome: d.outcomeKind ? GATE_OUTCOME[d.outcomeKind].label : DECISION_STATUS[d.status].label, byId: log?.byId, at: log?.at, ...where(d.id) });
    }
    return out.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  }, [cleared, actionLog, ds, head]);
  return rows;
}
type ResolvedRow = ReturnType<typeof useResolvedRows>[number];

function Resolved({ ds, rows }: { ds: DescribeState; rows: ResolvedRow[] }) {
  if (!rows.length) return <p className="px-4 py-3 text-table text-foreground-secondary">No resolved decisions.</p>;
  const person = (id?: string) => (id ? ds.people.find((p) => p.id === id)?.name ?? id : '–');
  return (
    <div className={table.wrap}>
      <table className={cx(table.table, 'min-w-[800px]')}>
        <thead><tr><TH className="w-[36%]">Decision</TH><TH>Outcome</TH><TH>By</TH><TH>Date</TH><TH>Project</TH><TH>Work item</TH></tr></thead>
        <tbody>
          {rows.map((r) => {
            const p = ds.projects.find((x) => x.id === r.projectId);
            return (
              <tr key={r.key} className={table.tr}>
                <td className={cx(table.td, 'max-w-[360px] truncate font-medium')}>{r.title}</td>
                <td className={cx(table.td, 'whitespace-nowrap')}>{r.outcome}</td>
                <td className={cx(table.td, 'whitespace-nowrap')}>{person(r.byId)}</td>
                <td className={cx(table.td, 'whitespace-nowrap tabular-nums text-foreground-secondary')}>{r.at ? fmtShort(r.at) : '–'}</td>
                <td className={cx(table.td, 'max-w-[200px] truncate')}>{p ? <Link to={`/projects/${p.id}`} className="underline-offset-2 hover:underline">{p.name}</Link> : '–'}</td>
                <td className={table.td}>{r.itemId ? <button type="button" onClick={() => openWorkItem(r.itemId!)} className="font-medium underline-offset-2 hover:underline">Open item</button> : '–'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ExportMenu() {
  const item = 'flex h-8 cursor-pointer items-center gap-2 rounded-input px-2 text-table text-foreground outline-none data-[highlighted]:bg-surface-hover';
  const run = async (kind: 'xlsx' | 'pptx') => {
    const { exportExcel, exportPowerPoint } = await import('../export/weeklyExport');
    const s = useStore.getState();
    if (kind === 'xlsx') exportExcel(s); else await exportPowerPoint(s);
    toast(kind === 'xlsx' ? 'CSV file downloaded' : 'PowerPoint downloaded');
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={button()}><Download size={14} aria-hidden /> Export</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-56 rounded-card border border-border bg-surface p-1 shadow-popover">
          <DropdownMenu.Item className={item} onSelect={() => run('xlsx')}><FileSpreadsheet size={14} aria-hidden /> Weekly review · CSV</DropdownMenu.Item>
          <DropdownMenu.Item className={item} onSelect={() => run('pptx')}><Presentation size={14} aria-hidden /> Weekly review · PowerPoint</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---- ExceptionRow (My Day uses it; the Tower lists decisions as rows + DecisionDrawer) ----------------------

/** Fixed-width badge column so titles line up; the note form below indents by the same amount on desktop. */
const BADGE_COL = 'md:w-[112px] md:shrink-0';
const UNDER_BADGE = 'md:ml-[124px]';

/** Note placeholder and submit label per decision. */
const MODE_COPY: Partial<Record<ExceptionAction, { placeholder: string; submit: string }>> = {
  RECOVERY_PLAN: { placeholder: 'What should the plan cover? (optional)', submit: 'Ask for recovery plan' },
  REQUEST_INFO: { placeholder: 'Your question (required)', submit: 'Send question' },
  PRIORITISE: { placeholder: 'Why it comes first (optional)', submit: 'Prioritise' },
  HOLD: { placeholder: 'Why put the project on hold? (required)', submit: 'Put on hold' },
  REJECT: { placeholder: 'Why not? (required)', submit: 'Reject' },
};
const NOTE_REQUIRED: ExceptionAction[] = ['PUSH_BACK', 'RECYCLE', 'STOP', 'REJECT', 'REQUEST_INFO', 'HOLD'];

export function ExceptionRow({ ex, team, raisedBy, person, compact, siblings = [], why, recorded }: {
  ex: Exception; team: string; raisedBy?: string; person: (id: string) => string; compact?: boolean;
  /** Other exceptions on the same item (one card per issue); a decision on this card applies to them too. */
  siblings?: Exception[];
  /** Short priority reasons from the domain (rules.exceptionPriority). */
  why?: string;
  /** Decision already recorded while the condition persists ("Following up"); repeating it is disabled. */
  recorded?: ClearedException;
}) {
  const decide = useStore((s) => s.decideException);
  const decideAll = useStore((s) => s.decideExceptions);
  const [mode, setMode] = useState<ExceptionAction | null>(null);
  const [note, setNote] = useState('');
  const [rework, setRework] = useState<string[]>([]);
  const dateRule = ex.ruleId === 'R1' || ex.ruleId === 'R2';
  const denied = useStore((s) => { const v = check(s, s.currentPersonId, 'resolveException', { exception: ex }); return v.ok ? '' : v.reason; });
  const stopDenied = useStore((s) => { const v = check(s, s.currentPersonId, 'stopProject'); return v.ok ? '' : v.reason; });
  const run = (m: ExceptionAction, n: string, opts?: DecideOpts) => {
    if (!decide(ex, m, n, opts)) return false;
    if (siblings.length) { const r = decideAll(siblings, m, n, opts); if (r.failed.length) reportBulk(r, 'Also applied'); }
    return true;
  };
  const submit = () => {
    if (!mode || (needsNote && !note.trim()) || ((mode === 'REASSIGN' || mode === 'PRIORITISE') && !who)) return;
    if (!run(mode, note.trim(), mode === 'REASSIGN' || mode === 'PRIORITISE' ? { ownerId: who } : cond ? { conditional: true } : mode === 'RECYCLE' ? { rework } : undefined)) return;
    toast(`${mode === 'PUSH_BACK' ? rejectLabel : cond ? 'Conditional go' : mode === primary.action ? primary.label : EXCEPTION_ACTION_LABEL[mode]}: ${d?.title ?? ex.title}`);
    if (mode === 'REASSIGN' && meet) {
      scheduleMeeting({ title: `${d?.title ?? ex.title}: discussion`, attendeeIds: [...new Set([who, d?.raisedById].filter((x): x is string => !!x))],
        projectId: linkedProject, date: meetDate, time: meetTime, durationMin: 30, weekly: false });
    }
    setMode(null); setNote('');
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
  // Exceptions about a task or plan activity open the shared work-item drawer.
  const itemId = useStore((s) => { const id = d?.taskId ?? ex.entityId; return findWorkItem(s, id) ? id : null; });
  const linkedProject = useStore((s) => s.tasks.find((t) => t.id === (d?.taskId ?? ex.entityId))?.projectId ?? (ex.entityId.includes(':') ? ex.entityId.split(':')[0] : undefined) ?? undefined);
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
    : { action: 'DECIDE', label: d ? 'Decide' : 'Acknowledge', icon: <Check size={13} aria-hidden /> };
  const rejectLabel = dispute ? 'Keep booking' : gate ? 'Hold' : k === 'APPROVAL' || k === 'DATE_EXTENSION' ? 'Reject' : 'Push back';
  const badge = dispute ? 'Dispute' : d ? ASK_LABEL[d.kind] : RULE_LABEL[ex.ruleId];
  const needsNote = !!mode && (NOTE_REQUIRED.includes(mode) || (mode === 'DECIDE' && (k === 'INPUT' || cond)));
  const coStep = gate && !!d?.approverId; // TL / DQA approving before the head
  const pickPerson = mode === 'REASSIGN' || mode === 'PRIORITISE';
  /** One click when no note is needed; otherwise open the note row. */
  const act = (m: ExceptionAction, conditional = false) => {
    const form = NOTE_REQUIRED.includes(m) || m === 'REASSIGN' || m === 'PRIORITISE' || m === 'RECOVERY_PLAN' || conditional || (m === 'DECIDE' && k === 'INPUT');
    if (form) { setCond(conditional); setMode(m); return; }
    if (run(m, '')) toast(`${coStep ? 'Approved' : primary.label}: ${d?.title ?? ex.title}`);
  };
  /** Disabled with the reason as its title: no permission, or this exact decision is already recorded. */
  const why0 = (m: ExceptionAction) => (m === 'STOP' && stopDenied) || denied || (recorded?.action === m ? 'Already recorded' : '');
  const btn = (m: ExceptionAction, label: ReactNode, variant: 'primary' | 'secondary' = 'secondary', conditional = false, extra?: { title?: string; ariaLabel?: string }) => (
    <button type="button" onClick={() => act(m, conditional)} disabled={!!why0(m)} title={why0(m) || extra?.title} aria-label={extra?.ariaLabel} className={button(variant)}>{label}</button>
  );
  const more: { m: ExceptionAction; label: string }[] = [
    { m: 'RECOVERY_PLAN', label: 'Ask for recovery plan' },
    { m: 'REQUEST_INFO', label: 'Request information' },
    { m: 'PRIORITISE', label: 'Prioritise…' },
    ...(linkedProject && !gate ? [{ m: 'HOLD' as const, label: 'Put project on hold' }] : []),
    ...(d ? [] : [{ m: 'REJECT' as const, label: 'Reject' }]), // asks already have Reject / Push back
  ];
  const menuItem = 'flex h-8 cursor-pointer items-center gap-2 rounded-input px-2 text-table text-foreground outline-none data-[highlighted]:bg-surface-hover data-[disabled]:cursor-not-allowed data-[disabled]:text-foreground-tertiary';

  return (
    <li className={cx('border-b border-border px-4 py-3 last:border-0', mode && 'bg-background-secondary')}>
      <div className={cx('flex', compact ? 'flex-col gap-2' : 'flex-col gap-2 md:flex-row md:items-start md:gap-3')}>
        <div className={cx(!compact && BADGE_COL)}>
          <Badge tone={RULE_TONE[ex.ruleId]} title={`Rule ${ex.ruleId}`}>{badge}</Badge>
        </div>
        <div className="min-w-0 flex-1">
          <Link to={d?.projectId ? `/projects/${d.projectId}${d.kind === 'GATE' ? '?tab=gate' : ''}` : href} className="text-body font-medium text-foreground hover:underline">{ex.title}</Link>
          <div className="text-table text-foreground-secondary">{ex.detail}</div>
          {siblings.length > 0 && <div className="text-meta text-foreground-secondary">Also: {[...new Set(siblings.map((x) => RULE_LABEL[x.ruleId]))].join(', ')}</div>}
          {recorded && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-meta text-foreground-secondary">
              <Badge tone="info">Following up</Badge>
              <span>{EXCEPTION_ACTION_LABEL[recorded.action]} {fmtShort(recorded.at)} by {person(recorded.byId)}{recorded.ownerId ? ` · ${person(recorded.ownerId)}` : ''}{recorded.note ? ` · “${recorded.note}”` : ''}</span>
            </div>
          )}
          {d?.lessons && <pre className="mt-1 whitespace-pre-wrap rounded-input bg-background-secondary px-2 py-1 font-sans text-meta text-foreground-secondary">{d.lessons}</pre>}
          {d?.kind === 'DATE_EXTENSION' && d.proposedDate && (
            <div className="mt-1 text-table">Asks to move {d.taskId && <TaskDates id={d.taskId} />} → <span className="font-medium tabular-nums">{fmtShort(d.proposedDate)}</span></div>
          )}
          {(trail.length > 0 || (mom && dateRule)) && (
            <ul className="mt-2 flex flex-col gap-1 border-l-2 border-border pl-2 text-meta text-foreground-secondary" aria-label="Trail">
              {trail.map((c) => (
                <li key={c.id}>
                  <span className="tabular-nums">{fmtShort(c.at)}</span> · {person(c.byId)} moved {c.field} <span className="tabular-nums text-foreground">{fmtShort(c.from)} → {fmtShort(c.to)}</span> · {reasonLabel(c.reasonCode)}{c.attributedTo ? ` · booked to ${teamLabel(c.attributedTo)}` : ''}{c.originId ? ' · knock-on' : ''}
                </li>
              ))}
              {mom && dateRule && mom.mom.decisions.map((d, i) => (
                <li key={i}>
                  <span className="tabular-nums">{fmtShort(mom.meeting.start.slice(0, 10))}</span> · <Link to={`/meetings/${mom.meeting.id}`} className="font-medium text-foreground underline-offset-2 hover:underline">{mom.meeting.title}</Link> decided: “{d.text}”
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-foreground-secondary">
            <Badge>{team}</Badge>
            {itemId && <button type="button" onClick={() => openWorkItem(itemId)} className="font-medium text-foreground underline-offset-2 hover:underline">Open item</button>}
            {raisedBy && <span>raised by {person(raisedBy)}</span>}
            <span className="tabular-nums">since {fmtShort(ex.since)}</span>
            {why && <span title="Why this is near the top">· {why}</span>}
          </div>
        </div>
        {!mode && (
          <div className={cx('flex shrink-0 flex-wrap gap-2', compact && '[&>button]:h-9 [&>button]:flex-1')}>
            {gate && !coStep && btn('DECIDE', 'Conditional go', 'secondary', true)}
            {btn(primary.action, <>{primary.icon}{coStep ? 'Approve' : primary.label}</>, 'primary')}
            {d && !involve && d.status === 'PENDING' && btn('REASSIGN', <><UserPlus size={13} aria-hidden />{compact ? 'Bring in' : ''}</>, 'secondary', false, { title: 'Bring someone in', ariaLabel: compact ? undefined : 'Bring someone in' })}
            {gate && !coStep && btn('RECYCLE', 'Recycle')}
            {gate && !coStep && !stopDenied && btn('STOP', 'Stop')}
            {btn('PUSH_BACK', <><CornerUpLeft size={13} aria-hidden />{rejectLabel}</>)}
            {!gate && !compact && (
              <DropdownMenu.Root>
                <DropdownMenu.Trigger disabled={!!denied} title={denied || 'More decisions'} aria-label="More decisions" className={button('secondary')}><MoreHorizontal size={14} aria-hidden /></DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-56 rounded-card border border-border bg-surface p-1 shadow-popover">
                    {more.map(({ m, label }) => (
                      <DropdownMenu.Item key={m} disabled={!!why0(m)} className={menuItem} onSelect={() => act(m)}>{label}</DropdownMenu.Item>
                    ))}
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            )}
          </div>
        )}
      </div>
      {mode && (
        <form className={cx('mt-2 flex flex-wrap gap-2', compact ? '[&>input]:basis-full' : cx(UNDER_BADGE, '[&>input]:min-w-[180px]'))} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {pickPerson && (
            <select autoFocus value={who} onChange={(e) => setWho(e.target.value)} aria-label={mode === 'PRIORITISE' ? 'Owner' : 'Person to bring in'}
              className={field('w-auto max-w-full', 'sm')}>
              <option value="">{mode === 'PRIORITISE' ? 'Owner?' : d ? 'Bring in who?' : 'New owner?'}</option>
              {people.filter((p) => p.role !== 'HEAD').map((p) => <option key={p.id} value={p.id}>{p.name} · {p.title}</option>)}
            </select>
          )}
          <input
            autoFocus={!pickPerson}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={cond ? 'Conditions to close (required): becomes a task for the project owner' : MODE_COPY[mode]?.placeholder ?? (mode === 'RECYCLE' ? 'What must be reworked? (required)' : mode === 'STOP' ? 'Why stop the project? (required)' : mode === 'PUSH_BACK' && gate ? 'What must be fixed before the next review? (required)' : mode === 'PUSH_BACK' ? 'Why? (required, sent to the owner and lead)' : needsNote ? 'Your reply (required)' : mode === 'REASSIGN' ? 'What should they do? (optional)' : 'One-line note (optional)')}
            aria-label="Note"
            className={field('w-auto flex-1', 'sm')}
          />
          <button type="submit" disabled={(needsNote && !note.trim()) || (pickPerson && !who)} className={button(mode === 'STOP' ? 'danger' : 'primary')}>
            {cond ? 'Conditional go' : mode === 'PUSH_BACK' ? rejectLabel : mode === 'RECYCLE' ? 'Recycle' : mode === 'STOP' ? 'Stop project' : mode === 'REASSIGN' ? (meet ? 'Bring in & invite' : d ? 'Bring in' : 'Reassign') : MODE_COPY[mode]?.submit ?? primary.label}
          </button>
          <button type="button" onClick={() => { setMode(null); setNote(''); setCond(false); setRework([]); }} className={button('ghost')}>Cancel</button>
          {mode === 'RECYCLE' && <ReworkPicker projectId={d?.projectId} value={rework} onChange={setRework} />}
          {mode === 'REASSIGN' && (
            <div className="flex basis-full flex-wrap items-center gap-2 text-table">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={meet} onChange={(e) => setMeet(e.target.checked)} className="accent-[var(--primary)]" />
                <CalendarPlus size={13} aria-hidden /> Also schedule a meeting
              </label>
              {meet && (
                <>
                  <input type="date" value={meetDate} min={today} onChange={(e) => e.target.value && setMeetDate(e.target.value)} aria-label="Meeting date" className={field('w-auto tabular-nums', 'sm')} />
                  <input type="time" value={meetTime} onChange={(e) => e.target.value && setMeetTime(e.target.value)} aria-label="Meeting time" className={field('w-auto tabular-nums', 'sm')} />
                  <span className="text-foreground-secondary">30 min Teams invite to them{d ? ' and the raiser' : ''}</span>
                  <SimulatedTag />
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
  return t ? <span className="tabular-nums">{fmtShort(t.committedDate)}</span> : null;
}

