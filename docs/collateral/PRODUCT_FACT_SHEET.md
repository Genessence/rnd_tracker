# Amber R&D Control Tower: product fact sheet (POC)

Status: frontend-only proof of concept, branch `poc-build`, facts verified 1 Dec 2026. Demo date in the product: Tue 13 Oct 2026.

This sheet is the source document for client collateral. Every feature entry states what is actually implemented, where it lives, which screenshot and tests show it, the POC assumption behind it and what a production system would need. Nothing here describes a backend, real integrations, real sign-in or production readiness, because none of these exist.

**Data labels used throughout**
- **Historical (imported):** people, teams, projects, tasks, requests, decisions, lab history and deck KPIs taken from the client's R&D AC deck of 13 Oct 2026 (`seed/amber-rd-seed.json`) plus deterministic filler so counts match the deck. Not live.
- **Simulated demo data:** records added by `src/domain/demoData.ts` at every reset (flagged `demo: true` / `source: 'demo'`, shown with a "Demo" or "Demo scenario" tag). Illustrative, not client data.
- **Simulated integration:** anything standing in for Teams, Outlook, transcripts, AQMS, Teamcenter or document storage carries a "Simulated" tag on screen.

Screenshots are in `docs/collateral/screenshots/` (index: `docs/collateral/SCREENSHOT_INDEX.md`). Test files are under `tests/` (Vitest) and `tests/e2e/` (Playwright).

---

## 1. Product name

**R&D Control Tower** (shown as "R&D Control Tower" beside the Amber mark in the sidebar). Working title in documents: "Amber R&D Control Tower POC".

## 2. Purpose

A single shared view of R&D project work, cross-department dependencies, date commitments, delays and stage-gate approvals, so that:
1. blockers on other teams are tracked with a committed date (client goal rank 1);
2. no date changes silently (rank 2);
3. the R&D head sees exceptions only (rank 3);
4. engineers can update quickly (rank 4); reminders (rank 5) and MOM capture (rank 6) follow.

Priorities come from Amber's design questionnaire answers of 26 Nov 2026. The POC demonstrates the workflow; it is not a working system.

## 3. Manufacturing R&D context

- Air-conditioning product development at Amber: RAC, CAC Tower & Cassette, Ductables, Air Purifier & Water Dispenser, Structure (tooling), Electronics, plus DQA, Sourcing, Plant PPC, Lab and others as supporting departments.
- Projects follow the R&D cycle template RD-CYCLE-AC-v1: CE → Proto → DV → PP → MP (137 activities). Tooling and lab/infrastructure work run as projects with simpler tracks.
- Work frequently waits on other departments (software from Electronics, validation sign-off from DQA, parts from Sourcing, lab slots). The client's 13 Oct deck counted 206 open tasks, 42 overdue and 91 waiting on other teams.
- Departments outside R&D do not log in (questionnaire Q17); R&D records their steps "on behalf".

## 4. Personas

Switched with the persona switcher at the foot of the sidebar (`src/app/personas.ts`). There is no sign-in.

| Persona | Name in demo | Home route | Question the home screen answers |
|---|---|---|---|
| R&D head | Mahender Kumar | `/tower` | What requires my decision? |
| RAC team leader | Satbir Singh | `/team/rac` | What is stopping my team? |
| RAC engineer | Jatin Sharma | `/my-day` | What do I work on today? |
| Electronics software lead (supporting R&D lead) | Dhiraj Gupta | `/team/electronics` | What have we committed to other teams? |
| DQA approver (gates) | DQA Lead | `/approvals` | What needs quality approval? |
| Lab lead (test slots) | Deepak Kumar | `/labs` | Which test slots are free or in conflict? |
| Management (view only) | Management | `/portfolio` | Are projects delivering to plan? |

Note: README.md still lists "DQA Lead / Sourcing Lead → Requests" and Dhiraj → `/requests`; the code above is authoritative.

## 5. Role responsibilities

Implemented as a simulated permission matrix in `src/domain/access.ts` (`check()`, `CHECKS` table), applied at five levels: navigation (`src/app/nav.ts`), routes (`canAccessRoute` + `Guard` in `src/app/App.tsx`), components (hide/disable with reason), store actions (`src/store/store.ts`) and simulated services (`src/sim/teams.ts`). A refused action changes nothing, sends nothing, logs nothing and shows one warning with the reason.

