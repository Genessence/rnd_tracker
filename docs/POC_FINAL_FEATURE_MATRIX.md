# POC final feature matrix

R&D Control Tower, frontend-only POC. Verified 1 Dec 2026 on branch `poc-build`. Demo date 13 Oct 2026.

**Classifications**
- **INTERACTIVE:** works end to end in the browser on the shared store; state changes persist in `localStorage`. Still a POC: no backend, no real users, not production-ready.
- **SIMULATED:** stands in for an external system or data source (Teams, Outlook, transcripts, evidence storage, lab availability, demo records). Shown with a Simulated / Demo tag.
- **PARTIAL:** implemented for a subset or on an assumption that limits it.
- **OUT OF SCOPE:** not built.
- **REQUIRES CLIENT CONFIRMATION:** built on a POC assumption that Amber has not confirmed.

No row describes production capability. Test paths are relative to `tests/`; screenshots to `docs/collateral/screenshots/`. Detail per feature: `docs/collateral/PRODUCT_FACT_SHEET.md`.

## A. Roles and navigation

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Persona switcher | All | sidebar footer | Show each role's view in one demo | Switches among 7 personas; each lands on its home | SIMULATED | e2e/navigation.spec.ts | 36_mobile_navigation.png | Not sign-in; no identity |
| Role menus | All | sidebar (`src/app/nav.ts`) | One clear entry point per role | Role-specific left sidebar; one active item even when routes share a path | INTERACTIVE | nav-p3.test.ts, e2e/navigation.spec.ts | 01, 03, 06, 10, 11, 24 | Menu content fixed in code |
| Simulated permissions | All | all | Only the right role can act | `check()` at nav, route, component, store action and simulated service; refused action changes nothing and shows reason | SIMULATED | workitems.test.ts, phase05-permissions.test.ts, e2e/phase02.spec.ts | 11_management_portfolio.png | Client-side only; no security |
| Route guard | All | `/tower`, `/ledger` etc. | Keep role pages separate | `canAccessRoute` redirects to home with a notice | INTERACTIVE | phase05-permissions.test.ts (routes) | – | Bypassable in a browser; not security |
| Team lead cross-team visibility | Team lead | `/projects` | Leads see other teams' work | Other teams read-only | REQUIRES CLIENT CONFIRMATION | project-views.test.ts (permission scope) | 12_projects_list.png | Q22 left blank by client |
| Management view-only | Management | `/portfolio` | Oversight without editing | Every mutation refused; export allowed | INTERACTIVE | phase05-permissions.test.ts, e2e/phase02.spec.ts | 11_management_portfolio.png | Same browser-only limits |
| Responsive / mobile layout | All | all | Laptop first, phone second (client) | 240 px sidebar, 64 px rail, drawer under tablet; no page overflow down to 390 px | INTERACTIVE | collateral/sweep.spec.ts | 36_mobile_navigation.png | Not a native app; no offline mode |
| Global search | All | header (Ctrl K) | Find a project fast | Command palette: pages, projects, requests, personas, export actions | INTERACTIVE | e2e/smoke.spec.ts | 01 (header) | Searches local data only |

## B. Head: exceptions and decisions

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Control Tower KPI strip | R&D head | `/tower` | Head sees exceptions only | Needs action / Following up / Red projects / Gate reviews; each opens its list with the same count | INTERACTIVE | tower-p3.test.ts, team-p3.test.ts (KPIs equal lists) | 01_head_control_tower.png | Counts depend on seed + demo data |
| Exception rules R1–R7 | Head, leads | `/tower`, `/team/:id` | Escalate only what needs attention | R1–R6 (client) + R7 (POC); routing, priority, grouping | PARTIAL | domain.test.ts (rules R1-R6), decisions.test.ts | 01_head_control_tower.png | Authoritative escalation list unconfirmed (5 / 6 / 7) |
| Decision drawer | R&D head | `/tower` | Decide with full context | Issue, committed vs forecast milestone, responsible team, linked request, delay reason, affected items; actions from `actionsFor` | INTERACTIVE | decisions.test.ts, tower-p3.test.ts | 02_head_decision_detail.png | – |
| Following up vs resolved | R&D head | `/tower` | Decision ≠ problem solved | Decision with persisting cause stays in Following up until rule stops firing | INTERACTIVE | decisions.test.ts, scenario.test.ts | 27_recovery_follow_up.png | – |
| Recovery plan request | R&D head → TL | `/tower` | Accountable recovery | Creates follow-up task for responsible lead | INTERACTIVE | decisions.test.ts, e2e/phase05.spec.ts (Scenario 01) | 27_recovery_follow_up.png | – |
| Amber threshold | All | health | When a project turns amber | 5 working days | REQUIRES CLIENT CONFIRMATION | dates.test.ts (project health) | 15_project_overview.png | Client left blank |

