// Domain types (POC_BUILD_PLAN.md section 6.1). Dates are ISO 'yyyy-MM-dd' strings.

export type StageCode = 'CE' | 'PROTO' | 'DV' | 'PP' | 'MP' | 'TOOLING' | 'INFRA' | 'ON_HOLD';
export type Role = 'HEAD' | 'TEAM_LEADER' | 'ENGINEER' | 'DEPT_LEAD';
export type Size = 'S' | 'M' | 'L'; // load points: S=1, M=2, L=4; weekly capacity 10
export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
export type Rag = 'green' | 'amber' | 'red';
/** Manual importance set by a lead (not calculated risk). Absent = NORMAL. */
export type Priority = 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW';
export const PRIORITIES: Priority[] = ['URGENT', 'HIGH', 'NORMAL', 'LOW'];
export const PRIORITY_LABEL: Record<Priority, string> = { URGENT: 'Urgent', HIGH: 'High', NORMAL: 'Normal', LOW: 'Low' };

export const RAIL_STAGES = ['CE', 'PROTO', 'DV', 'PP', 'MP'] as const;
export type RailStage = (typeof RAIL_STAGES)[number];
export const SIZE_POINTS: Record<Size, number> = { S: 1, M: 2, L: 4 };
/** Display label for every stage code. The one list; do not redefine it in screens. */
export const STAGE_LABEL: Record<StageCode, string> = {
  CE: 'CE', PROTO: 'Proto', DV: 'DV', PP: 'PP', MP: 'MP', TOOLING: 'Tooling', INFRA: 'Infra', ON_HOLD: 'On hold',
};

export interface Team {
  id: string;
  name: string;
  /** office: the R&D head's own unit, derived at seed load (not in the seed file). */
  kind: 'model' | 'support-rnd' | 'cross-functional' | 'external' | 'office';
  leaderId: string;
}

export interface Person {
  id: string;
  name: string;
  teamId: string;
  title: string;
  role: Role;
  level: 'L1' | 'L2' | 'L3';
  reportsTo: string | null;
  email: string;
  deckOverdue?: number | null;
  deckNoTasksLogged?: boolean;
  placeholder?: boolean;
}

export interface Project {
  id: string;
  name: string;
  teamId: string;
  customer?: string | null;
  note?: string;
  stage: StageCode;
  onHold: boolean;
  nextMilestone?: string | null;
  nextMilestoneDate?: string | null;
  rag: Rag;
  ownerId: string;
  templateId?: string | null;
  plan?: PlanActivity[]; // plan only for instantiated projects
  trackStep?: number; // TOOLING / INFRA projects: index into TRACK_STEPS (client Q7)
  stopped?: boolean; // gate decision "Stop" (R&D head only)
  ragOverride?: { rag: Rag; note: string; byId: string; at: string }; // team lead override, approved by the head (Q11)
  /** Stage the project was in when it was put on hold; resume returns here. Absent on seed ON_HOLD projects. */
  heldFromStage?: StageCode;
  // ---- Phase 04 (all optional; seed / older saves are backfilled on load) ----
  /** Absent = ACTIVE. Drafts have no plan until published and are excluded from work items, rules and metrics. */
  status?: 'DRAFT' | 'ACTIVE';
  /** NPD unless the stage says TOOLING / INFRA (derived for seed projects: projectTypeOf). */
  projectType?: ProjectType;
  productFamily?: string;
  /** Programme (mother project) this model belongs to. */
  programmeId?: string;
  modelName?: string;
  capacity?: string;
  variantOfProjectId?: string;
  /** Version of the registry template (src/domain/templates.ts) the plan was built from; frozen at publish. */
  templateVersion?: number;
  /** Stage milestones, authoritative when present (src/domain/milestones.ts). nextMilestone/Date mirror the current stage. */
  stagePlan?: StagePlan[];
  /** Approved stage baselines; v1 at publish, later versions only through an approved rebaseline. Never edited. */
  baselines?: Baseline[];
  supportTeams?: string[];
  /** DQA person who co-approves DV / PP / MP gates for this project (default: the DQA lead). */
  dqaApproverId?: string;
  /** 'demo' = deterministic demo programme added by the seed loader (not in the client seed file). */
  source?: 'demo' | 'user';
  /** Wizard input kept on a draft so it can be edited and published. */
  draft?: ProjectDraftInput;
}