| Role | Main responsibilities in the POC |
|---|---|
| R&D head | Final gate decision (Go, Conditional go, Hold, Recycle, Stop); approves stage skip/merge and rebaseline; approves date changes past a milestone or on red projects; decides routed exceptions; can act on any team |
| Team lead | Creates projects for own team; assigns and reassigns; approves normal date extensions; requests gate review; co-approves CE / Proto / Tooling gates; accepts or counters dates from other teams; confirms receipt |
| Engineer | Updates own items; moves forecast with a reason; raises blockers and requests; submits deliverables and evidence; completes work |
| Supporting R&D lead | Acknowledges, proposes, revises and delivers incoming requests; allocates internal support work |
| DQA approver | Reviews deliverables (approve / return with observation); co-approves DV / PP / MP gates; can dispute ledger bookings against DQA |
| Lab lead | Books, moves, completes and cancels lab slots |
| Management | View, filter, search and export only; every mutation refused |

- Source: `src/domain/access.ts`, `src/app/nav.ts`, `src/app/personas.ts`, `docs/WORKFLOW_ARCHITECTURE.md` §2.
- Screenshots: `36_mobile_navigation.png` (role menu), `11_management_portfolio.png` (view-only menu), `10_dqa_approvals.png` (DQA menu).
- Tests: `tests/workitems.test.ts` (simulated permissions), `tests/phase05-permissions.test.ts`, `tests/nav-p3.test.ts`, `tests/e2e/phase02.spec.ts` (non-head cannot act on the head inbox; management cannot mutate through simulated services), `tests/e2e/navigation.spec.ts`.
- POC assumptions: team leads see other teams' projects read-only (client left Q22 blank); Project Incharge is a project field, not a login; DQA sees the ledger so it can dispute.
- Production would require: real identity (SSO), server-side authorisation on every API call, audit of who acted, and client confirmation of the visibility rules.

## 6. Project hierarchy

| Level | Representation |
|---|---|
| Product family | `Project.productFamily` (text) |
| Mother project / programme | `Programme` (store slice `programmes`) |
| Model / development project | `Project` with `programmeId`, `modelName`, `capacity`; or `variantOfProjectId` |
| Stage | `Project.stage` + `Project.stagePlan[]` |
| Activity group / activity | `PlanActivity.subStage` / `PlanActivity` |
| Execution task | `Task` (`activityId` links a child task; never counted as scope) |
| Support request | `Request` (`affects[]` lets one request serve several projects) |

- Implemented: the programme page `/programmes/:id` lists models, shared blockers and an overall status computed as worst model health plus earliest slipping milestone (`programmeRollup`), deliberately not an average.
- Imported projects stay standalone; none was moved into an invented hierarchy. The only programme, "Top Discharge ODU" (`prg-tdodu`, models 3.0 TR and 5.0 TR Cool Only), is simulated demo data derived from the client's reference NPD dashboard.
- Source: `src/domain/types.ts`, `src/domain/templates.ts`, `src/domain/milestones.ts`, `src/features/programme/ProgrammePage.tsx`.
- Screenshots: `21_mother_project.png`, `22_shared_dependency.png`.
- Tests: `tests/lifecycle-p4.test.ts` (programme and shared support), `tests/workspace-p4.test.ts` (programme page), `tests/e2e/phase04.spec.ts` (Scenario D, test A).
- Production would require: client taxonomy of product families, programme customers, and a decision on whether variants inherit or own their baseline.

## 7. Manufacturing stages

- NPD rail: CE, Proto, DV, PP, MP. Tooling track: Design, Trial, Approval. Infra track: Plan, Execute, Commission. Plus On hold and Stopped states.
- Stage names only from `STAGE_LABEL` (`src/design/domain.tsx`); rendered by `StageRail` with visible labels and segment states (completed, current, upcoming, skipped, held, stopped).
- Stage moves only through the gate engine (§16). There is no drag-and-drop anywhere.
- Source: `src/domain/templates.ts`, `src/domain/gate.ts`, `src/design/domain.tsx`.
- Screenshots: `13_projects_board.png`, `15_project_overview.png`.
- Tests: `tests/project-views.test.ts` (labelled StageRail), `tests/wizard-p4.test.ts` (StageRail with a stage plan), `tests/e2e/projects-board.spec.ts`.
- POC assumption: tooling and infra steps and their activities are placeholders, not client data.

## 8. Project types

Four templates in `src/domain/templates.ts`, each versioned:

| Template | Basis | Status |
|---|---|---|
| FULL_NPD | RD-CYCLE-AC-v1 from the seed, unchanged (137 activities) | Client data |
| VARIANT | FULL_NPD activities; Proto skip proposed by default (needs head approval) | Client rule, POC configuration |
| TOOLING | Design, Trial, Approval with two placeholder activities each | POC placeholder |
| INFRA | Plan, Execute, Commission with placeholder activities | POC placeholder |

