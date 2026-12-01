# Screenshot index

36 PNG files in `docs/collateral/screenshots/`.

**Capture method**
- Script: `tests/collateral/capture.spec.ts`, config `playwright.collateral.config.ts` (builds the app and serves it with `vite preview` on port 4173).
- Command: `npx playwright test -c playwright.collateral.config.ts tests/collateral/capture.spec.ts`
- Viewport 1600×900 (16:9), device scale 1, sidebar expanded, demo date Tue 13 Oct 2026. Exception: `36_mobile_navigation.png` is 390×844.
- Each test starts from a fresh browser context, which equals Reset demo. States are produced only through the UI (persona switcher, clicks, form input). The script fails if any page error or console error occurs.
- These are real application states of a frontend-only POC. No backend, real integration or real user is behind any screen.

**Data labels**
- **Historical (imported):** from the client's R&D AC deck of 13 Oct 2026 (`seed/amber-rd-seed.json`) plus deterministic filler to match deck counts.
- **Simulated demo data:** demo-layer records from `src/domain/demoData.ts` (Demo / Demo scenario tags), scenario snapshots and UI actions taken by the capture script.
- **Simulated integration:** Teams, Outlook, transcripts, evidence storage, lab availability.

Most screens mix both data kinds; the dominant one is stated.

**Capture-time issues: resolved and recaptured (1 Dec 2026)**
- `03_team_workspace.png`, `25_project_creation.png`: corrective tasks are no longer shown as "Recovery plan" (`src/features/team/model.ts` `recoveryActions`).
- `20_gate_history.png`: "Previous decisions" now reads "Requested 9 Oct · Go"; the decision date is in the approval history.
- `26_meeting_review.png`: agenda request lines use the request phase (e.g. "awaiting acceptance"), never "committed" for a proposal.
- `32_mom_action_workflow.png`: the draft-MOM icon is a pen, not a sparkle; drafting is rule-based, not AI.
- `08_support_workspace.png`: the incoming table scrolls inside its panel at 1600 px; the last column ("Allocate") is cropped in the still image. Use a crop or the request detail (`29_…`) where the action matters.

---

### 01_head_control_tower.png
- **Screen:** Control Tower
- **Persona:** R&D head (Mahender Kumar)
- **Route:** `#/tower`
- **Demo scenario:** none (reset state)
- **Business capability:** exception-based head inbox
- **Visible data:** KPI strip Needs action 29, Following up 1, Red projects 15, Gate reviews 1. Filters All 29 / Milestone risk 3 / Date approvals 1 / Gate reviews 1 / Resource intervention 5 / Other decisions 19. Rows: "Proto closure delayed by 7 days · 3 items" (Amber CBU 18K 3S 10-pole, +7d), "Proto closure delayed by 12 days" (22K 3S INV H&C Tower, +12d), "Drawing release to tool development delayed by 2 days · 3 items" (Tower AC), "Date extension: 2.4.10 Proto Signoff … to 21 Oct", "Gate review: 5.5TR Inv Duct · DV", K-series CFF items, BSL WAC NABL failure. Header Export, Add task, New project.
- **What it proves:** the head sees grouped exceptions in business language with delay, age and status, not the full task list.
- **Data:** mixed; K-series, BSL WAC and A18 rows are historical deck items; the 22K Tower and Amber CBU slips, Duct gate review and date extension are simulated demo data.
- **Product documentation:** head workflow, exception rules, KPI definitions.
- **Executive presentation:** opening slide for "the head sees exceptions only".

### 02_head_decision_detail.png
- **Screen:** Control Tower with decision drawer
- **Persona:** R&D head
- **Route:** `#/tower` (Milestone risk filter, row opened)
- **Demo scenario:** none
- **Business capability:** informed decision on a milestone slip
- **Visible data:** drawer "Proto closure delayed by 12 days"; decision requested "Approve the revised date or request recovery"; 22K 3S INV H&C Tower, Proto; committed Proto closure 8 Oct, forecast 20 Oct, variance +12d; responsible Krishna Rawat (CAC Tower & Cassette); supporting department Electronics; linked request `req-demo-overdue` "Proto controller software release", accepted for 7 Oct, not delivered; delay reason Firmware / software. Buttons Approve revised date, Request recovery plan, more.
- **What it proves:** a decision carries committed vs forecast, root cause and the responsible department in one place.
- **Data:** simulated demo data (labelled "demo scenario" in the delay reason).
- **Product documentation:** decision drawer, `actionsFor` outcomes.
- **Executive presentation:** "decide with context, not a phone call".

