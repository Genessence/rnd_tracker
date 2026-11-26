// Who may see and change what (client Q21 / Q22). Pure.
// Defaults where the client left Q22 blank: team leads see other teams' projects read-only; the delay ledger is
// for team leads and above.
import type { DomainState, Person, Project } from './types';

type S = Pick<DomainState, 'people' | 'teams' | 'tasks'>;
const person = (s: Pick<DomainState, 'people'>, id: string) => s.people.find((p) => p.id === id);

/** Management sees everything and changes nothing. */
export const isViewOnly = (p: Person | undefined) => p?.teamId === 'management';
/** Gate co-approver for DV / PP / MP (Q21): sees every project, read-only outside its gates. */
export const isDqaApprover = (p: Person | undefined) => p?.teamId === 'dqa' && p.role === 'DEPT_LEAD';

const seesAll = (p: Person | undefined) => !!p && (p.role === 'HEAD' || p.role === 'TEAM_LEADER' || isViewOnly(p) || isDqaApprover(p));

/** Project members: its team, its owner, and anyone with a task or plan activity on it. */
export function canSeeProject(s: S, personId: string, p: Project): boolean {
  const me = person(s, personId);
  if (seesAll(me)) return true;
  if (!me) return false;
  return me.teamId === p.teamId || p.ownerId === personId
    || s.tasks.some((t) => t.projectId === p.id && t.ownerIds.includes(personId))
    || (p.plan ?? []).some((a) => a.ownerId === personId);
}

/** Head, the project's team lead or owner. Other team leads are read-only (Q22 default). */
export function canEditProject(s: S, personId: string, p: Project): boolean {
  const me = person(s, personId);
  if (!me || isViewOnly(me)) return false;
  return me.role === 'HEAD' || p.ownerId === personId || s.teams.find((t) => t.id === p.teamId)?.leaderId === personId;
}

/** Delay ledger: team leads and above (Q22 default). */
export const canSeeLedger = (s: Pick<DomainState, 'people'>, personId: string) => {
  const me = person(s, personId);
  return !!me && (me.role === 'HEAD' || me.role === 'TEAM_LEADER' || isViewOnly(me));
};
