# Workflow architecture (Phase 02)

How work, permissions, requests, dates, exceptions and decisions fit together in the frontend-only R&D Control Tower POC. Everything runs in the browser on one persisted Zustand store (`src/store/store.ts`). Domain logic is pure TypeScript in `src/domain`. "Today" is always the demo clock (`demoToday`).

## 1. Unified work items (`src/domain/workitems.ts`)

Two authoritative entities stay as they are:
- **Task**: manual, seed, meeting (MOM) and follow-up work.
- **PlanActivity**: template work inside `Project.plan`.

`WorkItem` is a read model derived on every read. It is never stored, so there is no duplicated state.

| Concern | Rule |
|---|---|
| Identity | `WorkItemRef` is discriminated: `{kind:'task', id}` or `{kind:'activity', projectId, activityId}`. Key `task:<id>` / `act:<projectId>:<activityId>`; they cannot collide. |
| Store id | Tasks use their id; activities use `${projectId}:${activityId}` (the store's existing convention). `refFromStoreId` parses it back. |
| Status | Domain `OPEN / IN_PROGRESS / BLOCKED / DONE`, shown as To do / In progress / Blocked / Completed (`WORK_STATUS_LABEL`). Overdue is derived from dates, not a status. A blocked item can also be overdue. |
| Transitions | `transitions(item, requests)`: Start, Complete, Resume, Back to to-do, Reopen. Complete and Resume are refused while a linked request still blocks. |
| Origin | `template` (activity), `manual` (user task), `meeting` (MOM), `seed`. |
| Child tasks | A task created from an activity carries `Task.activityId`. It counts towards workload and appears in work lists, but never counts as project scope or progress. |
| Project scope | Plan activities when the project has a plan, otherwise its tasks (`projectScope`, `projectProgress` with `basis: plan / tasks / none`). A project with no schedule shows "No schedule", never 0 % done. |
| Deck KPIs | Open / overdue / due this week / waiting stay task-based because they are compared with the client's 13 Oct deck, which counted tasks. Screens label them. |

**Selectors** (pure, in `workitems.ts`):
- Retrieval: `workItems`, `findWorkItem`, `itemsByProject`, `itemsByTeam`, `itemsByOwner`.
- Filters: `isItemOpen`, `isItemOverdue`, `isItemBlocked`, `isItemDueToday`, `isItemDueThisWeek`, `isItemDueThisMonth`, `isItemUnassigned`.
- Windows: `inWindow(item, 'overdue' | 'today' | 'week' | 'month' | 'all', today)`. Overdue is only in its own window.
- Measures and links: `itemLoad` (equal to `metrics.personLoad`), `projectProgress`, `requestsForItem`, `dateChangesForItem`, `transitions`.

**Shared drawer:** `openWorkItem(storeId)` (`src/store/ui.ts`) opens the one `WorkItemDrawer`, mounted once in the shell. My Day, Team, Projects, the project plan, the Tower and Requests all open the same drawer, so dates, status, owner and history are identical everywhere.

## 2. Simulated permissions (`src/domain/access.ts`)

This is POC behaviour, not security. One pure module is used at five levels:
1. **Navigation:** `src/app/nav.ts`.
2. **Routes:** `canAccessRoute` plus a `Guard` in `App.tsx` that redirects to the persona's home.
3. **Components:** `check()` / `can()` hide or disable controls, with the reason as a tooltip.
4. **Store actions:** the guard in `store.ts` (a `CHECKS` table maps each action to a permission and target).
5. **Simulated services:** `src/sim/teams.ts` calls `allowed()` before any meeting or MOM mutation.

A refused action changes nothing, sends no email, creates no notification, writes no log entry and clears no exception. It returns `false` or `''` and shows one warning toast with the reason. Calls one action makes into other actions are not re-checked (`depth > 0`), because the outer action was already authorised.

| Permission | Head | Team lead (own team) | Engineer | Support R&D lead | DQA lead | Management |
|---|---|---|---|---|---|---|
| Open Control Tower route | ✅ | ↪ home | ↪ home | ↪ home | ↪ home | 👁 |
| Open Delay ledger | ✅ | ✅ | ↪ home | ✅ | ✅ | 👁 |
| View projects | all | all (others read-only) | own / assigned | all | all | 👁 all |
| Create project | ✅ any team | ✅ own team | — | ✅ own team | — | — |
| Create work item | ✅ | ✅ for own team | self only | ✅ own team | self only | — |
| Assign / reassign | ✅ | ✅ own team | — | ✅ own team | — | — |
| Update / complete / move forecast | ✅ | ✅ team items | own items | ✅ team items | own items | — |
| Approve commitment change | when routed | when routed (normal changes) | — | when routed | — | — |
| Raise request | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| Acknowledge / commit / deliver request | — | as receiver, or on behalf of an offline dept | as receiver | ✅ as receiver | ✅ as receiver | — |
| Accept / counter / confirm / cancel request | ✅ | as requester | as requester | as requester | as requester | — |
| Dispute a booking | — | lead of the booked team | — | lead of booked team | lead of booked team | — |
| Request gate / build plan / hold / override health | ✅ | ✅ (project owner or TL) | — | — | — | — |
| Co-approve gate | — | CE / Proto / Tooling when routed | — | — | DV / PP / MP when routed | — |
| Final gate decision, Stop | ✅ | — | — | — | — | — |
| Resume project | ✅ | ✅ | — | — | — | — |
| Resolve an exception | routed to head | routed to them | routed to them | routed to them | routed to them | — |
| Schedule meeting / publish MOM | ✅ | ✅ | ✅ (MOM tasks only for self) | ✅ | ✅ | — |

Assumptions:
- Team leads see other teams' projects read-only (client Q22 left blank).
- Project Incharge is a project-level responsibility, not a login.
- Departments outside R&D do not log in (Q17); R&D records their steps on their behalf.

## 3. Request lifecycle (`src/domain/requests.ts`, store request actions)

```mermaid
stateDiagram-v2
  [*] --> OPEN: raise (My Day, drawer, Team, plan row, Requests)
  OPEN --> ACKNOWLEDGED: acknowledge
  ACKNOWLEDGED --> COMMITTED: propose date (no reason)
  COMMITTED --> ACKNOWLEDGED: counter (requester)
  COMMITTED --> COMMITTED: propose another date (no reason)
  COMMITTED --> ACCEPTED: accept (propagates to the linked item)
  ACCEPTED --> ACCEPTED: revise accepted commitment (reason + booked dept → DateChange)
  ACCEPTED --> DONE: deliver (item "awaiting receipt")
  COMMITTED --> DONE: deliver
  DONE --> ACCEPTED: receipt rejected (reason; dependency restored)
  DONE --> CLOSED: receipt confirmed (dependency resolved)
  OPEN --> REJECTED: cancel (requester, reason)
  ACKNOWLEDGED --> REJECTED: cancel
  COMMITTED --> REJECTED: cancel
  ACCEPTED --> REJECTED: cancel
```

- **One definition of state:** `requestPhase()` returns one of AWAITING_ACK, AWAITING_COMMITMENT, AWAITING_ACCEPTANCE, ACCEPTED, AWAITING_RECEIPT, CLOSED or CANCELLED.
  - `isRequestOpen`: anything not closed or cancelled. An accepted request is still open.
  - `isRequestBlocking`: open and not yet delivered.
  - `hasAcceptedCommitment`: a proposed date is not a promise.
  - `isRequestOverdue`.
  - `selectors.isRequestLive` is an alias of `isRequestBlocking`.
- **A proposed date is not a commitment.** Only changing an accepted commitment needs a reason and writes a ledger entry. Propagation to the linked item happens when a date is accepted (or recorded on behalf of an offline department).
- **On behalf:** history events carry `onBehalfOf` and the acting person, and display as "entered by X for DQA".
- **Structured history:** `HistoryEvent` has `from`, `to`, `reasonCode`, `attributedTo` and `onBehalfOf` fields. Seed entries with only `detail` still render.
- Notifications and emails are sent only after a successful mutation. Email text is escaped (`src/lib/html.ts`).

## 4. Date semantics

| Date | Meaning | Changes by |
|---|---|---|
| Baseline | Original approved plan | Never by routine operations (tested) |
| Committed | Current accepted promise | Approved date extension (TL normally; head past the milestone or on a red project), head "accept new date", accepted request commitment |
| Forecast | Owner's current expectation | `moveForecast` with a mandatory reason (+ note for test failure / design change, which also asks the head) and booked department; request propagation; plan cascade |
| Actual | Verified completion | `completeTask`; cleared again by `reopenWorkItem` (undo) |

- **Reason catalogue:** supplier/material, test failure, design change, waiting on department, customer (change or approval pending), capacity, scope, lab slot, BIS/certification, tooling, firmware/software, resource on leave. The system codes are accepted new date and extension approved.
- **Project health** (`src/domain/health.ts`, `projectHealth`) is derived for every project, every time:
  - **Calculated:** open tasks plus current-stage activities against the next milestone; red past it, amber within `settings.amberWithinDays` (5 working days, a POC assumption) or when anything is overdue, otherwise green.
  - **Unknown:** shown when there is no dated work, and the deck RAG is displayed with "Deck" as its source.
  - **Overrides:** an approved override sits beside the calculated value and does not replace it.
  - On hold and stopped are their own sources.
  - `project.rag` is the frozen 13 Oct deck value.
- **Milestone impact** (`milestoneImpact`): committed milestone, forecast milestone, variance, affected items and blocking requests. The committed milestone never moves when forecasts move. It is a simplified sequential model, not a critical-path schedule.

### Child tasks, support work and forecasts (Phase 03)

- A child task (`Task.activityId`) never counts as project scope or progress, but its forecast **does** count in `projectHealth` and `milestoneImpact`: a late execution step can legitimately make its parent activity, and so the milestone, late. Kept as is.
- Support work (`Task.supportsRequestId`, created by `allocateSupportWork`) has `projectId: null`, so it never counts as scope, health or milestone impact of the requesting project; it counts for the supporting engineer's workload. Completing it only tells the receiving lead it is ready for delivery review; delivery stays `deliverRequest`.
- A child task's forecast does not move its parent activity's forecast automatically. Full dependency forecasting (child → parent, request → item → successors) is Phase 04.
- Commitment changes work for tasks and plan activities alike: `raiseAsk({ kind: 'DATE_EXTENSION', itemId })` stores `Decision.itemId` for an activity (`taskId` for a task), routes with `dateChangeApprover` and on approval sets committed and forecast with two `DateChange` entries; baseline never moves. Since Phase 05 an approved activity extension cascades to driven successors like a forecast move.
- Priority (`Task.priority`, `PlanActivity.priority`, Normal when absent) is manual importance set by the team lead, head or project owner (`setPriority`), not calculated risk. The head's Prioritise decision raises a work item to High.

## 5. Delay attribution (`src/domain/ledger.ts`)

- Every date change is recorded (`DateChange`).
- Knock-on changes (request propagation and plan cascade) carry `originId`, the change that caused them.
- **Gross activity-days lost:** every later forecast move on tasks and activities.
- **Root-cause days:** department totals count the originating change only, so a cascade is not counted again for each follow-on activity.
- **Net milestone variance:** from `milestoneImpact`, only where it can be derived.
- Periods are counted back from the demo date (All / last 30 / last 7 days).
- Disputes: the booked department's lead contests a booking, and the head upholds (attribution removed) or rejects it.

## 6. Exception lifecycle (`src/domain/rules.ts`, store `decideException`)

- **Rules:** R1–R6 (client) and R7 (POC: overdue and not re-forecast).
- **Routing:**
  - Routine work stays with the owner and team lead.
  - The head gets explicit asks, gates and approvals routed to the head (R3), milestone breaches (R2 head copy), R1 on red projects, stale items at 24 days or more (R4), and leaders' own overload (R5).
- **Priority:** `exceptionPriority` is deterministic and explainable: milestone impact, decision urgency, delay days, red project, age and affected items.
- **Grouping:** `groupInbox` merges several rules on one item, groups items held by one request, and groups date slips in one project. Individual items stay reachable.
- **Decision recorded vs problem resolved:** a decision on a rule exception whose condition persists is stored with `mode: 'monitor'` and listed under "Following up" (`splitInbox`, `selectFollowUps`) until the rule stops firing. Asks (R3) resolve once answered. Repeating a recorded decision is refused.

## 7. Decision outcomes

| Outcome | Consequence |
|---|---|
| Approve date | Committed date updated (DateChange), baseline kept |
| Recovery plan | Follow-up task for the responsible team lead (`Task.followUpOf`), notified |
| Request information | Question routed to the responsible person |
| Reassign / bring in | Ownership changed or linked task created, notified |
| Prioritise | Priority and action owner recorded |
| Hold / Resume | `holdProject` records `heldFromStage`; `resumeProject` restores it, or the stage chosen for seed ON_HOLD projects (never defaults to CE) |
| Reject / push back | Commitment kept; requester or owner and lead notified with the note |
| Gate Go / Conditional go / Hold / Recycle / Stop | Stored as `Decision.outcomeKind`; history shows the true outcome; Stop is head-only and terminal |

- Bulk actions (`decideExceptions`) report each failure.

## 8. Shared interaction components

- **`WorkItemDrawer`** (`src/features/workitem/`): header, details, dependencies, deliverable, history, and permission-aware primary and secondary actions.
- **`RaiseRequestButton`** (`src/features/project/LeadActions.tsx`): pre-fills project, stage and linked item.
- **Status and health:** `StatusBadge` kinds (`task`, `request`, `phase`, `decision`, `meeting`, `mom`, `rag`), plus `RULE_*` and `GATE_OUTCOME` maps in `src/design/domain.tsx`.
- **Toasts** for feedback. Refusals always say why.

## 9. Assumptions and deferred requirements

**Assumptions:**
- The amber threshold of 5 working days.
- Cross-team read-only visibility for team leads.
- The ledger is visible to department leads (so disputes work).
- Project Incharge is not a login.
- One template (RD-CYCLE-AC-v1).
- The scheduler is sequential within a stage.

**Deferred to Phase 03:** role-specific dashboard redesign.

**Deferred to Phase 04:** project creation flow, parallel and dependency scheduling (critical path), Gantt / timeline, template per product type, stage merging, deliverable evidence storage.

## Phase 04 note
Milestone impact is no longer sequential-only: stages with dependency edges use the scheduler (`docs/SCHEDULING_MODEL.md`), others keep the sequential model; `milestoneImpact.basis` says which. Deliverables, evidence and gate readiness: `docs/STAGE_GATE_WORKFLOW.md`. Hierarchy, templates and baselines: `docs/PROJECT_LIFECYCLE.md`.

## Phase 05 note
Demo data layer (`src/domain/demoData.ts`), scenario launcher and presenter guide (`src/app/scenarios.ts`, `src/app/Presenter.tsx`), corrective-work and evidence policies (`docs/STAGE_GATE_WORKFLOW.md`), and the approved-extension cascade (`docs/SCHEDULING_MODEL.md`) are described in `docs/PHASE_05_REPORT.md`.
