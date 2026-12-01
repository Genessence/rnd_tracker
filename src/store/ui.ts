// Transient UI state shared across screens (not persisted, not demo data): which work item the shared drawer shows.
// Any screen opens the one WorkItemDrawer (mounted once in the shell) with openWorkItem(storeId).
import { create } from 'zustand';

/** storeId = task id, or `${projectId}:${activityId}` for a plan activity (see src/domain/workitems.ts). */
export const useWorkItemDrawer = create<{ id: string | null }>()(() => ({ id: null }));
export const openWorkItem = (storeId: string) => useWorkItemDrawer.setState({ id: storeId });
export const closeWorkItem = () => useWorkItemDrawer.setState({ id: null });