### 03_team_workspace.png
- **Screen:** Team workspace, Overview
- **Persona:** RAC team leader (Satbir Singh)
- **Route:** `#/team/rac`
- **Demo scenario:** none
- **Business capability:** team lead's action queue and workload
- **Visible data:** KPIs Projects 11, Overdue work 9, Blocked work 23, Pending approvals 1, Unassigned work 2. Needs attention 25: Approval "Date extension: WAC high-depth condenser coil: drawing release to 15 Oct" with Approve 15 Oct; two "Recovery plan" rows (Correct 3.1.3 …; Recovery plan: 2.4.9 FFR Checklist review); "Date proposed" rows from Electronics, Sourcing, Supplier with Accept / Counter; "Delivered" Proto build 1 software (3.0 TR) with Confirm receipt / Not received; Overdue row. Workload this week: Abhishek Sharma 17/10, Jatin Sharma 11/10 (red), others below capacity; Chandrashekhar, Himanshu, Kismat "No work logged".
- **What it proves:** every attention row has a direct action; overload and idle capacity are visible.
- **Data:** mixed; team members and most requests historical; approval, corrective and recovery tasks simulated demo data.
- **Product documentation:** team lead workflow.
- **Executive presentation:** "what is stopping my team".

### 04_team_tasks.png
- **Screen:** Team workspace, Tasks
- **Persona:** RAC team leader
- **Route:** `#/team/rac?view=tasks`
- **Demo scenario:** none
- **Business capability:** team work list with time windows
- **Visible data:** windows Overdue 9 / Today 8 / This week 27 / This month 63 / All 395; filters project, stage, assignee, status, priority, Unassigned. Overdue rows with waiting tags (→ Electronics, → Supplier, → Sourcing, → Joint confirmation, → R&D head, → Plant PPC) and Blocked badges, e.g. "Hitachi WAC grill lock modification" → Plant PPC.
- **What it proves:** blocked work shows which department it waits on.
- **Data:** historical (imported).
- **Product documentation:** work items, filters.
- **Executive presentation:** optional backup.

### 05_team_workload.png
- **Screen:** Team workspace, Workload
- **Persona:** RAC team leader
- **Route:** `#/team/rac?view=workload`
- **Demo scenario:** none
- **Business capability:** capacity per engineer
- **Visible data:** 10 members with load bars against 10 points, open, overdue, blocked: Abhishek 17/10, Jatin 11/10 (over), Pawan 8/10, Suraj 7/10, Sanjeev 5/10, Satbir 4/10, Sashi 2/10; three with "No work logged".
- **What it proves:** overload and unrecorded work are visible per person.
- **Data:** mostly historical; points and capacity are POC values.
- **Product documentation:** resource management.
- **Executive presentation:** resource bottleneck story (Scenario 04).

### 06_engineer_my_day.png
- **Screen:** My Day
- **Persona:** RAC engineer (Jatin Sharma)
- **Route:** `#/my-day`
- **Demo scenario:** none
- **Business capability:** engineer's daily list
- **Visible data:** Today / This week / All; quick add with date. Blocked 5: Hitachi WAC grill lock modification (→ Plant PPC, 5d overdue), 3.7.9 DV machine software validation & closer and MHI 15K3S: DV closure (→ DQA, `req-001`, Awaiting acknowledgement, needed 15 Oct), PP decision sheet (→ DQA, Awaiting commitment), Countermeasure … A18 (→ Electronics, +4d). My requests 3; My projects 4 (1200 mm IDU, Hitachi WAC FS, MHI 2028 BEE line-up, SAC 12K 5S H&C, all At risk). Ask R&D head button.
- **What it proves:** the engineer sees own work and the exact request each blocked item waits on.
- **Data:** mostly historical; SAC 12K project shown as simulated demo schedule.
- **Product documentation:** engineer workflow.
- **Executive presentation:** "one list per person".

### 07_work_item_drawer.png
- **Screen:** My Day with work-item drawer
- **Persona:** RAC engineer
- **Route:** `#/my-day` (drawer on "MHI 15K3S: DV closure")
- **Demo scenario:** none
- **Business capability:** shared work-item detail
- **Visible data:** Blocked; assignee Jatin Sharma, team RAC, Task, M · 2 pt, priority Normal; baseline, committed and forecast 16 Oct, actual blank; dependency `req-001` MHI 15K3S software validation, DQA, Awaiting acknowledgement, needed 15 Oct; history "req-001 raised · Jatin Sharma · 12 Oct". Complete disabled while blocked.
- **What it proves:** four date types are kept separately; completion is refused while a blocking request is open.
- **Data:** historical (imported).
- **Product documentation:** date semantics, work-item drawer.
- **Executive presentation:** "no silent date changes".

### 08_support_workspace.png
- **Screen:** Team workspace (supporting team)
- **Persona:** Electronics software lead (Dhiraj Gupta)
- **Route:** `#/team/electronics`
- **Demo scenario:** none
- **Business capability:** supporting team's incoming commitments
- **Visible data:** KPIs Incoming requests 36, Projects 9, Overdue 13, Blocked 26, Pending approvals 0, Unassigned 0. Filters Open 36 / New 1 / Awaiting commitment 14 / Countered 1 / Proposed 19 / Accepted 1 / Overdue 6 / Awaiting receipt 1 / Closed 0. Rows with requester team, needed-by, commitment, phase, requesting milestone and variance, actions Acknowledge / Propose date / Allocate.
- **What it proves:** the supporting team sees what it owes and the milestone impact on the requester.
- **Data:** mixed; `req-demo-*` rows simulated, `req-gen-*` and `req-0xx` historical/generated filler.
- **Note:** the table's last column is cut at the right edge at this width (scrolls inside its container).
- **Product documentation:** supporting lead workflow.
- **Executive presentation:** cross-department accountability.

