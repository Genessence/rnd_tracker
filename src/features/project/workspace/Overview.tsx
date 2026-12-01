// Overview tab: where the project stands, from the shared selectors only (projectProgress, milestoneImpact, stagePlan,
// projectHealth, gateReadiness, programmeRollup). Missing data shows as missing, never as green.
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge, button, cx, DatePair, EmptyState, HEALTH_SOURCE_LABEL, Panel, ProgressBar, RagDot, StageRail, STAGE_STATE_LABEL, StatusBadge, table } from '../../../design';
import { gateReadiness, isTrack, stageLabel } from '../../../domain/gate';
import { milestoneImpact } from '../../../domain/health';
import { programmeRollup, stageStatus, stageVarianceDays } from '../../../domain/milestones';
import { requestPhase } from '../../../domain/requests';
import { STAGE_LABEL, type Project, type StagePlan } from '../../../domain/types';
import { isItemUnassigned, projectProgress, projectScope } from '../../../domain/workitems';
import { fmtDay, fmtShort } from '../../../lib/dates';
import { shortTeam, useProjectHealth, useWorkItems } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { projectBlockers } from './model';
import type { WorkspaceTab } from './params';

const dash = <span className="text-foreground-tertiary">–</span>;

export const Meta = ({ label, children, title }: { label: string; children: ReactNode; title?: string }) => (
  <div className="min-w-0" title={title}>
    <div className="text-meta text-foreground-secondary">{label}</div>
    <div className="mt-1 text-table font-medium">{children}</div>
  </div>
);

const Variance = ({ days }: { days: number | null }) =>
  days === null ? dash : <span className={cx('tabular-nums', days > 0 ? 'text-danger' : days < 0 ? 'text-success' : 'text-foreground')}>{days > 0 ? `+${days}d` : days < 0 ? `−${-days}d` : 'On date'}</span>;

