// #/programmes/:id (Phase 04, 4A): a programme ("mother project") and its model projects, from programmeRollup only.
// Overall status = worst active model's health; first slip = earliest committed model milestone forecast late.
import { ArrowLeft } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { cx, DatePair, EmptyState, HEALTH_SOURCE_LABEL, PageHeader, Panel, RagDot, SimulatedTag, StageRail, table } from '../../design';
import { canSeeProject } from '../../domain/access';
import type { HealthSource } from '../../domain/health';
import { programmeRollup } from '../../domain/milestones';
import { fmtShort } from '../../lib/dates';
import { shortTeam } from '../../store/selectors';
import { useStore } from '../../store/store';

const dash = <span className="text-foreground-tertiary">–</span>;

export function ProgrammePage({ programmeId }: { programmeId?: string }) {
  const { id: routeId = '' } = useParams();
  const id = programmeId ?? routeId;
  const programme = useStore((s) => s.programmes?.find((x) => x.id === id));
  const projects = useStore((s) => s.projects);
  const tasks = useStore((s) => s.tasks);
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const demoToday = useStore((s) => s.demoToday);
  const settings = useStore((s) => s.settings);
  const meId = useStore((s) => s.currentPersonId);
  const roll = useMemo(() => (programme ? programmeRollup(programme, { projects, tasks, requests, demoToday, settings }) : null), [programme, projects, tasks, requests, demoToday, settings]);
  if (!programme || !roll) return (
    <>
      <PageHeader title="Programme not found" />
      <Link to="/projects" className="text-body text-foreground underline hover:no-underline">Back to projects</Link>
    </>
  );
  const team = (tid: string) => shortTeam(teams.find((t) => t.id === tid)?.name ?? tid);
  const visible = (pid: string) => { const p = projects.find((x) => x.id === pid); return !!p && canSeeProject({ people, teams, tasks }, meId, p); };
  const o = roll.overall;
  const name = (pid: string) => roll.models.find((m) => m.projectId === pid)?.modelName ?? pid;

  return (
    <>
      <Link to="/projects" className="mb-2 inline-flex items-center gap-1 text-meta text-foreground-secondary hover:text-foreground"><ArrowLeft size={14} aria-hidden /> Projects</Link>
      <PageHeader title={programme.name} subtitle={[programme.productFamily, team(programme.teamId), people.find((x) => x.id === programme.ownerId)?.name].filter(Boolean).join(' · ')} />
      <div className="flex flex-col gap-6">
        <section aria-label="Overall status" className="card grid gap-4 p-4 sm:grid-cols-3 sm:gap-6">
          <div>
            <div className="text-meta text-foreground-secondary">Overall status</div>
            <div className="mt-1 text-table font-medium">{o.health === 'unknown' ? <span className="font-normal text-foreground-secondary">Unknown</span> : <RagDot rag={o.health} showLabel />}</div>
            <div className="mt-1 text-meta text-foreground-secondary">Worst health of the active models</div>
          </div>
          <div>
            <div className="text-meta text-foreground-secondary">First slip</div>
            <div className="mt-1 text-table font-medium">
              {o.earliestSlip ? <span className="flex flex-col gap-0.5">{name(o.earliestSlip.projectId)} · {o.earliestSlip.milestone ?? 'Milestone'}<DatePair committed={o.earliestSlip.committed} forecast={o.earliestSlip.forecast} /></span>
                : <span className="font-normal text-foreground-secondary">No model forecast late</span>}
            </div>
            <div className="mt-1 text-meta text-foreground-secondary">Earliest late milestone</div>
          </div>
          <div>
            <div className="text-meta text-foreground-secondary">Models</div>
            <div className="mt-1 text-table font-medium tabular-nums">{roll.models.length}</div>
            {programme.note && (programme.source === 'demo' ? <SimulatedTag className="mt-1" label="Demo" title={programme.note} /> : <div className="mt-1 text-meta text-foreground-secondary">{programme.note}</div>)}
          </div>
        </section>

        <Panel title="Models" count={roll.models.length} className="overflow-hidden">
          {roll.models.length === 0 ? <EmptyState>No models in this programme.</EmptyState> : (
            <div className={table.wrap}>
              <table className={table.table} aria-label="Models">
                <thead><tr>
                  <th className={table.th}>Model</th><th className={table.th}>Stage</th><th className={table.th}>Health</th>
                  <th className={table.th}>Next milestone</th><th className={cx(table.th, 'text-right')}>Variance</th>
                </tr></thead>
                <tbody>
                  {roll.models.map((m) => {
                    const p = projects.find((x) => x.id === m.projectId)!;
                    return (
                      <tr key={m.projectId} className={cx(table.tr, '[&:last-child>td]:border-0')}>
                        <td className={cx(table.td, 'min-w-[200px]')}>
                          {visible(m.projectId) ? <Link to={`/projects/${m.projectId}`} className="font-medium hover:underline">{m.modelName ?? m.name}</Link> : <span className="font-medium">{m.modelName ?? m.name}</span>}
                          <div className="truncate text-meta text-foreground-secondary">{m.name}{p.capacity ? ` · ${p.capacity}` : ''}</div>
                        </td>
                        <td className={table.td}><StageRail size="sm" stage={p.stage} trackStep={p.trackStep} onHold={p.onHold} stopped={p.stopped} heldFromStage={p.heldFromStage} stagePlan={p.stagePlan} nextMilestone={p.nextMilestone} /></td>
                        <td className={cx(table.td, 'whitespace-nowrap')}>
                          <span className="inline-flex flex-col"><RagDot rag={m.health} showLabel />{m.healthSource !== 'calculated' && <span className="text-meta text-foreground-secondary">{HEALTH_SOURCE_LABEL[m.healthSource as HealthSource]}</span>}</span>
                        </td>
                        <td className={cx(table.td, 'min-w-[180px]')}>
                          <span className="block">{m.milestone ?? 'No milestone'}</span>
                          {m.committed && m.forecast ? <DatePair committed={m.committed} forecast={m.forecast} className="text-meta" />
                            : m.committed ? <span className="text-meta tabular-nums text-foreground-secondary">{fmtShort(m.committed)}</span> : <span className="text-meta text-foreground-secondary">No schedule</span>}
                        </td>
                        <td className={cx(table.td, 'text-right tabular-nums', (m.varianceDays ?? 0) > 0 && 'text-danger')}>
                          {m.varianceDays === null ? dash : m.varianceDays > 0 ? `+${m.varianceDays}d` : m.varianceDays < 0 ? `−${-m.varianceDays}d` : 'On date'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Shared blockers" count={roll.sharedBlockers.length}>
          {roll.sharedBlockers.length === 0 ? <p className="px-4 py-3 text-table text-foreground-secondary">No request holds up more than one model.</p> : (
            <ul>
              {roll.sharedBlockers.map((b) => (
                <li key={b.requestId}>
                  <Link to={`/requests?id=${b.requestId}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-table transition-colors last:border-0 hover:bg-surface-hover">
                    <span className="min-w-0"><span className="block truncate">{b.title}</span><span className="block text-meta text-foreground-secondary"><span className="font-mono">{b.requestId}</span> · waiting on {team(b.toId)}</span></span>
                    <span className="text-meta text-foreground-secondary">Affects {b.projectIds.map(name).join(', ')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