- Unresolved: the client workbook has 104 three-level activities, RD-CYCLE-AC-v1 has 137; recorded as `TEMPLATE_ACTIVITY_DISCREPANCY` and shown "To confirm". No activities were invented.
- Tests: `tests/lifecycle-p4.test.ts` (template registry).
- Production would require: client-approved templates per product type, final deliverable checklists, and a template administration process.

## 9. Project creation workflow

- **Implemented:** six-step "New project" wizard (Details, Models, Workflow, Milestones, Team, Review) with Save draft and Publish. Drafts are excluded from every view, metric and rule and appear only in a Drafts panel. Publishing builds the plan, stage plan and baseline v1, records template id and version, notifies assigned engineers and raises head asks for proposed stage skips/merges. A target date earlier than the template allows is refused with the gap in working days; the schedule is never compressed silently. Unassigned activities stay unassigned. Draft editing keeps "<mother> · <model>" naming.
- Source: `src/features/project/create/`, `src/domain/templates.ts`, `src/domain/milestones.ts`, store actions `createProjectDraft`, `updateProjectDraft`, `publishProject` (`src/store/store.ts`).
- Screenshot: `25_project_creation.png` (step 1 of 6, "Inverter ODU 2027 platform", Amber CBU, Full NPD).
- Tests: `tests/lifecycle-p4.test.ts` (creation: drafts and publishing), `tests/wizard-p4.test.ts`, `tests/phase05-fixes.test.ts` (model draft editing), `tests/e2e/phase04.spec.ts` (A: mother project with two models through the wizard), `tests/e2e/phase05.spec.ts` (Scenario 05 start).
- POC assumptions: planned days per stage from the template; Mon–Fri calendar, no holidays.
- Production would require: a persisted project register, approval of new projects if Amber wants it, holiday calendars, and integration with any existing project codes (e.g. Teamcenter, not integrated).

## 10. Activity execution

- **Implemented:** one read model of work (`WorkItem`) over plan activities and tasks (`src/domain/workitems.ts`); never stored, so every screen shows the same dates and status. Status To do / In progress / Blocked / Completed; overdue derived from dates. One shared `WorkItemDrawer` (`src/features/workitem/`) opened from My Day, Team, Projects, the plan, the Tower and Requests. Quick add, one-click Complete (refused while a blocking request is open), Start / Resume, Reopen (undo clears the actual date), priority (Urgent / High / Normal / Low, manual), reassign, Move forecast, Change commitment, Raise request, structured history ("To do → In progress").
- My Day groups each item once: Completed today > Blocked > Overdue > Today > Upcoming.
- Team tasks: Overdue / Today / This week / This month / All windows; filters for project, stage, assignee, status, priority, unassigned.
- Source: `src/domain/workitems.ts`, `src/features/myday/*`, `src/features/team/*`, `src/features/workitem/*`, `src/store/ui.ts` (`openWorkItem`).
- Screenshots: `06_engineer_my_day.png`, `07_work_item_drawer.png`, `04_team_tasks.png`, `16_project_activities.png`.
- Tests: `tests/workitems.test.ts`, `tests/myday-p3.test.ts`, `tests/drawer-p3.test.ts`, `tests/workitem-ui.test.ts`, `tests/team-p3.test.ts`.
- POC assumption: deck KPIs (open, overdue, due this week, waiting) stay task-based because they are compared with the 13 Oct deck; at reset they read 208 open (deck 206 + 2 demo tasks), 42 overdue, 61 due this week, 91 waiting.
- Production would require: server persistence, concurrency handling, notifications by real channels, and mobile access beyond the responsive layout.

## 11. Dependency management

Two kinds of dependency are implemented.

**Cross-department requests** (`src/domain/requests.ts`, store request actions):
- Lifecycle: raised → acknowledged → date proposed → accepted → delivered → receipt confirmed (or countered, revised, receipt rejected, cancelled). `requestPhase()` is the single definition of state.
- A proposed date is not a commitment. Only an accepted commitment constrains the schedule; changing it needs a reason and a booked department and writes a ledger entry.
- Supporting leads can allocate internal support work (`allocateSupportWork`), which counts in their workload, never in the requesting project's scope.
- Shared requests: `Request.affects[]` (e.g. `req-tdodu-sw` affects both Top Discharge ODU models). Shared receipt policy (POC): the primary consumer's team confirms receipt for all consumers.
- Departments outside R&D are recorded on behalf ("entered by X for DQA").

**Activity dependencies** (`src/domain/schedule.ts`):
- Explicit finish-to-start edges with optional lag and stable references; never inferred from row order or titles. Validation, cycle detection with the cycle path, deterministic topological order, forward/backward pass on a Mon–Fri calendar, float, critical path (only for stages with a complete graph), driving root cause.
- The only graph is an illustrative DV graph (33 activities, 37 edges, `src/domain/demoDependencies.ts`) applied to FULL_NPD projects and shown with "Demo dependency graph" (`DEMO_GRAPH_NOTE`). It is not client-approved; RD-CYCLE-AC-v1 has no usable dependency data.

