// Simulated role permissions (client Q21 / Q22). One pure module used by navigation, routes, screens and store
// actions alike. POC behaviour, not production security: everything runs in the browser.
// Defaults where the client left Q22 blank: team leads see other teams' projects read-only; the delay ledger is for
// team leads, department leads and above.
import { gateCoApproverTeam } from './gate';
import { recordsOnBehalf } from './rules';
import type { Decision, DomainState, Exception, Person, Project, Request } from './types';
import type { WorkItem } from './workitems';

type S = Pick<DomainState, 'people' | 'teams' | 'tasks'>;
const person = (s: Pick<DomainState, 'people'>, id: string) => s.people.find((p) => p.id === id);
const leaderOf = (s: Pick<DomainState, 'teams'>, teamId: string) => s.teams.find((t) => t.id === teamId)?.leaderId ?? '';

/** Management sees everything and changes nothing. */
export const isViewOnly = (p: Person | undefined) => p?.teamId === 'management';
/** Gate co-approver for DV / PP / MP (Q21): sees every project, read-only outside its gates. */
export const isDqaApprover = (p: Person | undefined) => p?.teamId === 'dqa' && p.role === 'DEPT_LEAD';
const isHead = (p: Person | undefined) => p?.role === 'HEAD';
/** Leads an R&D team (model or support): can create projects and work for that team. */
const leadsRndTeam = (s: Pick<DomainState, 'teams'>, p: Person | undefined) =>
  !!p && p.role === 'TEAM_LEADER' && s.teams.some((t) => t.id === p.teamId && (t.kind === 'model' || t.kind === 'support-rnd'));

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
  return me.role === 'HEAD' || p.ownerId === personId || leaderOf(s, p.teamId) === personId;
}

/** Delay ledger: team leads, department leads (they dispute bookings there) and above. */
export const canSeeLedger = (s: Pick<DomainState, 'people'>, personId: string) => {
  const me = person(s, personId);
  return !!me && (me.role === 'HEAD' || me.role === 'TEAM_LEADER' || me.role === 'DEPT_LEAD' || isViewOnly(me));
};

// ---- Routes -------------------------------------------------------------------------------------------------
/** Which routes a persona may open. A refused route redirects to the persona's home. */
export function canAccessRoute(s: Pick<DomainState, 'people'>, personId: string, path: string): boolean {
  const me = person(s, personId);
  if (!me) return true; // unknown persona (stale save): nothing to protect, avoid a redirect loop
  if (path.startsWith('/tower')) return isHead(me) || isViewOnly(me);
  if (path.startsWith('/ledger')) return canSeeLedger(s, personId);
  // Phase 05.1: organisation analytics for the head, Management (read-only) and team leads (own team by default).
  if (path.startsWith('/dashboard')) return isHead(me) || isViewOnly(me) || me.role === 'TEAM_LEADER';
  return true;
}

// ---- Actions ------------------------------------------------------------------------------------------------
export type Permission =
  | 'createProject' | 'createWorkItem' | 'assignWorkItem' | 'updateWorkItem' | 'completeWorkItem' | 'moveForecast'
  | 'requestCommitmentChange' | 'approveCommitmentChange'
  | 'raiseRequest' | 'acknowledgeRequest' | 'commitRequest' | 'acceptRequest' | 'counterRequest' | 'deliverRequest' | 'confirmDelivery' | 'commentRequest' | 'cancelRequest'
  | 'viewLedger' | 'disputeDelay'
  | 'requestGate' | 'coApproveGate' | 'finalGateDecision' | 'resolveException' | 'decide' | 'reviewDeliverable'
  | 'holdProject' | 'resumeProject' | 'stopProject' | 'overrideHealth' | 'buildPlan'
  | 'scheduleMeeting' | 'publishMom' | 'changeSettings';

export interface Target {
  teamId?: string;
  ownerIds?: string[];
  project?: Project;
  item?: WorkItem;
  request?: Request;
  decision?: Decision;
  exception?: Exception;
}
export type Verdict = { ok: true } | { ok: false; reason: string };
const OK: Verdict = { ok: true };
const no = (reason: string): Verdict => ({ ok: false, reason });

type CS = Pick<DomainState, 'people' | 'teams' | 'tasks' | 'projects'>;

/** Can this persona do this to this target? Returns the reason when not. Used by screens (to hide or disable,
 *  with the reason as a tooltip) and by every store action (to refuse without side effects). */