### 09_request_negotiation.png
- **Screen:** Requests with request drawer
- **Persona:** Electronics software lead
- **Route:** `#/requests?id=req-demo-counter`
- **Demo scenario:** none (demo record)
- **Business capability:** date negotiation
- **Visible data:** "Software validation report for AQMS upload (3.0 TR)", `req-demo-counter`, Awaiting commitment, Demo scenario tag; RAC → Electronics, raised by Abhishek Sharma 5 Oct; step 3/6 "Next: Date proposed"; planned TAT 2 days, needed Mon 16 Nov, proposed Tue 24 Nov; "the requester countered the proposed date"; impacted milestone Proto closure Fri 18 Dec; unblocks 2.3.21 on Top Discharge ODU 3.0 TR; "Your move · propose a new date" with Needed by / +3d / +1w / +2w and Propose 16 Nov.
- **What it proves:** counter-proposals are recorded; a proposed date is not a commitment.
- **Data:** simulated demo data.
- **Product documentation:** request lifecycle.
- **Executive presentation:** "traceable commitments".

### 10_dqa_approvals.png
- **Screen:** Approvals
- **Persona:** DQA approver (DQA Lead)
- **Route:** `#/approvals`
- **Demo scenario:** none
- **Business capability:** DQA gate queue
- **Visible data:** tabs Pending 1 / Returned 0 / Approved 1 / Deliverables 1; MEI 36K 2S FS Cassette, DV, requested by Harvinder Singh 12 Oct, readiness 5/5 approved, outstanding 0, Pending co-approval. Sidebar: Approvals, My Day, Requests, Projects, Delay ledger.
- **What it proves:** DQA co-approves DV gates with readiness shown.
- **Data:** simulated demo data.
- **Product documentation:** DQA role, co-approval.
- **Executive presentation:** stage-gate story.

### 11_management_portfolio.png
- **Screen:** Portfolio
- **Persona:** Management (view only)
- **Route:** `#/portfolio`
- **Demo scenario:** none
- **Business capability:** portfolio status for management
- **Visible data:** 62 of 62 projects; Total 62, On track 5 (4 calculated · 1 deck), At risk 38 (27 · 11), Delayed 14 (7 · 7), On hold 5, Unknown health 19 "Shown as 13 Oct deck status". Filters incl. milestone date. List rows with stage rail, health and source ("13 Oct deck"), next milestone with variance, progress basis (Tasks / Plan activities / No schedule), open, blocking, owner. List / Board / Timeline and Export; no New project button.
- **What it proves:** calculated and deck health are never silently mixed; management has no edit controls.
- **Data:** mostly historical; health partly calculated on simulated demo schedules.
- **Product documentation:** management role, health sources.
- **Executive presentation:** portfolio overview slide.

### 12_projects_list.png
- **Screen:** Projects, List
- **Persona:** R&D head
- **Route:** `#/projects` (List)
- **Demo scenario:** none
- **Business capability:** project list
- **Visible data:** 62 projects; columns Project, Stage (rail), Health, Next milestone, Progress, Open, Blocking, Owner; e.g. 22K 3S INV H&C Tower Proto, 8 Oct → 20 Oct +12d, 71/137 plan activities; 3.7Tr 1S FS Cassette "No schedule".
- **What it proves:** one list with progress basis stated; no schedule is not shown as 0 %.
- **Data:** mostly historical.
- **Product documentation:** project views.
- **Executive presentation:** backup.

### 13_projects_board.png
- **Screen:** Projects, Board
- **Persona:** R&D head
- **Route:** `#/projects` (Board)
- **Demo scenario:** none
- **Business capability:** lifecycle board
- **Visible data:** columns CE 5, Proto 15, DV 15, PP 6, MP "No projects."; "5 more columns" scroll control; cards with milestone, variance, health with source, open, blocking, owner.
- **What it proves:** stage distribution of the portfolio; read-only (no drag-and-drop).
- **Data:** mostly historical.
- **Product documentation:** board grouping rules.
- **Executive presentation:** "where every project is in the lifecycle".

### 14_portfolio_timeline.png
- **Screen:** Projects, Timeline
- **Persona:** R&D head
- **Route:** `#/projects` (Timeline, Month)
- **Demo scenario:** none
- **Business capability:** portfolio timeline
- **Visible data:** 62 projects; Week / Month / Fit, Today; legend Current stage, Completed, Baseline, Committed, Committed milestone (no stage plan); Jul 2026 – Feb 2027 with today line; most rows "No schedule" with a milestone diamond; 22K Tower and Amber CBU 18K show stage bars (DV, PP).
- **What it proves:** same filtered rows as List/Board; projects without a plan are labelled, not drawn as bars.
- **Data:** mixed; bars come from simulated demo schedules, diamonds from historical milestones.
- **Product documentation:** timeline view.
- **Executive presentation:** use with caution; most rows are "No schedule".

