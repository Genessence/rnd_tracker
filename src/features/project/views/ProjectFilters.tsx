// Shared project filters and the List / Board switcher. State lives above the views (URL params via useProjectFilter),
// so switching views never resets or mutates anything.
import { ChartGantt, Columns3, List, Search } from 'lucide-react';
import { button, Input, RAG_LABEL, Segmented, Select } from '../../../design';
import { BOARD_GROUPS, BOARD_GROUP_LABEL, type ProjectFilter, type ProjectRow, type ProjectView } from './rows';

export interface ProjectFiltersProps {
  value: ProjectFilter;
  onChange: (patch: Partial<ProjectFilter> | null) => void;
  /** Permission-scoped rows (before filtering): team and customer options come from them. */
  rows: ProjectRow[];
  /** Portfolio: also filter by upcoming committed milestone. */
  showUpcoming?: boolean;
}

export function ProjectFilters({ value: f, onChange, rows, showUpcoming }: ProjectFiltersProps) {
  const teams = [...new Map(rows.map((r) => [r.p.teamId, r.teamName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const customers = [...new Set(rows.map((r) => r.p.customer).filter(Boolean) as string[])].sort();
  const active = Object.values(f).some(Boolean);
  return (
    <div className="mb-4 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
      <div className="relative col-span-2 sm:w-56">
        <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-tertiary" />
        <Input fieldSize="sm" type="search" aria-label="Search projects" placeholder="Search projects" className="pl-8" value={f.q} onChange={(e) => onChange({ q: e.target.value })} />
      </div>
      <Select fieldSize="sm" aria-label="Team" className="sm:w-auto sm:max-w-44" value={f.team} onChange={(e) => onChange({ team: e.target.value })}>
        <option value="">All teams</option>
        {teams.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </Select>
      <Select fieldSize="sm" aria-label="Stage" className="sm:w-auto sm:max-w-44" value={f.stage} onChange={(e) => onChange({ stage: e.target.value as ProjectFilter['stage'] })}>
        <option value="">All stages</option>
        {BOARD_GROUPS.map((g) => <option key={g} value={g}>{BOARD_GROUP_LABEL[g]}</option>)}
      </Select>
      <Select fieldSize="sm" aria-label="Customer" className="sm:w-auto sm:max-w-44" value={f.customer} onChange={(e) => onChange({ customer: e.target.value })}>
        <option value="">All customers</option>
        {customers.map((c) => <option key={c} value={c}>{c}</option>)}
      </Select>
      <Select fieldSize="sm" aria-label="Health" className="sm:w-auto sm:max-w-44" value={f.health} onChange={(e) => onChange({ health: e.target.value as ProjectFilter['health'] })}>
        <option value="">Any health</option>
        <option value="red">{RAG_LABEL.red}</option>
        <option value="amber">{RAG_LABEL.amber}</option>
        <option value="green">{RAG_LABEL.green}</option>
        <option value="unknown">Unknown (deck status)</option>
      </Select>
      {showUpcoming && (
        <Select fieldSize="sm" aria-label="Upcoming milestones" className="sm:w-auto sm:max-w-52" value={f.upcoming} onChange={(e) => onChange({ upcoming: e.target.value as ProjectFilter['upcoming'] })}>
          <option value="">Any milestone date</option>
          <option value="14">Milestone in 14 days</option>
          <option value="30">Milestone in 30 days</option>
        </Select>
      )}
      {active && <button type="button" className={button('ghost', 'justify-self-start')} onClick={() => onChange(null)}>Clear filters</button>}
    </div>
  );
}

/** List / Board / Timeline: three renderings of the same filtered rows. */
export function ProjectViewSwitcher({ value, onChange }: { value: ProjectView; onChange: (v: ProjectView) => void }) {
  return (
    <Segmented<ProjectView>
      label="View"
      value={value}
      onChange={onChange}
      options={[
        { value: 'list', label: <span className="flex items-center gap-1.5"><List size={14} aria-hidden />List</span> },
        { value: 'board', label: <span className="flex items-center gap-1.5"><Columns3 size={14} aria-hidden />Board</span> },
        { value: 'timeline', label: <span className="flex items-center gap-1.5"><ChartGantt size={14} aria-hidden />Timeline</span> },
      ]}
    />
  );
}
