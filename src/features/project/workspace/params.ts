// Workspace URL state: ?tab= plus the stage inspector and activity filters, so drawers, reloads and back keep them.
import { useSearchParams } from 'react-router-dom';

export const WORKSPACE_TABS = ['overview', 'activities', 'timeline', 'requests', 'deliverables', 'gates', 'history'] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];
/** Older links (?tab=plan / gate / meetings) still land somewhere sensible. */
const ALIAS: Record<string, WorkspaceTab> = { plan: 'activities', gate: 'gates', meetings: 'overview' };

export const normaliseTab = (v: string | null): WorkspaceTab =>
  (WORKSPACE_TABS as readonly string[]).includes(v ?? '') ? (v as WorkspaceTab) : ALIAS[v ?? ''] ?? 'overview';

export function useWorkspaceParams() {
  const [params, setParams] = useSearchParams();
  const set = (patch: Record<string, string | null | undefined>) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(patch)) if (v) next.set(k, v); else next.delete(k);
    return next;
  }, { replace: true });
  return { params, tab: normaliseTab(params.get('tab')), set, go: (tab: WorkspaceTab, patch: Record<string, string | null> = {}) => set({ ...patch, tab }) };
}