## C. Work execution

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| My Day | Engineer | `/my-day` | What to do today | Grouped once: Completed today / Blocked / Overdue / Today / Upcoming; quick add; one-click Complete | INTERACTIVE | myday-p3.test.ts | 06_engineer_my_day.png | – |
| Shared work-item drawer | All | any list | Same facts everywhere | One drawer: dates, status, owner, dependencies, history, permitted actions | INTERACTIVE | workitem-ui.test.ts, drawer-p3.test.ts | 07_work_item_drawer.png | – |
| Team workspace | Team lead | `/team/:id` | What blocks my team | KPIs, Needs attention queue with direct actions, projects, workload | INTERACTIVE | team-p3.test.ts | 03_team_workspace.png | Screenshot 03 shows a corrective task labelled "Recovery plan" (captured before the label fix) |
| Team tasks | Team lead | `/team/:id?view=tasks` | Plan the team's week | Windows Overdue / Today / Week / Month / All; filters | INTERACTIVE | team-p3.test.ts (team task filters) | 04_team_tasks.png | – |
| Priority | TL, head, owner | drawer | Manual importance | Urgent / High / Normal / Low, logged | INTERACTIVE | drawer-p3.test.ts (priority) | 07 (drawer) | Not calculated risk |
| Unassigned work and assignment | Team lead | `/team/:id` | No orphan work | Inline assign; no owner invented | INTERACTIVE | team-p3.test.ts | 03_team_workspace.png | – |

## D. Requests and dependencies

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Raise blocker / request | Engineer, TL | My Day, drawer, plan | Track waiting as a request, not a call | Creates request, blocks linked item | INTERACTIVE | requests.test.ts, scenario.test.ts | 06_engineer_my_day.png | – |
| Request negotiation | Supporting lead, requester | `/requests` | Agreed, traceable dates | Acknowledge → propose → counter / accept → revise (reason) → deliver → confirm receipt | INTERACTIVE | requests.test.ts, e2e/phase05.spec.ts (Scenario 03) | 09_request_negotiation.png, 29_incoming_request_detail.png | – |
| Proposed vs accepted commitment | All | `/requests` | No silent promises | Only accepted dates constrain schedule; revising accepted needs reason + booked department | INTERACTIVE | requests.test.ts, schedule-integration-p4.test.ts | 28_project_requests.png | – |
| Supporting team queue | Electronics lead | `/team/electronics`, `/requests?queue=incoming` | Support teams see commitments | Incoming filters: New, Awaiting commitment, Countered, Proposed, Accepted, Overdue, Awaiting receipt | INTERACTIVE | team-p3.test.ts (supporting R&D lead) | 08_support_workspace.png | – |
| Allocate support work | Supporting lead | `/requests` | Support load visible | Internal task counts in supporting team's workload, not requester scope | INTERACTIVE | drawer-p3.test.ts (supporting work) | – | – |
| On-behalf entry for non-R&D departments | TL | `/requests` | Departments that do not log in | "Entered by X for DQA" history | REQUIRES CLIENT CONFIRMATION | requests.test.ts | – | Based on Q17; no external access |
| Shared request across models | TL, supporting lead | `/programmes/:id`, `/requests` | One requirement, several consumers | `Request.affects[]`; primary consumer confirms receipt for all | PARTIAL | lifecycle-p4.test.ts, schedule-integration-p4.test.ts, e2e/phase05.spec.ts (Scenario 03) | 22_shared_dependency.png | Shared-receipt policy is a POC rule |
| Activity dependency scheduler | TL, head | project Timeline | Show what really drives a milestone | FS edges with lag, validation, cycles, float, critical path (complete stages only), driven successors only | PARTIAL | schedule-p4.test.ts, schedule-integration-p4.test.ts | 17_project_gantt.png | FS only; only DV has a graph and it is illustrative, not client-approved |
| Approved extension propagation | TL, head | drawer, Tower | Successors reflect approved extensions | Propagates via `propagatePlan`; followers carry `originId` | INTERACTIVE | phase05-fixes.test.ts (approved activity extension) | – | Same graph limits as above |

