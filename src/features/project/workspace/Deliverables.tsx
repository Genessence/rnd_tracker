// Deliverables tab: every stage's gate deliverables (DeliverablesList from the gate workspace), filtered by the stage
// inspector. Submit / approve / return per permission happen inside DeliverablesList.
import { useMemo } from 'react';
import { EmptyState, Panel } from '../../../design';
import { canEditProject } from '../../../domain/access';
import { gateReadiness, inspectableStages } from '../../../domain/gate';
import { STAGE_LABEL, type Project, type StageCode } from '../../../domain/types';
import { useStore } from '../../../store/store';
import { DeliverablesList } from '../../gate/DeliverablesPanel';

export function Deliverables({ project: p, stageFilter }: { project: Project; stageFilter: StageCode | '' }) {
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const tasks = useStore((s) => s.tasks);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const canEdit = useStore((s) => canEditProject(s, s.currentPersonId, p)) && !p.stopped;
  const current = p.stage === 'ON_HOLD' ? p.heldFromStage : p.stage;
  const stages = inspectableStages(p).filter((s) => !stageFilter || s === stageFilter);
  const list = useMemo(() => stages.map((st) => gateReadiness(p, st, { requests, decisions, tasks, teams, people })).filter((r) => r.deliverables.length || r.stage === current),
    [stages.join(), p, requests, decisions, tasks, teams, people, current]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p.plan?.length) return <section className="card"><EmptyState>No stage-gate plan on this project yet.</EmptyState></section>;
  if (!list.length) return <section className="card"><EmptyState>No deliverables in {stageFilter ? STAGE_LABEL[stageFilter] : 'this project'}.</EmptyState></section>;
  return (
    <div className="flex flex-col gap-6">
      {list.map((r) => (
        <Panel key={r.stage} title={`${r.label} deliverables`} count={r.deliverables.length}
          actions={<span className="text-table tabular-nums text-foreground-secondary"><span className="font-medium text-foreground">{r.mandatory.approved}</span> / {r.mandatory.total} approved</span>}>
          <DeliverablesList project={p} rows={r.deliverables} canComplete={canEdit && r.stage === current} />
        </Panel>
      ))}
    </div>
  );
}