- Screenshots: `09_request_negotiation.png`, `29_incoming_request_detail.png`, `08_support_workspace.png`, `22_shared_dependency.png`, `28_project_requests.png`, `17_project_gantt.png`.
- Tests: `tests/requests.test.ts`, `tests/schedule-p4.test.ts`, `tests/schedule-integration-p4.test.ts`, `tests/scenario.test.ts`, `tests/team-p3.test.ts` (supporting R&D lead), `tests/e2e/phase05.spec.ts` (Scenario 03), `tests/e2e/phase04.spec.ts` (B, Scenario D, proposed-date acceptance).
- Production would require: client-validated dependency data per template, other relationship types if needed (only FS is implemented), resource calendars, and a decision on how external departments enter their own dates (they do not log in today).

## 12. Commitment management

| Date | Meaning | Changes by |
|---|---|---|
| Baseline | Original approved plan | Never by routine operations; only a head-approved rebaseline (new version, v1 kept) |
| Committed | Current accepted promise | Approved date extension (team lead normally; head past the milestone or on a red project), head "accept new date", accepted request commitment |
| Forecast | Owner's current expectation | `moveForecast` with a mandatory reason code and booked department; request propagation; plan cascade |
| Actual | Verified completion | Completion; cleared by reopen |

- Reason catalogue includes the client's additions: certification/BIS, customer approval pending, tooling, firmware/software, resource on leave, plus supplier/material, test failure, design change, waiting on department, capacity, scope, lab slot.
- Phase 05: an approved activity extension now propagates to successors through `propagatePlan` (dependency engine where in a graph, sequential cascade otherwise); followers carry `originId`; baselines, successor commitments, done work and parallel branches are untouched.
- Source: `src/domain/rules.ts` (`propagatePlan`, `dateChangeApprover`), `src/domain/health.ts`, store `moveForecast`, `raiseAsk`, `applyExtension`.
- Screenshots: `07_work_item_drawer.png` (baseline / committed / forecast / actual), `03_team_workspace.png` ("Approve 15 Oct" date extension), `15_project_overview.png` (stage milestones table).
- Tests: `tests/dates.test.ts`, `tests/drawer-p3.test.ts` (activity commitment change), `tests/phase05-fixes.test.ts` (approved activity extension), `tests/lifecycle-p4.test.ts` (milestones and baselines), `tests/e2e/smoke.spec.ts` (engineer asks, team lead approves, head never sees it).
- POC assumption: committed-date change needs TL approval; head only past the milestone or on a red project (client answer); the amber threshold of 5 working days is a POC value (client left it blank).

## 13. Delay attribution

- **Implemented:** every date change is a `DateChange`. Knock-on changes carry `originId`. The Delay ledger (`/ledger`) shows separately: revisions recorded, gross activity-days lost (every later move, knock-ons included), root-cause days (changes without `originId` only), net milestone variance, and the department with most days booked. Charts by reason and by department (click a bar to filter), delivery scorecard by department, periods All / Last 30 / Last 7 days counted back from the demo date. The booked department's lead can dispute a booking; the head upholds or rejects.
- Source: `src/domain/ledger.ts`, `src/domain/metrics.ts`, `src/features/ledger/LedgerPage.tsx`.
- Screenshot: `23_delay_ledger.png` (at reset: 42 revisions, 297 activity-days lost, 262 root-cause days, 98 d net milestone variance, 124 d booked to Purchase / Sourcing).
- Tests: `tests/dates.test.ts` (delay ledger), `tests/schedule-p4.test.ts` (net vs gross), `tests/e2e/phase05.spec.ts` (Scenario 01).
- POC assumptions: ledger figures at reset combine imported deck history and simulated demo records; they are not measured Amber performance and must not be quoted as such. Ledger visibility for department leads is a POC choice (client left it blank).
- Production would require: an agreed attribution policy, dispute workflow ownership, and audit retention.

## 14. Exception management