### 15_project_overview.png
- **Screen:** Project workspace, Overview
- **Persona:** R&D head
- **Route:** `#/projects/prj-rac-01?tab=overview`
- **Demo scenario:** none
- **Business capability:** single project status
- **Visible data:** MHI 2028 BEE line-up (5 models), RAC · MHI, Satbir Singh; stage rail DV; health At risk (Calculated); Inspect stage; tabs incl. Requests 2, Deliverables 3/5; progress 96/137 (70 %); next milestone DV closure 30 Oct → 30 Oct "Forecast based on the dependency graph"; stage milestones table CE/Proto completed, DV current 30 Oct, PP 17 Dec, MP 23 Dec; gate readiness DV Not ready, 3/5 deliverables approved, 24/33 activities, "4 items missing"; Add task, Raise request, Put on hold, Request rebaseline.
- **What it proves:** baseline / committed / forecast / actual per stage and exact gate gaps on one page.
- **Data:** historical project with a demo dependency graph (illustrative).
- **Product documentation:** project workspace, milestones.
- **Executive presentation:** "one page per project".

### 16_project_activities.png
- **Screen:** Project workspace, Activities
- **Persona:** R&D head
- **Route:** `#/projects/prj-rac-01?tab=activities`
- **Demo scenario:** none
- **Business capability:** activity hierarchy with dependencies
- **Visible data:** "Demo dependency graph" tag; CE 15/15, Proto 57/57, DV current 24/33 "Forecast based on the dependency graph"; DV Documentation rows 3.1.1–3.1.4 with owner, Done, dates, Depends on (e.g. "1 ← 3.1.2"), deliverable Approved · Mandatory.
- **What it proves:** stage → group → activity structure, explicit dependencies, deliverable status beside execution status.
- **Data:** historical plan; dependency graph simulated (illustrative).
- **Product documentation:** activities, dependencies.
- **Executive presentation:** backup.

### 17_project_gantt.png
- **Screen:** Project workspace, Timeline (Gantt)
- **Persona:** R&D head
- **Route:** `#/projects/prj-rac-01?tab=timeline`
- **Demo scenario:** none
- **Business capability:** project Gantt with dependency links
- **Visible data:** Week / Month / Fit, Today; toggles Baseline, Committed, Forecast, Dependencies, Driving path; legend; "Demo dependency graph"; CE, Proto collapsed; DV expanded with DV Documentation 3.1.1–3.1.4 and 3.2.1 bars, baseline ghosts and finish-to-start links, Aug–Sep 2026.
- **What it proves:** bars use stored dates; only real (declared) dependency links are drawn.
- **Data:** historical dates; dependency graph simulated.
- **Product documentation:** scheduling model.
- **Executive presentation:** optional; label as illustrative graph.

### 18_project_deliverables.png
- **Screen:** Project workspace, Deliverables (DV)
- **Persona:** R&D head
- **Route:** `#/projects/prj-rac-04?tab=deliverables&stage=DV`
- **Demo scenario:** none (Scenario 01/02 project)
- **Business capability:** deliverable review and correction
- **Visible data:** SAC 12K 5S H&C; "Viewing DV … stages move only through a gate decision"; Deliverables 1/5 approved. 3.1.1 BOM share: Done, Approved rev 1, "Approved before tracking", No evidence. 3.1.3 Production guideline: Done, Returned rev 1, Demo scenario, reviewed by DQA Lead 12 Oct, observation "Production guideline misses the brazing torque table", evidence `Control_plan_rev_A.xlsx` sample with Replace / Withdraw, corrective work Not started (Jatin Sharma, due 15 Oct), Add evidence, Resubmit.
- **What it proves:** completion and approval are separate; a return creates accountable corrective work; imported approvals carry no invented evidence.
- **Data:** simulated demo data on an imported project; evidence is simulated metadata.
- **Product documentation:** deliverables, evidence, corrective work.
- **Executive presentation:** quality-gate story.

### 19_stage_gate.png
- **Screen:** Project workspace, Gates
- **Persona:** R&D head
- **Route:** `#/projects/prj-cac-06?tab=gates`
- **Demo scenario:** none
- **Business capability:** gate readiness
- **Visible data:** MEI 36K 2S FS Cassette, DV; "DV gate readiness" Ready for review; planned / committed closure 26 Oct, forecast 12 Oct; activities 33/33, deliverables done 5/5, approved 5/5, critical blockers None; approvers "DQA Lead (DQA), then Mahender Kumar (R&D head)"; Gate review "Waiting for DQA Lead since 12 Oct"; approval history with submissions and approvals (Demo scenario).
- **What it proves:** readiness requires approved deliverables and no critical blockers; approver chain is explicit.
- **Data:** simulated demo data.
- **Product documentation:** gate readiness.
- **Executive presentation:** stage-gate story.

