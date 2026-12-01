// History tab: project-level events derived from existing state only (projectHistory in ./model).
import { useMemo, useState } from 'react';
import { EmptyState, Panel, Segmented } from '../../../design';
import type { Project } from '../../../domain/types';
import { fmtShort } from '../../../lib/dates';
import { useStore } from '../../../store/store';
import { usePersonName } from '../../gate/DeliverablesPanel';
import { HISTORY_KIND_LABEL, projectHistory, type HistoryKind } from './model';

const DOT = { success: 'bg-success-indicator', warning: 'bg-warning-indicator', danger: 'bg-danger-indicator', neutral: 'bg-neutral-indicator' } as const;

export function History({ project: p }: { project: Project }) {
  const actionLog = useStore((s) => s.actionLog);
  const decisions = useStore((s) => s.decisions);
  const dateChanges = useStore((s) => s.dateChanges);
  const tasks = useStore((s) => s.tasks);
  const clearedExceptions = useStore((s) => s.clearedExceptions);
  const reasonCodes = useStore((s) => s.reasonCodes);
  const name = usePersonName();
  const events = useMemo(() => projectHistory(p, { actionLog, decisions, dateChanges, tasks, clearedExceptions, reasonCodes }), [p, actionLog, decisions, dateChanges, tasks, clearedExceptions, reasonCodes]);
  const kinds = [...new Set(events.map((e) => e.kind))];
  const [kind, setKind] = useState<HistoryKind | 'all'>('all');
  const shown = kind === 'all' ? events : events.filter((e) => e.kind === kind);
  return (
    <Panel title="Project history" count={shown.length} bodyClassName="px-4 py-3"
      actions={kinds.length > 1 && <Segmented<HistoryKind | 'all'> label="Event type" value={kind} onChange={setKind} className="hidden md:inline-flex"
        options={[{ value: 'all', label: 'All' }, ...kinds.map((k) => ({ value: k, label: HISTORY_KIND_LABEL[k] }))]} />}>
      {shown.length === 0 ? <EmptyState>No recorded project events.</EmptyState> : (
        <ol className="flex flex-col">
          {shown.map((e) => (
            <li key={e.source} className="flex gap-3 border-b border-border py-2 text-table last:border-0">
              <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[e.tone ?? 'neutral']}`} />
              <span className="min-w-0 flex-1">
                <span className="block">{e.text}</span>
                <span className="block text-meta text-foreground-secondary"><span className="tabular-nums">{e.at ? fmtShort(e.at) : '–'}</span>{e.byId ? ` · ${name(e.byId)}` : ''} · {HISTORY_KIND_LABEL[e.kind]}</span>
                {e.detail && <span className="mt-0.5 block whitespace-pre-wrap text-meta text-foreground-secondary">{e.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