## E. Dates, delay and ledger

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Baseline / committed / forecast / actual | All | drawer, project | No silent date changes | Baseline fixed; forecast moves need reason code; committed changes need approval | INTERACTIVE | dates.test.ts | 07_work_item_drawer.png, 15_project_overview.png | – |
| Commitment approval routing | TL, head | `/team/:id`, `/tower` | Right approver for date changes | TL inside milestone; head past milestone or red project | INTERACTIVE | dates.test.ts (commitment approval routing), e2e/smoke.spec.ts | 03_team_workspace.png | – |
| Rebaseline | Head | project header | Controlled replan | Head ask; new version; v1 kept | INTERACTIVE | lifecycle-p4.test.ts (milestones and baselines) | 15 (Request rebaseline) | – |
| Delay ledger | Head, leads, DQA, management | `/ledger` | Who caused how much delay | Gross, root-cause and net variance kept separate; by reason and department; periods; scorecard | INTERACTIVE | dates.test.ts (delay ledger), schedule-p4.test.ts (net vs gross) | 23_delay_ledger.png | Figures are imported + demo data, not measured performance |
| Booking disputes | Booked department lead, head | `/ledger` | Fair attribution | Dispute; head upholds or rejects | INTERACTIVE | store.test.ts | – | – |
| Ledger visibility for department leads | DQA, leads | `/ledger` | Allow disputes | Visible to leads and DQA | REQUIRES CLIENT CONFIRMATION | nav-p3.test.ts | 10 (DQA menu shows Delay ledger) | Client left blank |
| Project health | All | all views | One consistent RAG | `projectHealth()`: calculated / override / deck / hold / stopped; no-schedule never green | INTERACTIVE | dates.test.ts (project health) | 11, 12 | Deck RAG is frozen 13 Oct value |
| Health override | TL, head | project | Manual RAG with approval | Override sits beside calculated value; TL override needs HOD approval | INTERACTIVE | store.test.ts (status override) | – | – |

## F. Lifecycle, gates and deliverables

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Project templates | TL | wizard | Standardised initiation | FULL_NPD (client), VARIANT, TOOLING, INFRA | PARTIAL | lifecycle-p4.test.ts (template registry) | 25_project_creation.png | Tooling/Infra placeholders; 104 vs 137 activities unresolved |
| New project wizard | TL, head | `/team/:id`, `/projects` | Feasible plan from day one | 6 steps, drafts, feasibility refusal, baseline v1 on publish | INTERACTIVE | lifecycle-p4.test.ts, wizard-p4.test.ts, e2e/phase04.spec.ts (A) | 25_project_creation.png | – |
| Mother project / models | TL, head | `/programmes/:id` | Programme roll-up | Worst health + earliest slip; not an average | PARTIAL | lifecycle-p4.test.ts, workspace-p4.test.ts | 21_mother_project.png | One demo programme only |
| Stage skip / merge | TL → head | wizard, project | Variants may skip Proto | Head ask; skipped never completed | REQUIRES CLIENT CONFIRMATION | lifecycle-p4.test.ts (stage applicability) | – | Merge rules not supplied by client |
| Deliverables and evidence | Owner, DQA | project Deliverables tab | Technical approval separate from completion | States, revisions, evidence metadata, remove/replace, superseded history | SIMULATED | deliverables-p4.test.ts, phase05-fixes.test.ts | 18_project_deliverables.png | No file is stored; evidence is metadata only |
| Deliverable review and corrective work | DQA, TL | `/approvals` | Accountable correction | Approve / Return with observation; one corrective task per return, closed on approval | INTERACTIVE | phase05-fixes.test.ts (corrective work), e2e/phase04.spec.ts (C) | 31_deliverable_review.png | Structured observations not modelled |
| Mandatory deliverables per stage | All | gates | Gate checklist | Approval + documentation activities of each stage | REQUIRES CLIENT CONFIRMATION | gate-p4.test.ts | 19_stage_gate.png | Final checklists not supplied |
| Gate readiness | TL, DQA, head | project Gates tab | No gate without approved deliverables | Done + approved + no critical blocker; exact missing list | INTERACTIVE | gate-p4.test.ts (gate readiness) | 19_stage_gate.png, 15 (Not ready) | Open non-mandatory activities only warn |
| Co-approval matrix | TL, DQA | `/approvals` | Right reviewer per stage | TL: CE/Proto/Tooling; DQA: DV/PP/MP; then head | REQUIRES CLIENT CONFIRMATION | approvals-p3.test.ts | 10_dqa_approvals.png | POC matrix |
| Head gate decisions | R&D head | `/approvals`, `/tower` | Controlled progression | Go, Conditional go, Hold, Recycle (rework picker), Stop | INTERACTIVE | gate-p4.test.ts, phase05-fixes.test.ts (Recycle), phase05-permissions.test.ts | 20_gate_history.png | Conditional-go and stop-reopen policy unconfirmed |
| Gate approval history | All | project Gates tab | Audit of decisions | Timeline with true outcomes, people and dates | INTERACTIVE | decisions.test.ts (gate outcomes in history) | 20_gate_history.png | Browser-local; not an audit log |
| Stage moves only via gate | All | Board | No informal stage changes | No drag-and-drop; Board column follows `project.stage` | INTERACTIVE | e2e/projects-board.spec.ts | 13_projects_board.png | – |

