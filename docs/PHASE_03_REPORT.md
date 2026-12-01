# Phase 03 report: role-based workspaces, user experience and project visualisation

Date: 30 Nov 2026 · Branch `poc-build` (uncommitted, as instructed; it sits on the uncommitted Phase 01 and 02 work).
References: `docs/ROLE_EXPERIENCES.md`, `docs/PROJECT_VIEWS.md`, `docs/WORKFLOW_ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`.

> **Status of this report:** final. Build, unit tests (146), Playwright (14) and the visual sweep are all complete and green. The first version of this report was written while the Playwright run was still going; this version records its results, the two app bugs it found and the fixes for them.

## 1. Executive summary

Every persona now lands on a workspace built around its job:
- **R&D head:** decision-first Control Tower.
- **Team lead:** operational Team workspace.
- **Engineer:** simple My Day.
- **Supporting R&D lead:** the same workspace with incoming commitments first.
- **DQA:** a dedicated Approvals queue.
- **Management:** a read-only Portfolio.

Projects gain a labelled stage indicator and a List / Board switcher. One shared project collection drives Projects, Portfolio, the Team portfolio and the Tower's stage board. The board has no drag-and-drop, so stages move only through the gate engine, and a project changes column by itself after the head's Go.

The shared work-item drawer gains priority, before → after history, commitment changes for plan activities, and the toast-Undo fix. Navigation is role-specific inside the unchanged left sidebar.

- **Build:** passes.
- **Unit tests:** 146 / 146 (up from 97).
- **Playwright:** 14 / 14 (up from 8), including the full cross-role scenario and the List → Board → gate → next column scenario, all through the UI.
- **Visual sweep:** 66 captures (13 views at five widths, plus the mobile navigation drawer): no page overflow, no console errors, sidebar present everywhere.

## 2. Workstream 3A: R&D head Control Tower

Files: `src/features/tower/TowerPage.tsx`, `DecisionDrawer.tsx`, and the new pure `src/domain/describe.ts`.

- **KPIs:** Needs action, Following up, Red projects, Gate reviews. Each opens its filtered list, and the count equals that list's length (tested).
- **Views:** Needs action (filters All / Milestone risk / Date approvals / Gate reviews / Resource intervention / Other decisions), Following up, Resolved, Red projects.
- **Business-language titles** (`describeException`), for example:
  - "DV closures delayed by 7 days"
  - "Electronics workload above capacity"
  - "Date extension: … to 20 Oct"
  - "Gate review: MHI 2028 · DV"
- Rule IDs appear only under the drawer's technical details.
- **Compact rows** (Phase 02 grouping and priority kept): title, project, team and owner, milestone, delay, age, status.
- **Decision drawer:** issue, decision requested, project, stage, committed vs forecast milestone, variance, responsible person, supporting department, linked request and phase, latest delay reason, affected work items, previous actions.
  - Only relevant actions are offered (`actionsFor`), all through existing `decideException` paths.
- **Following up:** decision recorded, follow-up owner and task, current blocker, milestone, status.
- **Resolved:** history with drill-down to the project and work item.
- **Portfolio metrics** (collapsed): the client's other numbers (open, overdue, due this week, waiting, needs head, red against the deck, reviews in 15–30 days, MOM actions, date changes, top blockers, heatmap, workload).

## 3. Workstream 3B: Team lead workspace

Files: `src/features/team/TeamPage.tsx`, `model.ts` (pure), `panels.tsx`.

- **Header:** team short name, New project / Add task / Raise request.
- **Tabs** (`?view=overview|tasks|workload|requests|approvals`): Overview / Tasks / Workload / Requests / Approvals.
- **KPIs:** Projects, Overdue work, Blocked work, Pending approvals, Unassigned work. Each count equals the list it opens (tested).
- **Needs attention:** one queue where every row has a direct resolution: approve date change, open recovery follow-up, acknowledge or propose, accept or counter, confirm receipt, request gate review, workload, open, inline assign.
- **Project portfolio:** shared `ProjectList` with labelled stage rail, progress, committed vs forecast milestone and variance, health with its source, open work, blocking requests.
- **Team tasks:** tasks and activities. Windows Overdue / Today / This week / This month / All; filters Project, Stage, Assignee, Status, Priority, Unassigned (all in the URL).
- **Workload:** S1 / M2 / L4 points against capacity 10, with overdue and blocked counts. "No work logged" replaces idle; clicking a member drills into their work.
- **Dependencies:** waiting on others, incoming, due, overdue, awaiting receipt.
- **Approvals:** routed decisions plus recovery actions, so the lead doesn't need My Day for them.