### 20_gate_history.png
- **Screen:** Project workspace, Gates (after Go)
- **Persona:** R&D head
- **Route:** `#/projects/prj-duct-02?tab=gates&stage=DV` (after the capture script recorded Go in `/approvals`)
- **Demo scenario:** none (Go recorded by the capture script)
- **Business capability:** gate decision and audit trail
- **Visible data:** 5.5TR Inv Duct, now stage PP; Viewing DV; "Gate passed"; planned / committed 2 Nov, forecast 9 Oct, actual 13 Oct; 33/33, 5/5, None; Previous decisions "9 Oct Go"; approval history Moved to PP (13 Oct, Mahender Kumar), Head decision: Go (13 Oct), Co-approved (9 Oct, DQA Lead), Gate review requested (9 Oct, Iftekhar Ahmad), deliverable approvals.
- **What it proves:** the project advances only on the head's Go after DQA co-approval; actual closure = Go date.
- **Data:** simulated demo data plus a UI action in the capture run.
- **Product documentation:** gate decisions, history.
- **Executive presentation:** "controlled progression with a trail".

### 21_mother_project.png
- **Screen:** Programme page
- **Persona:** R&D head
- **Route:** `#/programmes/prg-tdodu`
- **Demo scenario:** none (Scenario 03 programme)
- **Business capability:** mother project with models
- **Visible data:** Top Discharge ODU, Room AC · outdoor units · RAC · Satbir Singh; Overall status At risk "Worst health of the active models"; First slip "No model forecast late"; Models 2 (Demo); 3.0 TR Cool Only Proto 18 Dec on date; 5.0 TR Cool Only Proto 15 Jan on date; shared blocker `req-tdodu-sw` "Common inverter controller drive software", waiting on Electronics, affects both models.
- **What it proves:** roll-up uses worst health and earliest slip, not an average; one shared blocker is tracked once.
- **Data:** simulated demo data (programme derived from the client's reference NPD dashboard).
- **Product documentation:** project hierarchy.
- **Executive presentation:** Scenario 03.

### 22_shared_dependency.png
- **Screen:** Requests with request drawer
- **Persona:** R&D head
- **Route:** `#/requests?id=req-tdodu-sw`
- **Demo scenario:** none
- **Business capability:** shared support requirement
- **Visible data:** All departments 106 open; drawer `req-tdodu-sw` Awaiting commitment, RAC → Electronics, raised by Abhishek Sharma 8 Oct, 3/6; blocks 2.3.8 Software arrangement (3.0 TR and 5.0 TR); needed Tue 20 Oct, proposed not yet; details "(demo)"; impacted milestone Proto closure Fri 18 Dec; Cancel request; comments.
- **What it proves:** one request linked to two consumer models.
- **Data:** simulated demo data.
- **Product documentation:** shared dependencies.
- **Executive presentation:** Scenario 03.

### 23_delay_ledger.png
- **Screen:** Delay ledger
- **Persona:** R&D head
- **Route:** `#/ledger`
- **Demo scenario:** none
- **Business capability:** delay attribution
- **Visible data:** All history; Revisions recorded 42; Activity-days lost 297 (gross); Root-cause days 262 ("7 knock-on moves not counted again"); Net milestone variance 98 d ("7 of 37 projects late today"); Most days booked to Purchase / Sourcing 124 d (47 %). Root-cause by reason: Supplier/material 144 d, Waiting on another department 78 d, Lab slot 13 d, Firmware/software 12 d, Design change 9 d, Test failure 6 d. By department: Purchase/Sourcing 124, Electronics 71, DQA 25, Supplier 20, Lab 13, RAC 9. Delivery scorecard (Electronics 34 open, 1 delivered, 0 % on time).
- **What it proves:** gross, root-cause and net figures are kept apart; knock-ons are not double-counted.
- **Data:** mixed historical and simulated; not measured Amber performance; do not quote the numbers as results.
- **Product documentation:** delay attribution.
- **Executive presentation:** method slide only, with a "demo data" caption.

### 24_lab_capacity.png
- **Screen:** Labs
- **Persona:** Lab lead (Deepak Kumar)
- **Route:** `#/labs`
- **Demo scenario:** none (Scenario 04 data)
- **Business capability:** lab slot planning
- **Visible data:** "Demo availability"; next two weeks grid for Psy Lab 3, 4/5, 6, 7 (Tue 13 – Mon 26 Oct) with Free / Requested / Booked and two "Conflict" cells on Psy Lab 4/5 (14–15 Oct). Lab history (13 Oct deck): Sep booked 100 %, Sep loss 3.5 h / 11.5 h / 2 h / 0 h, Oct tests 7 / 25 / 0 / 10. Bookings 4: PSY + noise confirmation (Requested, Book), DV PSY test (SAC 12K 5S H&C) Requested 15–19 Oct "Overlaps Stress test (4Tr 3S INV) (14 Oct–16 Oct)" with "Book 19 Oct–21 Oct", Stress test Booked, Reliability lab alignment run Booked.
- **What it proves:** conflicts are shown before booking and only the next free slot is offered.
- **Data:** lab history historical; availability and bookings simulated.
- **Product documentation:** laboratory capacity.
- **Executive presentation:** Scenario 04.

### 25_project_creation.png
- **Screen:** New project wizard, step 1
- **Persona:** RAC team leader
- **Route:** `#/team/rac` (dialog open)
- **Demo scenario:** none (input typed by the capture script)
- **Business capability:** guided project creation
- **Visible data:** steps Details, Models, Workflow, Milestones, Team, Review; Project name "Inverter ODU 2027 platform", Customer "Amber CBU", owning team RAC (fixed), project type Full NPD, owner Satbir Singh (team lead), programme None; Step 1 of 6. Team page behind.
- **What it proves:** creation starts from a template with structured fields.
- **Data:** simulated (typed input; not saved).
- **Product documentation:** project creation.
- **Executive presentation:** Scenario 05.

### 26_meeting_review.png
- **Screen:** Meeting page, scheduled
- **Persona:** RAC team leader
- **Route:** `#/meetings/mtg-…` (after Schedule & send invite from `prj-rac-01`)
- **Demo scenario:** none
- **Business capability:** project review meeting
- **Visible data:** "Weekly cross-functional review · MHI 2028 BEE line-up (5 models)", Tue 13 Oct 11:00, 60 min weekly, DV stage, Scheduled; stepper Scheduled & invited → Meeting ended → Draft MOM → Published; Auto agenda 5 (milestone DV closure 30 Oct, Blocked `tsk-011`, Overdue `tsk-004`, open requests `req-001`, `req-002`); Teams meeting (Simulated) with fake link, Join, Copy, "Invite sent to 5 attendees"; Project review panel (DV closure 30 Oct, forecast 30 Oct (0d), 2 open blockers, 0 pending decisions); "Simulate: meeting ended".
- **What it proves:** the agenda is built from live project state.
- **Data:** historical project data; meeting and Teams link simulated.
- **Product documentation:** meeting workflow.
- **Executive presentation:** optional.

### 27_recovery_follow_up.png
- **Screen:** Control Tower, Following up
- **Persona:** R&D head
- **Route:** `#/tower` (Following up tab)
- **Demo scenario:** none
- **Business capability:** decision follow-through
- **Visible data:** one row: "Proto closure delayed by 4 days" (2.4.9 FFR Checklist review); decision recorded "Recovery plan asked · 12 Oct"; follow-up owner Satbir Singh; follow-up task "Recovery plan: 2.4.9 FFR Checkli…"; milestone Proto closure; latest status "Task open · +4d".
- **What it proves:** a recorded decision stays visible until the cause is gone.
- **Data:** simulated demo data.
- **Product documentation:** exception lifecycle.
- **Executive presentation:** "decisions are followed up".

### 28_project_requests.png
- **Screen:** Project workspace, Requests
- **Persona:** R&D head
- **Route:** `#/projects/prj-rac-01?tab=requests`
- **Demo scenario:** none
- **Business capability:** project-level dependencies
- **Visible data:** 2 requests: MHI 15K3S software validation `req-001` RAC → DQA, required 15 Oct, no accepted commitment, Awaiting acknowledgement, Blocking 3.7.9; MHI 12K5S software change `req-002` RAC → Electronics, 20 Oct proposed, Awaiting acceptance, Blocking DV closure 20 Oct.
- **What it proves:** proposed and accepted commitments are shown separately.
- **Data:** historical (imported).
- **Product documentation:** requests.
- **Executive presentation:** backup.

### 29_incoming_request_detail.png
- **Screen:** Requests with request drawer
- **Persona:** Electronics software lead
- **Route:** `#/requests?id=req-demo-new`
- **Demo scenario:** none (demo record)
- **Business capability:** acknowledging a new request
- **Visible data:** "Final software after tube vibration test (5.0 TR)", `req-demo-new`, Awaiting acknowledgement, Demo scenario; RAC → Electronics, raised by Sashi 12 Oct; 2/6; planned TAT 2 days, needed Mon 14 Dec, committed not yet; impacted milestone Proto closure Fri 15 Jan; unblocks 2.3.21 (Top Discharge ODU 5.0 TR); "Your move · acknowledge" button.
- **What it proves:** the supporting team sees impact and its next move.
- **Data:** simulated demo data.
- **Product documentation:** request lifecycle.
- **Executive presentation:** optional.

### 30_resource_allocation.png
- **Screen:** Workload member panel
- **Persona:** RAC team leader
- **Route:** `#/team/rac?view=workload` (Jatin Sharma selected; page scrolled)
- **Demo scenario:** none
- **Business capability:** rebalancing work
- **Visible data:** "Jatin Sharma: open work 26", "11/10 pts this week · 4 projects"; items with due date, points and "Reassign to…" select, e.g. Software arrangement (1 Oct, overdue), Hitachi WAC grill lock (Blocked), Correct 3.1.3 … (15 Oct), 3.7.9 DV machine software validation (SAC, 28 Oct), 3.8 DV Signed off (30 Oct).
- **What it proves:** reassignment is per item and manual.
- **Data:** mixed historical and simulated.
- **Product documentation:** resource management.
- **Executive presentation:** Scenario 04.

### 31_deliverable_review.png
- **Screen:** Approvals, Deliverables queue
- **Persona:** DQA approver
- **Route:** `#/approvals` (Deliverables tab)
- **Demo scenario:** none
- **Business capability:** deliverable review
- **Visible data:** SAC 12K 5S H&C 1; 3.6.1 DV machine test plan signed off, Suraj Mehta · approval, Done, In review rev 1, Demo scenario, submitted 12 Oct; evidence `DV_test_report.pdf` sample 1.1 MB; History (2); Approve / Return.
- **What it proves:** DQA reviews a specific revision with its evidence reference.
- **Data:** simulated demo data; evidence is simulated metadata.
- **Product documentation:** DQA review.
- **Executive presentation:** Scenario 02.

### 32_mom_action_workflow.png
- **Screen:** Meeting page, Draft MOM
- **Persona:** RAC team leader
- **Route:** `#/meetings/mtg-…` (after Simulate: meeting ended, Draft MOM)
- **Demo scenario:** none
- **Business capability:** minutes and actions
- **Visible data:** status Ended; step 3 Draft MOM; Transcript (Simulated Teams transcript) with speaker filters and timestamped lines; Minutes of meeting (Draft) "Generated from the transcript. Review before publishing."; D1 "Electronics releases the final 15K3S build to DQA by Monday the 19th" (line 7) with follow-up for Neeraj Kumar due 19 Oct; actions A1–A3 with owner and date pickers and line references (12, 14, 16).
- **What it proves:** each decision and action links to its transcript line and has an owner and date before publishing.
- **Data:** simulated (fixed sample transcript; rule-based draft, not AI).
- **Product documentation:** MOM workflow.
- **Executive presentation:** optional; state "simulated transcript".

### 33_presenter_menu.png
- **Screen:** Presenter menu over Control Tower
- **Persona:** R&D head
- **Route:** `#/tower`
- **Demo scenario:** none
- **Business capability:** demo control
- **Visible data:** Presenter (Demo); Demo scenarios: Load scenario…, Presenter guide; Demo clock: date 10/13/2026, +1 day, +1 week, Run 08:30; Reset demo…; Developer utilities: Simulated outbox 0, My Day in a phone frame, Styleguide, Debug.
- **What it proves:** demo controls are kept out of the product navigation.
- **Data:** n/a (tooling).
- **Product documentation:** demo guide only.
- **Executive presentation:** not recommended.

### 34_demo_scenario_launcher.png
- **Screen:** Demo scenarios dialog
- **Persona:** R&D head
- **Route:** `#/tower`
- **Demo scenario:** list of 01–05
- **Business capability:** guided demonstrations
- **Visible data:** 01 Cross-department delay (RAC team leader, 14 steps); 02 Manufacturing stage gate (RAC engineer, 8); 03 Shared model dependency (RAC team leader, 8); 04 Resource and lab bottleneck (Lab lead, 6); 05 New product development (RAC team leader, 6); one-line purpose each; Choose buttons.
- **What it proves:** the five stories are repeatable from a reset.
- **Data:** n/a (tooling).
- **Product documentation:** demo guide.
- **Executive presentation:** agenda slide for the live demo.

### 35_presenter_guide.png
- **Screen:** Project Activities with presenter guide panel
- **Persona:** RAC team leader
- **Route:** `#/projects/prj-rac-04?tab=activities`
- **Demo scenario:** 01 Cross-department delay (just loaded)
- **Business capability:** presenter guidance
- **Visible data:** guide "Cross-department delay", "0 / 12 verified steps done"; steps 1–2 marked Talking point; step 3 "Open 3.7.9 and raise a blocker to Electronics" with expected result and RAC engineer → button; steps 4–5; footer "Ticks come from the demo data, not from clicking through." Behind: SAC 12K 5S H&C activities, DV current 26/33, Demo dependency graph, 3.1.3 with "1 task".
- **What it proves:** steps are verified from state, not clicks.
- **Data:** simulated demo data.
- **Product documentation:** demo guide.
- **Executive presentation:** not recommended.

### 36_mobile_navigation.png
- **Screen:** Navigation drawer at phone width (390×844)
- **Persona:** RAC team leader
- **Route:** `#/projects/prj-rac-04?tab=activities` (after Scenario 01 load)
- **Demo scenario:** 01 (state only)
- **Business capability:** phone access
- **Visible data:** drawer with Team workspace, My Day, Projects (active), Team tasks, Requests, Workload, Labs, Delay ledger, Meetings; persona Satbir Singh; header icons search, date, notifications.
- **What it proves:** the same role menu works as a drawer on a phone.
- **Data:** n/a (navigation).
- **Product documentation:** responsive layout.
- **Executive presentation:** "laptop first, phone second".

## Phase 05.1 update (Light and Dark)

Folder `docs/collateral/phase05_1/`: 21 screens × 2 themes, 1600×900, real application states after a fresh reset (demo date 13 Oct 2026). Capture: `npx playwright test -c playwright.collateral.config.ts tests/collateral/capture051.spec.ts`. Data: imported 13 Oct deck records plus the labelled Phase 05 demo layer; Dashboard figures are calculated live (no trends fabricated). These supersede the Phase 05 captures of the Control Tower (01, 02, 27), Portfolio (11) and analytics sections where colours or layout changed; the Phase 05 set remains valid for workflow screens.

| Files | Screen | Persona | Route | What it shows |
|---|---|---|---|---|
| `01_control_tower_light.png` / `01_control_tower_dark.png` | Control Tower | R&D head | `#/tower` | Decision-first Tower: Needs action banner (danger: milestone risks), emphasised Needs action KPI, inbox |
| `02_decision_drawer_light.png` / `02_decision_drawer_dark.png` | Decision drawer | R&D head | `#/tower` | Milestone risk detail with responsibility and actions |
| `03_dashboard_overview_light.png` / `03_dashboard_overview_dark.png` | Dashboard · Overview | R&D head | `#/dashboard` | Health KPIs with green on-track, ring, stage bars, health by team |
| `04_dashboard_delivery_light.png` / `04_dashboard_delivery_dark.png` | Dashboard · Delivery | R&D head | `#/dashboard?tab=delivery` | Project-scope delivery counts, milestone table, no-data on-time closure, deck task counts |
| `05_dashboard_dependencies_light.png` / `05_dashboard_dependencies_dark.png` | Dashboard · Dependencies | R&D head | `#/dashboard?tab=dependencies` | Request phases, root-cause vs gross delay by department, blocker ageing, commitment reliability |
| `06_dashboard_resources_light.png` / `06_dashboard_resources_dark.png` | Dashboard · Resources | R&D head | `#/dashboard?tab=resources` | Capacity green/amber/red (R5), load by team and person, lab bookings + deck history |
| `07_dashboard_governance_light.png` / `07_dashboard_governance_dark.png` | Dashboard · Governance | R&D head | `#/dashboard?tab=governance` | Gates, deliverable status, revisions, recovery plans, turnaround, upcoming milestones |
| `08_projects_list_light.png` / `08_projects_list_dark.png` | Projects list | R&D head | `#/projects` | Health labels incl. Delayed; plan-backed green stage rails |
| `09_projects_board_light.png` / `09_projects_board_dark.png` | Projects board | R&D head | `#/projects` | Board columns with semantic health |
| `10_portfolio_timeline_light.png` / `10_portfolio_timeline_dark.png` | Portfolio timeline | R&D head | `#/projects` | Completed stages green, current blue |
| `11_project_gantt_light.png` / `11_project_gantt_dark.png` | Project Gantt | R&D head | `#/projects/prj-rac-01?tab=timeline` | Done bars green, theme-aware connectors |
| `12_delay_ledger_light.png` / `12_delay_ledger_dark.png` | Delay ledger | R&D head | `#/ledger` | Recharts in both themes |
| `13_request_drawer_light.png` / `13_request_drawer_dark.png` | Request drawer | R&D head | `#/requests?id=req-tdodu-sw` | Shared request, stepper colours |
| `14_appearance_menu_light.png` / `14_appearance_menu_dark.png` | Appearance menu | R&D head | `sidebar` | Light / Dark / System |
| `15_team_workspace_light.png` / `15_team_workspace_dark.png` | Team workspace | RAC team leader | `#/team/rac` | Intervention banner, KPI strip, workload colours |
| `16_engineer_my_day_light.png` / `16_engineer_my_day_dark.png` | My Day | RAC engineer | `#/my-day` | Overdue banner |
| `17_work_item_drawer_light.png` / `17_work_item_drawer_dark.png` | Work-item drawer | RAC engineer | `#/my-day` | Drawer in theme |
| `18_supporting_lead_light.png` / `18_supporting_lead_dark.png` | Supporting lead workspace | Electronics software lead | `#/team/electronics` | "Requests awaiting your response" banner |
| `19_dqa_approvals_light.png` / `19_dqa_approvals_dark.png` | DQA approvals | DQA approver | `#/approvals` | "Approvals pending" banner |
| `20_lab_calendar_light.png` / `20_lab_calendar_dark.png` | Lab calendar | Lab lead | `#/labs` | Booking-conflict banner |
| `21_management_dashboard_light.png` / `21_management_dashboard_dark.png` | Management Dashboard | Management | `#/dashboard` | Read-only analytical home |
