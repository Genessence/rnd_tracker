// The one Zustand store, persisted to localStorage. Domain logic stays in src/domain; actions call it.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { backfillStagePlan, buildInitialState, DEMO_SHARED_REQUEST_ID, template, type SeedState } from '../domain/seed';
import { buildDraftPlan, deriveStagePlan, proposedConfig, proposeSchedule, syncStagePlan } from '../domain/milestones';
import { getTemplate, templateStages } from '../domain/templates';
import { dateChangeApprover, headId, leaderOf, propagatePlan, propagateRequestDate, recordsOnBehalf } from '../domain/rules';
import { applyProgress, instantiatePlan, scheduleTemplate } from '../domain/scheduler';
import { advanceStage, coApproverId, gateChecklist, gateCoApproverTeam, gateReadiness, isGateItem, isTrack, nextStage, RESUMABLE, stageGroup, stageLabel } from '../domain/gate';
import { activeEvidence, cleanEvidence, deliverableOf, seedDeliverables, withdrawEvidence, type EvidenceInput } from '../domain/deliverables';
import { check, isViewOnly, type Permission, type Target } from '../domain/access';
import { findWorkItem } from '../domain/workitems';
import { hasAcceptedCommitment, isRequestBlocking, isRequestOpen, requestPhase } from '../domain/requests';
import { esc } from '../lib/html';
import { labConflicts, nextFreeSlot, seedLabBookings, slotDays, slotProblem, slotText } from '../domain/labs';
import { toast } from './toast';
import { DEMO_SCHEDULED_IDS, demoFollowUps, enrichDemo } from '../domain/demoData';
import { addWorkingDays, daysBetween, fmtShort, nextWorkingDay } from '../lib/dates';
import type {
  ActionLogEntry,
  AskKind,
  DateChange,
  DateEntity,
  Decision,
  Email,
  Evidence,
  Exception,
  ExceptionAction,
  HistoryEvent,
  LabBooking,
  Meeting,
  Mom,
  Notification,
  PlanActivity,
  Priority,
  Project,
  Request,
  Settings,
  Size,
  StageCode,
  Task,
  TaskStatus,
  WaitingOn,
} from '../domain/types';
import { ASK_LABEL, GATE_OUTCOME_LABEL as GATE_VERB, STAGE_LABEL, projectTypeOf, type GateOutcome, type ProjectDraftInput, type StageCode as SC } from '../domain/types';

export interface ClearedException {
  action: ExceptionAction;
  note: string;
  byId: string;
  at: string;
  /** 'monitor': a decision was recorded but the problem may persist; the Tower keeps the exception under
   *  "Following up" while its rule still fires. 'resolved' (or absent, older saves): hidden. */
  mode?: 'resolved' | 'monitor';
  title?: string;
  ruleId?: Exception['ruleId'];
  entityId?: string;
  followUpTaskId?: string; // RECOVERY_PLAN
  ownerId?: string; // PRIORITISE / REASSIGN
  priority?: 'HIGH';
}

export interface AppData extends SeedState {
  currentPersonId: string;
  seq: number; // id counter for everything created at runtime
  clearedExceptions: Record<string, ClearedException>;
  actionLog: ActionLogEntry[];
  meetings: Meeting[];
  moms: Mom[];
  emails: Email[];
  notifications: Notification[];
  /** Phase 04 (4J): lab slot bookings (demo availability, src/domain/labs.ts). */
  labBookings: LabBooking[];
  /** Phase 05: the demonstration scenario loaded from the presenter menu (src/app/scenarios.ts); none after Reset demo. */
  scenario?: string;
}

export interface NewTask {
  title: string;
  teamId?: string;
  projectId?: string | null;
  stage?: StageCode;
  ownerIds?: string[];
  size?: Size;
  forecastDate?: string;
  waitingOn?: WaitingOn | null;
  source?: Task['source'];
  momId?: string;
  /** Parent activity for a child task ("+ Task" on a plan row): `${projectId}:${activityId}`. */
  activityId?: string;
}

export interface NewRequest {
  toId: string;
  toKind: 'TEAM' | 'DEPT';
  title: string;
  blocks?: string;
  fromTeamId?: string;
  projectId?: string | null;
  taskId?: string | null;
  activityId?: string | null;
  requestedDate?: string | null;
  plannedTatDays?: number | null;
  description?: string;
}