## 4. Workstream 3C: Engineer My Day

Files: `src/features/myday/MyDayPage.tsx`, `groups.ts` (pure).

- **Views:** Today / This week / All (default All, so assigned future work isn't hidden).
- **Groups:** each item appears once, by precedence: Completed today, then Blocked (keeps its overdue text), then Overdue, then Today, then Upcoming.
- **Rows:** one-click Complete (refused while a request blocks), the title opening the shared drawer, one contextual action, and a More actions menu (Move forecast, Change commitment, Raise blocker, Waiting on…, Open details).
- **Blocked rows** show the department, phase, accepted vs proposed commitment, and "awaiting receipt".
- **Side sections:** My requests and My projects.
- **Phone frame:** the toggle moved out of the page header into the presenter menu; only "Exit phone frame" shows while it is on.

## 5. Workstream 3D: Supporting R&D lead

- **Same workspace component** for `support-rnd` teams. Incoming requests come first: requesting team and project, linked activity, needed date, proposed vs accepted commitment, phase (countered and rejected marked), requesting project's milestone impact.
- **Filters:** Open, New, Awaiting commitment, Countered, Proposed, Accepted, Overdue, Awaiting receipt, Closed.
- **Actions:** Acknowledge, Propose / Respond / Revise (request drawer), Mark delivered.
- **Allocate** creates an internal support task (`allocateSupportWork`, `Task.supportsRequestId`) in the supporting team's workload. It doesn't add scope to the requesting project, and completing it means ready for delivery review, not delivered.
- **On behalf:** departments outside R&D are still recorded by R&D and shown as "entered by X for DEPT".
- **Who counts as a lead:** any team leader in a team now counts as its lead. That lets the "Electronics software lead" persona allocate.

## 6. Workstream 3E: DQA Approvals

New route `/approvals` (`src/features/approvals/ApprovalsPage.tsx`, `queue.ts`). It is DQA's home and in the head's menu.

- **DQA queue:** Pending / Returned / Approved. The same page serves a team lead's CE / Proto / Tooling co-approvals.
- **Head queue:** Awaiting decision / With co-approver / Decided.
- **Rows:** project, stage, requested by, requested and reviewed dates, readiness, outstanding deliverables, status.
- **Detail:** checklist done and pending, validation activities as context, lessons, previous outcomes, health and milestone. No evidence verification is claimed.
- **Actions:**
  - DQA: Approve (sends the gate to the head) or Return for correction (note required).
  - Head: Go / Conditional go / Hold / Recycle / Stop (head only).
- **Fix:** a co-approver's return used to put the project on hold. It now closes the review as returned and leaves the project active (tested).

## 7. Workstream 3F: Management Portfolio

New route `/portfolio` (`src/features/portfolio/PortfolioPage.tsx`), Management's home. Read-only.

- **KPIs:** Total, On track, At risk, Delayed, On hold, Unknown health, and Stopped when present. The hints show calculated vs deck counts, so the two sources are not mixed.
- **Views:** List and Board through the shared components. Filters are Team, Stage, Customer, Health and Upcoming milestones.
- **Reporting** from existing data: by team, by stage, upcoming milestones, root-cause delays by department, blocker ageing, commitment reliability ("No delivered requests yet." at seed), on-time trend.
- **Export:** available.
- **Read-only:** no mutating controls; the permission layer refuses any attempt.

## 8. Workstream 3G: Projects List and Board

Files: `src/features/project/views/` (`rows.ts`, `ProjectFilters.tsx`, `ProjectList.tsx`, `ProjectBoard.tsx`), `ProjectsPage.tsx`, the `StageRail` in `src/design/domain.tsx`.

- **Labelled StageRail:**
  - It shows the stage name ("DV", "DV · On hold", "Tooling · Trial") alongside the compact rail.
  - Each segment has a tooltip and an accessible label.
  - States: completed / current / upcoming / skipped / held / stopped.
  - Tooling and infra use their own steps.
  - It is used in Projects, Portfolio, the Team portfolio and the project header.
- **View switcher:** List / Board beside New project.
  - The choice persists in localStorage.
  - Filters live in the URL, so they survive switching.
  - Read-only personas get the toggle without New project.
  - There is no Timeline option yet; the switcher is structured for one.
- **List:** sortable table: Project (team · customer), Stage, Health, Next milestone, Progress, Open, Blocking, Owner. "No schedule" is shown honestly.
- **Board:** CE / Proto / DV / PP / MP / Tooling / Infra / On hold / Stopped.
  - Each project appears once (stopped first, then on hold, then track, then rail stage). Counts reconcile with the list.
  - Order is deterministic (red, at risk, milestone within 14 days, rest; ties by name and id).
  - Compact cards link to the same detail route.
  - There is no drag-and-drop. A gate Go moves the card by itself (tested at store level: DV to PP).
- The Tower's stage board now reuses the same component.

## 9. Workstream 3H: shared WorkItemDrawer

- **Header:** title, project · stage, status, priority (Urgent / High only), More actions menu (Move forecast, Change commitment, Reassign, Set priority, Raise request).
- **Body:** aligned property rows.
- **Dependencies:** accepted vs proposed commitment. For items marked "waiting on" a department without a request record, it now says so instead of "No linked requests".
- **History:** before → after values ("To do → In progress", "Normal → High", "Reassigned · A → B"), with acting person and demo date.
- **Priority:** Urgent / High / Normal / Low (default Normal). `setPriority` is lead-gated and logged. The head's Prioritise decision raises the item to High.
- **Plan-activity commitment change:** `raiseAsk({ kind: 'DATE_EXTENSION', itemId })`. Routes to the team lead, or the head past the milestone or on a red project. Approval updates committed and forecast and never the baseline (tested).
- **Undo fix:** Undo in a toast no longer closes the drawer.
- **One behaviour for all drawers:** the work-item drawer is now non-modal and below the header, like the decision and request drawers.
- **Unknown persona:** a stale saved persona recovers to the head on load. Business data is untouched.
- **Child tasks:** kept in health and forecast (documented). Full dependency forecasting is Phase 04.

## 10. Workstream 3I: role-specific navigation

`src/app/nav.ts`, `src/app/Shell.tsx`, `src/app/personas.ts`, `src/app/App.tsx`.

| Persona | Menu |
|---|---|
| Head | Control Tower · Projects · Approvals · Requests · Teams · Delay ledger · Meetings |
| Team lead | Team workspace · My Day · Projects · Team tasks · Requests · Workload · Delay ledger · Meetings |
| Engineer | My Day · My projects · My requests · Meetings |
| Supporting lead | Team workspace · Incoming requests · Team tasks · My Day · Projects · Workload |
| DQA | Approvals · My Day · Requests · Projects · Delay ledger |
| Management | Portfolio · Projects · Delay ledger |

- Items sharing a route are told apart by query (`activeNavKey`), so exactly one is active (tested).
- Homes: DQA `/approvals`, Management `/portfolio`, Electronics lead `/team/electronics`.
- The command palette's "Go to" follows the persona's menu.
- The presenter menu is unchanged.

## 11. Workstream 3J: interaction and visual consistency

- Every actionable count opens its list.
- Filters and views are kept in the URL or localStorage, so opening and closing drawers doesn't reset a workspace.
- Success toasts appear only on truthy results; refusals show reasons.
- **Fixes from the visual sweep:**
  - Drawer behaviour unified.
  - Needs-attention row actions made secondary (one primary per context).
  - KPI strips fit six tiles on one row from about 900px of content width (no orphan tile at 1024 / 1280).
  - Phone-frame toggle moved to the presenter menu.
  - Waiting-without-request shown honestly in the drawer.
- Style sweep across all screens: no `text-[Npx]`, no `uppercase`, no hex colours, no legacy colour classes.

## 12. Component inventory changes

**New:**
- Project views: `ProjectFilters`, `ProjectViewSwitcher`, `ProjectList`, `ProjectBoard`, `ProjectBoardColumn`, `ProjectBoardCard`, `ProjectStageRail`, `HealthLabel`, `MilestoneLabel`.
- Pages and panels: `DecisionDrawer`, `ApprovalsPage`, `PortfolioPage`, Team `panels`.
- Design: `PriorityBadge`.

**Extended:**
- `StageRail` (`showLabel`, `stopped`, `heldFromStage`, `skipped`; pure `stageRailModel`).
- `Drawer` (`meta`, `actions`; toast-safe outside clicks).
- `KpiStrip` (narrower minimum cell).

**Retired:** the Tower's local board, `GroupCard`, the old action cards; the old Team heatmap, ledger and board panels.

## 13. Routes and navigation changes

- **New routes:** `/approvals` and `/portfolio`.
- **Deep links:**
  - `/team/:id?view=…` plus task filters
  - `/requests?queue=incoming|outgoing|all`
  - `/projects?q=&team=&stage=&customer=&health=&upcoming=`
- **Route permissions:** unchanged (`/tower` for head and Management, ledger for leads and above). All menu items open for their persona (tested).

## 14. Data-model changes

All new fields are optional, with no store version bump:
- `Priority` type; `Task.priority`, `PlanActivity.priority`
- `Task.supportsRequestId`
- `Decision.itemId` (activity commitment change)

The new UI preferences (`ct.projects.view`, `ct.portfolio.view`, sidebar collapse) live in localStorage, outside business data.

## 15. Persistence implications

- Saved state from Phase 02 loads unchanged.
- A stale persona id recovers to the head.
- No data is reseeded. Reset demo stays deterministic.

## 16. Functional defects fixed

1. DQA "return for correction" put the project on hold.
2. Commitment change was unavailable for plan activities.
3. Toast Undo closed the drawer.
4. History read "Status changed" with no values.
5. A stale persona could blank the app.
6. The supporting-lead persona couldn't allocate support work.
7. Tower Top blockers ignored accepted-but-undelivered requests (fixed late in Phase 02, verified here).
8. Inconsistent drawer modality.
9. The drawer said "no dependencies" for items marked waiting on a department.
10. Multiple competing primary buttons in queues.
11. KPI orphan tiles.
12. The Requests page had no queue deep link (added `?queue=`).
13. Found by Playwright: the sidebar gave three items `aria-current="page"` for a team lead, because `NavLink` defaults to "page" on a path match. Fixed by passing `false` (`src/app/Shell.tsx`).
14. Found by Playwright: the Approvals page went blank after a gate decision, because a selector returned a fresh object on every render. Fixed by selecting primitives (`src/features/approvals/ApprovalsPage.tsx`).
15. A recovery-plan (follow-up) decision vanished once its cause cleared. It now moves to Resolved, so the history stays available.

## 17. Cross-role scenario results

- **Store level:** `tests/scenario.test.ts` (18 steps) passes, along with the new per-role tests:
  - Head inbox: `tower-p3`
  - Team lead and supporting lead: `team-p3`
  - My Day: `myday-p3`
  - Approvals flow DQA → head Go → stage advance: `approvals-p3`
  - Project board movement: `project-views`
  - Drawer: `drawer-p3`
  - Navigation: `nav-p3`
- **Through the redesigned UI (Playwright): passes.** `tests/e2e/phase02.spec.ts`, "complete cross-role scenario":
  1. The team lead assigns 3.7.7 from the project plan.
  2. The engineer opens it from My Day, clicks Start in the drawer, and raises an Electronics request from More actions.
  3. Dhiraj lands on `/team/electronics` and acknowledges from Incoming requests, then proposes 22 Oct from the Incoming requests queue.
  4. The team lead counters with 20 Oct. Dhiraj proposes 21 Oct without being asked for a reason. The team lead accepts.
  5. Dhiraj revises to 6 Nov. Move stays disabled until a reason and booking are given.
  6. The forecast shows 6 Nov, and the ledger row appears.
  7. The head opens the item's decision drawer and requests a recovery plan. Following up goes up by 1, and the row shows the owner.
  8. The team lead's Team workspace Needs attention lists the recovery action, and Open follow-up opens it.
  9. Dhiraj delivers, the team lead confirms receipt, and the engineer completes the activity.
  10. Progress goes up by 1. The item leaves Needs action and Following up and appears in Resolved.
- The smoke tests (render, the date change inside the milestone through More actions → Change commitment, Ctrl+K) and the Management read-only tests also pass.

## 18. Projects List / Board verification

- **Unit-tested:**
  - Each project appears exactly once.
  - Column counts equal the filtered list.
  - The grouping precedence rule.
  - Deterministic order.
  - Permission scoping.
  - Filters.
  - View preference persistence.
  - A real gate flow moving prj-rac-01 from DV to PP.
  - The StageRail model.
- **Rendered:** checked in screenshots (List and Board at five widths).
- **Playwright (`tests/e2e/projects-board.spec.ts`): passes.**
  - Visible "DV" in the Stage column.
  - The Team = RAC filter goes into the URL. On Board the filter is kept, column counts equal the list rows and there is one card per project. The Health filter matches too.
  - The view survives a reload. Nothing is draggable, and a card opens `/projects/prj-rac-01`.
  - The engineer, DQA and Management see no gate controls.
  - The team lead marks the remaining DV deliverables done and requests the gate review. DQA approves on `/approvals`, and the head records Go on `/approvals`.
  - On the Board, DV goes down by 1 and PP goes up by 1, with the card now in PP.
- **Playwright (`tests/e2e/navigation.spec.ts`): passes.** Each persona lands on its home with exactly one `aria-current` item. On `/team/rac?view=tasks`, Team tasks is the active item rather than Team workspace. Dhiraj's Incoming requests link deep-links the incoming queue.

## 19. Tests added and updated

| Area | File | Tests |
|---|---|---|
| Head inbox and describe | `tower-p3` | 7 |
| Project views | `project-views` | 11 |
| Drawer | `drawer-p3` | 8 |
| My Day | `myday-p3` | 6 |
| Approvals | `approvals-p3` | 3, plus the no-hold assertion |
| Team workspaces | `team-p3` | 11 |
| Navigation | `nav-p3` | 3 |

**Updated** (behaviour legitimately changed):
- `workitem-ui`: reassign history now reads "prev → new".
- `team-p3` allocation: coordinators who are team leaders may allocate; engineers still can't.

## 20. Build and test results

| Command | Result |
|---|---|
| `npx tsc -p tsconfig.app.json --noEmit` | Clean |
| `npm run build` | Passes (existing chunk-size warning) |
| `npm test` (Vitest) | 17 files, **146 / 146** pass |
| `npm run e2e` (build + preview) | **14 / 14 pass**: smoke 5, phase02 3, projects-board 2, navigation 4. No expected-failure markers remain. |

## 21. Visual verification

- **Captures:** 66 Playwright captures (13 views at 1920 / 1440 / 1280 / 1024 / 390, plus the mobile navigation drawer) in the session scratchpad (`p3/after/`; "before" set in `p3/before/`).
  - No page-level overflow in any capture.
  - No console or page errors.
  - Left sidebar present at every desktop width: expanded at 1280 and wider, rail at 1024, drawer at 390.
- **Viewed by eye:** about 13 key screens at 1440, the 1920 board, the head-decision drawer at 390, and contact sheets at 1440 / 1280 / 1024 / 390. The rest were checked automatically only.
- **Contract:** Geist throughout, monochrome surfaces, status colour always with text, no eyebrows or marketing subtitles, stage names visible.
- **Re-check after the fixes:** the team lead workspace, Management Portfolio, Electronics workspace and engineer My Day were re-captured at 1280 / 1024 / 390 (`p3/final/`). Page width equals the viewport, there are no console or page errors, and I viewed a 1280 / 1024 contact sheet: queue actions are secondary, six-tile KPI strips sit on one row, and the phone toggle is gone from My Day.

## 22. Known limitations

- **Board width:** at 1280 / 1440 only four or five columns fit. The rest scroll inside the board, with no explicit scroll cue.
- **DQA at seed:** no pending gate, so Approvals is empty until a lead requests one (as in the scenario).
- **Request drawer:** the stepper wraps onto two rows in the 560px drawer, and the quick-date chips look alike.
- **Phone tables:** at 390 they show only one or two columns before scrolling sideways (no page overflow).
- **Decision drawer:** up to five footer actions wrap at 390.
- **Electronics incoming table:** the "Propose date" action is styled as text.
- **Truncation:** long persona names truncate in the sidebar.
- **Date inputs:** native date inputs show the locale format.
- **R5 overload:** has no Reassign (the store has no "reassign a person's items" action).
- **Seed asks:** have no project link, so Tower rows show "–" for project and milestone.
- **Team workspace:** propose, counter and revise open the request drawer rather than acting inline.

## 23. Deferred Phase 04 requirements

- Project creation wizard; template-per-product architecture.
- Mother project and model hierarchy.
- Stage merging.
- Baseline model.
- Parallel scheduling and critical path.
- Gantt / Timeline (the switcher is ready for it).
- Stage-gate workspace redesign.
- Deliverable evidence simulation.
- Stopped-project reopening policy.
- Laboratory capacity scheduling.

## 24. Remaining client questions

- Authoritative escalation list (5 / 6 / 7).
- Project Incharge as a role.
- Positioning against Planner and Power BI.
- Amber threshold.
- Cross-team visibility for team leads.
- Co-leadership of support teams (POC: any team leader in a team acts as its lead).
- Structured DQA observations beyond a note.

## 25. Phase 04 readiness

Ready. Build, 146 unit tests and 14 Playwright tests (including both cross-role journeys) pass, and the visual sweep is clean. Phase 04 can build the project workspace, templates and scheduling on the shared project rows, gate engine and work-item model without changing role experiences.