## G. Views, capacity, meetings, reporting

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Projects List / Board / Timeline | Head, TL, management | `/projects`, `/portfolio` | One portfolio, three views | Same filtered rows; URL filters; per-viewer view preference | INTERACTIVE | project-views.test.ts, timeline-p4.test.ts, e2e/phase04.spec.ts (D) | 12, 13, 14 | Timeline uses calendar days |
| Project workspace | All | `/projects/:id` | One page per project | Overview / Activities / Timeline / Requests / Deliverables / Gates / History; Inspect stage | INTERACTIVE | workspace-p4.test.ts | 15, 16, 28 | – |
| Project Gantt | TL, head | `/projects/:id?tab=timeline` | Visual schedule | Baseline ghost, forecast, committed ticks, actuals, real links, driving path; no drag | PARTIAL | timeline-p4.test.ts | 17_project_gantt.png | Critical path only for complete stage graphs |
| Management portfolio | Management | `/portfolio` | Delivery to plan | KPIs with calculated vs deck counts; reports by team, stage, milestones, delays | INTERACTIVE | project-views.test.ts (Portfolio page) | 11_management_portfolio.png | – |
| Team workload | TL | `/team/:id?view=workload` | Spot overload | Points vs capacity 10; member panel with per-item reassign | PARTIAL | resources-p4.test.ts, team-p3.test.ts | 05_team_workload.png, 30_resource_allocation.png | Capacity and sizing are POC values |
| Rebalance follow-up | Head → TL | `/tower` | Act on overload | R5 → "Ask lead to rebalance" creates follow-up | INTERACTIVE | resources-p4.test.ts (R5 Rebalance) | – | No automatic reassignment |
| Lab capacity and booking | Lab lead | `/labs` | Avoid lab conflicts | Conflict shown up front; next free slot; overlap refused; delay via LAB_SLOT | SIMULATED | labs-p4.test.ts, e2e/phase05.spec.ts (Scenario 04) | 24_lab_capacity.png | Demo availability; one test per lab per day |
| Meeting scheduling and auto agenda | TL, head | project, `/meetings/:id` | Reviews driven by live state | Agenda from milestone, blockers, decisions; invite to Outbox | SIMULATED | sim.test.ts, reporting-p4.test.ts (project reviews) | 26_meeting_review.png | No real calendar or Teams meeting |
| Transcript → MOM | TL | `/meetings/:id` | Capture decisions and actions | Fixed sample transcript; rule-based draft; line references; publish creates tasks once | SIMULATED | sim.test.ts, reporting-p4.test.ts (MOM publishing) | 32_mom_action_workflow.png | One transcript; not AI |
| Uploaded / manual MOM | TL | `/meetings/:id` | Meetings without transcript | Parse uploaded text into actions | PARTIAL | domain.test.ts (uploaded MOM) | – | Simple text rules |
| Outbox and 08:30 digest | All | presenter → Simulated outbox | Reminders and replies | E-mails held in-app; reply "Done" / new date buttons | SIMULATED | sim.test.ts, store.test.ts | 33 (menu entry) | Nothing is sent |
| Weekly export | Head, management | Tower / Portfolio Export | Weekly review pack | CSV (Excel-readable) and PPTX in the browser | PARTIAL | reporting-p4.test.ts (weekly export), store.test.ts | 01, 11 (Export button) | CSV, not native .xlsx; manual trigger |