export interface Actions {
  resetDemo: () => void;
  setDemoToday: (date: string) => void;
  setPersona: (personId: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  logAction: (action: string, entityId: string, note?: string) => void;
  notify: (toId: string, kind: Notification['kind'], text: string, relatedId?: string, link?: string) => void;
  markNotificationsRead: (personId: string) => void;
  /** Stores a simulated email in the Outbox. Returns its id. Use src/sim/mailer.ts sendEmail from UI code. */
  sendEmail: (email: Omit<Email, 'id' | 'at'> & { at?: string }) => string;

  createTask: (input: NewTask) => string;
  /** Non-date fields only; dates move through moveForecast so the ledger sees every change. */
  updateTask: (id: string, patch: Partial<Pick<Task, 'title' | 'ownerIds' | 'size' | 'status' | 'projectId' | 'stage'>>) => void;
  completeTask: (id: string) => void;
  /** Undo a completion: restores the status it had before (passed, or read from the completion log; else IN_PROGRESS)
   *  and clears the actual date (doneDate / actualEnd). Refuses (false) if the item is not DONE. My Day's Undo should call this. */
  reopenWorkItem: (id: string, previousStatus?: TaskStatus) => boolean;
  /**
   * Moves a task/activity forecast or a request's committed date. Refuses (returns false) without a reason
   * code or when the date is unchanged. Always appends a DateChange and touches lastUpdatedAt.
   * Activity ids are `${projectId}:${activityId}`.
   */
  moveForecast: (entity: DateEntity, id: string, newDate: string, reasonCode: string, note?: string, attributedTo?: string) => boolean;
  /** TEAM/DEPT raises a Request in that queue; HEAD routes to the head (R3); null clears. Returns a request id if raised. */
  setWaitingOn: (taskId: string, waitingOn: WaitingOn | null) => string | undefined;

  // Request steps (lifecycle in src/domain/requests.ts). Every step returns false with a warning toast when refused
  // (permission or validation) and then changes nothing and sends nothing. Notifications/emails follow success only.
  /** Returns the new id, or '' when refused. */
  createRequest: (input: NewRequest) => string;
  acknowledgeRequest: (id: string) => boolean;
  /** Receiver proposes a date (first time or after a counter): no reason needed, nothing logged as a slip; R&D on behalf
   *  of an offline department is accepted at once. Changing an ACCEPTED commitment is a revision: reason required,
   *  a DateChange (with attributedTo) is logged on the request, it stays accepted and propagates to the linked work. */
  commitRequest: (id: string, date: string, reasonCode?: string, note?: string, attributedTo?: string) => boolean;
  /** Requester accepts the proposed date; propagation to the linked work runs now. */
  acceptRequest: (id: string) => boolean;
  /** Receiving team: delivered. Stops blocking, but the linked work waits for the requester's receipt (on behalf of an
   *  offline department, delivery and receipt are one step). */
  deliverRequest: (id: string, note?: string) => boolean;
  /** Requester: received (closes it, unblocks the linked work) or not received (note required; back to the receiving
   *  team with the dependency kept and its lead notified). */
  confirmDelivery: (id: string, received: boolean, note?: string) => boolean;
  /** Requester withdraws an open request (reason required). The link to the work item is cleared and logged. */
  cancelRequest: (id: string, reason: string) => boolean;
  /** Lead of the booked department contests a date change's booking; goes to the head as an ask. */
  disputeChange: (changeId: string, note: string) => string | undefined;
  /** Requester asks for a different date than the proposed one (note required); the receiver proposes again. */
  counterRequest: (id: string, proposedDate: string, note: string) => boolean;
  commentRequest: (id: string, text: string) => boolean;

  /** Anyone asks the head for a decision, input, approval, date extension or people; optionally holds up a task.
   *  DATE_EXTENSION on a plan activity: pass `itemId` = `${projectId}:${activityId}` (a task id there works too). */
  raiseAsk: (input: { kind: AskKind; title: string; ask: string; taskId?: string; itemId?: string; proposedDate?: string; projectId?: string; stage?: StageCode; approverId?: string }) => string;
  /** Leader (or head) asks for the current stage's gate review: co-approver first (TL or DQA by stage), then the head.
   *  `skip` asks to jump over the next stage (head approval, Q9). Refused until the checklist is complete or if one is pending. */
  requestGate: (projectId: string, lessons?: string, opts?: { skip?: boolean }) => string | undefined;
  /** Team lead asks the head to override the automatic status colour (Q11); the head's own request applies at once. */
  requestRagOverride: (projectId: string, rag: Project['rag'], note: string) => string | undefined;
  clearRagOverride: (projectId: string) => void;
  decideDecision: (id: string, status: Exclude<Decision['status'], 'PENDING'>, outcome: string) => void;
  /** Clears an exception with an action (always logged). PUSH_BACK needs a note; REASSIGN takes ownerId. */
  decideException: (ex: Exception, action: ExceptionAction, note: string, opts?: DecideOpts) => boolean;
  /** Bulk version (roll-ups: Accept all dates, Push back all): checks and decides each one, never stops at the first
   *  failure, and returns what succeeded and why each failure was refused. */
  decideExceptions: (list: Exception[], action: ExceptionAction, note: string, opts?: DecideOpts) => BulkResult;
  /** Puts a project on hold (note required); remembers the stage in heldFromStage so resume returns there. */
  holdProject: (projectId: string, note: string) => boolean;
  /** Resumes a held project at `stage`, else heldFromStage. Seed ON_HOLD projects have neither: the caller must pass the
   *  stage (suggestResumeStage() in domain/gate.ts gives a default to offer). Never silently resets to CE. Stopped is terminal. */
  resumeProject: (projectId: string, stage?: StageCode, note?: string) => boolean;

  instantiateProjectPlan: (projectId: string) => void;
  /** Starts the workflow: a new project at CE with the full template plan scheduled from startDate. Returns its id.
   *  (Phase 02 signature, kept; also records stagePlan + baseline v1.) The Phase 04 wizard uses createProjectDraft. */
  createProject: (input: NewProject) => string;
  /** Phase 04 wizard: validates and stores one DRAFT project per model (no plan yet; all under one programme when there
   *  are several models or a programme is given). Drafts are not work: no work items, rules or metrics. Falsy on refusal. */
  createProjectDraft: (input: ProjectDraftInput) => DraftResult | false;
  /** Edits a draft's wizard input (top-level name / customer / team / owner follow). */
  updateProjectDraft: (projectId: string, patch: Partial<ProjectDraftInput>) => boolean;
  /** Publishes a draft: builds the plan from its template (owners from assignments; unassigned stays unassigned),
   *  stagePlan, baseline v1, notifies assigned engineers, and raises STAGE_CONFIG asks for proposed skips / merges.
   *  Refused (false) when the target release is earlier than the schedule allows. */
  publishProject: (projectId: string) => boolean;
  /** Proposes skipping or merging a future stage; the R&D head decides (STAGE_CONFIG ask). The head's own proposal
   *  applies at once ('applied'). Returns the ask id, 'applied', or '' when refused. */
  proposeStageChange: (projectId: string, stage: SC, change: 'SKIP' | 'MERGE', mergeInto?: SC, note?: string) => string;
  /** Asks the R&D head for a new baseline version (REBASELINE ask); approval appends version n+1 and moves the stages'
   *  committed ends; earlier versions are kept. Default stages: every non-skipped stage, current baseline start to
   *  its forecast end. The head's own request applies at once ('applied'). Returns the ask id, 'applied' or ''. */
  requestRebaseline: (projectId: string, reason: string, stages?: { stage: SC; start: string; end: string }[]) => string;
  /** Raises a request linked to an existing task or plan activity, or (neither given) creates a follow-up task for
   *  `ownerId` (default: me) that waits on it. Returns the request id, or '' when refused. */
  raiseRequest: (input: RaiseRequestInput) => string;
  /** Lead (re)assigns a plan activity to an engineer; the engineer is notified and emailed. */
  assignActivity: (projectId: string, activityId: string, ownerId: string) => void;
  /** Manual importance on a task or plan activity (team lead, head or project owner). Logged prev → new. */
  setPriority: (storeId: string, priority: Priority, note?: string) => boolean;
  /** Receiving team lead turns an incoming request into an internal task for `ownerId` in the receiving team
   *  (Task.supportsRequestId, projectId null: not scope of the requesting project). Returns the task id, or ''. */
  allocateSupportWork: (requestId: string, ownerId: string, title?: string, dueDate?: string) => string;
  // ---- Phase 04 (4H): gate deliverables (storeId = `${projectId}:${activityId}` of a gate item) ----
  /** Adds simulated evidence (metadata only) while the deliverable is pending or returned. Owner / lead / head. */
  addEvidence: (storeId: string, ev: EvidenceInput) => boolean;
  /** Phase 05: removes evidence not yet submitted; submitted evidence (pending or returned) is marked superseded and kept
   *  in the revision history. Never while under review or after approval. */
  removeEvidence: (storeId: string, index: number) => boolean;
  /** Phase 05: supersedes (submitted) or removes (unsubmitted) one evidence item and adds its replacement, all or nothing. */
  replaceEvidence: (storeId: string, index: number, ev: EvidenceInput) => boolean;
  /** Submits (or resubmits, revision + 1) for review; needs at least one evidence item. Owner / lead / head. */
  submitDeliverable: (storeId: string, note?: string) => boolean;
  /** Stage co-approver (DQA / team lead) or head: APPROVE, or RETURN with an observation (creates a corrective task). */
  reviewDeliverable: (storeId: string, verdict: 'APPROVE' | 'RETURN', observation?: string) => boolean;
  // ---- Phase 04 (4J): lab capacity (src/domain/labs.ts). Coordinator = lead of team 'lab' (or the head). ----
  /** Project team asks for a lab slot. Returns the booking id, or '' when refused. */
  requestLabSlot: (input: NewLabRequest) => string;
  /** Coordinator books the requested slot, or an alternative (start / end). Refused on overlap with the next free slot
   *  in the reason. A later slot end than the linked work's date moves it via the date engine (LAB_SLOT, booked to Lab). */
  bookLabSlot: (id: string, start?: string, end?: string, note?: string) => boolean;
  /** Coordinator moves a booked slot (note required); same overlap and date-revision rules as booking. */
  moveLabBooking: (id: string, start: string, end: string, note: string) => boolean;
  completeLabBooking: (id: string) => boolean;
  /** Coordinator or the requester; reason required. */
  cancelLabBooking: (id: string, reason: string) => boolean;
}
export interface NewLabRequest { labId: string; test: string; start: string; end: string; projectId?: string; workItemId?: string; requestId?: string; ownerId?: string }

/** conditions: Conditional go (Phase 04): each becomes an accountable follow-up task (owner, due date) linked to the gate. */
export interface DecideOpts { ownerId?: string; conditional?: boolean; stage?: StageCode; conditions?: { text: string; ownerId?: string; due?: string }[];
  /** Recycle (Phase 05): activity ids of this stage's deliverables to return for rework; others keep their approval. */
  rework?: string[] }
export interface BulkResult { ok: string[]; failed: { id: string; title: string; reason: string }[] }

export interface NewProject { name: string; teamId: string; customer?: string; startDate: string; engineerIds: string[] }
export interface DraftResult { ok: boolean; projectIds: string[]; programmeId?: string; errors: string[]; warnings: string[] }
export interface RaiseRequestInput {
  toId: string; toKind: 'TEAM' | 'DEPT'; title: string; teamId: string; neededBy: string;
  /** Engineer who follows up via a new task; ignored when taskId / activityId link existing work. */
  ownerId?: string;
  projectId?: string | null; stage?: StageCode; activityId?: string | null; taskId?: string | null; description?: string;
}

export type Store = AppData & Actions;

export function initialData(): AppData {
  const s = buildInitialState();
  // Phase 05: the deterministic demo layer (src/domain/demoData.ts) on top of the seed; then imported DONE gate items
  // without a record are recorded as approved before tracking.
  const d = enrichDemo({ ...s, labBookings: seedLabBookings(s) });
  const base: AppData = {
    ...d,
    projects: d.projects.map(seedDeliverables),
    currentPersonId: headId(s),
    seq: 0,
    clearedExceptions: {},
    actionLog: [],
    meetings: [],
    moms: [],
    emails: [],
    notifications: [],
  };
  return { ...base, clearedExceptions: demoFollowUps(base) };
}

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      /** Returns a fresh runtime id and bumps the counter. */
      const nextId = (prefix: string) => {
        const seq = get().seq + 1;
        set({ seq });
        return `${prefix}-u${seq}`;
      };
      const me = () => get().currentPersonId;
      const today = () => get().demoToday;
      const log = (action: string, entityId: string, note?: string) => {
        const id = nextId('act');
        set((s) => ({ actionLog: [...s.actionLog, { id, at: s.demoToday, byId: s.currentPersonId, action, entityId, note }] }));
      };
      /** No-op kept for existing callers. Project health is derived on read (src/domain/health.ts projectHealth) for every
       *  project, so nothing goes stale; `project.rag` stays the stored 13 Oct deck value. */
      const refreshRag = (_entityId: string) => { void _entityId; };
      const patchTask = (id: string, fn: (t: Task) => Task) =>
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? fn(t) : t)) }));
      /** Activity ids are `${projectId}:${activityId}`. */
      const patchActivity = (id: string, fn: (a: PlanActivity) => PlanActivity) => {
        const [pid, aid] = id.split(':');
        set((s) => ({ projects: s.projects.map((p) => (p.id !== pid || !p.plan ? p : { ...p, plan: p.plan.map((a) => (a.activityId === aid ? fn(a) : a)) })) }));
      };
      const patchRequest = (id: string, fn: (r: Request) => Request) =>
        set((s) => ({ requests: s.requests.map((r) => (r.id === id ? fn(r) : r)) }));
      const change = (c: Omit<DateChange, 'id' | 'byId' | 'at'>): DateChange => {
        const dc = { ...c, id: nextId('dc'), byId: me(), at: today() };
        // Days booked to another department: tell its lead (they can dispute on the ledger).
        const s = get();
        const days = daysBetween(c.from, c.to);
        const lead = c.attributedTo ? leaderOf(s, c.attributedTo) : '';
        if (lead && lead !== me() && c.field === 'forecast' && c.entity !== 'request' && days > 0)
          get().notify(lead, 'INFO', `${days}d booked to your team (${c.reasonCode}). Dispute it on the delay ledger if it is wrong.`, dc.id, '/ledger');
        return dc;
      };

      /** An approved date extension becomes the new forecast and commitment (two ledger entries). Task or activity store id. */
      const applyExtension = (storeId: string, date: string, reasonCode: string, note?: string) => {
        const w = findWorkItem(get(), storeId);
        if (!w || date === w.committed) return;
        // Baseline never moves here: approval changes the commitment (and the forecast if it differs).
        const c1 = w.forecast !== date ? [change({ entity: w.source, entityId: storeId, field: 'forecast', from: w.forecast, to: date, reasonCode, note })] : [];
        const c2 = change({ entity: w.source, entityId: storeId, field: 'committed', from: w.committed, to: date, reasonCode, note });
        if (w.source === 'task') {
          patchTask(storeId, (x) => ({ ...x, forecastDate: date, committedDate: date, lastUpdatedAt: get().demoToday }));
          set((st) => ({ dateChanges: [...st.dateChanges, ...c1, c2] }));
          return;
        }
        // Phase 05: an approved activity extension that moves the forecast reaches its successors exactly as a forecast
        // move does (rules.propagatePlan: the dependency engine where the activity is in a graph, else the sequential
        // cascade). Followers carry originId = the extension's forecast change, so the root cause is counted once.
        // Successors' baselines and commitments, done work and parallel branches are not touched.
        const [pid, aid] = storeId.split(':');
        const p = get().projects.find((x) => x.id === pid);
        const i = p?.plan?.findIndex((a) => a.activityId === aid) ?? -1;
        if (!p?.plan || i < 0) return;
        const plan = [...p.plan];
        plan[i] = { ...plan[i], forecastEnd: date, committedEnd: date };
        const followers: DateChange[] = [];
        const next = c1.length
          ? propagatePlan(p, plan, i, plan[i].dependencyTeam ?? p.teamId, { byId: me(), at: today(), nextId: () => nextId('dc') }, followers, c1[0].id, get().requests)
          : plan;
        set((st) => ({ projects: st.projects.map((x) => (x.id === pid ? { ...x, plan: next } : x)), dateChanges: [...st.dateChanges, ...c1, c2, ...followers] }));
      };
      /** A gate item's deliverable by activity store id, or why there is none. */
      const gateDeliverable = (storeId: string) => {
        const [pid, aid] = storeId.split(':');
        const p = get().projects.find((x) => x.id === pid);
        const a = p?.plan?.find((x) => x.activityId === aid);
        if (!p || !a) return 'Activity not found';
        if (!isGateItem(a)) return 'Not a gate deliverable';
        if (p.stopped) return 'The project is stopped';
        return { p, a, d: deliverableOf(a)! };
      };
      /** Open corrective tasks of a deliverable (child tasks created by a return). */
      const openCorrective = (storeId: string) => get().tasks.filter((t) => t.followUpOf === storeId && t.activityId === storeId && t.status !== 'DONE');
      /** True when I record a request step for a department that does not log in (client Q17). */
      const onBehalf = (r: Request) => recordsOnBehalf(get(), r, get().currentPersonId);
      const teamName = (id: string) => get().teams.find((t) => t.id === id)?.name ?? id;
      const personName = (id: string) => get().people.find((p) => p.id === id)?.name ?? id;
      const reasonLabel = (code: string) => get().reasonCodes.find((c) => c.code === code)?.label ?? code;
      const reqLink = (id: string) => `/requests?id=${id}`;
      /** A refused request step says why (toast) and changes nothing. */
      const refuse = (reason: string) => { toast(reason, { tone: 'warn' }); return false as const; };
      /** A request goes to an existing team other than the requester's own. Returns the problem, or ''. */
      const badTarget = (toId: string, fromTeamId: string) =>
        !get().teams.some((t) => t.id === toId) ? 'Pick who the request goes to' : toId === fromTeamId ? 'A request goes to another team' : '';
      /** A request history entry by me on the demo date; on-behalf entries record which department R&D entered it for. */
      const event = (r: Request, e: Omit<HistoryEvent, 'at' | 'byId'>): HistoryEvent =>
        ({ at: today(), byId: me(), ...(onBehalf(r) ? { onBehalfOf: r.toId } : {}), ...e });
      /** Notifies and emails the other side of a request. Called only after a successful step; `html` is already escaped. */
      const tell = (r: Request, side: 'requester' | 'receiver', subject: string, html: string) => {
        const to = side === 'requester' ? r.raisedById : leaderOf(get(), r.toId);
        if (!to || to === me()) return;
        get().notify(to, 'COMMITMENT', subject, r.id, reqLink(r.id));
        get().sendEmail({ kind: 'COMMITMENT', toIds: [to], ccIds: [me()], relatedId: r.id, subject, html });
      };
      /** Receipt confirmed: the linked task and plan activity can proceed. */
      const unblockLinked = (r: Request) => {
        if (r.taskId) patchTask(r.taskId, (t) => ({ ...t, waitingOn: null, status: t.status === 'BLOCKED' ? 'IN_PROGRESS' : t.status, lastUpdatedAt: today() }));
        if (r.projectId && r.activityId) patchActivity(`${r.projectId}:${r.activityId}`, (a) => ({ ...a, status: a.status === 'BLOCKED' ? 'IN_PROGRESS' : a.status }));
        for (const x of r.affects ?? []) if (x.activityId && !(x.projectId === r.projectId && x.activityId === r.activityId))
          patchActivity(`${x.projectId}:${x.activityId}`, (a) => ({ ...a, status: a.status === 'BLOCKED' ? 'IN_PROGRESS' : a.status }));
      };

      // ---- Phase 04 (4J): lab bookings ------------------------------------------------------------------------
      const patchLab = (id: string, fn: (b: LabBooking) => LabBooking) => set((s) => ({ labBookings: s.labBookings.map((b) => (b.id === id ? fn(b) : b)) }));
      /** Books or moves a slot: refused on an invalid range or an overlap on the same (exclusive) lab, with the next
       *  free slot in the reason. A slot ending after the linked work's date moves it through the date engine
       *  (forecast or the request's accepted commitment), reason LAB_SLOT, booked to the Lab team. */
      const placeLab = (b: LabBooking, start: string, end: string, note: string, action: 'BOOKED' | 'MOVED'): boolean => {
        const s = get();
        const bad = slotProblem(start, end, s.demoToday);
        if (bad) return refuse(bad);
        const lab = s.labs.find((l) => l.id === b.labId)?.name ?? b.labId;
        const hit = labConflicts(s.labBookings, b.labId, start, end, b.id)[0];
        if (hit) {
          const next = nextFreeSlot(s.labBookings, b.labId, start, slotDays(start, end), s.demoToday, b.id);
          return refuse(`${lab} is booked ${slotText(hit.slotStart, hit.slotEnd)} (${hit.test}). Next free slot: ${slotText(next.start, next.end)}`);
        }
        const why = note || `Lab slot ${slotText(start, end)} (${lab})`;
        const w = b.workItemId ? findWorkItem(s, b.workItemId) : undefined;
        if (w && w.status !== 'DONE' && end > w.forecast) get().moveForecast(w.source, w.storeId, end, 'LAB_SLOT', why, 'lab');
        const r = b.requestId ? s.requests.find((x) => x.id === b.requestId) : undefined;
        if (r && isRequestBlocking(r) && hasAcceptedCommitment(r) && end > r.committedDate!) get().commitRequest(r.id, end, 'LAB_SLOT', why, 'lab');
        const from = b.slotStart ? `${b.slotStart}..${b.slotEnd}` : `${b.requestedStart}..${b.requestedEnd}`;
        patchLab(b.id, (x) => ({ ...x, state: 'BOOKED', slotStart: start, slotEnd: end,
          history: [...x.history, { at: s.demoToday, byId: s.currentPersonId, action, from, to: `${start}..${end}`, ...(note ? { note } : {}) }] }));
        if (b.ownerId !== s.currentPersonId) get().notify(b.ownerId, 'COMMITMENT', `Lab slot ${action === 'MOVED' ? 'moved' : 'booked'}: ${b.test} · ${lab} ${slotText(start, end)}`, b.id, '/labs');
        log(action === 'MOVED' ? 'LAB_MOVE' : 'LAB_BOOK', b.id, `${from} → ${start}..${end}${note ? ` ${note}` : ''}`);
        return true;
      };

      // ---- Phase 04: stage configuration and baselines -------------------------------------------------------
      const patchProject = (id: string, fn: (p: Project) => Project) => set((s) => ({ projects: s.projects.map((p) => (p.id === id ? fn(p) : p)) }));
      /** Skipped stage: applicability SKIPPED and its open activities leave the plan (done work stays). Later stages
       *  are not pulled forward: that is a rebaseline. */
      const skipStageIn = (p: Project, stage: SC): Project => !p.stagePlan ? p : {
        ...p,
        plan: p.plan?.filter((a) => a.stage !== stage || a.status === 'DONE'),
        stagePlan: p.stagePlan.map((e) => (e.stage === stage ? { ...e, applicability: 'SKIPPED' as const, mergedInto: undefined, actualEnd: undefined, gateStatus: 'SKIPPED' as const } : e)),
      };
      /** Head's verdict on a stage proposal: approved → SKIPPED / MERGED; rejected → INCLUDED. POC configuration. */
      const applyStageConfig = (projectId: string, c: NonNullable<Decision['stageConfig']>, approve: boolean) => patchProject(projectId, (p) => {
        if (!p.stagePlan) return p;
        if (!approve) return { ...p, stagePlan: p.stagePlan.map((e) => (e.stage === c.stage ? { ...e, applicability: 'INCLUDED' as const, mergedInto: undefined } : e)) };
        if (c.change === 'SKIP') return skipStageIn(p, c.stage);
        const src = p.stagePlan.find((e) => e.stage === c.stage)!;
        return { ...p, stagePlan: p.stagePlan.map((e) => (e.stage === c.stage ? { ...e, applicability: 'MERGED' as const, mergedInto: c.mergeInto }
          : e.stage === c.mergeInto && src.committedEnd > e.committedEnd ? { ...e, committedEnd: src.committedEnd } : e)) };
      });
      /** Approved rebaseline: version n+1 (earlier versions untouched); stage baseline and committed ends follow it. */
      const applyRebaseline = (projectId: string, rb: NonNullable<Decision['rebaseline']>) => patchProject(projectId, (p) => {
        const version = (p.baselines?.length ?? 0) + 1;
        const by = new Map(rb.stages.map((x) => [x.stage, x]));
        return {
          ...p,
          baselines: [...(p.baselines ?? []), { version, at: today(), byId: me(), reason: rb.reason, stages: rb.stages }],
          stagePlan: p.stagePlan?.map((e) => { const n = by.get(e.stage); return n ? { ...e, baselineStart: n.start, baselineEnd: n.end, committedEnd: n.end } : e; }),
        };
      });
      /** Keeps every stagePlan and its mirrored nextMilestone / nextMilestoneDate in step (milestones.syncStagePlan). */
      const syncMilestones = () => {
        const s = get();
        let changed = false;
        const projects = s.projects.map((p) => { const q = syncStagePlan(p, s.decisions); if (q !== p) changed = true; return q; });
        if (changed) set({ projects });
      };

      const runPropagation = (requestId: string) => {
        const s = get();
        const req = s.requests.find((r) => r.id === requestId);
        if (!req) return;
        set(propagateRequestDate(s, req, { byId: me(), at: today(), nextId: () => nextId('dc') }));
      };

      /** Owner and team lead of a project hear about hold / resume (not the person who did it). */
      const tellProject = (p: Project, text: string, note?: string) => {
        const to = [...new Set([p.ownerId, leaderOf(get(), p.teamId)])].filter((x) => x && x !== me());
        for (const id of to) get().notify(id, 'INFO', `${text}${note ? ` (${note})` : ''}`, p.id, `/projects/${p.id}`);
        if (to.length) get().sendEmail({ kind: 'ESCALATION', toIds: to, ccIds: [me()], relatedId: p.id, subject: text,
          html: `<p><b>${esc(text)}</b></p>${note ? `<p>${esc(note)}</p>` : ''}` });
      };

      /**
       * One exception decision (Phase 02, 2E). Returns true, or the reason it was refused (nothing changed then).
       * Decision recorded ≠ problem resolved: rule exceptions (R1/R2/R4–R7, R3 on a task) are recorded in 'monitor'
       * mode and stay visible as "Following up" while the rule still fires. Asks (R3 on a decision) resolve when answered.
       */
      const decide = (ex: Exception, action: ExceptionAction, note: string, opts: DecideOpts = {}): true | string => {
        const s = get();
        const meId = s.currentPersonId;
        const head = headId(s);
        const isHead = meId === head;
        const prev = s.clearedExceptions[ex.id];
        if (prev?.action === action) return 'This decision is already recorded';
        if (prev && prev.mode !== 'monitor') return 'Already decided';
        if (['PUSH_BACK', 'RECYCLE', 'STOP', 'REJECT', 'REQUEST_INFO', 'HOLD'].includes(action) && !note.trim()) return 'A note is required';
        if ((action === 'REASSIGN' || action === 'PRIORITISE') && !opts.ownerId) return 'Choose a person';
        if (action === 'STOP' && !isHead) return 'Only the R&D head can stop a project'; // Q6
        const entity = ex.entityId;
        const d0 = s.decisions.find((d) => d.id === entity);
        const w = findWorkItem(s, entity);
        const project = s.projects.find((p) => p.id === (w?.projectId ?? d0?.projectId));
        const who = (id?: string) => s.people.find((p) => p.id === id);
        // Who acts on a follow-up: whoever the rule routed it to (unless that is me or the head), else the team lead, else the owner.
        const lead = leaderOf(s, ex.teamId);
        const responsible = [ex.routedToId, lead, ...(w?.ownerIds ?? []), project?.ownerId].find((x) => x && x !== meId && x !== head) ?? lead;
        const tell = (ids: (string | undefined)[], text: string) => {
          const to = [...new Set(ids)].filter((x): x is string => !!x && x !== meId);
          for (const id of to) get().notify(id, 'ESCALATION', text, entity, w ? (w.projectId ? `/projects/${w.projectId}` : '/my-day') : '/my-day');
          if (to.length) get().sendEmail({ kind: 'ESCALATION', toIds: to, ccIds: [meId], relatedId: entity, subject: text,
            html: `<p><b>${esc(ex.title)}</b></p><p>${esc(text)}</p>${note ? `<p>${esc(note)}</p>` : ''}` });
        };
        const record = (mode: 'resolved' | 'monitor', extra: Partial<ClearedException> = {}) => {
          set((st) => ({ clearedExceptions: { ...st.clearedExceptions, [ex.id]: { action, note, byId: meId, at: st.demoToday, mode, title: ex.title, ruleId: ex.ruleId, entityId: entity, ...extra } } }));
          log(`EXCEPTION_${action}`, ex.id, note);
          return true as const;
        };
        const recoveryTask = (ownerId: string) => {
          const id = get().createTask({ title: `Recovery plan: ${ex.title}`, ownerIds: [ownerId], teamId: who(ownerId)?.teamId ?? ex.teamId,
            projectId: project?.id ?? null, forecastDate: addWorkingDays(s.demoToday, 3), size: 'M' });
          patchTask(id, (t) => ({ ...t, followUpOf: w?.storeId ?? entity }));
          return id;
        };
        const prioritise = () => {
          if (w && (w.priority === 'NORMAL' || w.priority === 'LOW')) get().setPriority(w.storeId, 'HIGH', note || undefined);
          tell([opts.ownerId], `Prioritised by ${who(meId)?.name ?? 'R&D head'}: ${ex.title}`);
          return record('monitor', { ownerId: opts.ownerId, priority: 'HIGH' });
        };

        // ---- Asks (R3 on a decision) ------------------------------------------------------------------------
        if (d0) {
          if (d0.status !== 'PENDING') return 'Already decided';
          if (d0.kind === 'STAGE_CONFIG' || d0.kind === 'REBASELINE') {
            // Stage skip / merge and rebaseline: the R&D head only. Approve applies it; push back / reject keeps the plan.
            if (!isHead) return 'Only the R&D head can approve this';
            if (action !== 'DECIDE' && action !== 'PUSH_BACK' && action !== 'REJECT') return 'Approve or reject this change';
            const ok = action === 'DECIDE';
            if (d0.projectId && d0.stageConfig) applyStageConfig(d0.projectId, d0.stageConfig, ok);
            if (d0.projectId && d0.rebaseline && ok) applyRebaseline(d0.projectId, d0.rebaseline);
            get().decideDecision(d0.id, ok ? 'DECIDED' : 'PUSHED_BACK', note);
            tell([d0.raisedById], `${ok ? 'Approved' : 'Not approved'}: ${d0.title}${note ? ` (${note})` : ''}`);
            log(ok ? `${d0.kind}_APPROVED` : `${d0.kind}_REJECTED`, d0.projectId ?? d0.id, note);
            return record('resolved');
          }
          if (d0.kind === 'GATE' && d0.projectId && action === 'DECIDE') {
            // Phase 04 (4I): neither co-approval nor Go / Conditional go bypasses the mandatory deliverables (POC policy).
            const gp = s.projects.find((x) => x.id === d0.projectId);
            const md = gp && (!d0.stage || d0.stage === gp.stage) ? gateReadiness(gp, gp.stage, s).missingDeliverables : [];
            if (md.length) return `Mandatory deliverables not approved: ${md.join('; ')}`;
            if (opts.conditional && !d0.approverId && !note.trim() && !opts.conditions?.some((c) => c.text.trim())) return 'Record the conditions';
          }
          if (d0.kind === 'GATE' && d0.approverId && action === 'DECIDE') {
            // Co-approver (TL or DQA) approved: the gate now goes to the head.
            set((st) => ({ decisions: st.decisions.map((d) => (d.id === d0.id ? { ...d, approverId: undefined, coApprovedBy: meId } : d)) }));
            get().notify(head, 'ESCALATION', `Gate ready for you: ${d0.title}`, d0.id, '/tower');
            log('GATE_CO_APPROVED', d0.id, note);
            return record('resolved');
          }
          if (d0.kind === 'GATE' && d0.approverId && action === 'PUSH_BACK') {
            // Co-approver (TL or DQA) returns the gate for correction: the review closes as returned and the
            // project stays in its stage and status (no hold). The lead fixes and asks for review again.
            if (!note.trim()) return 'Add what needs correcting';
            set((st) => ({ decisions: st.decisions.map((d) => (d.id === d0.id ? { ...d, status: 'PUSHED_BACK', outcome: `Returned for correction: ${note}` } : d)) }));
            tell([d0.raisedById], `Gate returned for correction by ${who(meId)?.name ?? 'co-approver'}: ${d0.title} (${note})`);
            log('GATE_RETURNED', d0.id, note);
            return record('resolved');
          }
          const gate = d0.kind === 'GATE' && !!d0.projectId;
          if ((action === 'RECYCLE' || action === 'STOP') && !gate) return 'Only for gate reviews';
          if (action === 'ACCEPT_DATE' || action === 'RESUME' || action === 'REBALANCE') return 'Not available for this ask';
          if (action === 'REQUEST_INFO') { tell([d0.raisedById], `Question on "${d0.title}": ${note}`); return record('monitor'); }
          if (action === 'PRIORITISE') return prioritise();
          const t0 = d0.taskId ? s.tasks.find((t) => t.id === d0.taskId) : undefined;
          if (!t0 && d0.itemId && action === 'DECIDE' && d0.kind === 'DATE_EXTENSION' && d0.proposedDate)
            applyExtension(d0.itemId, d0.proposedDate, d0.approverId ? 'TL_APPROVED_EXTENSION' : 'HEAD_APPROVED_EXTENSION', note);
          if (t0) {
            // Answered either way: the task stops waiting on the head. An approved extension becomes the new commitment.
            patchTask(t0.id, (t) => ({ ...t, waitingOn: t.waitingOn?.kind === 'HEAD' ? null : t.waitingOn, lastUpdatedAt: s.demoToday }));
            if (action === 'DECIDE' && d0.kind === 'DATE_EXTENSION' && d0.proposedDate)
              applyExtension(t0.id, d0.proposedDate, d0.approverId ? 'TL_APPROVED_EXTENSION' : 'HEAD_APPROVED_EXTENSION', note);
          }
          if (d0.changeId && (action === 'DECIDE' || action === 'PUSH_BACK' || action === 'REJECT')) {
            // Dispute upheld: the days come off that department (unattributed). Rejected: the booking stands.
            const up = action === 'DECIDE';
            set((st) => ({ dateChanges: st.dateChanges.map((x) => (x.id !== d0.changeId ? x
              : { ...x, attributedTo: up ? undefined : x.attributedTo, dispute: { askId: d0.id, status: up ? 'UPHELD' : 'REJECTED' } })) }));
          }
          let outcomeKind: GateOutcome | undefined;
          if (gate) {
            const p = s.projects.find((x) => x.id === d0.projectId)!;
            if (action === 'DECIDE') {
              outcomeKind = opts.conditional ? 'CONDITIONAL_GO' : 'GO';
              // Stage plan: the closed gate (with any merged stages) gets the Go date as actual; a Q9 skip marks the next stage SKIPPED.
              const closing = stageGroup(p, p.stage);
              const go = (x: Project): Project => {
                if (!x.stagePlan) return x;
                const y = { ...x, stagePlan: x.stagePlan.map((e) => (closing.includes(e.stage) ? { ...e, actualEnd: s.demoToday } : e)) };
                const skipped = d0.skipStage ? nextStage(x.stage, x.stagePlan) : null;
                return skipped ? skipStageIn(y, skipped) : y;
              };
              set((st) => ({ projects: st.projects.map((x) => (x.id === p.id ? advanceStage(go(x)) : x)) }));
              if (d0.skipStage && !p.stagePlan) set((st) => ({ projects: st.projects.map((x) => (x.id === p.id ? advanceStage(x) : x)) }));
              const np = get().projects.find((x) => x.id === p.id)!;
              const advancedTo = np.nextMilestone === 'Project closed' ? 'Project closed' : stageLabel(np);
              set((st) => ({ decisions: st.decisions.map((d) => (d.id === d0.id ? { ...d, advancedTo } : d)) }));
              if (opts.conditional) {
                // Each condition is an accountable follow-up task linked to the gate (followUpOf), tracked after progression.
                const listed = (opts.conditions ?? []).filter((c) => c.text.trim());
                for (const c of listed.length ? listed : note.trim() ? [{ text: note.trim() }] as NonNullable<DecideOpts['conditions']> : []) {
                  const tid = get().createTask({ title: `Gate condition (${p.name}, ${stageLabel(p)}): ${c.text.trim()}`, ownerIds: [c.ownerId || p.ownerId], teamId: p.teamId,
                    projectId: p.id, stage: p.stage, forecastDate: c.due || addWorkingDays(s.demoToday, 5), size: 'M' });
                  patchTask(tid, (t) => ({ ...t, followUpOf: d0.id }));
                }
              }
              log(opts.conditional ? 'GATE_CONDITIONAL_GO' : d0.skipStage ? 'GATE_SKIP' : 'GATE_GO', p.id, note);
            } else if (action === 'PUSH_BACK' || action === 'HOLD' || action === 'REJECT') {
              outcomeKind = 'HOLD';
              set((st) => ({ projects: st.projects.map((x) => (x.id === p.id ? { ...x, onHold: true, heldFromStage: x.stage === 'ON_HOLD' ? x.heldFromStage : x.stage } : x)) }));
              log('GATE_HOLD', p.id, note);
            } else if (action === 'RECYCLE') {
              outcomeKind = 'RECYCLE';
              // Recycle (Q6): repeat work in the same stage; the owner gets the rework as a task.
              // The stage stays active; the rework task is linked to the gate review (followUpOf) and shows in its history.
              // Phase 05: deliverables the head selects go back for rework (RETURNED, history kept, approvals on record);
              // unselected deliverables keep their approval. A returned deliverable needs a new review before the gate closes.
              const picked = (p.plan ?? []).filter((x) => opts.rework?.includes(x.activityId) && isGateItem(x) && stageGroup(p, p.stage).includes(x.stage));
              const reworkNames = picked.map((x) => x.sNo).join(', ');
              const tid = get().createTask({ title: `Recycle ${stageLabel(p)} (${p.name}): ${note}${reworkNames ? ` · rework ${reworkNames}` : ''}`, ownerIds: [p.ownerId], teamId: p.teamId, projectId: p.id, stage: p.stage, forecastDate: addWorkingDays(s.demoToday, 10), size: 'L' });
              patchTask(tid, (t) => ({ ...t, followUpOf: d0.id }));
              for (const x of picked) {
                const dv = deliverableOf(x)!;
                if (dv.status === 'PENDING' || dv.status === 'RETURNED') continue;
                patchActivity(`${p.id}:${x.activityId}`, (y) => ({ ...y, deliverable: { ...dv, status: 'RETURNED', observation: `Recycle: ${note}`, reviewedAt: s.demoToday, reviewedById: meId,
                  history: [...dv.history, { at: s.demoToday, byId: meId, action: 'REWORK', revision: dv.revision, note: `Recycle decision: ${note}` }] } }));
              }
              log('GATE_RECYCLE', p.id, note);
            } else if (action === 'STOP') {
              outcomeKind = 'STOP';
              set((st) => ({ projects: st.projects.map((x) => (x.id === p.id ? { ...x, stopped: true, onHold: true, nextMilestone: 'Stopped', nextMilestoneDate: null } : x)) }));
              log('GATE_STOP', p.id, note);
            }
          } else if (action === 'HOLD' && project) {
            if (!get().holdProject(project.id, note)) return 'Could not put the project on hold';
          }
          if (d0.kind === 'APPROVAL' && d0.rag && d0.projectId && action === 'DECIDE') {
            const rag = d0.rag;
            set((st) => ({ projects: st.projects.map((x) => (x.id === d0.projectId ? { ...x, ragOverride: { rag, note: d0.ask, byId: d0.raisedById, at: st.demoToday } } : x)) }));
          }
          let followUpTaskId: string | undefined;
          if (action === 'RECOVERY_PLAN') followUpTaskId = recoveryTask(leaderOf(s, d0.teamId) && leaderOf(s, d0.teamId) !== meId ? leaderOf(s, d0.teamId) : d0.raisedById);
          if (action === 'REASSIGN') {
            // "Bring someone in": they get a linked task; the ask is answered.
            const p = who(opts.ownerId)!;
            get().createTask({ title: `${d0.title} (support asked by R&D head)`, ownerIds: [p.id], teamId: p.teamId, projectId: t0?.projectId ?? null, forecastDate: addWorkingDays(s.demoToday, 3), size: 'M' });
            get().decideDecision(entity, 'DECIDED', `Brought in ${p.name}${note ? `: ${note}` : ''}`);
            get().notify(d0.raisedById, 'ESCALATION', `R&D head brought in ${p.name}: ${d0.title}`, d0.id, '/my-day');
          } else {
            const ok = action === 'DECIDE';
            get().decideDecision(entity, ok ? 'DECIDED' : 'PUSHED_BACK', action === 'RECOVERY_PLAN' ? `Recovery plan requested${note ? `: ${note}` : ''}` : note);
            if (outcomeKind) set((st) => ({ decisions: st.decisions.map((d) => (d.id === entity ? { ...d, outcomeKind } : d)) }));
            const verb = gate ? GATE_VERB[outcomeKind!]
              : action === 'RECOVERY_PLAN' ? 'Recovery plan requested'
              : d0.kind === 'APPROVAL' || d0.kind === 'DATE_EXTENSION' ? (ok ? 'Approved' : 'Rejected')
              : d0.kind === 'INPUT' ? (ok ? 'Answered' : 'Pushed back') : ok ? 'Decided' : action === 'REJECT' ? 'Rejected' : 'Pushed back';
            // ponytail: seed has no decision→task link; match same-team tasks waiting on the head by title prefix.
            if (ok) for (const t of s.tasks) {
              if (t.teamId === d0.teamId && t.waitingOn?.kind === 'HEAD' && d0.title.startsWith(t.title.split(':')[0])) get().setWaitingOn(t.id, null);
            }
            get().notify(d0.raisedById, 'ESCALATION', `${verb}: ${d0.title}`, d0.id, `/team/${d0.teamId}`);
            get().sendEmail({
              kind: 'ESCALATION', toIds: [d0.raisedById], ccIds: [leaderOf(s, d0.teamId)], relatedId: d0.id,
              subject: `${verb} by ${d0.approverId ? 'team lead' : 'R&D head'}: ${d0.title}`,
              html: `<p><b>${esc(d0.title)}</b></p><p>${esc(verb)}${note ? `: ${esc(note)}` : '.'}</p>`,
            });
          }
          return record('resolved', { followUpTaskId });
        }

        // ---- Rule exceptions on work items, people (R5) and requests (R6) -----------------------------------
        if (action === 'RECYCLE' || action === 'STOP') return 'Only for gate reviews';
        switch (action) {
          case 'ACCEPT_DATE': {
            if (!w) return 'Not a dated work item';
            if (w.committed === w.forecast) return 'Forecast already equals the commitment';
            // Commitment approval routing (client Q13): the head when the date passes the milestone or the project is red.
            if (dateChangeApprover(s, { projectId: w.projectId, teamId: w.teamId }, w.forecast) === head && !isHead)
              return 'Needs the R&D head: the date passes the milestone or the project is red';
            const c = change({ entity: w.source, entityId: w.storeId, field: 'committed', from: w.committed, to: w.forecast, reasonCode: 'ACCEPTED_NEW_DATE', note });
            if (w.source === 'task') patchTask(w.storeId, (t) => ({ ...t, committedDate: t.forecastDate, lastUpdatedAt: s.demoToday }));
            else patchActivity(w.storeId, (a) => ({ ...a, committedEnd: a.forecastEnd }));
            set((st) => ({ dateChanges: [...st.dateChanges, c] }));
            tell(w.ownerIds, `New date accepted: ${w.title} committed ${fmtShort(w.forecast)}`);
            return record('monitor');
          }
          case 'DECIDE':
            if (ex.ruleId === 'R3' && w?.source === 'task') { get().setWaitingOn(w.storeId, null); return record('resolved'); }
            if (ex.ruleId === 'R7' && w) for (const o of w.ownerIds) get().notify(o, 'INFO', `Overdue: close or re-forecast "${w.title}"${note ? ` (${note})` : ''}`, w.storeId, '/my-day');
            return record('monitor');
          case 'PUSH_BACK': case 'REJECT':
            // Never silent: the owner and the responsible lead get the note; the exception stays under follow-up.
            if (ex.ruleId === 'R3' && w?.source === 'task') get().setWaitingOn(w.storeId, null);
            tell([...(w?.ownerIds ?? []), responsible, ex.ruleId === 'R5' ? entity : undefined], `${action === 'REJECT' ? 'Not accepted' : 'Pushed back'}: ${ex.title}. ${note}`);
            return record('monitor');
          case 'RECOVERY_PLAN': {
            const owner = responsible || w?.ownerIds[0];
            if (!owner) return 'Nobody to assign the recovery plan to';
            const followUpTaskId = recoveryTask(owner);
            return record('monitor', { followUpTaskId, ownerId: owner });
          }
          case 'REQUEST_INFO':
            tell([responsible], `Question on "${ex.title}": ${note}`);
            return record('monitor');
          case 'PRIORITISE':
            return prioritise();
          case 'REASSIGN':
            if (!w) return 'Only work items can be reassigned';
            if (w.source === 'task') get().updateTask(w.storeId, { ownerIds: [opts.ownerId!] });
            else if (w.projectId) get().assignActivity(w.projectId, w.storeId.split(':')[1], opts.ownerId!);
            return record('monitor', { ownerId: opts.ownerId });
          case 'REBALANCE': {
            // Phase 04 (4J): a resource review for the person's team lead (their own work when the lead is the one
            // overloaded). Work is reassigned item by item in the Team workspace, never all at once.
            if (ex.ruleId !== 'R5') return 'Only for workload above capacity';
            const p = who(entity);
            if (!p) return 'Unknown person';
            const owner = leaderOf(s, p.teamId) || p.id;
            const id = get().createTask({ title: `Rebalance ${p.name}'s workload`, ownerIds: [owner], teamId: p.teamId, projectId: null,
              forecastDate: addWorkingDays(s.demoToday, 2), size: 'S' });
            patchTask(id, (t) => ({ ...t, followUpOf: p.id }));
            if (owner !== meId) get().notify(owner, 'ESCALATION', `Rebalance ${p.name}'s workload${note ? ` (${note})` : ''}`, id, `/team/${p.teamId}?view=workload&assignee=${p.id}`);
            return record('monitor', { followUpTaskId: id, ownerId: owner });
          }
          case 'HOLD':
            if (!project || !get().holdProject(project.id, note)) return 'No project to put on hold';
            return record('monitor');
          case 'RESUME':
            if (!project || !get().resumeProject(project.id, opts.stage, note)) return 'Could not resume the project';
            return record('monitor');
          default:
            return record('monitor');
        }
      };

      // Simulated permissions (docs/WORKFLOW_ARCHITECTURE.md): every mutating action is checked at its entry point with
      // src/domain/access.ts. A refused action changes nothing, sends nothing, logs nothing and returns false/undefined
      // with one warning toast. Calls an action makes into other actions (depth > 0) are not re-checked: the outer
      // action was already authorised (e.g. the head's Recycle creating a rework task for the project owner).
      const FREE = new Set(['resetDemo', 'setDemoToday', 'setPersona', 'markNotificationsRead', 'notify', 'sendEmail', 'logAction']);
      const item = (id: string) => findWorkItem(get(), id);
      const req = (id: string) => get().requests.find((r) => r.id === id);
      const proj = (id: string) => get().projects.find((p) => p.id === id);
      const dec = (id: string) => get().decisions.find((d) => d.id === id);
      type Check = (...a: never[]) => [Permission, Target?];
      const CHECKS: Record<string, Check> = {
        updateSettings: () => ['changeSettings'],
        createTask: (i: NewTask) => ['createWorkItem', { teamId: i.teamId, ownerIds: i.ownerIds }],
        updateTask: (id: string, patch: { ownerIds?: string[] }) => [patch?.ownerIds ? 'assignWorkItem' : 'updateWorkItem', { item: item(id) }],
        completeTask: (id: string) => ['completeWorkItem', { item: item(id) }],
        reopenWorkItem: (id: string) => ['completeWorkItem', { item: item(id) }],
        moveForecast: (entity: DateEntity, id: string) => entity === 'request' ? ['commitRequest', { request: req(id) }] : ['moveForecast', { item: item(id) }],
        setWaitingOn: (id: string) => ['updateWorkItem', { item: item(id) }],
        createRequest: () => ['raiseRequest'],
        // Linking existing work changes that item; a new follow-up task for someone else is an assignment.
        raiseRequest: (i: RaiseRequestInput) => i.taskId ? ['updateWorkItem', { item: item(i.taskId) }]
          : i.activityId && i.projectId ? ['updateWorkItem', { item: item(`${i.projectId}:${i.activityId}`) }]
          : ['createWorkItem', { teamId: i.teamId, ownerIds: i.ownerId ? [i.ownerId] : undefined }],
        acknowledgeRequest: (id: string) => ['acknowledgeRequest', { request: req(id) }],
        commitRequest: (id: string) => ['commitRequest', { request: req(id) }],
        acceptRequest: (id: string) => ['acceptRequest', { request: req(id) }],
        counterRequest: (id: string) => ['counterRequest', { request: req(id) }],
        deliverRequest: (id: string) => ['deliverRequest', { request: req(id) }],
        confirmDelivery: (id: string) => ['confirmDelivery', { request: req(id) }],
        cancelRequest: (id: string) => ['cancelRequest', { request: req(id) }],
        commentRequest: () => ['commentRequest'],
        disputeChange: (id: string) => ['disputeDelay', { teamId: get().dateChanges.find((c) => c.id === id)?.attributedTo }],
        raiseAsk: () => ['raiseRequest'],
        requestGate: (pid: string) => ['requestGate', { project: proj(pid) }],
        requestRagOverride: (pid: string) => ['overrideHealth', { project: proj(pid) }],
        clearRagOverride: (pid: string) => ['overrideHealth', { project: proj(pid) }],
        decideDecision: (id: string) => ['decide', { decision: dec(id) }],
        decideException: (ex: Exception, action: ExceptionAction) => [action === 'STOP' ? 'stopProject' : 'resolveException', { exception: ex }],
        // decideExceptions checks each item itself (they may be routed to different people) and reports refusals.
        holdProject: (pid: string) => ['holdProject', { project: proj(pid) }],
        resumeProject: (pid: string) => ['resumeProject', { project: proj(pid) }],
        instantiateProjectPlan: (pid: string) => ['buildPlan', { project: proj(pid) }],
        createProject: (i: NewProject) => ['createProject', { teamId: i.teamId }],
        createProjectDraft: (i: ProjectDraftInput) => ['createProject', { teamId: i.teamId }],
        updateProjectDraft: (pid: string) => ['createProject', { teamId: proj(pid)?.teamId ?? '' }],
        publishProject: (pid: string) => ['createProject', { teamId: proj(pid)?.teamId ?? '' }],
        // Proposing is a project edit (head, owner, team lead); deciding is the head's (decide: STAGE_CONFIG / REBASELINE).
        proposeStageChange: (pid: string) => ['buildPlan', { project: proj(pid) }],
        requestRebaseline: (pid: string) => ['buildPlan', { project: proj(pid) }],
        assignActivity: (pid: string) => ['assignWorkItem', { project: proj(pid) }],
        setPriority: (id: string) => ['assignWorkItem', { item: item(id) }],
        // Allocating work inside the receiving team is an assignment there: its lead (or the head).
        allocateSupportWork: (rid: string) => ['assignWorkItem', { teamId: req(rid)?.toId ?? '' }],
        addEvidence: (id: string) => ['updateWorkItem', { item: item(id) }],
        submitDeliverable: (id: string) => ['updateWorkItem', { item: item(id) }],
        removeEvidence: (id: string) => ['updateWorkItem', { item: item(id) }],
        replaceEvidence: (id: string) => ['updateWorkItem', { item: item(id) }],
        reviewDeliverable: (id: string) => ['reviewDeliverable', { item: item(id), project: proj(id.split(':')[0]) }],
        // Phase 04 (4J) labs: requesters change the linked work item (or just raise, like a request); the lab
        // coordinator (lead of team 'lab', or the head) books, moves and completes; the requester may also cancel.
        requestLabSlot: (i: NewLabRequest) => i.workItemId ? ['updateWorkItem', { item: item(i.workItemId) }] : ['raiseRequest'],
        bookLabSlot: () => ['assignWorkItem', { teamId: 'lab' }],
        moveLabBooking: () => ['assignWorkItem', { teamId: 'lab' }],
        completeLabBooking: () => ['assignWorkItem', { teamId: 'lab' }],
        cancelLabBooking: (id: string) => get().labBookings.find((b) => b.id === id)?.ownerId === get().currentPersonId ? ['raiseRequest'] : ['assignWorkItem', { teamId: 'lab' }],
      };
      let depth = 0;
      const guard = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).map(([k, v]) => [k,
        typeof v !== 'function' || FREE.has(k) ? v : (...a: unknown[]) => {
          if (depth === 0) {
            const st = get();
            const c = CHECKS[k] as ((...x: unknown[]) => [Permission, Target?]) | undefined;
            const verdict = c ? check(st, st.currentPersonId, ...c(...a)) : isViewOnly(st.people.find((p) => p.id === st.currentPersonId)) ? { ok: false as const, reason: 'View only: Management cannot make changes' } : { ok: true as const };
            if (!verdict.ok) { toast(verdict.reason, { tone: 'warn' }); return false; }
          }
          depth++;
          try { return (v as (...x: unknown[]) => unknown)(...a); } finally { depth--; if (depth === 0) syncMilestones(); }
        }])) as T;

      return guard({
        ...initialData(),

        resetDemo: () => set({ ...initialData(), scenario: undefined }),
        setDemoToday: (date) => set({ demoToday: date }),
        setPersona: (personId) => set({ currentPersonId: personId }),
        updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
        logAction: log,
        notify: (toId, kind, text, relatedId, link) => {
          const id = nextId('ntf');
          set((s) => ({ notifications: [...s.notifications, { id, at: s.demoToday, toId, kind, text, relatedId, link }] }));
        },
        markNotificationsRead: (personId) =>
          set((s) => ({ notifications: s.notifications.map((n) => (n.toId === personId && !n.read ? { ...n, read: true } : n)) })),
        sendEmail: (email) => {
          const id = nextId('eml');
          set((s) => ({ emails: [...s.emails, { ...email, id, at: email.at ?? s.demoToday }] }));
          return id;
        },

        createTask: (input) => {
          const s = get();
          const ownerIds = input.ownerIds?.length ? input.ownerIds : [s.currentPersonId];
          const teamId = input.teamId ?? s.people.find((p) => p.id === ownerIds[0])?.teamId ?? '';
          const date = input.forecastDate ?? s.demoToday;
          const id = nextId('tsk');
          const task: Task = {
            id, title: input.title, teamId, projectId: input.projectId ?? null, stage: input.stage, ownerIds,
            size: input.size ?? 'S', status: 'OPEN', waitingOn: null, baselineDate: date, committedDate: date,
            forecastDate: date, lastUpdatedAt: s.demoToday, source: input.source ?? 'user', momId: input.momId,
            ...(input.activityId ? { activityId: input.activityId } : {}),
          };
          set((st) => ({ tasks: [...st.tasks, task] }));
          const others = ownerIds.filter((o) => o !== s.currentPersonId);
          for (const o of others) get().notify(o, 'ASSIGNMENT', `New task: ${task.title}`, id, '/my-day');
          if (others.length) get().sendEmail({
            kind: 'ASSIGNMENT', toIds: others, ccIds: [s.currentPersonId], relatedId: id,
            subject: `New task: ${task.title} (due ${fmtShort(date)})`,
            html: `<p>You have a new task.</p><p><b>${task.title}</b><br/>Forecast: ${fmtShort(date)}</p>`,
          });
          log('TASK_CREATE', id);
          if (input.waitingOn) get().setWaitingOn(id, input.waitingOn);
          return id;
        },

        updateTask: (id, patch) => {
          // History reads prev → new for status and owners ("status OPEN→IN_PROGRESS", "ownerIds a→b"); other fields by name.
          const w0 = findWorkItem(get(), id);
          const what = Object.keys(patch).map((k) => k === 'status' && w0 ? `status ${w0.status}→${patch.status}`
            : k === 'ownerIds' && w0 ? `ownerIds ${w0.ownerIds.join(',')}→${patch.ownerIds!.join(',')}` : k).join('; ');
          // The actual (completion) date follows the status: set on DONE, cleared on any other status.
          if (id.includes(':')) { if (patch.status) patchActivity(id, (a) => ({ ...a, status: patch.status!, actualEnd: patch.status === 'DONE' ? a.actualEnd ?? today() : undefined })); }
          else patchTask(id, (t) => ({ ...t, ...patch, lastUpdatedAt: today(),
            ...(patch.status ? { doneDate: patch.status === 'DONE' ? t.doneDate ?? today() : undefined } : {}) }));
          log('TASK_UPDATE', id, what);
        },

        completeTask: (id) => {
          const prev = findWorkItem(get(), id)?.status;
          if (id.includes(':')) patchActivity(id, (a) => ({ ...a, status: 'DONE', actualEnd: today() }));
          else patchTask(id, (t) => ({ ...t, status: 'DONE', doneDate: today(), lastUpdatedAt: today() }));
          log('TASK_COMPLETE', id, prev && prev !== 'DONE' ? `from ${prev}` : undefined); // the note lets reopenWorkItem restore it
          // Support work done = ready for delivery review by the receiving lead; the request itself is not delivered here.
          const sr = get().tasks.find((t) => t.id === id)?.supportsRequestId;
          const r = sr ? get().requests.find((x) => x.id === sr) : undefined;
          const lead = r ? leaderOf(get(), r.toId) : '';
          if (r && lead && lead !== me()) get().notify(lead, 'REQUEST', `Ready for delivery review: ${r.title}`, r.id, reqLink(r.id));
        },

        reopenWorkItem: (id, previousStatus) => {
          const w = findWorkItem(get(), id);
          if (!w || w.status !== 'DONE') return false;
          const logged = [...get().actionLog].reverse().find((l) => l.action === 'TASK_COMPLETE' && l.entityId === id)?.note?.replace(/^from /, '');
          const to = (previousStatus ?? (logged as TaskStatus | undefined) ?? 'IN_PROGRESS') as TaskStatus;
          if (to === 'DONE') return false;
          if (id.includes(':')) patchActivity(id, (a) => ({ ...a, status: to, actualEnd: undefined }));
          else patchTask(id, (t) => ({ ...t, status: to, doneDate: undefined, lastUpdatedAt: today() }));
          log('TASK_REOPEN', id, `back to ${to}`);
          return true;
        },

        moveForecast: (entity, id, newDate, reasonCode, note, attributedTo) => {
          if (!reasonCode?.trim() || !newDate) return false;
          const s = get();
          if (entity === 'request') return get().commitRequest(id, newDate, reasonCode, note, attributedTo);
          // Test failure / design change: a note is required and it goes to the head for approval (re-test, or change after freeze).
          const loop = reasonCode === 'TEST_FAIL' || reasonCode === 'DESIGN_CHANGE';
          if (loop && !note?.trim()) return false;
          const loopAsk = (title: string, projectId: string | undefined, from: string) => {
            if (!loop) return;
            const p = s.projects.find((x) => x.id === projectId);
            const frozen = !!p && ['DV', 'PP', 'MP'].includes(p.stage); // Proto signed off = design freeze
            const what = reasonCode === 'TEST_FAIL' ? 'Test failure: re-test plan' : frozen ? 'Design change after design freeze' : 'Design change';
            get().raiseAsk({ kind: 'APPROVAL', title: `${what}: ${title}`, ask: `${note} (moved ${fmtShort(from)} → ${fmtShort(newDate)})`, projectId });
          };
          if (entity === 'task') {
            const t = s.tasks.find((x) => x.id === id);
            if (!t || t.forecastDate === newDate) return false;
            const c = change({ entity, entityId: id, field: 'forecast', from: t.forecastDate, to: newDate, reasonCode, note, attributedTo });
            patchTask(id, (x) => ({ ...x, forecastDate: newDate, lastUpdatedAt: s.demoToday }));
            set((st) => ({ dateChanges: [...st.dateChanges, c] }));
            log('FORECAST_MOVE', id, `${fmtShort(t.forecastDate)} → ${fmtShort(newDate)} (${reasonCode})`);
            loopAsk(t.title, t.projectId ?? undefined, t.forecastDate);
            return true;
          }
          const [projectId, activityId] = id.split(':');
          const p = s.projects.find((x) => x.id === projectId);
          const i = p?.plan?.findIndex((a) => a.activityId === activityId) ?? -1;
          if (!p?.plan || i < 0 || p.plan[i].forecastEnd === newDate) return false;
          const a = p.plan[i];
          const changes = [change({ entity, entityId: id, field: 'forecast', from: a.forecastEnd, to: newDate, reasonCode, note, attributedTo })];
          const plan = [...p.plan];
          plan[i] = { ...a, forecastEnd: newDate };
          const ctx = { byId: me(), at: s.demoToday, nextId: () => nextId('dc') };
          // Dependency graph → scheduler followers; no graph → sequential cascade (rules.propagatePlan).
          const cascaded = propagatePlan(p, plan, i, attributedTo ?? a.dependencyTeam ?? p.teamId, ctx, changes, changes[0].id, s.requests);
          set((st) => ({
            projects: st.projects.map((x) => (x.id === projectId ? { ...x, plan: cascaded } : x)),
            dateChanges: [...st.dateChanges, ...changes],
          }));
          log('FORECAST_MOVE', id, `${fmtShort(a.forecastEnd)} → ${fmtShort(newDate)} (${reasonCode})`);
          loopAsk(`${a.name} · ${p.name}`, projectId, a.forecastEnd);
          return true;
        },

        setWaitingOn: (taskId, waitingOn) => {
          const s = get();
          const t = s.tasks.find((x) => x.id === taskId);
          if (!t) return undefined;
          let requestId: string | undefined;
          let w = waitingOn;
          if (w && (w.kind === 'TEAM' || w.kind === 'DEPT')) {
            const prev = t.waitingOn;
            const prevId = prev && (prev.kind === 'TEAM' || prev.kind === 'DEPT') && prev.id === w.id ? prev.requestId : undefined;
            // Same department and its request is still open: keep it. Otherwise raise a new one.
            const same = prevId && s.requests.some((r) => r.id === prevId && isRequestOpen(r)) ? prevId : undefined;
            requestId = same ?? get().createRequest({
              toId: w.id, toKind: w.kind, title: t.title, blocks: t.title, fromTeamId: t.teamId,
              projectId: t.projectId, taskId: t.id, requestedDate: t.forecastDate,
            });
            if (!requestId) return undefined;
            w = { ...w, requestId };
          }
          if (w?.kind === 'HEAD') get().notify(headId(s), 'ESCALATION', `Waiting on you: ${t.title}`, taskId, '/tower');
          patchTask(taskId, (x) => ({
            ...x, waitingOn: w, lastUpdatedAt: s.demoToday,
            status: w && w.kind !== 'NOTE' ? 'BLOCKED' : x.status === 'BLOCKED' ? 'OPEN' : x.status,
          }));
          log('WAITING_ON', taskId, w ? (w.kind === 'NOTE' ? w.note : w.kind === 'HEAD' ? 'HEAD' : w.id) : 'cleared');
          return requestId;
        },

        createRequest: (input) => {
          const s = get();
          const fromTeamId = input.fromTeamId ?? s.people.find((p) => p.id === s.currentPersonId)?.teamId ?? '';
          const bad = !input.title?.trim() ? 'Give the request a title' : badTarget(input.toId, fromTeamId);
          if (bad) { refuse(bad); return ''; }
          const id = nextId('req');
          const project = s.projects.find((p) => p.id === input.projectId);
          const tat = input.plannedTatDays ?? (input.activityId
            ? project?.plan?.find((a) => a.activityId === input.activityId)?.plannedDays ?? null
            : null);
          const req: Request = {
            id, fromTeamId, toId: input.toId, toKind: input.toKind, title: input.title.trim(), blocks: input.blocks ?? input.title.trim(),
            projectId: input.projectId ?? null, taskId: input.taskId ?? null, activityId: input.activityId ?? null,
            raisedById: s.currentPersonId, raisedAt: s.demoToday, status: 'OPEN', requestedDate: input.requestedDate ?? null,
            committedDate: null, plannedTatDays: tat, comments: [], ...(input.description?.trim() ? { description: input.description.trim() } : {}),
            history: [{ at: s.demoToday, byId: s.currentPersonId, type: 'RAISED', ...(input.requestedDate ? { to: input.requestedDate } : {}) }],
          };
          set((st) => ({
            requests: [...st.requests, req],
            projects: input.activityId
              ? st.projects.map((p) => p.id !== input.projectId || !p.plan ? p : {
                ...p, plan: p.plan.map((a) => (a.activityId === input.activityId ? { ...a, requestId: id, status: 'BLOCKED' as const } : a)),
              })
              : st.projects,
          }));
          const lead = leaderOf(s, input.toId);
          if (lead) {
            get().notify(lead, 'REQUEST', `New request: ${req.title}`, id, reqLink(id));
            get().sendEmail({
              kind: 'REQUEST', toIds: [lead], ccIds: [s.currentPersonId], relatedId: id,
              subject: `Request ${id}: ${req.title}`,
              html: `<p>A new request has been raised to your team.</p><p><b>${esc(req.title)}</b><br/>Blocks: ${esc(req.blocks)}${req.description ? `<br/>${esc(req.description)}` : ''}<br/>Needed by: ${req.requestedDate ? fmtShort(req.requestedDate) : 'not set'}${tat ? `<br/>Planned TAT: ${tat} days` : ''}</p><p>Please acknowledge and commit a date.</p>`,
            });
          }
          log('REQUEST_RAISE', id);
          return id;
        },

        acknowledgeRequest: (id) => {
          const r = get().requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (r.status !== 'OPEN') return refuse('Already acknowledged');
          patchRequest(id, (x) => ({ ...x, status: 'ACKNOWLEDGED', history: [...x.history, event(r, { type: 'ACKNOWLEDGED' })] }));
          if (!onBehalf(r)) tell(r, 'requester', `Acknowledged: ${r.title}`, `<p><b>${esc(teamName(r.toId))}</b> has acknowledged <b>${esc(r.title)}</b> and will commit a date.</p>`);
          log('REQUEST_ACK', id);
          return true;
        },

        commitRequest: (id, date, reasonCode, note, attributedTo) => {
          const r = get().requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (!isRequestBlocking(r)) return refuse('This request is already delivered or closed');
          if (!date) return refuse('Pick a date');
          const behalf = onBehalf(r);
          // Changing an ACCEPTED commitment is a slip: reason required, logged as a DateChange, propagated, stays accepted.
          if (hasAcceptedCommitment(r)) {
            if (date === r.committedDate) return refuse('That is already the accepted date');
            if (!reasonCode?.trim()) return refuse('A reason is required to change an accepted commitment');
            const from = r.committedDate!;
            const c = change({ entity: 'request', entityId: id, field: 'committed', from, to: date, reasonCode, note, attributedTo });
            set((s) => ({ dateChanges: [...s.dateChanges, c] }));
            patchRequest(id, (x) => ({ ...x, committedDate: date,
              history: [...x.history, event(r, { type: 'COMMITTED', from, to: date, reasonCode, attributedTo, detail: note })] }));
            const why = `${reasonLabel(reasonCode)}${attributedTo ? `, booked to ${teamName(attributedTo)}` : ''}`;
            tell(r, behalf ? 'receiver' : 'requester', `Commitment revised: ${r.title} ${fmtShort(from)} → ${fmtShort(date)}`,
              `<p>The accepted commitment for <b>${esc(r.title)}</b> moved from ${fmtShort(from)} to <b>${fmtShort(date)}</b> (${esc(why)})${note ? `: ${esc(note)}` : ''}.</p>`);
            log('REQUEST_COMMIT', id, `${fmtShort(from)} → ${fmtShort(date)} (${reasonCode})`);
            runPropagation(id);
            refreshRag(id);
            return true;
          }
          // A proposal (first, or a new one after a counter): no reason, no slip. R&D entering the department's date
          // has already agreed it, so it is accepted straight away and propagated.
          patchRequest(id, (x) => ({
            ...x, status: behalf ? 'ACCEPTED' : 'COMMITTED', committedDate: date,
            history: [...x.history, event(r, { type: 'COMMITTED', to: date, ...(r.committedDate && r.committedDate !== date ? { from: r.committedDate } : {}) })],
          }));
          const html = `<p><b>${esc(r.title)}</b>: ${esc(teamName(r.toId))} commits to <b>${fmtShort(date)}</b>.</p>`;
          if (behalf) {
            // On their behalf: the department lead gets the record of what R&D entered for them.
            const deptLead = leaderOf(get(), r.toId);
            if (deptLead) get().sendEmail({ kind: 'COMMITMENT', relatedId: id, toIds: [deptLead], ccIds: [...new Set([me(), r.raisedById])],
              subject: `Committed: ${r.title} by ${fmtShort(date)}`, html: `${html}<p>Entered by ${esc(personName(me()))} for ${esc(teamName(r.toId))}.</p>` });
            runPropagation(id);
          } else {
            tell(r, 'requester', `Committed: ${r.title} by ${fmtShort(date)}`, `${html}<p>Please accept the date or counter-propose.</p>`);
          }
          log('REQUEST_COMMIT', id, date);
          refreshRag(id);
          return true;
        },

        acceptRequest: (id) => {
          const r = get().requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (r.status !== 'COMMITTED' || !r.committedDate) return refuse('There is no proposed date to accept');
          patchRequest(id, (x) => ({ ...x, status: 'ACCEPTED', history: [...x.history, event(r, { type: 'ACCEPTED', to: r.committedDate! })] }));
          tell(r, 'receiver', `Accepted: ${r.title} by ${fmtShort(r.committedDate)}`,
            `<p>${esc(teamName(r.fromTeamId))} accepted your commitment of <b>${fmtShort(r.committedDate)}</b> for <b>${esc(r.title)}</b>.</p>`);
          log('REQUEST_ACCEPT', id);
          runPropagation(id);
          refreshRag(id);
          return true;
        },

        deliverRequest: (id, note) => {
          const s = get();
          const r = s.requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (!isRequestBlocking(r)) return refuse('This request is already delivered or closed');
          const behalf = onBehalf(r);
          // R&D records delivery from a department itself, so receipt is confirmed in the same step.
          patchRequest(id, (x) => ({ ...x, status: 'DONE', deliveredAt: s.demoToday, receivedAt: behalf ? s.demoToday : undefined,
            history: [...x.history, event(r, { type: 'DONE', detail: note?.trim() || undefined }), ...(behalf ? [event(r, { type: 'RECEIVED' })] : [])] }));
          if (behalf) {
            unblockLinked(r);
            log('REQUEST_DELIVERED', id, `entered for ${r.toId}`);
            return true;
          }
          // Delivered, not verified: the linked work stays held until the requester confirms receipt.
          if (r.taskId) patchTask(r.taskId, (t) => (t.waitingOn && t.waitingOn.kind !== 'HEAD' && t.waitingOn.kind !== 'NOTE' && t.waitingOn.requestId === r.id
            ? { ...t, waitingOn: { ...t.waitingOn, note: 'Delivered, awaiting receipt' }, lastUpdatedAt: s.demoToday } : t));
          const late = r.committedDate && s.demoToday > r.committedDate ? ` (${daysBetween(r.committedDate, s.demoToday)}d after the commitment)` : '';
          tell(r, 'requester', `Delivered: ${r.title}. Confirm you received it.`,
            `<p><b>${esc(r.title)}</b> was marked delivered on ${fmtShort(s.demoToday)}${late}.</p>${note ? `<p>${esc(note)}</p>` : ''}<p>Please confirm you received it.</p>`);
          log('REQUEST_DELIVERED', id, note);
          return true;
        },

        confirmDelivery: (id, received, note) => {
          const s = get();
          const r = s.requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (requestPhase(r) !== 'AWAITING_RECEIPT') return refuse('Nothing is awaiting receipt on this request');
          if (received) {
            patchRequest(id, (x) => ({ ...x, receivedAt: s.demoToday, history: [...x.history, event(r, { type: 'RECEIVED' })] }));
            unblockLinked(r);
            log('REQUEST_RECEIVED', id);
            return true;
          }
          if (!note?.trim()) return refuse('Say what is missing');
          const cid = nextId('cmt');
          // Back to the receiving team with the dependency kept, in the state it was delivered from (accepted date still stands).
          patchRequest(id, (x) => ({ ...x, status: x.history.some((h) => h.type === 'ACCEPTED') ? 'ACCEPTED' : x.committedDate ? 'COMMITTED' : 'ACKNOWLEDGED', deliveredAt: undefined,
            comments: [...x.comments, { id: cid, byId: me(), at: today(), text: `Not received: ${note.trim()}` }],
            history: [...x.history, event(r, { type: 'DELIVERY_REJECTED', detail: note.trim() })] }));
          if (r.taskId) patchTask(r.taskId, (t) => ({ ...t, waitingOn: { kind: r.toKind, id: r.toId, requestId: r.id }, status: 'BLOCKED', lastUpdatedAt: s.demoToday }));
          if (r.projectId && r.activityId) patchActivity(`${r.projectId}:${r.activityId}`, (a) => (a.status === 'DONE' ? a : { ...a, status: 'BLOCKED' }));
          tell(r, 'receiver', `Not received: ${r.title}`, `<p>${esc(teamName(r.fromTeamId))} did not receive <b>${esc(r.title)}</b>: ${esc(note.trim())}</p><p>The request is open again.</p>`);
          log('REQUEST_NOT_RECEIVED', id, note);
          return true;
        },

        cancelRequest: (id, reason) => {
          const s = get();
          const r = s.requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (!isRequestOpen(r)) return refuse('This request is already closed');
          if (!reason?.trim()) return refuse('Give a reason for cancelling');
          patchRequest(id, (x) => ({ ...x, status: 'REJECTED', history: [...x.history, event(r, { type: 'CANCELLED', detail: reason.trim() })] }));
          // Withdrawn, not delivered: drop the link to the request; the item's status is left to its owner.
          if (r.taskId) patchTask(r.taskId, (t) => (t.waitingOn && 'requestId' in t.waitingOn && t.waitingOn.requestId === r.id ? { ...t, waitingOn: null, lastUpdatedAt: s.demoToday } : t));
          set((st) => ({ projects: st.projects.map((p) => !p.plan?.some((a) => a.requestId === id) ? p : { ...p, plan: p.plan.map((a) => (a.requestId === id ? { ...a, requestId: undefined } : a)) }) }));
          tell(r, 'receiver', `Cancelled: ${r.title}`, `<p>${esc(teamName(r.fromTeamId))} cancelled <b>${esc(r.title)}</b>: ${esc(reason.trim())}</p>`);
          log('REQUEST_CANCEL', id, reason.trim());
          return true;
        },

        disputeChange: (changeId, note) => {
          const s = get();
          const c = s.dateChanges.find((x) => x.id === changeId);
          if (!c || !c.attributedTo || c.dispute || !note.trim()) return undefined;
          const team = s.teams.find((t) => t.id === c.attributedTo)?.name ?? c.attributedTo;
          const what = c.entity === 'task' ? s.tasks.find((t) => t.id === c.entityId)?.title : c.entityId;
          const askId = get().raiseAsk({ kind: 'DECISION', title: `Dispute: ${daysBetween(c.from, c.to)}d booked to ${team}`, ask: `${what ?? c.entityId} (${c.reasonCode}). ${note}` });
          set((st) => ({
            decisions: st.decisions.map((d) => (d.id === askId ? { ...d, changeId } : d)),
            dateChanges: st.dateChanges.map((x) => (x.id === changeId ? { ...x, dispute: { askId, status: 'OPEN' } } : x)),
          }));
          return askId;
        },

        counterRequest: (id, proposedDate, note) => {
          const r = get().requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (r.status !== 'COMMITTED') return refuse('There is no proposed date to counter');
          if (!proposedDate || !note?.trim()) return refuse('A date and a reason are required');
          const cid = nextId('cmt');
          patchRequest(id, (x) => ({
            ...x, status: 'ACKNOWLEDGED', requestedDate: proposedDate,
            comments: [...x.comments, { id: cid, byId: me(), at: today(), text: note.trim() }],
            history: [...x.history, event(r, { type: 'COUNTERED', ...(r.committedDate ? { from: r.committedDate } : {}), to: proposedDate, detail: note.trim() })],
          }));
          tell(r, 'receiver', `Counter-proposal: ${r.title} needed by ${fmtShort(proposedDate)}`,
            `<p>${esc(teamName(r.fromTeamId))} needs <b>${esc(r.title)}</b> by <b>${fmtShort(proposedDate)}</b>: ${esc(note.trim())}</p><p>Please propose a new date.</p>`);
          log('REQUEST_COUNTER', id, proposedDate);
          return true;
        },

        commentRequest: (id, text) => {
          const r = get().requests.find((x) => x.id === id);
          if (!r) return refuse('Request not found');
          if (!text?.trim()) return refuse('Write a comment first');
          const cid = nextId('cmt');
          patchRequest(id, (x) => ({
            ...x,
            comments: [...x.comments, { id: cid, byId: me(), at: today(), text: text.trim() }],
            history: [...x.history, event(r, { type: 'COMMENTED' })],
          }));
          return true;
        },

        raiseAsk: ({ kind, title, ask, taskId: taskId0, itemId: itemId0, proposedDate, projectId, stage, approverId }) => {
          const s = get();
          const me = s.people.find((p) => p.id === s.currentPersonId)!;
          // A task id is stored as taskId; a plan activity as itemId (`${projectId}:${activityId}`).
          const ref = itemId0 ?? taskId0;
          const w = ref ? findWorkItem(s, ref) : undefined;
          if (ref && !w) { refuse('Work item not found'); return ''; }
          const taskId = w?.source === 'task' ? w.storeId : undefined;
          const itemId = w?.source === 'activity' ? w.storeId : undefined;
          const task = taskId ? s.tasks.find((t) => t.id === taskId) : undefined;
          const id = nextId('ask');
          const head = headId(s);
          const approver = approverId ?? (kind === 'DATE_EXTENSION' ? dateChangeApprover(s, w, proposedDate) : head);
          set((st) => ({ decisions: [...st.decisions, { id, teamId: w?.teamId ?? me.teamId, title, ask, raisedById: me.id, kind, status: 'PENDING', raisedOn: st.demoToday, taskId, ...(itemId ? { itemId } : {}), proposedDate, projectId: projectId ?? (itemId ? w!.projectId ?? undefined : undefined), stage, approverId: approver === head ? undefined : approver }] }));
          if (kind === 'DATE_EXTENSION' && approver === me.id && w && proposedDate) {
            // The approver moving the date themselves is the approval itself (logged).
            const byHead = approver === head;
            applyExtension(w.storeId, proposedDate, byHead ? 'HEAD_APPROVED_EXTENSION' : 'TL_APPROVED_EXTENSION', ask);
            get().decideDecision(id, 'DECIDED', `Approved by the ${byHead ? 'R&D head' : 'team lead'} who raised it`);
            return id;
          }
          if (task && approver === head) patchTask(task.id, (t) => ({ ...t, waitingOn: { kind: 'HEAD' }, lastUpdatedAt: s.demoToday }));
          get().notify(approver, 'ESCALATION', `${ASK_LABEL[kind]} needed: ${title}`, id, approver === head ? '/tower' : '/my-day');
          get().sendEmail({ kind: 'ESCALATION', toIds: [approver], ccIds: [leaderOf(s, me.teamId)].filter((x) => x !== me.id && x !== approver), relatedId: id,
            subject: `${ASK_LABEL[kind]} needed from you: ${title}`,
            html: `<p><b>${me.name}</b> asks for ${ASK_LABEL[kind].toLowerCase()}: <b>${title}</b></p>${ask ? `<p>${ask}</p>` : ''}${proposedDate ? `<p>New date asked: ${proposedDate}</p>` : ''}` });
          log('ASK_RAISED', id, ASK_LABEL[kind]);
          return id;
        },

        requestGate: (projectId, lessons, opts) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p) { refuse('Unknown project'); return undefined; }
          if (p.stopped) { refuse('Stopped projects have no further gates'); return undefined; } // on hold is fine: a re-review after fixes
          if (s.decisions.some((d) => d.kind === 'GATE' && d.projectId === projectId && d.status === 'PENDING')) { refuse('A gate review is already pending'); return undefined; }
          // Phase 04 (4I): refused with the exact reasons (gate.ts gateReadiness); nothing is changed or sent.
          const rd = gateReadiness(p, p.stage, s);
          if (!rd.ready) { refuse(`Not ready for the ${rd.label} gate: ${rd.missing.join('; ')}`); return undefined; }
          const g = gateChecklist(p);
          const label = stageLabel(p);
          const sp = p.stagePlan;
          const skip = !!opts?.skip && !!nextStage(nextStage(p.stage, sp) ?? '', sp);
          const co = gateCoApproverTeam(p.stage);
          const coId = co === 'TEAM_LEAD' ? leaderOf(s, p.teamId) : co === 'dqa' ? p.dqaApproverId ?? leaderOf(s, co) : '';
          const approverId = coId && coId !== me() ? coId : undefined; // the lead raising it has already approved
          const ask = skip ? `Skip ${nextStage(p.stage, sp)}: go from ${label} straight to ${nextStage(nextStage(p.stage, sp)!, sp)}.`
            : g.total ? `All ${g.total} ${label} deliverables done and approved. Go to ${nextStage(p.stage, sp) ?? 'the next step'}?` : `${label} done. Go to the next step?`;
          const askId = get().raiseAsk({ kind: 'GATE', title: `${p.name}: ${label} gate${skip ? ' (skip next stage)' : ''}`, ask, projectId, stage: p.stage, approverId });
          set((st) => ({ decisions: st.decisions.map((d) => (d.id === askId ? { ...d, lessons: lessons?.trim() || undefined, skipStage: skip || undefined } : d)) }));
          return askId;
        },

        requestRagOverride: (projectId, rag, note) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p || !note.trim()) return undefined;
          const meP = s.people.find((x) => x.id === s.currentPersonId);
          if (meP?.role === 'HEAD') {
            // The override sits beside the calculated health (projectHealth); project.rag stays the deck value.
            set((st) => ({ projects: st.projects.map((x) => (x.id === projectId ? { ...x, ragOverride: { rag, note, byId: meP.id, at: st.demoToday } } : x)) }));
            log('RAG_OVERRIDE', projectId, `${rag}: ${note}`);
            return 'applied';
          }
          const askId = get().raiseAsk({ kind: 'APPROVAL', title: `${p.name}: show as ${rag}`, ask: note, projectId });
          set((st) => ({ decisions: st.decisions.map((d) => (d.id === askId ? { ...d, rag } : d)) }));
          return askId;
        },

        clearRagOverride: (projectId) => {
          set((st) => ({ projects: st.projects.map((x) => (x.id === projectId ? { ...x, ragOverride: undefined } : x)) }));
          log('RAG_OVERRIDE_CLEARED', projectId);
        },

        decideDecision: (id, status, outcome) => {
          set((s) => ({ decisions: s.decisions.map((d) => (d.id === id ? { ...d, status, outcome } : d)) }));
          log(`DECISION_${status}`, id, outcome);
        },

        decideException: (ex, action, note, opts) => {
          const r = decide(ex, action, note, opts);
          if (r !== true) { toast(r, { tone: 'warn' }); return false; }
          return true;
        },

        decideExceptions: (list, action, note, opts) => {
          const out: BulkResult = { ok: [], failed: [] };
          for (const ex of list) {
            const st = get();
            const v = check(st, st.currentPersonId, action === 'STOP' ? 'stopProject' : 'resolveException', { exception: ex });
            const r = v.ok ? decide(ex, action, note, opts) : v.reason;
            if (r === true) out.ok.push(ex.id); else out.failed.push({ id: ex.id, title: ex.title, reason: r });
          }
          return out;
        },

        holdProject: (projectId, note) => {
          const p = get().projects.find((x) => x.id === projectId);
          const why = !p ? 'Unknown project' : p.stopped ? 'Stopped projects cannot be held' : p.onHold || p.stage === 'ON_HOLD' ? 'Already on hold' : !note.trim() ? 'Say why it is on hold' : '';
          if (why) { toast(why, { tone: 'warn' }); return false; }
          set((st) => ({ projects: st.projects.map((x) => (x.id === projectId ? { ...x, onHold: true, heldFromStage: x.stage } : x)) }));
          tellProject(p!, `On hold: ${p!.name}`, note);
          log('PROJECT_HOLD', projectId, note);
          return true;
        },

        resumeProject: (projectId, stage, note) => {
          const p = get().projects.find((x) => x.id === projectId);
          const held = !!p && (p.onHold || p.stage === 'ON_HOLD');
          const target = stage ?? p?.heldFromStage ?? (p && p.stage !== 'ON_HOLD' ? p.stage : undefined);
          const why = !p ? 'Unknown project' : p.stopped ? 'A stopped project cannot be resumed' : !held ? 'Not on hold'
            : !target || !RESUMABLE.includes(target) ? 'Choose the stage to resume' : '';
          if (why) { toast(why, { tone: 'warn' }); return false; }
          set((st) => ({ projects: st.projects.map((x) => (x.id === projectId ? { ...x, stage: target!, onHold: false, heldFromStage: undefined } : x)) }));
          tellProject(p!, `Resumed at ${STAGE_LABEL[target!]}: ${p!.name}`, note);
          log('PROJECT_RESUME', projectId, `${STAGE_LABEL[target!]}${note ? `: ${note}` : ''}`);
          return true;
        },

        instantiateProjectPlan: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p || p.plan) return;
          const team = s.people.filter((x) => x.teamId === p.teamId && x.role === 'ENGINEER' && !x.deckNoTasksLogged).map((x) => x.id);
          const fromTasks = s.tasks.find((t) => t.projectId === projectId)?.ownerIds[0];
          const inchargeId = fromTasks ?? team[0] ?? p.ownerId;
          const plan = instantiatePlan(template, p, { leaderId: p.ownerId, inchargeId, memberIds: team, sourcingId: 'p-sourcing-lead' }, s.demoToday);
          set((st) => ({ projects: st.projects.map((x) => (x.id === projectId ? { ...x, plan, templateId: template.templateId } : x)) }));
          log('PLAN_INSTANTIATE', projectId);
        },

        createProject: (input) => {
          const s = get();
          const leaderId = s.teams.find((t) => t.id === input.teamId)?.leaderId ?? s.currentPersonId;
          const start = nextWorkingDay(input.startDate);
          const ceEnd = addWorkingDays(start, template.stages[0].plannedDays - 1);
          const owners = { leaderId, inchargeId: input.engineerIds[0] ?? leaderId, memberIds: input.engineerIds, sourcingId: 'p-sourcing-lead' };
          const plan = applyProgress(scheduleTemplate(template, { stage: 'CE', endDate: ceEnd }, owners), 'CE', s.demoToday);
          const id = nextId('prj');
          const project: Project = {
            id, name: input.name, teamId: input.teamId, customer: input.customer || null, stage: 'CE', onHold: false,
            nextMilestone: 'CE closure', nextMilestoneDate: ceEnd, rag: 'green', ownerId: leaderId, templateId: template.templateId, plan,
            projectType: 'NPD', templateVersion: 1, status: 'ACTIVE', source: 'user',
          };
          project.stagePlan = deriveStagePlan(plan, template.stageOrder);
          project.baselines = [{ version: 1, at: s.demoToday, byId: s.currentPersonId, reason: 'Created', stages: project.stagePlan.map((x) => ({ stage: x.stage, start: x.baselineStart, end: x.baselineEnd })) }];
          set((st) => ({ projects: [project, ...st.projects] }));
          for (const e of input.engineerIds) {
            const mine = plan.filter((a) => a.ownerId === e);
            get().notify(e, 'ASSIGNMENT', `You are on ${input.name}: ${mine.length} activities`, id, `/projects/${id}`);
          }
          if (input.engineerIds.length) get().sendEmail({
            kind: 'ASSIGNMENT', toIds: input.engineerIds, ccIds: [s.currentPersonId], relatedId: id,
            subject: `New project: ${input.name} (CE closure ${fmtShort(ceEnd)})`,
            html: `<p>You have been assigned to <b>${input.name}</b>${input.customer ? ` for ${input.customer}` : ''}.</p><p>The stage-gate plan (CE → Proto → DV → PP → MP, ${plan.length} activities) starts ${fmtShort(start)}. CE closes ${fmtShort(ceEnd)}.</p>`,
          });
          log('PROJECT_CREATE', id, input.name);
          return id;
        },

        createProjectDraft: (input) => {
          const s = get();
          const t = getTemplate(input.templateId);
          const errors = [
            !input.name?.trim() && 'Give the project a name',
            !s.teams.some((x) => x.id === input.teamId) && 'Pick the team',
            !t && 'Pick a template',
            !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate ?? '') && 'Pick a start date',
            input.ownerId && !s.people.some((x) => x.id === input.ownerId) && 'Unknown owner',
            input.programme && 'id' in input.programme && !(s.programmes ?? []).some((x) => x.id === (input.programme as { id: string }).id) && 'Unknown programme',
            input.programme && 'name' in input.programme && !input.programme.name.trim() && 'Give the programme a name',
            input.variantOfProjectId && !s.projects.some((x) => x.id === input.variantOfProjectId) && 'Unknown base project for the variant',
            input.models?.some((m) => !m.name?.trim()) && 'Every model needs a name',
            ...(input.stageConfig ?? []).filter((c) => c.applicability.startsWith('MERGE') && (!c.mergeInto || c.mergeInto === c.stage)).map((c) => `Choose the stage ${STAGE_LABEL[c.stage]} merges into`),
            t && input.stageConfig?.some((c) => c.stage === t.stages[0].code && c.applicability !== 'INCLUDED') && `The first stage (${STAGE_LABEL[t.stages[0].code]}) cannot be skipped or merged`,
          ].filter((x): x is string => !!x);
          if (errors.length) { refuse(errors[0]); return { ok: false, projectIds: [], errors, warnings: [] }; }
          const { warnings } = proposeSchedule(input);
          const ownerId = input.ownerId ?? (leaderOf(s, input.teamId) || s.currentPersonId);
          const models = input.models?.length ? input.models : [undefined];
          let programmeId = input.programme && 'id' in input.programme ? input.programme.id : undefined;
          if (!programmeId && (models.length > 1 || (input.programme && 'name' in input.programme))) {
            programmeId = nextId('prg');
            const name = input.programme && 'name' in input.programme ? input.programme.name.trim() : input.name.trim();
            set((st) => ({ programmes: [...(st.programmes ?? []), { id: programmeId!, name, productFamily: input.productFamily ?? '', ...(input.customer ? { customer: input.customer } : {}), teamId: input.teamId, ownerId, source: 'user' as const }] }));
          }
          const first = t!.stages[0].code;
          const drafts: Project[] = models.map((m) => ({
            id: nextId('prj'), name: m ? `${input.name.trim()} · ${m.name.trim()}` : input.name.trim(), teamId: input.teamId, customer: input.customer || null,
            stage: first, ...(isTrack(first) ? { trackStep: 0 } : {}), onHold: false, nextMilestone: null, nextMilestoneDate: null, rag: 'green' as const, ownerId,
            templateId: t!.id, templateVersion: t!.version, projectType: input.projectType, status: 'DRAFT' as const, source: 'user' as const,
            ...(input.productFamily ? { productFamily: input.productFamily } : {}), ...(programmeId ? { programmeId } : {}),
            ...(m ? { modelName: m.name.trim(), ...(m.capacity ? { capacity: m.capacity } : {}), ...(m.description ? { note: m.description } : {}) } : {}),
            ...(input.variantOfProjectId ? { variantOfProjectId: input.variantOfProjectId } : {}),
            ...(input.supportTeams ? { supportTeams: input.supportTeams } : {}), ...(input.dqaApproverId ? { dqaApproverId: input.dqaApproverId } : {}),
            draft: { ...input, ownerId, models: m ? [m] : undefined, programme: programmeId ? { id: programmeId } : undefined },
          }));
          set((st) => ({ projects: [...drafts, ...st.projects] }));
          for (const d of drafts) log('PROJECT_DRAFT', d.id, d.name);
          return { ok: true, projectIds: drafts.map((d) => d.id), programmeId, errors: [], warnings };
        },

        updateProjectDraft: (projectId, patch) => {
          const p = get().projects.find((x) => x.id === projectId);
          if (!p || p.status !== 'DRAFT' || !p.draft) return refuse('Only a draft can be edited');
          if (patch.templateId && !getTemplate(patch.templateId)) return refuse('Pick a template');
          const draft = { ...p.draft, ...patch };
          const t = getTemplate(draft.templateId)!;
          // Phase 05: a model draft keeps "<mother> · <model>" when either part is renamed, plus its model fields.
          const m = draft.models?.[0];
          const base = patch.name?.trim() || draft.name?.trim() || p.name;
          const name = m?.name?.trim() ? `${base} · ${m.name.trim()}` : base;
          patchProject(projectId, (x) => ({ ...x, draft, name, customer: draft.customer || null, teamId: draft.teamId,
            ...(m?.name?.trim() ? { modelName: m.name.trim(), capacity: m.capacity || undefined } : {}),
            ownerId: draft.ownerId ?? x.ownerId, projectType: draft.projectType, templateId: t.id, templateVersion: t.version, stage: t.stages[0].code,
            supportTeams: draft.supportTeams, dqaApproverId: draft.dqaApproverId }));
          log('PROJECT_DRAFT_EDIT', projectId, Object.keys(patch).join(', '));
          return true;
        },

        publishProject: (projectId) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          if (!p || p.status !== 'DRAFT' || !p.draft) return refuse('Only a draft can be published');
          const t = getTemplate(p.draft.templateId);
          if (!t) return refuse('Pick a template');
          const proposal = proposeSchedule(p.draft);
          if (!proposal.feasible) return refuse(proposal.warnings.at(-1) ?? 'The schedule does not fit the target release');
          const plan = buildDraftPlan(p.draft, p.ownerId);
          const cfg = proposedConfig(p.draft);
          const stagePlan = deriveStagePlan(plan, templateStages(t), cfg);
          const baselines = [{ version: 1, at: s.demoToday, byId: s.currentPersonId, reason: 'Published', stages: stagePlan.map((x) => ({ stage: x.stage, start: x.baselineStart, end: x.baselineEnd })) }];
          // Template version and stage plan are frozen here: later template changes never alter this baseline.
          patchProject(projectId, (x) => {
            const { draft: _d, ...rest } = x;
            void _d;
            return { ...rest, status: 'ACTIVE', plan, stagePlan, baselines, templateVersion: t.version, stage: stagePlan[0].stage, ...(isTrack(stagePlan[0].stage) ? { trackStep: 0 } : {}) };
          });
          syncMilestones();
          for (const e of stagePlan) {
            if (e.applicability === 'SKIP_PROPOSED') get().proposeStageChange(projectId, e.stage, 'SKIP', undefined, `Proposed at creation (${t.name})`);
            if (e.applicability === 'MERGE_PROPOSED') get().proposeStageChange(projectId, e.stage, 'MERGE', e.mergedInto, `Proposed at creation (${t.name})`);
          }
          // Assigned engineers hear about it; their activities reach My Day through work items.
          const live = get().projects.find((x) => x.id === projectId)!.plan ?? [];
          const owners = [...new Set(live.map((a) => a.ownerId).filter((x): x is string => !!x && x !== s.currentPersonId))];
          for (const o of owners) get().notify(o, 'ASSIGNMENT', `You are on ${p.name}: ${live.filter((a) => a.ownerId === o).length} activities`, projectId, `/projects/${projectId}`);
          if (owners.length) get().sendEmail({ kind: 'ASSIGNMENT', toIds: owners, ccIds: [s.currentPersonId], relatedId: projectId,
            subject: `New project: ${p.name}`, html: `<p>You have activities on <b>${esc(p.name)}</b> (${esc(t.name)}), starting ${fmtShort(proposal.start)}.</p>` });
          log('PROJECT_PUBLISH', projectId, `${t.id} v${t.version}; ${plan.filter((a) => !a.ownerId).length} activities unassigned`);
          return true;
        },

        proposeStageChange: (projectId, stage, change, mergeInto, note) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          const sp = p?.stagePlan;
          const order = sp?.map((e) => e.stage) ?? [];
          const e = sp?.find((x) => x.stage === stage);
          const target = mergeInto ? sp?.find((x) => x.stage === mergeInto) : undefined;
          const why = !p || !sp ? 'This project has no stage plan'
            : p.status === 'DRAFT' ? 'Publish the project first'
            : !e ? 'Unknown stage'
            : order.indexOf(stage) <= order.indexOf(p.stage) ? 'Only a future stage can be skipped or merged'
            : e.applicability === 'SKIPPED' || e.applicability === 'MERGED' ? 'Already decided'
            : s.decisions.some((d) => d.kind === 'STAGE_CONFIG' && d.status === 'PENDING' && d.projectId === projectId && d.stageConfig?.stage === stage) ? 'Already waiting for the R&D head'
            : change === 'MERGE' && (!target || Math.abs(order.indexOf(mergeInto!) - order.indexOf(stage)) !== 1 || target.applicability === 'SKIPPED' || target.applicability === 'MERGED') ? 'Merge into an adjacent stage that is still in the plan'
            : '';
          if (why) { refuse(why); return ''; }
          const stageConfig = { stage, change, ...(change === 'MERGE' ? { mergeInto } : {}) };
          if (s.people.find((x) => x.id === s.currentPersonId)?.role === 'HEAD') {
            applyStageConfig(projectId, stageConfig, true);
            log(`STAGE_${change}`, projectId, `${STAGE_LABEL[stage]}${mergeInto ? ` → ${STAGE_LABEL[mergeInto]}` : ''}${note ? `: ${note}` : ''}`);
            return 'applied';
          }
          patchProject(projectId, (x) => ({ ...x, stagePlan: x.stagePlan!.map((y) => (y.stage === stage ? { ...y, applicability: change === 'SKIP' ? 'SKIP_PROPOSED' : 'MERGE_PROPOSED', ...(change === 'MERGE' ? { mergedInto: mergeInto } : { mergedInto: undefined }) } : y)) }));
          const title = change === 'SKIP' ? `${p!.name}: skip ${STAGE_LABEL[stage]}` : `${p!.name}: merge ${STAGE_LABEL[stage]} into ${STAGE_LABEL[mergeInto!]}`;
          const askId = get().raiseAsk({ kind: 'STAGE_CONFIG', title, ask: note?.trim() || title, projectId, stage });
          set((st) => ({ decisions: st.decisions.map((d) => (d.id === askId ? { ...d, stageConfig } : d)) }));
          return askId;
        },

        requestRebaseline: (projectId, reason, stages) => {
          const s = get();
          const p = s.projects.find((x) => x.id === projectId);
          const sp = p?.stagePlan;
          const list = stages ?? sp?.filter((e) => e.applicability !== 'SKIPPED').map((e) => ({ stage: e.stage, start: e.baselineStart, end: e.forecastEnd || e.baselineEnd })) ?? [];
          const why = !p || !sp ? 'This project has no stage plan' : !reason?.trim() ? 'Give a reason for the new baseline'
            : !list.length || list.some((x) => !sp.some((e) => e.stage === x.stage) || !x.start || !x.end || x.start > x.end) ? 'Check the stage dates'
            : s.decisions.some((d) => d.kind === 'REBASELINE' && d.status === 'PENDING' && d.projectId === projectId) ? 'Already waiting for the R&D head' : '';
          if (why) { refuse(why); return ''; }
          const rebaseline = { reason: reason.trim(), stages: list };
          if (s.people.find((x) => x.id === s.currentPersonId)?.role === 'HEAD') {
            applyRebaseline(projectId, rebaseline);
            log('REBASELINE_APPROVED', projectId, reason.trim());
            return 'applied';
          }
          const askId = get().raiseAsk({ kind: 'REBASELINE', title: `${p!.name}: new baseline`, ask: reason.trim(), projectId });
          set((st) => ({ decisions: st.decisions.map((d) => (d.id === askId ? { ...d, rebaseline } : d)) }));
          return askId;
        },

        raiseRequest: (input) => {
          const s = get();
          const bad = !input.title?.trim() ? 'Give the request a title' : !input.neededBy ? 'Pick the date you need it by' : badTarget(input.toId, input.teamId);
          if (bad) { refuse(bad); return ''; }
          const linked = input.taskId ? s.tasks.find((t) => t.id === input.taskId) : undefined;
          if (input.taskId && !linked) { refuse('Linked task not found'); return ''; }
          const activity = input.activityId ? s.projects.find((p) => p.id === input.projectId)?.plan?.find((a) => a.activityId === input.activityId) : undefined;
          if (input.activityId && !activity) { refuse('Linked activity not found'); return ''; }
          const title = input.title.trim();
          // Linked to existing work: that item waits. Otherwise the engineer who follows it up gets a new task.
          const taskId = linked?.id ?? (activity ? null : get().createTask({ title, ownerIds: [input.ownerId ?? me()], teamId: input.teamId, projectId: input.projectId ?? null, stage: input.stage, forecastDate: input.neededBy }));
          const rid = get().createRequest({
            toId: input.toId, toKind: input.toKind, title, description: input.description,
            blocks: linked?.title ?? (activity ? `${activity.sNo} ${activity.name}` : title), fromTeamId: input.teamId,
            projectId: input.projectId ?? linked?.projectId ?? null, taskId, activityId: activity ? input.activityId : null, requestedDate: input.neededBy,
          });
          if (!rid) return '';
          if (taskId) patchTask(taskId, (x) => ({ ...x, waitingOn: { kind: input.toKind, id: input.toId, requestId: rid }, status: 'BLOCKED', lastUpdatedAt: s.demoToday }));
          return rid;
        },

        assignActivity: (projectId, activityId, ownerId) => {
          const p = get().projects.find((x) => x.id === projectId);
          const a = p?.plan?.find((x) => x.activityId === activityId);
          if (!p || !a || a.ownerId === ownerId) return;
          set((st) => ({ projects: st.projects.map((x) => x.id !== projectId || !x.plan ? x : { ...x, plan: x.plan.map((y) => (y.activityId === activityId ? { ...y, ownerId } : y)) }) }));
          get().notify(ownerId, 'ASSIGNMENT', `Assigned: ${a.sNo} ${a.name}`, projectId, `/projects/${projectId}`);
          get().sendEmail({ kind: 'ASSIGNMENT', toIds: [ownerId], ccIds: [get().currentPersonId], relatedId: projectId,
            subject: `Assigned: ${a.sNo} ${a.name} · ${p.name}`, html: `<p>You now own <b>${a.sNo} ${a.name}</b> on <b>${p.name}</b>, due ${fmtShort(a.forecastEnd)}.</p>` });
          log('ACTIVITY_ASSIGN', `${projectId}:${activityId}`, a.ownerId ? `${a.ownerId}→${ownerId}` : ownerId);
        },

        setPriority: (storeId, priority, note) => {
          const w = findWorkItem(get(), storeId);
          if (!w) return refuse('Work item not found');
          if (w.priority === priority) return refuse(`Already ${priority.toLowerCase()} priority`);
          if (w.source === 'task') patchTask(storeId, (t) => ({ ...t, priority, lastUpdatedAt: today() }));
          else patchActivity(storeId, (a) => ({ ...a, priority }));
          log('PRIORITY_SET', storeId, `${w.priority}→${priority}${note?.trim() ? ` ${note.trim()}` : ''}`);
          for (const o of w.ownerIds.filter((x) => x !== me()))
            get().notify(o, 'INFO', `Priority ${w.priority.toLowerCase()} → ${priority.toLowerCase()}: ${w.title}`, storeId, w.projectId ? `/projects/${w.projectId}` : '/my-day');
          return true;
        },

        allocateSupportWork: (requestId, ownerId, title, dueDate) => {
          const s = get();
          const r = s.requests.find((x) => x.id === requestId);
          if (!r) { refuse('Request not found'); return ''; }
          if (!isRequestBlocking(r)) { refuse('This request is already delivered or closed'); return ''; }
          const owner = s.people.find((p) => p.id === ownerId);
          if (!owner || owner.teamId !== r.toId) { refuse('Pick someone in the receiving team'); return ''; }
          const id = get().createTask({ title: title?.trim() || r.title, ownerIds: [ownerId], teamId: r.toId, projectId: null,
            forecastDate: dueDate ?? r.committedDate ?? r.requestedDate ?? s.demoToday, size: 'M' });
          patchTask(id, (t) => ({ ...t, supportsRequestId: r.id }));
          log('SUPPORT_ALLOCATE', r.id, `${id} ${ownerId}`);
          return id;
        },

        // ---- Phase 04 (4J): lab capacity (src/domain/labs.ts; demo availability, not a LIMS) --------------------
        requestLabSlot: (input) => {
          const s = get();
          const lab = s.labs.find((l) => l.id === input.labId);
          const w = input.workItemId ? findWorkItem(s, input.workItemId) : undefined;
          const projectId = w?.projectId ?? input.projectId;
          const why = !lab ? 'Pick a lab' : !input.test?.trim() ? 'Name the test'
            : input.workItemId && !w ? 'Linked work item not found'
            : projectId && !s.projects.some((p) => p.id === projectId) ? 'Unknown project'
            : input.requestId && !s.requests.some((r) => r.id === input.requestId) ? 'Linked request not found'
            : slotProblem(input.start, input.end, s.demoToday);
          if (why) { refuse(why); return ''; }
          const id = nextId('lb');
          const b: LabBooking = {
            id, labId: lab!.id, test: input.test.trim(), requestedStart: input.start, requestedEnd: input.end, ownerId: input.ownerId ?? s.currentPersonId, state: 'REQUESTED',
            ...(projectId ? { projectId } : {}), ...(w ? { workItemId: w.storeId } : {}), ...(input.requestId ? { requestId: input.requestId } : {}),
            history: [{ at: s.demoToday, byId: s.currentPersonId, action: 'REQUESTED', to: `${input.start}..${input.end}` }],
          };
          set((st) => ({ labBookings: [...st.labBookings, b] }));
          const coordinator = leaderOf(s, 'lab');
          if (coordinator && coordinator !== s.currentPersonId)
            get().notify(coordinator, 'REQUEST', `Lab slot requested: ${b.test} · ${lab!.name} ${slotText(input.start, input.end)}`, id, '/labs');
          log('LAB_REQUEST', id, `${lab!.id} ${input.start}..${input.end}`);
          return id;
        },

        bookLabSlot: (id, start, end, note) => {
          const b = get().labBookings.find((x) => x.id === id);
          if (!b) return refuse('Booking not found');
          if (b.state !== 'REQUESTED') return refuse('Only a requested slot can be booked');
          return placeLab(b, start ?? b.requestedStart, end ?? b.requestedEnd, note?.trim() ?? '', 'BOOKED');
        },

        moveLabBooking: (id, start, end, note) => {
          const b = get().labBookings.find((x) => x.id === id);
          if (!b) return refuse('Booking not found');
          if (b.state !== 'BOOKED') return refuse('Only a booked slot can be moved');
          if (!note?.trim()) return refuse('Say why the slot moves');
          if (start === b.slotStart && end === b.slotEnd) return refuse('That is already the booked slot');
          return placeLab(b, start, end, note.trim(), 'MOVED');
        },

        completeLabBooking: (id) => {
          const b = get().labBookings.find((x) => x.id === id);
          if (!b) return refuse('Booking not found');
          if (b.state !== 'BOOKED') return refuse('Only a booked slot can be completed');
          patchLab(id, (x) => ({ ...x, state: 'COMPLETED', history: [...x.history, { at: today(), byId: me(), action: 'COMPLETED' }] }));
          if (b.ownerId !== me()) get().notify(b.ownerId, 'INFO', `Lab test completed: ${b.test}`, id, '/labs');
          log('LAB_COMPLETE', id);
          return true;
        },

        cancelLabBooking: (id, reason) => {
          const b = get().labBookings.find((x) => x.id === id);
          if (!b) return refuse('Booking not found');
          if (b.state !== 'REQUESTED' && b.state !== 'BOOKED') return refuse('This booking is already closed');
          if (!reason?.trim()) return refuse('Give a reason for cancelling');
          patchLab(id, (x) => ({ ...x, state: 'CANCELLED', history: [...x.history, { at: today(), byId: me(), action: 'CANCELLED', note: reason.trim() }] }));
          const to = b.ownerId !== me() ? b.ownerId : leaderOf(get(), 'lab');
          if (to && to !== me()) get().notify(to, 'INFO', `Lab slot cancelled: ${b.test} (${reason.trim()})`, id, '/labs');
          log('LAB_CANCEL', id, reason.trim());
          return true;
        },

        // ---- Phase 04 (4H): deliverables (src/domain/deliverables.ts) -------------------------------------------
        addEvidence: (storeId, ev) => {
          const f = gateDeliverable(storeId);
          if (typeof f === 'string') return refuse(f);
          const { d } = f;
          if (d.status === 'SUBMITTED') return refuse('Under review: evidence can be added after the review');
          if (d.status === 'APPROVED') return refuse('Already approved');
          const c = cleanEvidence(ev);
          if (typeof c === 'string') return refuse(c);
          const e: Evidence = { ...c, addedAt: today(), addedById: me() }; // metadata only, never file content
          patchActivity(storeId, (a) => ({ ...a, deliverable: { ...d, evidence: [...(d.evidence ?? []), e],
            history: [...d.history, { at: today(), byId: me(), action: 'EVIDENCE_ADDED', revision: d.revision, note: e.name }] } }));
          log('DELIVERABLE_EVIDENCE', storeId, e.name);
          return true;
        },

        removeEvidence: (storeId, index) => {
          const f = gateDeliverable(storeId);
          if (typeof f === 'string') return refuse(f);
          const r = withdrawEvidence(f.d, index, today(), me());
          if (typeof r === 'string') return refuse(r);
          patchActivity(storeId, (a) => ({ ...a, deliverable: r }));
          log('DELIVERABLE_EVIDENCE_REMOVED', storeId, f.d.evidence![index].name);
          return true;
        },

        replaceEvidence: (storeId, index, ev) => {
          const f = gateDeliverable(storeId);
          if (typeof f === 'string') return refuse(f);
          const c = cleanEvidence(ev);
          if (typeof c === 'string') return refuse(c);
          const r = withdrawEvidence(f.d, index, today(), me());
          if (typeof r === 'string') return refuse(r);
          const e: Evidence = { ...c, addedAt: today(), addedById: me() };
          patchActivity(storeId, (a) => ({ ...a, deliverable: { ...r, evidence: [...(r.evidence ?? []), e],
            history: [...r.history, { at: today(), byId: me(), action: 'EVIDENCE_ADDED', revision: r.revision, note: `${e.name} (replaces ${f.d.evidence![index].name})` }] } }));
          log('DELIVERABLE_EVIDENCE_REPLACED', storeId, `${f.d.evidence![index].name} → ${e.name}`);
          return true;
        },

        submitDeliverable: (storeId, note) => {
          const f = gateDeliverable(storeId);
          if (typeof f === 'string') return refuse(f);
          const { p, a, d } = f;
          if (d.status === 'SUBMITTED') return refuse('Already submitted for review');
          if (d.status === 'APPROVED') return refuse('Already approved');
          if (!activeEvidence(d).length) return refuse('Add evidence before submitting');
          const revision = d.revision + 1;
          // The evidence going into this revision is stamped with it; it is never deleted afterwards.
          const evidence = d.evidence?.map((e) => (e.supersededAt || e.submittedRev ? e : { ...e, submittedRev: revision }));
          const open = openCorrective(storeId);
          patchActivity(storeId, (x) => ({ ...x, deliverable: { ...d, evidence, status: 'SUBMITTED', revision, submittedAt: today(), submittedById: me(),
            history: [...d.history, { at: today(), byId: me(), action: 'SUBMITTED', revision,
              ...(note?.trim() || open.length ? { note: [note?.trim(), open.length ? `Corrective work still open: ${open.map((t) => t.id).join(', ')}` : ''].filter(Boolean).join(' · ') } : {}) }] } }));
          const reviewer = coApproverId(get(), p, a.stage) ?? headId(get());
          if (reviewer && reviewer !== me())
            get().notify(reviewer, 'ESCALATION', `Deliverable to review: ${a.sNo} ${a.name} (${p.name}, rev ${revision})`, storeId, `/projects/${p.id}?tab=gate`);
          log('DELIVERABLE_SUBMITTED', storeId, `rev ${revision}`);
          return true;
        },

        reviewDeliverable: (storeId, verdict, observation) => {
          const f = gateDeliverable(storeId);
          if (typeof f === 'string') return refuse(f);
          const { p, a, d } = f;
          if (d.status !== 'SUBMITTED') return refuse('Nothing submitted to review');
          const obs = observation?.trim() ?? '';
          if (verdict === 'RETURN' && !obs) return refuse('Add the observation: what must be corrected');
          const ok = verdict === 'APPROVE';
          patchActivity(storeId, (x) => ({ ...x, deliverable: { ...d, status: ok ? 'APPROVED' : 'RETURNED', reviewedAt: today(), reviewedById: me(),
            observation: ok ? undefined : obs,
            history: [...d.history, { at: today(), byId: me(), action: ok ? 'APPROVED' : 'RETURNED', revision: d.revision, ...(obs ? { note: obs } : {}) }] } }));
          const to = [...new Set([d.submittedById, a.ownerId])].filter((x): x is string => !!x && x !== me());
          if (ok) {
            for (const id of to) get().notify(id, 'INFO', `Deliverable approved: ${a.sNo} ${a.name} (${p.name}, rev ${d.revision})`, storeId, `/projects/${p.id}?tab=gate`);
            // POC completion policy: approval of the resubmission settles the observation, so corrective work still open
            // for this deliverable closes here (logged). Adding evidence or resubmitting never closes it by itself.
            for (const t of openCorrective(storeId)) {
              patchTask(t.id, (x) => ({ ...x, status: 'DONE', doneDate: today(), lastUpdatedAt: today() }));
              log('TASK_COMPLETE', t.id, `Closed: deliverable approved at rev ${d.revision}`);
            }
          } else {
            // Corrective task for the activity owner: a child task of the activity, linked to the deliverable. One open
            // corrective task per deliverable: a further return updates it instead of adding a duplicate.
            const title = `Correct ${a.sNo} ${a.name} (rev ${d.revision}): ${obs}`;
            const existing = openCorrective(storeId)[0];
            if (existing) {
              patchTask(existing.id, (t) => ({ ...t, title, forecastDate: t.forecastDate < today() ? addWorkingDays(today(), 3) : t.forecastDate, lastUpdatedAt: today() }));
              log('TASK_UPDATE', existing.id, `observation rev ${d.revision}: ${obs}`);
            } else {
              const tid = get().createTask({ title, ownerIds: [a.ownerId ?? p.ownerId], teamId: p.teamId,
                projectId: p.id, stage: a.stage, activityId: storeId, forecastDate: addWorkingDays(today(), 3), size: 'S' });
              patchTask(tid, (t) => ({ ...t, followUpOf: storeId }));
            }
            for (const id of to) get().notify(id, 'ESCALATION', `Deliverable returned: ${a.sNo} ${a.name} (${p.name}): ${obs}`, storeId, `/projects/${p.id}?tab=gate`);
          }
          log(ok ? 'DELIVERABLE_APPROVED' : 'DELIVERABLE_RETURNED', storeId, obs || `rev ${d.revision}`);
          return true;
        },
      });
    },
    {
      name: 'rd-control-tower',
      version: 2,
      storage: createJSONStorage(() => localStorage),
      // Data only; a schema bump simply restarts from the seed.
      partialize: (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== 'function')) as AppData,
      // The Classic/Calm switch was retired in Phase 01: ignore a saved `uiMode`, keep everything else.
      merge: (saved, current) => {
        const { uiMode: _retired, ...rest } = (saved ?? {}) as Record<string, unknown>;
        void _retired;
        const merged = { ...current, ...rest } as typeof current;
        // Phase 05: a malformed save (a list that is not a list, a missing date) falls back field by field to the seed
        // instead of blanking the app; well-formed fields are kept.
        const m = merged as unknown as Record<string, unknown>;
        for (const [k, v] of Object.entries(current)) if (Array.isArray(v) && !Array.isArray(m[k])) m[k] = v;
        if (typeof merged.demoToday !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(merged.demoToday)) merged.demoToday = current.demoToday;
        if (!merged.clearedExceptions || typeof merged.clearedExceptions !== 'object') merged.clearedExceptions = current.clearedExceptions;
        if (!merged.settings || typeof merged.settings !== 'object') merged.settings = current.settings;
        // Phase 02: saves from before the derived head team still resolve the head's team.
        if (Array.isArray(merged.teams) && !merged.teams.some((t) => t.id === 'rnd-head')) {
          const derived = current.teams.find((t) => t.id === 'rnd-head');
          if (derived) merged.teams = [...merged.teams, derived];
        }
        // Phase 04: older saves get the demo programme (its projects and shared request) and a derived project type.
        if (!Array.isArray(rest.programmes) && Array.isArray(merged.projects) && Array.isArray(merged.requests)) {
          const have = new Set(merged.projects.map((p) => p.id));
          const haveReq = new Set(merged.requests.map((r) => r.id));
          merged.programmes = current.programmes;
          merged.projects = [...merged.projects, ...current.projects.filter((p) => p.programmeId && !have.has(p.id))];
          merged.requests = [...merged.requests, ...current.requests.filter((r) => r.id === DEMO_SHARED_REQUEST_ID && !haveReq.has(r.id))];
        }
        if (Array.isArray(merged.projects)) merged.projects = merged.projects.map((p) => (p.projectType ? p : { ...p, projectType: projectTypeOf(p) }));
        // Phase 04 (4E): a saved plan without a stage plan (prj-rac-01 in older saves) gets one, dates unchanged.
        if (Array.isArray(merged.projects)) merged.projects = merged.projects.map((p) => backfillStagePlan(p, Array.isArray(merged.decisions) ? merged.decisions : []));
        // Phase 04 (4H): saves from before deliverables get the seed backfill (DONE gate items recorded as approved).
        if (Array.isArray(merged.projects) && !merged.projects.some((p) => p.plan?.some((a) => a.deliverable)))
          merged.projects = merged.projects.map(seedDeliverables);
        // Phase 04 (4J): saves from before lab bookings get the demo bookings.
        if (!Array.isArray(rest.labBookings)) merged.labBookings = current.labBookings;
        // Phase 05: saves from before the demo layer get the demo schedules for imported projects that still have no plan,
        // plus the demo records that belong only to those projects. Nothing saved is replaced or removed; the full demo
        // scenario data (links on MHI 2028 and the Top Discharge ODU models) comes with Reset demo.
        if (Array.isArray(merged.projects) && !merged.projects.some((p) => p.source === 'demo' && DEMO_SCHEDULED_IDS.includes(p.id))) {
          const added = new Set<string>();
          merged.projects = merged.projects.map((p) => {
            const cur = DEMO_SCHEDULED_IDS.includes(p.id) && !p.plan ? current.projects.find((x) => x.id === p.id) : undefined;
            if (cur) added.add(p.id);
            return cur ?? p;
          });
          const mine = (pid?: string | null) => !!pid && added.has(pid);
          const have = <T extends { id: string }>(xs: T[]) => new Set(xs.map((x) => x.id));
          if (Array.isArray(merged.decisions)) { const h = have(merged.decisions); merged.decisions = [...merged.decisions, ...current.decisions.filter((d) => d.demo && mine(d.projectId) && !h.has(d.id))]; }
          if (Array.isArray(merged.requests)) { const h = have(merged.requests); merged.requests = [...merged.requests, ...current.requests.filter((r) => r.demo && mine(r.projectId) && !h.has(r.id))]; }
          if (Array.isArray(merged.dateChanges)) { const h = have(merged.dateChanges); merged.dateChanges = [...merged.dateChanges, ...current.dateChanges.filter((c) => c.id.startsWith('dc-demo-') && mine(c.entityId.split(':')[0]) && !h.has(c.id))]; }
        }
        // A saved persona that no longer exists (stale save) falls back to the head; business data is untouched.
        if (Array.isArray(merged.people) && !merged.people.some((p) => p.id === merged.currentPersonId)) merged.currentPersonId = headId(merged);
        return merged;
      },
      migrate: () => initialData() as unknown as Store,
    },
  ),
);
