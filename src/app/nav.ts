// Role-specific navigation (docs/ROLE_EXPERIENCES.md). Existing routes and real filtered views only; no placeholders.
// Several items may share a route and differ by query (Team · Team tasks · Workload); activeNavKey() picks the one
// whose query matches the current URL, so exactly one item is active.
// Visibility here is presentation; permissions are enforced by src/domain/access.ts (routes, actions).
import { canSeeLedger, isViewOnly } from '../domain/access';
import type { DomainState } from '../domain/types';

export type NavIcon = 'dashboard' | 'labs' | 'tower' | 'portfolio' | 'projects' | 'approvals' | 'requests' | 'teams' | 'team' | 'tasks' | 'workload' | 'ledger' | 'meetings' | 'myday' | 'incoming';
export interface NavItem { to: string; label: string; icon: NavIcon; /** path prefix that also counts as this item (e.g. any /team/…) */ match?: string }

export function navFor(s: Pick<DomainState, 'people' | 'teams'>, personId: string): NavItem[] {
  const me = s.people.find((p) => p.id === personId);
  const team = s.teams.find((t) => t.id === me?.teamId);
  const ledger: NavItem[] = canSeeLedger(s, personId) ? [{ to: '/ledger', label: 'Delay ledger', icon: 'ledger' }] : [];
  const meetings: NavItem = { to: '/meetings', label: 'Meetings', icon: 'meetings' };
  // Phase 05.1: the central analytics workspace (head, team leads, supporting leads, Management). Leads default to
  // their own team inside the page; engineers, DQA and the lab lead keep their operational homes.
  const dashboard: NavItem = { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' };

  if (isViewOnly(me))
    return [dashboard, { to: '/portfolio', label: 'Portfolio', icon: 'portfolio' }, ...ledger];

  if (me?.role === 'HEAD')
    return [{ to: '/tower', label: 'Control Tower', icon: 'tower' }, dashboard, { to: '/projects', label: 'Projects', icon: 'projects' },
      { to: '/approvals', label: 'Approvals', icon: 'approvals' }, { to: '/requests', label: 'Requests', icon: 'requests' },
      { to: '/team/rac', label: 'Teams', icon: 'teams', match: '/team/' }, ...ledger, meetings, { to: '/labs', label: 'Labs', icon: 'labs' }];

  if (me?.role === 'TEAM_LEADER' && team && (team.kind === 'model' || team.kind === 'support-rnd')) {
    const base = `/team/${team.id}`;
    const ws: NavItem = { to: base, label: 'Team workspace', icon: 'team', match: '/team/' };
    const tasks: NavItem = { to: `${base}?view=tasks`, label: 'Team tasks', icon: 'tasks' };
    const workload: NavItem = { to: `${base}?view=workload`, label: 'Workload', icon: 'workload' };
    const myday: NavItem = { to: '/my-day', label: 'My Day', icon: 'myday' };
    const projects: NavItem = { to: '/projects', label: 'Projects', icon: 'projects' };
    const labs: NavItem = { to: '/labs', label: 'Labs', icon: 'labs' };
    if (team.kind === 'support-rnd') // supporting R&D lead: incoming commitments first
      return team.id === 'lab' // the lab lead coordinates test slots
        ? [{ to: '/labs', label: 'Labs', icon: 'labs' }, ws, { to: '/requests?queue=incoming', label: 'Incoming requests', icon: 'incoming' }, tasks, myday, projects, workload]
        : [ws, dashboard, { to: '/requests?queue=incoming', label: 'Incoming requests', icon: 'incoming' }, tasks, myday, projects, workload, labs];
    return [ws, dashboard, myday, projects, tasks, { to: '/requests', label: 'Requests', icon: 'requests' }, workload, ...ledger, meetings, labs];
  }

  if (me?.role === 'DEPT_LEAD')
    return [{ to: '/approvals', label: 'Approvals', icon: 'approvals' }, { to: '/my-day', label: 'My Day', icon: 'myday' },
      { to: '/requests', label: 'Requests', icon: 'requests' }, { to: '/projects', label: 'Projects', icon: 'projects' }, ...ledger];

  return [{ to: '/my-day', label: 'My Day', icon: 'myday' }, { to: '/projects', label: 'My projects', icon: 'projects' },
    { to: '/requests', label: 'My requests', icon: 'requests' }, meetings];
}

const parse = (to: string) => { const [path, q = ''] = to.split('?'); return { path, query: new URLSearchParams(q) }; };

/** The one nav item that is active for this location: same path (or match prefix) and every query param of the item
 *  present in the URL; the item with the most matching params wins, so "Team tasks" beats "Team workspace". */
export function activeNavKey(items: NavItem[], pathname: string, search: string): string | null {
  const here = new URLSearchParams(search);
  let best: { to: string; score: number } | null = null;
  for (const i of items) {
    const { path, query } = parse(i.to);
    const pathOk = pathname === path || pathname.startsWith(`${path}/`) || (!!i.match && pathname.startsWith(i.match));
    if (!pathOk) continue;
    const keys = [...query.keys()];
    if (!keys.every((k) => here.get(k) === query.get(k))) continue;
    // A query-less item only matches when the URL carries none of its siblings' distinguishing params.
    const score = keys.length * 10 + (pathname === path ? 1 : 0);
    if (!best || score > best.score) best = { to: i.to, score };
  }
  return best?.to ?? null;
}
