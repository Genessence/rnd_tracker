// #/projects/:id: project workspace (Phase 04, 4D). Header (stage rail, health, owner, programme, actions by permission)
// and tabs via ?tab=overview|activities|timeline|requests|deliverables|gates|history (old ?tab=plan / gate still work).
// The stage inspector (?stage=) only filters activities, deliverables and the timeline; the lifecycle stage moves only
// through the gate engine.
import * as Popover from '@radix-ui/react-popover';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Avatar, Badge, button, HEALTH_SOURCE_LABEL, Input, PageHeader, RAG_LABEL, RagDot, Segmented, SimulatedTag, Tabs, TabsContent, TabsList, TabsTrigger,
} from '../../design';
import { canEditProject, canSeeProject } from '../../domain/access';
import { gateChecklist, inspectableStages, stageLabel } from '../../domain/gate';
import { STAGE_LABEL, type Project, type Rag, type StageCode } from '../../domain/types';
import { fmtShort } from '../../lib/dates';
import { shortTeam, useProjectHealth } from '../../store/selectors';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { GateWorkspace } from '../gate/GateWorkspace';
import { ProjectStageRail } from './views/ProjectList';
import { Activities } from './workspace/Activities';
import { Deliverables } from './workspace/Deliverables';
import { HeaderActions } from './workspace/HeaderActions';
import { History } from './workspace/History';
import { Overview } from './workspace/Overview';
import { useWorkspaceParams, type WorkspaceTab } from './workspace/params';
import { projectRequests } from './workspace/model';
import { Requests } from './workspace/Requests';
import { ProjectTimeline } from './workspace/Timeline';

export function ProjectPage() {
  const { id = '' } = useParams();
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  const visible = useStore((s) => !project || canSeeProject(s, s.currentPersonId, project));
  if (!project || !visible) {
    return (
      <>
        <PageHeader title={project ? 'Not on this project' : 'Project not found'} />
        <Link to="/projects" className="text-body text-foreground underline hover:no-underline">Back to projects</Link>
      </>
    );
  }
  return <Workspace project={project} />;
}

