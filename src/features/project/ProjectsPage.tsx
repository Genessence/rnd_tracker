// #/projects: every project the persona may see, as a list or a stage board. Filters live in the URL and are shared
// by both views (one data source: useProjectRows + filterRows).
import { useState } from 'react';
import { PageHeader } from '../../design';
import { useStore } from '../../store/store';
import { NewProjectButton, useLeadTeam } from './LeadActions';
import { ProjectBoard } from './views/ProjectBoard';
import { ProjectDrafts } from './views/ProjectDrafts';
import { ProjectFilters, ProjectViewSwitcher } from './views/ProjectFilters';
import { ProjectList } from './views/ProjectList';
import { ProjectTimelineView } from './views/ProjectTimeline';
import { filterRows, readView, useProjectFilter, useProjectRows, writeView, type ProjectView } from './views/rows';

const VIEW_KEY = 'ct.projects.view';

export function ProjectsPage() {
  const today = useStore((s) => s.demoToday);
  const leadTeam = useLeadTeam();
  const all = useProjectRows();
  const [filter, setFilter] = useProjectFilter();
  const [view, setView] = useState<ProjectView>(() => readView(VIEW_KEY));
  const rows = filterRows(all, filter, today);
  const pick = (v: ProjectView) => { setView(v); writeView(VIEW_KEY, v); };

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle={<><span className="tabular-nums text-foreground">{rows.length}</span> of <span className="tabular-nums">{all.length}</span> projects</>}
        actions={<><ProjectViewSwitcher value={view} onChange={pick} /><NewProjectButton teamId={leadTeam ?? undefined} /></>}
      />
      <ProjectDrafts />
      <ProjectFilters value={filter} onChange={setFilter} rows={all} />
      {view === 'board' ? <ProjectBoard rows={rows} today={today} /> : view === 'timeline' ? <ProjectTimelineView rows={rows} today={today} /> : <ProjectList rows={rows} today={today} />}
    </>
  );
}