- **Implemented:** rules R1–R6 (client) and R7 (POC: overdue and not re-forecast) in `src/domain/rules.ts`. Routine work stays with owner and team lead; the head receives explicit asks, gate reviews, milestone breaches, R1 on red projects, stale items (R4) and leaders' overload (R5). Deterministic priority (`exceptionPriority`); grouping (`groupInbox`) of several rules on one item, items held by one request and slips in one project. Titles in business language from `describeException` (`src/domain/describe.ts`); rule ids only in technical details. Decision actions from `actionsFor`: approve date, recovery plan, request information, reassign/bring in, prioritise, hold/resume, reject. A recorded decision whose cause persists moves to "Following up" until the rule stops firing, then "Resolved".
- Control Tower KPI strip: Needs action, Following up, Red projects, Gate reviews; each opens the list it counts with the same number.
- Source: `src/domain/rules.ts`, `src/domain/describe.ts`, `src/features/tower/TowerPage.tsx`, `src/features/tower/DecisionDrawer.tsx`.
- Screenshots: `01_head_control_tower.png` (29 needs action, 1 following up, 15 red, 1 gate review), `02_head_decision_detail.png`, `27_recovery_follow_up.png`.
- Tests: `tests/domain.test.ts` (rules R1-R6), `tests/decisions.test.ts`, `tests/tower-p3.test.ts`, `tests/scenario.test.ts`, `tests/e2e/phase02.spec.ts`.
- POC assumptions: which escalation list is authoritative is open (5 in the PDF, "all 6" in the questionnaire, 7 in the POC); R4 adds the head after 7 more days and R6 informs the raising TL per questionnaire.
- Production would require: scheduled rule evaluation on a server, real notifications/escalation e-mails, and client sign-off on thresholds.

## 15. Deliverables

- **Implemented:** gate activities (approval and documentation activities of each stage; POC assumption) carry `PlanActivity.deliverable`: mandatory flag, status (Pending → Submitted → Approved / Returned), revision, evidence metadata, reviewer, observation, history. Execution completion is separate from technical approval.
- Evidence is a sample document from a fixed list, a file reference (only name, size and type kept; never the file) or a link (never fetched). Tagged Simulated.
- Phase 05 evidence management: remove or replace evidence; evidence already submitted is marked superseded and kept under History ("withdrawn evidence kept on record"); refused under review or after approval; expandable revision history.
- Corrective work: a return needs an observation and creates one corrective child task for the owner; a further return updates it (no duplicate); resubmitting never closes it; owner can "Confirm corrected"; approval of the resubmission auto-closes any open corrective task.
- Imported gate items already done at seed time show "Approved before tracking" with the note "imported historical record, no evidence on file". No historical evidence is invented.
- Source: `src/domain/deliverables.ts`, `src/features/gate/DeliverablesPanel.tsx`, store `addEvidence`, `removeEvidence`, `replaceEvidence`, `submitDeliverable`, `reviewDeliverable`.
- Screenshots: `18_project_deliverables.png`, `31_deliverable_review.png`, `19_stage_gate.png`.
- Tests: `tests/deliverables-p4.test.ts`, `tests/phase05-fixes.test.ts` (corrective work and evidence), `tests/e2e/phase04.spec.ts` (C), `tests/e2e/phase05.spec.ts` (Scenario 02).
- Production would require: real document storage with version control (or AQMS / Teamcenter integration), virus scanning, retention rules, final checklists per stage and a client decision on "tick vs file" (left blank).

## 16. Stage-gate approvals

- **Readiness** (`gateReadiness`, `src/domain/gate.ts`): ready only when every mandatory deliverable is done **and** approved and there is no critical blocker; returns the exact missing list. 100 % progress is not readiness. `requestGate` is refused with that list.
- **Co-approval:** team lead for CE / Proto / Tooling; DQA for DV / PP / MP (POC matrix); then the R&D head decides. A co-approver's return closes the review as returned; the project is not put on hold.
- **Head decisions:** Go (closes stage, actual = Go date, advances to next applicable stage), Conditional go (one accountable follow-up task per condition; cannot bypass unapproved mandatory deliverables), Hold / Resume (restores the held stage), Recycle (head picks deliverables to return for rework with `ReworkPicker`; selected items become Returned, others keep approval, stage stays, rework task linked to the gate), Stop (head only, terminal).
- Stage skip/merge and rebaseline are head asks (`STAGE_CONFIG`, `REBASELINE`); a skipped stage is never shown as completed.
- Approval history (`gateTimeline`) lists request, co-approval/return, resubmission, head decision with its true outcome, conditions and progression.
- Workspace: "Inspect stage" in the project header is the single stage inspector and does not change the lifecycle; Hold/Resume sits in the header.
- Source: `src/domain/gate.ts`, `src/features/gate/GateWorkspace.tsx`, `src/features/gate/ReworkPicker.tsx`, `src/features/approvals/*`.
- Screenshots: `19_stage_gate.png` (MEI 36K DV ready, waiting for DQA), `20_gate_history.png` (5.5TR Inv Duct after head Go, moved to PP), `10_dqa_approvals.png`.
- Tests: `tests/gate-p4.test.ts`, `tests/approvals-p3.test.ts`, `tests/decisions.test.ts` (gate outcomes in history), `tests/phase05-fixes.test.ts` (Recycle), `tests/phase05-permissions.test.ts` (gate decisions), `tests/e2e/projects-board.spec.ts` (stage moves only through TL → DQA → head Go), `tests/e2e/phase05.spec.ts` (Scenario 02).
- Requires client confirmation: final checklists per stage, co-approver matrix, conditional-go policy, whether all open activities must close before a gate (POC: warning only), reopening of stopped projects, structured DQA observations.