function Workspace({ project: p }: { project: Project }) {
  const { params, tab, set, go } = useWorkspaceParams();
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const programmes = useStore((s) => s.programmes);
  const requests = useStore((s) => s.requests);
  const tasks = useStore((s) => s.tasks);
  const owner = people.find((x) => x.id === p.ownerId);
  const teamName = shortTeam(teams.find((t) => t.id === p.teamId)?.name ?? p.teamId);
  const programme = p.programmeId ? programmes?.find((x) => x.id === p.programmeId) : undefined;
  const stages = inspectableStages(p);
  const rawStage = params.get('stage') as StageCode | null;
  const stageFilter: StageCode | '' = rawStage && stages.includes(rawStage) ? rawStage : '';
  const gate = gateChecklist(p);
  const started = params.get('started') === '1';
  const reqCount = projectRequests(p, requests, tasks).length;
  const tabs: [WorkspaceTab, string, ReactNode][] = [
    ['overview', 'Overview', null],
    ['activities', p.plan?.length ? 'Activities' : 'Tasks', null],
    ['timeline', 'Timeline', null],
    ['requests', 'Requests', reqCount],
    ['deliverables', 'Deliverables', p.plan ? `${gate.approved}/${gate.total}` : null],
    ['gates', 'Gates', null],
    ['history', 'History', null],
  ];

  return (
    <>
      <Link to="/projects" className="mb-2 inline-flex items-center gap-1 text-meta text-foreground-secondary hover:text-foreground"><ArrowLeft size={14} aria-hidden /> Projects</Link>
      <PageHeader
        title={p.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{teamName}{p.customer ? ` · ${p.customer}` : ''}</span>
            <span className="inline-flex items-center gap-1.5"><Avatar name={owner?.name ?? '?'} className="h-5 w-5" />{owner?.name ?? 'Unassigned'}</span>
            {programme && <Link to={`/programmes/${programme.id}`} className="text-foreground underline hover:no-underline">Programme: {programme.name}</Link>}
          </span>
        }
        actions={<HeaderActions project={p} />}
      />
      {started && p.plan && (
        <div className="card mb-6 px-4 py-3 text-table">
          <span className="font-medium">Workflow started.</span> {p.plan.length} activities scheduled; {stageLabel(p)} committed until{' '}
          <span className="tabular-nums">{p.nextMilestoneDate ? fmtShort(p.nextMilestoneDate) : '–'}</span>.
        </div>
      )}
      <section aria-label="Project status" className="card mb-6 flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-0">
            <div className="mb-1 text-meta text-foreground-secondary">Stage · {stageLabel(p)}</div>
            <ProjectStageRail project={p} className="flex-wrap" />
          </div>
          <div className="min-w-0">
            <div className="mb-1 text-meta text-foreground-secondary">Health</div>
            <span className="flex flex-wrap items-center gap-2 text-table"><RagControl project={p} />{p.stopped && <Badge tone="danger">Stopped</Badge>}</span>
          </div>
          {stages.length > 1 && (
            <div className="min-w-0">
              <div className="mb-1 text-meta text-foreground-secondary">Inspect stage</div>
              <Segmented<string> label="Inspect stage" value={stageFilter} onChange={(v) => set({ stage: v || null })}
                options={[{ value: '', label: 'All' }, ...stages.map((s) => ({ value: s, label: STAGE_LABEL[s] }))]} />
            </div>
          )}
        </div>
        {stageFilter && (
          <p className="flex flex-wrap items-center gap-2 text-table" role="status">
            <Badge tone="info">Viewing {STAGE_LABEL[stageFilter]}</Badge>
            <span className="text-foreground-secondary">Activities, deliverables and the timeline show {STAGE_LABEL[stageFilter]} only. The project stays in {stageLabel(p)}; stages move only through a gate decision.</span>
            <button type="button" className={button('ghost')} onClick={() => set({ stage: null })}>Show all stages</button>
          </p>
        )}
        {p.note && (p.source === 'demo' ? <SimulatedTag className="self-start" label="Demo" title={p.note} /> : <p className="border-t border-border pt-3 text-table text-foreground-secondary">{p.note}</p>)}
      </section>

      <Tabs value={tab} onValueChange={(v) => set({ tab: v })}>
        <TabsList label="Project views" className="mb-4 max-sm:flex-wrap">
          {tabs.map(([v, label, n]) => (
            <TabsTrigger key={v} value={v}>
              {label}{n !== null && <span className="text-meta font-normal tabular-nums text-foreground-tertiary">{n}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview"><Overview project={p} go={go} /></TabsContent>
        <TabsContent value="activities"><Activities project={p} /></TabsContent>
        <TabsContent value="timeline"><ProjectTimeline project={p} stageFilter={stageFilter} /></TabsContent>
        <TabsContent value="requests"><Requests project={p} /></TabsContent>
        <TabsContent value="deliverables"><Deliverables project={p} stageFilter={stageFilter} /></TabsContent>
        <TabsContent value="gates"><GateWorkspace project={p} stageFilter={stageFilter} /></TabsContent>
        <TabsContent value="history"><History project={p} /></TabsContent>
      </Tabs>
    </>
  );
}

/** Effective health with its source; the project's lead asks the head to override it (Q11), or returns it to automatic. */
function RagControl({ project: p }: { project: Project }) {
  const canEdit = useStore((s) => canEditProject(s, s.currentPersonId, p));
  const pending = useStore((s) => s.decisions.find((d) => d.kind === 'APPROVAL' && d.projectId === p.id && d.rag && d.status === 'PENDING'));
  const ask = useStore((s) => s.requestRagOverride);
  const clear = useStore((s) => s.clearRagOverride);
  const health = useProjectHealth(p.id);
  const effective = health?.effective ?? p.rag;
  const [rag, setRag] = useState<Rag>(effective);
  const [note, setNote] = useState('');
  const src = health && (
    <span className="text-table text-foreground-secondary" title={health.reason}>
      ({HEALTH_SOURCE_LABEL[health.source]}{health.source === 'override' && health.calculated !== 'unknown' ? `; calculated ${RAG_LABEL[health.calculated].toLowerCase()}` : ''})
    </span>
  );
  const dot = <span title={health?.reason}><RagDot rag={effective} showLabel /></span>;
  if (!canEdit) return <>{dot}{src}</>;
  if (pending) return <>{dot}{src}<Badge tone="warning">{RAG_LABEL[pending.rag!]} asked</Badge></>;
  if (p.ragOverride) return (
    <>{dot}{src}<button type="button" className={button('ghost')} title={p.ragOverride.note}
      onClick={() => { clear(p.id); toast('Status back to automatic'); }}>Override · back to automatic</button></>
  );
  return (
    <Popover.Root>
      <Popover.Trigger className="rounded-input px-1 transition-colors hover:bg-surface-hover" aria-label="Change status">{dot}</Popover.Trigger>{src}
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-50 w-72 max-w-[calc(100vw-32px)] rounded-card border border-border bg-surface p-3 shadow-popover">
          <form className="flex flex-col gap-2" onSubmit={(e) => {
            e.preventDefault();
            const r = ask(p.id, rag, note.trim());
            if (r) { toast(r === 'applied' ? `Status set to ${RAG_LABEL[rag]}` : `Sent to R&D head: ${RAG_LABEL[rag]}`); setNote(''); }
          }}>
            <Segmented<Rag> label="Status" value={rag} onChange={setRag}
              options={(['green', 'amber', 'red'] as const).map((r) => ({ value: r, label: <span className="flex items-center gap-1.5"><RagDot rag={r} />{RAG_LABEL[r]}</span> }))} />
            <Input fieldSize="sm" autoFocus aria-label="Reason" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (required)" />
            <Popover.Close asChild>
              <button type="submit" disabled={!note.trim() || rag === effective} className={button('primary')}>Override</button>
            </Popover.Close>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