## H. Demonstration tooling

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Demo clock | Presenter | presenter menu | Show time-based rules | Date, +1 day, +1 week, Run 08:30 | SIMULATED | sim.test.ts | 33_presenter_menu.png | Not real time |
| Reset demo | Presenter | presenter menu | Repeatable demos | Confirmed deterministic reset; view prefs kept | INTERACTIVE | e2e/phase05.spec.ts (presenter/reset) | 33_presenter_menu.png | Wipes all local changes |
| Scenario launcher (01–05) | Presenter | presenter menu | Guided stories | Confirm → reset + snapshot → persona + route | SIMULATED | e2e/phase05.spec.ts | 34_demo_scenario_launcher.png | Prepared data |
| Presenter guide | Presenter | side panel | Step-by-step demo | Steps with expected result; ticks computed from state | INTERACTIVE | e2e/phase05.spec.ts | 35_presenter_guide.png | Not every step is auto-verified (e.g. 12 of 14 in 01) |
| Demo data layer | – | all | Realistic scenarios on imported data | 7 projects given demo schedules + records, flagged demo | SIMULATED | phase05-permissions.test.ts (demo data integrity) | 18, 19, 20 (Demo tags) | Not client data |
| Error boundaries and lazy routes | All | all | Resilient demo | Route/root boundaries; lazy chunks | INTERACTIVE | collateral/sweep.spec.ts | – | Main chunk 713 kB |

## I. Out of scope

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Backend, database, API | – | – | Shared multi-user data | None; `localStorage` only | OUT OF SCOPE | – | – | Single browser |
| SSO / authentication | – | – | Real identity | None; persona switcher | OUT OF SCOPE | – | – | No security |
| Server-side authorisation and audit log | – | – | Compliance | None | OUT OF SCOPE | – | – | – |
| Microsoft Teams integration | – | – | Real meetings and transcripts | Fake join links | OUT OF SCOPE | – | 26 (Simulated tag) | – |
| Outlook / e-mail delivery | – | – | Real notifications | In-app Outbox only | OUT OF SCOPE | – | – | – |
| Document storage | – | – | Evidence files | Metadata only | OUT OF SCOPE | – | 18 | – |
| AQMS / Teamcenter integration | – | – | Quality and PLM records | Named only | OUT OF SCOPE | – | – | – |
| Microsoft Planner / Power BI | – | – | Client's planned tooling | None; positioning open | OUT OF SCOPE / REQUIRES CLIENT CONFIRMATION | – | – | – |
| External department logins | – | – | Sourcing, Plant PPC etc. enter their own dates | None (client Q17: they will not log in) | OUT OF SCOPE | – | – | – |
| Holiday / team calendars, resource levelling | – | – | Realistic scheduling | Mon–Fri only | OUT OF SCOPE | – | – | – |
| Native Excel (.xlsx) export | – | – | Excel pack | CSV instead | OUT OF SCOPE | – | – | – |
| Project Incharge / PMO role | – | – | Possible extra role | Project field only | REQUIRES CLIENT CONFIRMATION | – | – | Client left blank |
| Mobile native app / offline | – | – | Field use | Responsive web only | OUT OF SCOPE | – | 36 | – |
| Production hosting, monitoring, security review | – | – | Operation | None | OUT OF SCOPE | – | – | – |

## Phase 05.1 additions

| Feature | Persona | Route | Business purpose | Implemented behaviour | Classification | Test coverage | Screenshot | Limitation |
|---|---|---|---|---|---|---|---|---|
| Light / Dark / System appearance | All | Sidebar › Appearance | Comfortable viewing; meeting-room displays | Per-browser preference; survives reload, persona switch, reset, scenarios | INTERACTIVE | phase051 (unit, e2e) | phase05_1/14 | System follows the OS live |
| Semantic colour system | All | All | Recognise good / at-risk / late at a glance | Token families with measured contrast; unknown never green | INTERACTIVE | phase051 | phase05_1/* | — |
| Central Dashboard (5 tabs) | Head, TL, supporting lead, Management | /dashboard | One place for performance analytics | Derived from shared state; drill-downs reconcile with /projects | INTERACTIVE | phase051 | phase05_1/03–07, 21 | No historical trends (no data before 13 Oct) |
| Commitment reliability (first vs latest) | Head, Management | /dashboard?tab=dependencies | Promise-keeping without hiding revisions | Delivered requests with an accepted date | PARTIAL | phase051 | phase05_1/05 | Few delivered records in the demo |
| Lab utilisation | Head, Management | /dashboard?tab=resources | Lab capacity use | Booking counts + 13 Oct deck history only | REQUIRES CLIENT CONFIRMATION | — | phase05_1/06 | Availability is a demo rule; no utilisation claimed |
| Contextual action banners | Head, TL, engineer, supporting lead, DQA, lab lead | Home pages | Show what needs doing first | One banner per page from its own queue | INTERACTIVE | phase051 | phase05_1/01, 15–20 | — |
| Decision-first Control Tower | Head | /tower | Interventions without analytics noise | Banner, Needs action / Following up / Resolved, inbox | INTERACTIVE | phase051 e2e | phase05_1/01 | — |
