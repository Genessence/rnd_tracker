// Drafts the persona may continue or publish. Drafts are not active work, so they never appear in ProjectList /
// ProjectBoard or their counts; this compact table is their only place.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, cx, Panel, table } from '../../../design';
import { fmtShort } from '../../../lib/dates';
import { useStore } from '../../../store/store';
import { toast } from '../../../store/toast';
import { NewProjectWizard } from '../create/NewProjectWizard';
import { TYPE_LABEL } from '../create/model';
import { projectTypeOf } from '../../../domain/types';
import { shortTeam } from '../../../store/selectors';
import { useDraftProjects } from './rows';

export function ProjectDrafts() {
  const drafts = useDraftProjects();
  const teams = useStore((s) => s.teams);
  const publishProject = useStore((s) => s.publishProject);
  const navigate = useNavigate();
  const [editing, setEditing] = useState<string | null>(null);
  if (!drafts.length) return null;
  const publish = (id: string) => {
    if (!publishProject(id)) return;
    toast('Project published');
    navigate(`/projects/${id}?started=1`);
  };
  return (
    <Panel title="Drafts" count={drafts.length} className="mb-6">
      <div className={table.wrap}>
        <table className={table.table}>
          <thead>
            <tr><th className={table.th}>Draft</th><th className={cx(table.th, 'hidden sm:table-cell')}>Type</th><th className={cx(table.th, 'hidden sm:table-cell')}>Team</th><th className={cx(table.th, 'hidden sm:table-cell')}>Start</th><th className={cx(table.th, 'text-right')}><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {drafts.map((p) => (
              <tr key={p.id} className={table.tr}>
                <td className={table.td}>{p.name}</td>
                <td className={cx(table.td, 'hidden sm:table-cell')}>{TYPE_LABEL[projectTypeOf(p)]}</td>
                <td className={cx(table.td, 'hidden sm:table-cell')}>{shortTeam(teams.find((t) => t.id === p.teamId)?.name ?? p.teamId)}</td>
                <td className={cx(table.td, 'hidden tabular-nums sm:table-cell')}>{p.draft ? fmtShort(p.draft.startDate) : '–'}</td>
                <td className={table.td}>
                  <span className="flex justify-end gap-2">
                    <Button onClick={() => setEditing(p.id)} aria-label={`Continue ${p.name}`}>Continue</Button>
                    <Button onClick={() => publish(p.id)} aria-label={`Publish ${p.name}`}>Publish</Button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <NewProjectWizard draftId={editing} onDone={() => setEditing(null)} />}
    </Panel>
  );
}