export type ProjectType = 'NPD' | 'VARIANT' | 'TOOLING' | 'INFRA';
export const isDraftProject = (p: Pick<Project, 'status'>) => p.status === 'DRAFT';
/** Seed projects carry no type: tooling / infra stages say so, everything else is NPD. */
export const projectTypeOf = (p: Pick<Project, 'projectType' | 'stage'>): ProjectType =>
  p.projectType ?? (p.stage === 'TOOLING' || p.stage === 'INFRA' ? p.stage : 'NPD');

export type StageApplicability = 'INCLUDED' | 'SKIP_PROPOSED' | 'SKIPPED' | 'MERGE_PROPOSED' | 'MERGED';
export type StageGateStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'REVIEW_REQUESTED' | 'APPROVED' | 'SKIPPED';
export interface StagePlan {
  stage: StageCode;
  applicability: StageApplicability;
  /** MERGE_PROPOSED / MERGED: the adjacent stage whose gate covers this stage's work. */
  mergedInto?: StageCode;
  /** Current approved baseline (latest Baseline version). */
  baselineStart: string;
  baselineEnd: string;
  /** Committed stage end: set at publish and only moved by an approved rebaseline (or a merge into this stage). */
  committedEnd: string;
  /** Latest forecast of the stage's activities (maintained by the store). */
  forecastEnd: string;
  /** Gate Go date, else the last activity actual. Never set on a skipped stage. */
  actualEnd?: string;
  gateStatus: StageGateStatus;
}
export interface Baseline {
  version: number;
  at: string;
  byId: string;
  reason: string;
  stages: { stage: StageCode; start: string; end: string }[];
}

/** One programme ("mother project") groups model projects (Project.programmeId). */
export interface Programme {
  id: string;
  name: string;
  productFamily: string;
  customer?: string;
  teamId: string;
  ownerId: string;
  note?: string;
  source?: 'demo' | 'user';
}

/** Project creation wizard input (store createProjectDraft). */
export interface ProjectDraftInput {
  name: string;
  customer?: string;
  productFamily?: string;
  teamId: string;
  projectType: ProjectType;
  ownerId?: string;
  programme?: { id: string } | { name: string };
  /** One project per model; all under one programme when more than one. */
  models?: { name: string; capacity?: string; description?: string }[];
  variantOfProjectId?: string;
  templateId: string;
  /** Requested applicability; SKIPPED / MERGED are treated as proposals that need the R&D head. */
  stageConfig?: { stage: StageCode; applicability: StageApplicability; mergeInto?: StageCode }[];
  startDate: string;
  targetReleaseDate?: string;
  /** Working days per stage (overrides the template). */
  stageDurations?: Partial<Record<StageCode, number>>;
  /** Activity owner; null = deliberately unassigned. Absent: team-leader activities go to the owner, the rest stay unassigned. */
  assignments?: Record<string, string | null>;
  supportTeams?: string[];
  dqaApproverId?: string;
}

/** Simpler stages for tooling and infrastructure projects (client Q7). */
export const TRACK_STEPS: Record<'TOOLING' | 'INFRA', string[]> = {
  TOOLING: ['Design', 'Trial', 'Approval'],
  INFRA: ['Plan', 'Execute', 'Commission'],
};