export function check(s: CS, personId: string, action: Permission, t: Target = {}): Verdict {
  const me = person(s, personId);
  if (!me) return no('Unknown user');
  if (action === 'viewLedger') return canSeeLedger(s, personId) ? OK : no('Team leads and above');
  if (isViewOnly(me)) return no('View only: Management cannot make changes');
  const head = isHead(me);
  // A team's lead: its recorded leader, or any TEAM_LEADER in that team (Electronics has several coordinators,
  // e.g. the "Electronics software lead" persona). POC assumption, see docs/ROLE_EXPERIENCES.md.
  const leadOf = (teamId?: string) => !!teamId && (leaderOf(s, teamId) === personId || (me.role === 'TEAM_LEADER' && me.teamId === teamId));
  const project = t.project ?? (t.item?.projectId ? s.projects.find((p) => p.id === t.item!.projectId) : undefined);

  switch (action) {
    case 'createProject':
      return head || (leadsRndTeam(s, me) && (!t.teamId || t.teamId === me.teamId)) ? OK : no('Only the R&D head or the team lead can start a project');
    case 'createWorkItem': {
      const owners = t.ownerIds ?? [personId];
      if (head || owners.every((o) => o === personId)) return OK;
      return leadOf(t.teamId ?? me.teamId) ? OK : no('Only the team lead can assign work to others');
    }
    case 'assignWorkItem': {
      const teamId = t.item?.teamId ?? t.project?.teamId ?? t.teamId;
      return head || leadOf(teamId) || (!!project && project.ownerId === personId) ? OK : no('Only the team lead can assign this work');
    }
    case 'updateWorkItem': case 'completeWorkItem': case 'moveForecast': case 'requestCommitmentChange': {
      const w = t.item;
      if (!w) return OK;
      return head || w.ownerIds.includes(personId) || leadOf(w.teamId) || (!!project && project.ownerId === personId)
        ? OK : no('Only the owner or their team lead can change this');
    }
    case 'approveCommitmentChange': case 'coApproveGate': case 'decide': case 'resolveException': {
      const routedTo = t.exception?.routedToId ?? (t.decision ? (t.decision.approverId ?? (s.people.find((p) => p.role === 'HEAD')?.id ?? '')) : undefined);
      if (routedTo === undefined) return head ? OK : no('Only the R&D head can do this');
      return routedTo === personId ? OK : no('This is routed to someone else');
    }
    case 'reviewDeliverable': {
      // Phase 04 (4H): the stage's gate co-approver (Q8: DQA for DV / PP / MP, the team lead for CE / Proto / Tooling)
      // or the R&D head. Stages with no co-approver (Infra): the head only.
      if (head) return OK;
      const co = gateCoApproverTeam(t.item?.stage ?? project?.stage ?? 'ON_HOLD');
      if (co === 'dqa') return isDqaApprover(me) || project?.dqaApproverId === personId ? OK : no('Only DQA or the R&D head can review DV / PP / MP deliverables');
      if (co === 'TEAM_LEAD') return project && leadOf(project.teamId) ? OK : no('Only the team lead or the R&D head can review this deliverable');
      return no('Only the R&D head can review this deliverable');
    }
    case 'finalGateDecision': case 'stopProject':
      return head ? OK : no('Only the R&D head can make this decision');
    case 'raiseRequest':
      return OK;
    case 'acknowledgeRequest': case 'commitRequest': case 'deliverRequest': {
      const r = t.request;
      if (!r) return OK;
      const receiver = me.teamId === r.toId || leadOf(r.toId);
      return receiver || recordsOnBehalf(s, r, personId) ? OK : no('Only the receiving team (or R&D on behalf of an offline department) can do this');
    }
    case 'acceptRequest': case 'counterRequest': case 'confirmDelivery': case 'cancelRequest': {
      const r = t.request;
      if (!r) return OK;
      return r.raisedById === personId || me.teamId === r.fromTeamId || head ? OK : no('Only the requesting team can do this');
    }
    case 'commentRequest':
      return OK;
    case 'disputeDelay':
      return leadOf(t.teamId) ? OK : no('Only the lead of the booked department can dispute');
    case 'requestGate': case 'buildPlan': case 'holdProject': case 'overrideHealth':
      return project && canEditProject(s, personId, project) ? OK : no('Only the R&D head, project owner or team lead can do this');
    case 'resumeProject':
      return head || (!!project && leadOf(project.teamId)) ? OK : no('Only the R&D head or the team lead can resume this project');
    case 'scheduleMeeting': case 'publishMom':
      return OK;
    case 'changeSettings':
      return head ? OK : no('Only the R&D head can change rule thresholds');
  }
}

export const can = (s: CS, personId: string, action: Permission, t?: Target) => check(s, personId, action, t).ok;