## 17. Project views

- **Implemented:** one data source (`useProjectRows()`) rendered three ways, all with the same filtered rows: List (sortable), Board (columns CE, Proto, DV, PP, MP, Tooling, Infra, On hold, Stopped; read-only cards; no drag-and-drop) and Timeline (stage segments from the stage plan or "No schedule" with the stored milestone diamond; Week / Month / Fit). Filters in the URL survive view switching and reload. View choice is a per-viewer localStorage preference.
- Project workspace `/projects/:id` with tabs Overview, Activities, Timeline (Gantt: baseline ghost bars, forecast bars, committed ticks, actual markers, real dependency links, driving path for complete stages only, no drag-to-reschedule), Requests, Deliverables, Gates, History.
- Health only via `projectHealth()`: calculated, override (beside, not replacing), deck (when no dated work; shown as "13 Oct deck"), on hold, stopped. A project with no schedule is never shown green or 0 % done.
- Source: `src/features/project/views/`, `src/features/project/workspace/`, `src/features/timeline/`, `src/domain/health.ts`.
- Screenshots: `12_projects_list.png`, `13_projects_board.png`, `14_portfolio_timeline.png`, `15_project_overview.png`, `16_project_activities.png`, `17_project_gantt.png`, `11_management_portfolio.png`.
- Tests: `tests/project-views.test.ts`, `tests/projects-metrics.test.ts`, `tests/timeline-p4.test.ts`, `tests/workspace-p4.test.ts`, `tests/e2e/projects-board.spec.ts`, `tests/e2e/phase04.spec.ts` (D).

## 18. Resource management

- **Implemented:** workload in points (S1 / M2 / L4) against a weekly capacity of 10 per person (`personLoadSummary`); "No work logged" instead of idle; shown in every assign picker. Workload member panel lists a person's open work with per-item reassign. R5 overload → head "Ask lead to rebalance" creates a follow-up for the team lead. Nothing is reassigned automatically; every change is logged.
- Source: `src/domain/resources.ts`, `src/domain/metrics.ts`, `src/features/team/*`.
- Screenshots: `05_team_workload.png`, `30_resource_allocation.png`.
- Tests: `tests/resources-p4.test.ts`, `tests/team-p3.test.ts` (workload).
- POC assumptions: capacity 10 points per person per week and point sizes are POC values; engineers the 13 Oct deck lists as "no tasks logged" are given no demo work.
- Production would require: real capacity data (leave, part-time, shared engineers), team calendars and client-agreed sizing.

## 19. Laboratory capacity

- **Implemented:** `/labs` with Psy Lab 3, 4/5, 6 and 7; a two-week working-day grid (one test per lab per day, labelled "Demo availability"); bookings with states Requested / Booked / Completed / Cancelled linked to real projects and activities; conflicts shown up front ("Overlaps …"); only the next free slot is offered; overlapping or moving into a taken slot is refused by the store. Moving a slot past the linked work's date goes through the date engine with reason LAB_SLOT booked to Lab. Lab history panel shows the 13 Oct deck figures (Sep booked, Sep loss, Oct tests) as historical facts.
- Source: `src/domain/labs.ts`, `src/features/labs/LabsPage.tsx`.
- Screenshot: `24_lab_capacity.png`.
- Tests: `tests/labs-p4.test.ts`, `tests/e2e/phase05.spec.ts` (Scenario 04).
- POC assumptions: availability and bookings are simulated demo data; real lab calendars, maintenance windows and multi-test capacity are not modelled.
- Production would require: a real lab booking source or integration, lab capacity rules per facility, and owner sign-off.

## 20. Meeting workflows