export interface PlanActivity {
  activityId: string;
  sNo: string;
  name: string;
  stage: StageCode;
  subStage: string;
  kind: string;
  ownerId?: string;
  dependencyTeam?: string; // team / department id
  plannedDays: number | null;
  baselineStart: string;
  baselineEnd: string;
  committedEnd: string;
  forecastEnd: string;
  actualEnd?: string;
  status: TaskStatus;
  requestId?: string;
  priority?: Priority;
  /** Phase 04 (4H): technical approval of a gate deliverable, separate from execution (status DONE). Absent on a gate
   *  item = PENDING, revision 0 (src/domain/deliverables.ts deliverableOf). */
  deliverable?: Deliverable;
}

// ---- Phase 04 (4H): deliverables and simulated evidence -------------------------------------------------------
export type DeliverableStatus = 'PENDING' | 'SUBMITTED' | 'APPROVED' | 'RETURNED';
/** Evidence is metadata only (simulated): a file's name / size / type, a link's text, or a predefined sample name.
 *  Never the file content; nothing is uploaded or fetched. */
export interface Evidence {
  kind: 'file' | 'link' | 'sample';
  name: string;
  /** file: MIME type; link: the URL text; sample: the sample id. */
  ref: string;
  size?: number;
  addedAt: string;
  addedById: string;
  /** Phase 05: the revision this evidence was first submitted with. Submitted evidence is never deleted. */
  submittedRev?: number;
  /** Phase 05: replaced or withdrawn after a return; kept for the revision history, excluded from the next submission. */
  supersededAt?: string;
}
export interface DeliverableEvent {
  at: string;
  byId: string;
  action: 'SUBMITTED' | 'APPROVED' | 'RETURNED' | 'EVIDENCE_ADDED' | 'EVIDENCE_REMOVED' | 'EVIDENCE_SUPERSEDED' | 'REWORK';
  revision: number;
  note?: string;
}
export interface Deliverable {
  /** POC assumption: every approval / documentation activity of a stage is mandatory for its gate. */
  mandatory: boolean;
  title?: string;
  status: DeliverableStatus;
  /** 0 until first submitted; each (re)submission increments it. */
  revision: number;
  evidence?: Evidence[];
  submittedAt?: string;
  submittedById?: string;
  reviewedAt?: string;
  reviewedById?: string;
  /** Reviewer's observation on the latest return. */
  observation?: string;
  history: DeliverableEvent[];
  /** Phase 05: a demo scenario record (src/domain/demoData.ts), not imported history. */
  demo?: boolean;
}

export type WaitingOn =
  | { kind: 'HEAD' }
  | { kind: 'TEAM' | 'DEPT'; id: string; note?: string; requestId?: string }
  | { kind: 'NOTE'; note: string };

export interface Task {
  id: string;
  title: string;
  teamId: string;
  projectId?: string | null;
  stage?: StageCode;
  ownerIds: string[];
  size: Size;
  status: TaskStatus;
  waitingOn?: WaitingOn | null;
  baselineDate: string;
  committedDate: string;
  forecastDate: string;
  doneDate?: string;
  lastUpdatedAt: string;
  source: 'deck-13-oct' | 'generated' | 'mom' | 'user';
  momId?: string;
  /** Child execution task of a plan activity ("+ Task"): `${projectId}:${activityId}`. Counts for workload, never as project scope. */
  activityId?: string;
  /** Follow-up created by a decision (recovery plan): the store id of the work item / entity it is about. */
  followUpOf?: string;
  priority?: Priority;
  /** Supporting team's internal task that fulfils an incoming request (projectId null: never project scope).
   *  Completing it means "ready for delivery review"; the request is delivered separately. */
  supportsRequestId?: string;
  demo?: boolean; // Phase 05: demo scenario record (src/domain/demoData.ts)
}

export interface RequestComment {
  id: string;
  byId: string;
  at: string;
  text: string;
}

