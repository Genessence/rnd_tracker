// #/portfolio: Management's read-only project exploration (Phase 05.1): the shared project list / board / timeline with
// filters and export. Health KPIs and reporting moved to the Dashboard (#/dashboard). No mutating controls.
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Download, FileSpreadsheet, Presentation } from 'lucide-react';
import { useState } from 'react';
import { button, PageHeader } from '../../design';
import { useStore } from '../../store/store';
import { toast } from '../../store/toast';
import { ProjectBoard } from '../project/views/ProjectBoard';
import { ProjectFilters, ProjectViewSwitcher } from '../project/views/ProjectFilters';
import { ProjectList } from '../project/views/ProjectList';
import { ProjectTimelineView } from '../project/views/ProjectTimeline';
import { filterRows, readView, useProjectFilter, useProjectRows, writeView, type ProjectView } from '../project/views/rows';

const VIEW_KEY = 'ct.portfolio.view';
export function PortfolioPage() {
  const today = useStore((s) => s.demoToday);
  const all = useProjectRows();
  const [filter, setFilter] = useProjectFilter();
  const [view, setView] = useState<ProjectView>(() => readView(VIEW_KEY));
  const rows = filterRows(all, filter, today);
  const pick = (v: ProjectView) => { setView(v); writeView(VIEW_KEY, v); };

  return (
    <>
      <PageHeader
        title="Portfolio"
        subtitle={<><span className="tabular-nums text-foreground">{rows.length}</span> of <span className="tabular-nums">{all.length}</span> projects</>}
        actions={<><ProjectViewSwitcher value={view} onChange={pick} /><ExportMenu /></>}
      />
      <div className="flex flex-col gap-6">
        <section aria-label="Projects" className="min-w-0">
          <ProjectFilters value={filter} onChange={setFilter} rows={all} showUpcoming />
          {view === 'board' ? <ProjectBoard rows={rows} today={today} /> : view === 'timeline' ? <ProjectTimelineView rows={rows} today={today} /> : <ProjectList rows={rows} today={today} />}
        </section>
      </div>
    </>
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