- **Implemented:** Schedule meeting from a project or stage → auto agenda from shared state (milestone with slip, pending decisions, blockers) → "Schedule & send invite" (e-mail to the in-app Outbox, fake Teams link `https://teams.microsoft.com/l/meetup-join/DEMO-…`) → "Simulate: meeting ended" loads the fixed sample transcript `seed/demo-meeting-transcript.vtt` (only for the MHI DV scenario) → Draft MOM with decisions and actions, each linked to its transcript line, editable owner and date → Publish creates tasks (re-publishing is refused, so no duplicates). Other meetings use manual or uploaded MOMs (`UploadMom.tsx`). A live "Project review" panel shows stage, milestone, forecast, open blockers and pending decisions.
- The MOM draft is produced by fixed rules, not by AI or a language model.
- Source: `src/sim/teams.ts`, `src/features/meetings/*`, `src/sim/mailer.ts`, `src/features/outbox/OutboxPage.tsx`.
- Screenshots: `26_meeting_review.png`, `32_mom_action_workflow.png`.
- Tests: `tests/sim.test.ts` (simulated Teams), `tests/reporting-p4.test.ts` (project reviews, MOM publishing), `tests/domain.test.ts` (uploaded MOM), `tests/e2e/phase02.spec.ts`.
- Production would require: Microsoft Graph integration for calendar, Teams meetings and transcripts (with consent and tenant policy), real e-mail delivery, and a reviewed transcript-to-MOM method.

## 21. Reporting

- **Implemented:** weekly review export scoped to the viewer's visible projects, generated in the browser: CSV (opens in Excel; labelled CSV, not Excel) and PowerPoint (`pptxgenjs`). Tables: projects (committed / forecast / variance), stage milestones, root-cause delays, major blockers, pending decisions, gate readiness, meeting actions, reviews in 15–30 days. Management Portfolio reports: projects by team and stage, upcoming milestones, root-cause delays by department, blocker ageing, commitment reliability, on-time trend, each with a no-data state. Tower "Portfolio metrics" compares current counts with the 13 Oct deck. Simulated 08:30 digest e-mail with reply buttons in the Outbox.
- Source: `src/features/export/weeklyExport.ts`, `src/features/portfolio/PortfolioPage.tsx`, `src/domain/metrics.ts`, `src/sim/jobs.ts`.
- Screenshots: `11_management_portfolio.png`, `01_head_control_tower.png` (Export button), `23_delay_ledger.png`.
- Tests: `tests/reporting-p4.test.ts` (weekly export), `tests/store.test.ts` (weekly export Q5), `tests/projects-metrics.test.ts`.
- Production would require: scheduled server-side report generation, a reporting store or BI feed (the client has mentioned Microsoft Planner and Power BI; positioning is an open question), and native .xlsx if required.

## 22. Demonstration capabilities

- **Presenter menu** (`src/app/Presenter.tsx`): Demo scenarios (Load scenario…, Presenter guide), Demo clock (date picker, +1 day, +1 week, Run 08:30), Reset demo… (confirm dialog; view preferences kept), Developer utilities (Simulated outbox, My Day in a phone frame, Styleguide, Debug).
- **Scenarios** (`src/app/scenarios.ts`): loading asks for confirmation, performs a deterministic reset plus optional prepared snapshot, switches persona and route and opens the guide. Step ticks are computed from state, not from clicks; talking points have no tick.

| # | Scenario | Start persona | Steps (verified) |
|---|---|---|---|
| 01 | Cross-department delay (SAC 12K 5S H&C) | RAC team leader | 14 (12) |
| 02 | Manufacturing stage gate (prepared SAC snapshot) | RAC engineer | 8 (7) |
| 03 | Shared model dependency (Top Discharge ODU) | RAC team leader | 8 (6) |
| 04 | Resource and lab bottleneck | Lab lead | 6 (3) |
| 05 | New product development | RAC team leader | 6 (2) |

- Global search (Ctrl K), notifications bell, demo date in the header, responsive layout down to 390 px with a drawer menu.
- Screenshots: `33_presenter_menu.png`, `34_demo_scenario_launcher.png`, `35_presenter_guide.png`, `36_mobile_navigation.png`.
- Tests: `tests/e2e/phase05.spec.ts` (presenter/reset/repeatability, Scenarios 01–05), `tests/phase05-permissions.test.ts` (demo data integrity), `tests/e2e/smoke.spec.ts` (Ctrl+K), `tests/collateral/sweep.spec.ts` (16 routes × 6 widths, no page overflow, no console errors).
- Scenario 05's wizard flow is covered by `tests/e2e/phase04.spec.ts` test A rather than by the scenario's own ticks.

## 23. Frontend POC architecture