export interface HistoryEvent {
  at: string; // demo date
  byId: string; // the person who entered it
  /** DONE = delivered; RECEIVED = requester confirmed receipt; DELIVERY_REJECTED = "not received"; CANCELLED = withdrawn. */
  type: 'RAISED' | 'ACKNOWLEDGED' | 'COMMITTED' | 'ACCEPTED' | 'COUNTERED' | 'COMMENTED' | 'DONE' | 'REJECTED' | 'RECEIVED' | 'DELIVERY_REJECTED' | 'CANCELLED';
  /** Free text (note / reason). Seed and pre-Phase-02 entries carry everything here. */
  detail?: string;
  from?: string; // previous date
  to?: string; // new / proposed date
  reasonCode?: string; // revision of an accepted commitment
  attributedTo?: string; // team / dept the days are booked to
  onBehalfOf?: string; // team / dept R&D entered this for (it does not log in)
}

export type RequestStatus = 'OPEN' | 'ACKNOWLEDGED' | 'COMMITTED' | 'ACCEPTED' | 'DONE' | 'REJECTED';

export interface Request {
  id: string;
  fromTeamId: string;
  toId: string;
  toKind: 'TEAM' | 'DEPT';
  title: string;
  blocks: string;
  projectId?: string | null;
  taskId?: string | null;
  activityId?: string | null; // template activity id within the project's plan
  raisedById: string;
  raisedAt: string;
  status: RequestStatus;
  requestedDate?: string | null;
  committedDate?: string | null;
  plannedTatDays?: number | null;
  deliveredAt?: string; // receiving team marked it delivered (status DONE)
  receivedAt?: string; // requester confirmed receipt
  description?: string; // what exactly is needed (raise-request form)
  /** Shared support (Phase 04): every consumer of one request, e.g. the same software for two models. The request's own
   *  projectId / activityId / taskId stay the primary link; propagation counts the root cause once. */
  affects?: { projectId: string; activityId?: string; taskId?: string }[];
  comments: RequestComment[];
  history: HistoryEvent[];
  demo?: boolean; // Phase 05: demo scenario record (src/domain/demoData.ts)
}

export type DateEntity = 'task' | 'request' | 'activity';

export interface DateChange {
  id: string;
  entity: DateEntity;
  entityId: string; // activity: `${projectId}:${activityId}`
  field: 'forecast' | 'committed';
  from: string;
  to: string;
  reasonCode: string;
  note?: string;
  attributedTo?: string; // team / dept id
  byId: string;
  at: string;
  dispute?: { askId: string; status: 'OPEN' | 'UPHELD' | 'REJECTED' }; // the booked department contested it
  /** Set on a knock-on change (request propagation, plan cascade): the id of the change that caused it.
   *  Department attribution counts root causes only; follow-ons stay in the audit trail. */
  originId?: string;
}

/** What a gate review actually decided (history shows this, not the PENDING/DECIDED/PUSHED_BACK status). */
export type GateOutcome = 'GO' | 'CONDITIONAL_GO' | 'HOLD' | 'RECYCLE' | 'STOP';
export const GATE_OUTCOME_LABEL: Record<GateOutcome, string> = { GO: 'Go', CONDITIONAL_GO: 'Conditional go', HOLD: 'Hold', RECYCLE: 'Recycle', STOP: 'Stopped' };