export function Overview({ project: p, go }: { project: Project; go: (tab: WorkspaceTab, patch?: Record<string, string | null>) => void }) {
  const items = useWorkItems();
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const demoToday = useStore((s) => s.demoToday);
  const meetings = useStore((s) => s.meetings);
  const health = useProjectHealth(p.id);
  const prog = useMemo(() => projectProgress(items, p), [items, p]);
  const mi = useMemo(() => milestoneImpact(p, { tasks, requests, demoToday }), [p, tasks, requests, demoToday]);
  const unassigned = useMemo(() => projectScope(items, p).filter(isItemUnassigned).length, [items, p]);
  const blockers = useMemo(() => projectBlockers(p, requests, tasks), [p, requests, tasks]);
  const current = p.stage === 'ON_HOLD' ? p.heldFromStage : p.stage;
  const gate = useMemo(() => (current && (p.plan?.length || isTrack(current)) ? gateReadiness(p, current, { requests, decisions, tasks, teams, people }) : null), [p, current, requests, decisions, tasks, teams, people]);
  const upcoming = meetings.filter((m) => m.scope.projectId === p.id && m.status === 'SCHEDULED' && m.start.slice(0, 10) >= demoToday).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  const team = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Summary" className="card grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-5 xl:gap-6">
        <Meta label="Current stage">{stageLabel(p)}{p.onHold && <span className="font-normal text-foreground-secondary"> · on hold</span>}</Meta>
        <Meta label={prog.basis === 'plan' ? 'Progress · plan activities' : prog.basis === 'tasks' ? 'Progress · tasks' : 'Progress'}>
          {prog.basis === 'none' ? <span className="font-normal text-foreground-secondary">No schedule</span>
            : <span className="flex items-center gap-2 font-normal"><ProgressBar done={prog.done} total={prog.total} /><span className="tabular-nums text-foreground-secondary">{prog.pct}%</span></span>}
        </Meta>
        <Meta label={`Next milestone${mi.milestone ? ` · ${mi.milestone}` : ''}`} title={mi.basisLabel}>
          {mi.committed && mi.forecast ? <DatePair committed={mi.committed} forecast={mi.forecast} />
            : mi.committed ? <span className="font-normal tabular-nums">{fmtShort(mi.committed)} <span className="text-foreground-secondary">· no open forecast</span></span>
            : <span className="font-normal text-foreground-secondary">No schedule</span>}
          <span className="mt-0.5 block text-meta font-normal text-foreground-secondary">{mi.basisLabel}</span>
        </Meta>
        <Meta label="Health">
          {health ? (
            <span className="flex flex-col font-normal" title={health.reason}>
              <RagDot rag={health.effective} showLabel />
              <span className="text-meta text-foreground-secondary">{HEALTH_SOURCE_LABEL[health.source]}: {health.reason}</span>
            </span>
          ) : dash}
        </Meta>
        <Meta label="After milestone">
          <span className={cx('tabular-nums', mi.affected.length > 0 && 'text-danger')}>{mi.committed ? `${mi.affected.length} item${mi.affected.length === 1 ? '' : 's'}` : '–'}</span>
          {mi.rootCause && mi.rootCause.activityId !== mi.rootCause.chain[0] && <span className="mt-0.5 block text-meta font-normal text-foreground-secondary">Driven by {p.plan?.find((a) => `${p.id}:${a.activityId}` === mi.rootCause!.activityId)?.sNo ?? mi.rootCause.activityId}</span>}
        </Meta>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          <StageMilestones project={p} />
          <Panel title="Outstanding blockers" count={blockers.length}>
            {blockers.length === 0 ? <p className="px-4 py-3 text-table text-foreground-secondary">No blocking requests.</p> : (
              <ul>
                {blockers.map((r) => (
                  <li key={r.id}>
                    <Link to={`/requests?id=${r.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-table transition-colors last:border-0 hover:bg-surface-hover">
                      <span className="min-w-0"><span className="block truncate">{r.title}</span><span className="block text-meta text-foreground-secondary"><span className="font-mono">{r.id}</span> · {team(r.fromTeamId)} → {team(r.toId)}{r.affects && r.affects.length > 1 ? ` · shared by ${r.affects.length} models` : ''}</span></span>
                      <StatusBadge kind="phase" status={requestPhase(r)} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Gate readiness" actions={<button type="button" className={button('ghost')} onClick={() => go('gates')}>Open gates</button>} bodyClassName="flex flex-col gap-2 p-4 text-table">
            {!gate ? <p className="text-foreground-secondary">No stage-gate plan on this project yet.</p> : (
              <>
                <div className="flex items-center justify-between gap-2"><span>{gate.label} gate</span><Badge tone={gate.ready ? 'success' : 'warning'}>{gate.ready ? 'Ready for review' : 'Not ready'}</Badge></div>
                <div className="flex justify-between text-foreground-secondary"><span>Deliverables approved</span><span className="tabular-nums text-foreground">{gate.mandatory.approved} / {gate.mandatory.total}</span></div>
                <div className="flex justify-between text-foreground-secondary"><span>Activities done</span><span className="tabular-nums text-foreground">{gate.activities.done} / {gate.activities.total}</span></div>
                {gate.missing.length > 0 && <p className="text-meta text-foreground-secondary">{gate.missing.length} item{gate.missing.length === 1 ? '' : 's'} missing, e.g. {gate.missing[0]}</p>}
              </>
            )}
          </Panel>
          <Panel title="Unassigned work" bodyClassName="flex items-center justify-between gap-2 px-4 py-3 text-table">
            <span className={cx('tabular-nums', unassigned ? 'text-warning' : 'text-foreground-secondary')}>{unassigned} open {prog.basis === 'tasks' ? 'task' : 'activit'}{prog.basis === 'tasks' ? (unassigned === 1 ? '' : 's') : unassigned === 1 ? 'y' : 'ies'} without an owner</span>
            {unassigned > 0 && <button type="button" className={button('ghost')} onClick={() => go('activities', { flag: 'unassigned', stage: null })}>Show</button>}
          </Panel>
          <Panel title="Upcoming review" actions={<Link to={`/meetings?project=${p.id}${current ? `&stage=${current}` : ''}`} className={button('ghost')}>Schedule meeting</Link>}>
            {upcoming.length === 0 ? <p className="px-4 py-3 text-table text-foreground-secondary">No meeting scheduled.</p> : (
              <ul>{upcoming.map((m) => (
                <li key={m.id}><Link to={`/meetings/${m.id}`} className="block border-b border-border px-4 py-2 text-table transition-colors last:border-0 hover:bg-surface-hover">
                  <span className="block truncate">{m.title}</span>
                  <span className="block text-meta tabular-nums text-foreground-secondary">{fmtDay(m.start.slice(0, 10))} {m.start.slice(11, 16)}{m.scope.stage ? ` · ${STAGE_LABEL[m.scope.stage]}` : ''}</span>
                </Link></li>
              ))}</ul>
            )}
          </Panel>
          {p.programmeId && <RelatedModels project={p} />}
        </div>
      </div>
    </div>
  );
}

const APPLICABILITY: Partial<Record<StagePlan['applicability'], string>> = { SKIP_PROPOSED: 'Skip proposed', MERGE_PROPOSED: 'Merge proposed' };

/** Baseline / committed / forecast / actual per stage from the stored stagePlan. Skipped and merged stages are labelled. */
function StageMilestones({ project: p }: { project: Project }) {
  const sp = p.stagePlan ?? [];
  return (
    <Panel title="Stage milestones" className="overflow-hidden">
      {sp.length === 0 ? <EmptyState>No stage plan: milestone {p.nextMilestone ?? '–'}{p.nextMilestoneDate ? ` committed ${fmtShort(p.nextMilestoneDate)}` : ''}.</EmptyState> : (
        <div className={table.wrap}>
          <table className={table.table} aria-label="Stage milestones">
            <thead><tr>
              <th className={table.th}>Stage</th><th className={table.th}>Status</th><th className={table.th}>Baseline end</th>
              <th className={table.th}>Committed</th><th className={table.th}>Forecast</th><th className={table.th}>Actual</th><th className={cx(table.th, 'text-right')}>Variance</th>
            </tr></thead>
            <tbody>
              {sp.map((e) => {
                const st = stageStatus(p, e.stage);
                const off = e.applicability === 'SKIPPED';
                const d = (v?: string) => (v && !off ? fmtShort(v) : dash);
                return (
                  <tr key={e.stage} className={cx('[&:last-child>td]:border-0', st === 'current' && 'bg-background-secondary')}>
                    <td className={cx(table.td, 'font-medium')}>{STAGE_LABEL[e.stage]}</td>
                    <td className={table.td}>
                      {e.applicability === 'MERGED' && e.mergedInto ? `Merged into ${STAGE_LABEL[e.mergedInto]}` : STAGE_STATE_LABEL[st]}
                      {APPLICABILITY[e.applicability] && <Badge tone="warning" className="ml-2">{APPLICABILITY[e.applicability]}</Badge>}
                    </td>
                    <td className={cx(table.td, 'tabular-nums text-foreground-secondary')}>{d(e.baselineEnd)}</td>
                    <td className={cx(table.td, 'tabular-nums')}>{d(e.committedEnd)}</td>
                    <td className={cx(table.td, 'tabular-nums')}>{d(e.forecastEnd)}</td>
                    <td className={cx(table.td, 'tabular-nums')}>{d(e.actualEnd)}</td>
                    <td className={cx(table.td, 'text-right')}>{off ? dash : <Variance days={e.actualEnd ? null : stageVarianceDays(e)} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function RelatedModels({ project: p }: { project: Project }) {
  const programmes = useStore((s) => s.programmes);
  const projects = useStore((s) => s.projects);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const demoToday = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  const prog = programmes?.find((x) => x.id === p.programmeId);
  const roll = useMemo(() => (prog ? programmeRollup(prog, { projects, tasks, requests, demoToday, settings }) : null), [prog, projects, tasks, requests, demoToday, settings]);
  if (!prog || !roll) return null;
  return (
    <Panel title={`Programme · ${prog.name}`} actions={<Link to={`/programmes/${prog.id}`} className={button('ghost')}>Open programme</Link>}>
      <ul>
        {roll.models.map((m) => {
          const mp = projects.find((x) => x.id === m.projectId);
          return (
            <li key={m.projectId} className={cx('flex items-center justify-between gap-3 border-b border-border px-4 py-2 text-table last:border-0', m.projectId === p.id && 'bg-background-secondary')}>
              <span className="min-w-0">
                {m.projectId === p.id ? <span className="block truncate font-medium">{m.modelName ?? m.name} <span className="font-normal text-foreground-secondary">(this model)</span></span>
                  : <Link to={`/projects/${m.projectId}`} className="block truncate hover:underline">{m.modelName ?? m.name}</Link>}
                {mp && <StageRail size="sm" showLabel={false} stage={mp.stage} stagePlan={mp.stagePlan} nextMilestone={mp.nextMilestone} onHold={mp.onHold} stopped={mp.stopped} />}
              </span>
              <span className="flex shrink-0 items-center gap-3"><RagDot rag={m.health} showLabel /><Variance days={m.varianceDays} /></span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