- React 18 + TypeScript + Vite; Zustand store persisted to `localStorage` (`src/store/store.ts`); HashRouter; Tailwind with semantic tokens and an in-house design system (`src/design`, live reference `#/styleguide`); Radix primitives; date-fns; recharts (ledger); pptxgenjs (export).
- Domain logic is pure TypeScript in `src/domain` (rules, scheduler, generator, ledger, gate, deliverables, requests, workitems, health, labs, resources, templates, access) with Vitest tests. UI never computes rules itself.
- "Today" is always `demoToday` from the store (default 2026-10-13). Determinism via a seeded PRNG (`src/lib/prng.ts`); no `Math.random` at runtime.
- Simulated services in `src/sim/` (clock, 08:30 jobs, mailer → Outbox, notifications, Teams). All e-mail HTML is escaped (`src/lib/html.ts`); seed e-mails are fake (`*.demo@example.com`).
- Route-level lazy loading (React.lazy + Suspense); route and root error boundaries (`src/app/ErrorBoundary.tsx`: Reload page / Return to workspace / Reset demo data).
- Persistence: older saves are merged field by field; malformed fields fall back individually; Reset demo is deterministic.
- `npm run build` produces static files that work from any host.
- Verified 1 Dec 2026: type-check clean; build passes (main chunk 713 kB, ledger chunk 401 kB; Vite size warning accepted); Vitest 263 tests in 30 files pass; Playwright 29 pass; visual sweep clean.

## 24. Production implementation considerations

Not built; listed so that nobody mistakes the POC for them.

| Area | What production would need |
|---|---|
| Backend and data | Application server and database, API with server-side validation of every rule now in `src/domain`, migrations, backup |
| Identity and access | SSO (e.g. Entra ID), role mapping, server-side authorisation, audit trail of every action |
| Integrations | Microsoft Graph for Teams meetings, calendars, transcripts and Outlook mail; AQMS and Teamcenter for deliverables and documents; lab booking systems; any ERP/sourcing data |
| Documents | Real evidence storage with versions, retention and access control |
| Scheduling | Holiday and team calendars, client-validated dependency data, server-side recalculation |
| Notifications | Real e-mail/Teams delivery, digests and escalations on a schedule |
| Reporting | Scheduled exports, BI feed, native Excel if required |
| Operations | Hosting, monitoring, security review, performance testing at Amber's data volume, support model |
| Policy | Client confirmation of every item in §25 |

## 25. Known limitations

- Frontend only: one browser's `localStorage`; no sharing between users or devices; clearing site data loses changes.
- No authentication or security; the persona switcher is not sign-in.
- All integrations are simulated (Teams links, Outlook e-mails, transcripts, AQMS / Teamcenter by name only, evidence storage).
- Data is the 13 Oct 2026 deck (historical, imported) plus simulated demo records; no live data.
- Only finish-to-start dependencies; only the DV stage has a (demo, not client-approved) graph; critical path only where a stage graph is complete; no resource levelling; Mon–Fri calendar without holidays.
- Tooling and infra activities are placeholders; mandatory deliverables per stage are a POC assumption; 104-vs-137 activity count unresolved.
- Lab availability is simulated (one test per lab per working day).
- MOM drafting uses one fixed sample transcript and simple rules.
- Export is CSV and PPTX, not native .xlsx.
- Open client questions: amber threshold days, TL visibility of other teams, ledger visibility, Project Incharge / PMO role, tick vs file for deliverables, template per product type, authoritative escalation list, co-approver matrix, conditional-go policy, stage-merge rules, stopped-project reopening, positioning against Microsoft Planner / Power BI.
- Known display issues at capture time: see `docs/collateral/SCREENSHOT_INDEX.md` notes (03 / 25 "Recovery plan" label on a corrective task; 20 "Previous decisions" date).

## Phase 05.1 update

- **Appearance:** Light / Dark / System (sidebar), a per-browser preference; one token set with a dark variant (`src/design/tokens.css`, `src/app/theme.ts`). INTERACTIVE.
- **Semantic colour:** success (on track, completed, approved), warning (at risk, pending), danger (delayed, overdue, overload), info (in progress, current), neutral (on hold, unknown, no schedule); contrast measured in both themes (`docs/PHASE_05_1_REPORT.md` §14). Unknown health is never green; stage completion is green only when the stage plan records it.
- **Dashboard** (`#/dashboard`, `src/features/dashboard/*`): Overview, Delivery, Dependencies, Resources, Governance for the head, team leads (own team), supporting leads and Management (home). Every figure derives from shared state; drill-downs open lists with the same counts; no historical trends are invented (no-data states). Definitions: `docs/DASHBOARD_ANALYTICS.md`; relocation: `docs/KPI_INVENTORY.md`. Tests: `tests/phase051.test.ts`, `tests/e2e/phase051.spec.ts`. Screenshots: `phase05_1/03–07, 21`.
- **Control Tower** is decision-first: a Needs action banner counted from the grouped queue, Needs action / Following up / Resolved, then the inbox. Portfolio analytics moved to the Dashboard; the Portfolio is project exploration only.
- **Action banners** on Team workspace, My Day, Approvals and Labs (`src/features/banners.ts`); none for Management.
- **Production consideration:** user-level appearance preference would be stored with the user profile; analytics would need a reporting store with history for trends.
