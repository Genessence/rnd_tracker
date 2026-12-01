// Phase 04 (4J): allocation context for anyone who assigns work. Pure; the same rules as the Workload table and R5.
import { weekStart } from '../lib/dates';
import type { DomainState } from './types';
import { isItemBlocked, isItemOpen, isItemOverdue, itemLoad, workItems, type WorkItem } from './workitems';

export interface PersonLoadSummary {
  /** Load points due by the end of this week (S1 M2 L4, activities 1), itemLoad = metrics.personLoad. */
  points: number;
  capacity: number;
  over: boolean;
  open: number;
  overdue: number;
  blocked: number;
  /** Distinct projects with open work for this person. */
  projects: number;
}

type LS = Pick<DomainState, 'tasks' | 'projects' | 'requests' | 'demoToday' | 'settings'>;

/** Pass `items` (workItems(state)) when summarising several people, to derive them once. */
export function personLoadSummary(s: LS, personId: string, items: WorkItem[] = workItems(s)): PersonLoadSummary {
  const mine = items.filter((w) => isItemOpen(w) && w.ownerIds.includes(personId));
  const points = itemLoad(items, personId, weekStart(s.demoToday));
  const capacity = s.settings.r5WeeklyCapacity;
  return {
    points, capacity, over: points > capacity, open: mine.length,
    overdue: mine.filter((w) => isItemOverdue(w, s.demoToday)).length,
    blocked: mine.filter(isItemBlocked).length,
    projects: new Set(mine.map((w) => w.projectId).filter(Boolean)).size,
  };
}

/** Short label for an assignee picker: "12/10 pts · 7 open". */
export const loadLabel = (l: PersonLoadSummary) => `${l.points}/${l.capacity} pts · ${l.open} open`;