export interface Decision {
  id: string;
  teamId: string;
  title: string;
  ask: string;
  raisedById: string;
  kind: AskKind;
  status: 'PENDING' | 'DECIDED' | 'PUSHED_BACK';
  raisedOn: string;
  outcome?: string;
  taskId?: string; // the task this ask holds up (it shows ⟶ R&D head until answered)
  itemId?: string; // DATE_EXTENSION on a plan activity: its store id `${projectId}:${activityId}`
  proposedDate?: string; // DATE_EXTENSION: the new date asked for
  projectId?: string; // GATE: the project whose current stage is up for review
  stage?: StageCode; // GATE: the stage being closed
  changeId?: string; // dispute of a date change's booking
  lessons?: string; // GATE: lessons learned in the stage being closed
  approverId?: string; // who decides it; the head when absent (DATE_EXTENSION may go to the team lead; GATE may go to a co-approver first)
  coApprovedBy?: string; // GATE: team lead or DQA who approved before the head (Q8)
  skipStage?: boolean; // GATE: Go skips the next stage (needs the head, Q9)
  rag?: Rag; // APPROVAL: the status a team lead asks to override to (Q11)
  outcomeKind?: GateOutcome; // GATE: the decision taken (Recycle and Stop are not Hold)
  stageConfig?: { stage: StageCode; change: 'SKIP' | 'MERGE'; mergeInto?: StageCode }; // STAGE_CONFIG (head decides)
  rebaseline?: { reason: string; stages: { stage: StageCode; start: string; end: string }[] }; // REBASELINE (head decides)
  advancedTo?: string; // GATE Go: where the project went ("PP", "Tooling · Trial", "Project closed")
  demo?: boolean; // Phase 05: demo scenario record (src/domain/demoData.ts)
}

/** What the person needs from the head. Seed uses DECISION / SUPPORT / ESCALATION. */
export type AskKind = 'DECISION' | 'INPUT' | 'APPROVAL' | 'DATE_EXTENSION' | 'INVOLVE' | 'SUPPORT' | 'ESCALATION' | 'GATE' | 'STAGE_CONFIG' | 'REBASELINE';
export const ASK_LABEL: Record<AskKind, string> = {
  DECISION: 'Decision', INPUT: 'Input', APPROVAL: 'Approval', DATE_EXTENSION: 'Date extension',
  INVOLVE: 'Involve people', SUPPORT: 'Support', ESCALATION: 'Escalation', GATE: 'Gate review',
  STAGE_CONFIG: 'Stage change', REBASELINE: 'Rebaseline',
};

export interface AgendaItem {
  text: string;
  refId?: string;
}

export interface TranscriptLine {
  n: number;
  speaker: string;
  start: string;
  text: string;
}

export interface Meeting {
  id: string;
  title: string;
  scope: { projectId?: string; stage?: StageCode; taskId?: string };
  organiserId: string;
  attendeeIds: string[];
  start: string;
  durationMin: number;
  recurrence?: 'weekly' | null;
  teamsJoinUrl: string;
  agenda: AgendaItem[];
  status: 'SCHEDULED' | 'ENDED';
  transcript?: TranscriptLine[];
  momId?: string;
}

export interface Mom {
  id: string;
  meetingId: string;
  status: 'DRAFT' | 'PUBLISHED';
  points: string[];
  decisions: { text: string; sourceLine?: number }[];
  actions: { text: string; ownerId?: string; dueDate?: string; sourceLine?: number; taskId?: string }[];
  publishedAt?: string;
  upload?: { fileName: string; text: string; at: string; byId: string }; // set when the MOM came from an uploaded file
}

export interface Email {
  id: string;
  at: string;
  toIds: string[];
  ccIds?: string[];
  subject: string;
  html: string;
  kind: 'DIGEST' | 'ASSIGNMENT' | 'REQUEST' | 'COMMITMENT' | 'REMINDER' | 'ESCALATION' | 'MOM' | 'INVITE' | 'WEEKLY';
  relatedId?: string;
  replied?: 'DONE' | 'NEW_DATE';
}

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7';

export interface Exception {
  id: string;
  ruleId: RuleId;
  entityId: string;
  teamId: string;
  title: string;
  detail: string;
  since: string;
  routedToId: string; // leader or head
}

export interface Notification {
  id: string;
  at: string;
  toId: string;
  text: string;
  kind: 'ASSIGNMENT' | 'REQUEST' | 'COMMITMENT' | 'ESCALATION' | 'MOM' | 'INFO';
  relatedId?: string;
  /** Hash route to open on click, e.g. '/requests?id=req-001'. */
  link?: string;
  read?: boolean;
}

export interface Lab {
  id: string;
  name: string;
  sepBookedPct: number;
  sepLossHours: number;
  octPlannedTests: number;
  note?: string;
}

