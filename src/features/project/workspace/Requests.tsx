// Requests tab: requests linked to the project, its activities and tasks, shared requests that list it in `affects`,
// and (programme models) the other models' requests. Phase and commitment via src/domain/requests.ts.
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, cx, Panel, StatusBadge, table } from '../../../design';
import { hasAcceptedCommitment, isRequestBlocking, requestPhase } from '../../../domain/requests';
import type { Project, Request } from '../../../domain/types';
import { fmtShort } from '../../../lib/dates';
import { shortTeam } from '../../../store/selectors';
import { useStore } from '../../../store/store';
import { projectRequests, relatedModelRequests } from './model';

export function Requests({ project: p }: { project: Project }) {
  const requests = useStore((s) => s.requests);
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const own = useMemo(() => projectRequests(p, requests, tasks), [p, requests, tasks]);
  const related = useMemo(() => relatedModelRequests(p, projects, requests, tasks), [p, projects, requests, tasks]);
  return (
    <div className="flex flex-col gap-6">
      <Panel title="Requests on this project" count={own.length} className="overflow-hidden"><RequestTable project={p} rows={own} empty="No requests on this project." /></Panel>
      {p.programmeId && <Panel title="Other models in the programme" count={related.length} className="overflow-hidden"><RequestTable project={p} rows={related} empty="No requests on the other models." /></Panel>}
    </div>
  );
}

function RequestTable({ project: p, rows, empty }: { project: Project; rows: Request[]; empty: string }) {
  const navigate = useNavigate();
  const teams = useStore((s) => s.teams);
  const projects = useStore((s) => s.projects);
  const team = (id: string) => shortTeam(teams.find((t) => t.id === id)?.name ?? id);
  const sorted = [...rows].sort((a, b) => +isRequestBlocking(b) - +isRequestBlocking(a) || (a.requestedDate ?? '').localeCompare(b.requestedDate ?? '') || a.id.localeCompare(b.id));
  const act = (r: Request) => { const pr = projects.find((x) => x.id === r.projectId); const a = pr?.plan?.find((x) => x.activityId === r.activityId); return a ? `${a.sNo} ${a.name}` : r.blocks; };
  if (!sorted.length) return <p className="px-4 py-8 text-center text-body text-foreground-secondary">{empty}</p>;
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <thead><tr>
          <th className={table.th}>Request</th><th className={table.th}>Requesting → receiving</th><th className={table.th}>Required</th>
          <th className={table.th}>Accepted commitment</th><th className={table.th}>Phase</th><th className={table.th}>Impact</th>
        </tr></thead>
        <tbody>
          {sorted.map((r) => {
            const shared = (r.affects?.length ?? 0) > 1;
            const accepted = hasAcceptedCommitment(r);
            return (
              <tr key={r.id} className={cx(table.tr, 'cursor-pointer [&:last-child>td]:border-0')} onClick={() => navigate(`/requests?id=${r.id}`)}>
                <td className={cx(table.td, 'min-w-[240px]')}>
                  <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/requests?id=${r.id}`); }} className="text-left font-medium hover:underline">{r.title}</button>
                  <div className="text-meta text-foreground-secondary"><span className="font-mono">{r.id}</span>{r.projectId && r.projectId !== p.id && ` · ${projects.find((x) => x.id === r.projectId)?.modelName ?? r.projectId}`}</div>
                </td>
                <td className={cx(table.td, 'whitespace-nowrap')}>{team(r.fromTeamId)} → {team(r.toId)}</td>
                <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{r.requestedDate ? fmtShort(r.requestedDate) : '–'}</td>
                <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>
                  {accepted ? fmtShort(r.committedDate!) : r.committedDate ? <span className="text-foreground-secondary">{fmtShort(r.committedDate)} proposed</span> : <span className="text-foreground-secondary">None</span>}
                </td>
                <td className={table.td}><StatusBadge kind="phase" status={requestPhase(r)} /></td>
                <td className={cx(table.td, 'min-w-[160px]')}>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {isRequestBlocking(r) && <Badge tone="info">Blocking</Badge>}
                    {shared && <Badge>Shared · {r.affects!.length} models</Badge>}
                  </span>
                  <span className="block truncate text-meta text-foreground-secondary" title={act(r)}>{act(r)}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
