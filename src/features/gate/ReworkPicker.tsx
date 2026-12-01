// Recycle (Phase 05): the head picks which of the stage's submitted or approved deliverables go back for rework.
// Unpicked deliverables keep their approval; nothing else is reopened.
import { useMemo } from 'react';
import { DELIVERABLE_STATUS, Badge } from '../../design';
import { gateReadiness } from '../../domain/gate';
import { useStore } from '../../store/store';

export function ReworkPicker({ projectId, value, onChange }: { projectId?: string; value: string[]; onChange: (ids: string[]) => void }) {
  const p = useStore((s) => s.projects.find((x) => x.id === projectId));
  const requests = useStore((s) => s.requests);
  const decisions = useStore((s) => s.decisions);
  const tasks = useStore((s) => s.tasks);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const rows = useMemo(() => (p ? gateReadiness(p, p.stage, { requests, decisions, tasks, teams, people }).deliverables
    .filter((r) => r.d.status === 'APPROVED' || r.d.status === 'SUBMITTED') : []), [p, requests, decisions, tasks, teams, people]);
  if (!rows.length) return null;
  return (
    <fieldset className="flex basis-full flex-col gap-1 text-table">
      <legend className="mb-1 text-meta text-foreground-secondary">Return for rework (optional; others keep their approval)</legend>
      {rows.map(({ a, d }) => (
        <label key={a.activityId} className="flex items-center gap-2">
          <input type="checkbox" className="accent-[var(--primary)]" checked={value.includes(a.activityId)}
            onChange={(e) => onChange(e.target.checked ? [...value, a.activityId] : value.filter((x) => x !== a.activityId))} />
          <span className="min-w-0 flex-1 truncate"><span className="font-mono">{a.sNo}</span> {a.name}</span>
          <Badge tone={DELIVERABLE_STATUS[d.status].tone}>{DELIVERABLE_STATUS[d.status].label}</Badge>
        </label>
      ))}
    </fieldset>
  );
}