// ---- Phase 04 (4J): lab capacity (documented POC demo, not a LIMS; src/domain/labs.ts) ----
export type LabBookingState = 'REQUESTED' | 'BOOKED' | 'COMPLETED' | 'CANCELLED';
export interface LabBookingEvent {
  at: string;
  byId: string;
  action: 'REQUESTED' | 'BOOKED' | 'MOVED' | 'COMPLETED' | 'CANCELLED';
  /** Slot before / after ("yyyy-MM-dd..yyyy-MM-dd"). */
  from?: string;
  to?: string;
  note?: string;
}
export interface LabBooking {
  id: string;
  labId: string;
  projectId?: string;
  /** Work item store id (task id or `${projectId}:${activityId}`). */
  workItemId?: string;
  requestId?: string;
  test: string;
  requestedStart: string;
  requestedEnd: string;
  slotStart?: string;
  slotEnd?: string;
  ownerId: string;
  state: LabBookingState;
  history: LabBookingEvent[];
}

export interface ReasonCode {
  code: string;
  label: string;
  system?: boolean; // set by the tool (approvals), never picked by a person
}

export interface EscalationRule {
  id: RuleId;
  label: string;
  param?: number;
}

export interface DeckKpi {
  openItems: number;
  overdue: number;
  dueThisWeek: number;
  waitingOnOthers: number;
  needsHead: number;
  projectsAtRed: number;
}

export interface Settings {
  r1SlipDays: number; // calendar days forecast beyond committed
  r4StaleDays: number; // days since lastUpdatedAt
  r4EscalateAfterDays: number; // extra days before routing to the team leader
  r4HeadAfterDays: number; // further days before the head is told as well
  r5LoadPct: number; // % of weekly capacity
  r5WeeklyCapacity: number; // load points per week
  r6AckWorkingDays: number; // working days a request may stay OPEN
  amberWithinDays: number; // working days before a milestone a forecast turns the project amber (Q11)
}

export type ExceptionAction =
  | 'DECIDE' | 'REASSIGN' | 'PUSH_BACK' | 'ESCALATE' | 'ACCEPT_DATE' | 'RECYCLE' | 'STOP'
  // Phase 02 decision outcomes with consequences
  | 'RECOVERY_PLAN' | 'REQUEST_INFO' | 'PRIORITISE' | 'HOLD' | 'RESUME' | 'REJECT'
  // Phase 04 (4J): R5 overload -> a resource review for the team lead (never an automatic reassignment)
  | 'REBALANCE';

export interface ActionLogEntry {
  id: string;
  at: string;
  byId: string;
  action: string; // e.g. 'EXCEPTION_DECIDE', 'TASK_COMPLETE'
  entityId: string;
  note?: string;
}

// Template (seed/rd-cycle-template.json)
export interface TemplateActivity {
  id: string;
  sNo: string;
  name: string;
  plannedDays: number | null;
  dependencyTeam: string | null;
  parallelWith: string | null;
  responsibility: string | null;
  ownership: string | null;
  kind: string;
  order: number;
}
export interface TemplateSubStage {
  sNo: string;
  name: string;
  plannedDays: number | null;
  activities: TemplateActivity[];
}
export interface TemplateStage {
  code: RailStage;
  sNo: string;
  name: string;
  plannedDays: number;
  owner: string;
  subStages: TemplateSubStage[];
}
export interface Template {
  templateId: string;
  name: string;
  stageOrder: RailStage[];
  activityCount: number;
  stages: TemplateStage[];
}

/** The domain slice of app state: everything rules, generator and ledger read. */
export interface DomainState {
  demoToday: string;
  settings: Settings;
  teams: Team[];
  people: Person[];
  projects: Project[];
  tasks: Task[];
  requests: Request[];
  decisions: Decision[];
  dateChanges: DateChange[];
  /** Phase 04 programmes (optional so older callers / fixtures need not pass it). */
  programmes?: Programme[];
}
