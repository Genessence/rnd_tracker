# Amber R&D Control Tower: client demonstration script

Proof-of-concept (POC) demonstration script for Amber's R&D team. The application runs entirely in the browser on data taken from the R&D AC review deck of 13 Oct 2026, with demonstration schedules added for a small set of projects. Nothing is sent, uploaded or integrated.

Three formats:

| Format | Length | Audience | Built from |
|---|---|---|---|
| A. Executive demonstration | 15 min | R&D head, management | Reset state plus a short live run of Scenario 01 |
| B. Functional demonstration | 30 min | R&D head, team leaders, DQA, lab | Scenarios 05, 01, 04, 02, 03 in that order |
| C. Stakeholder walkthrough | 5–10 min per persona | One role at a time | Reset state |

Screenshot references are files in `docs/collateral/screenshots/` (1600 × 900, real application states captured on 13 Oct demo data). Use them as slides or as a fallback when a live step fails.

---

## 1. Before the demonstration

### 1.1 Pre-demo checklist

| Check | How |
|---|---|
| Build and URL | Use the hosted build, or run `npm run build` then `npm run preview` and open the printed URL. Start at `#/tower`. Open the URL once before the meeting so the browser has loaded every page. |
| Browser | Current Chrome or Edge, normal (not private) window, no other tab on the same URL. Demo data is stored in this browser only. |
| Zoom and size | Browser zoom 100 %. Window 1440–1600 px wide (the screenshots are 1600 × 900). Below about 1280 px the presenter guide covers part of the tables. |
| Clean start | Presenter control (date button, top right, shows "Tue 13 Oct") › **Reset demo…** › **Reset demo**. A toast reads "Demo reset to 13 Oct". |
| Date | The header shows **Tue 13 Oct**. Do not change the demo date, use **+1 day**, **+1 week** or **Run 08:30** during a scenario: the scenario checks assume 13 Oct. |
| Persona | Bottom of the sidebar shows the current person. Use **Switch persona** to change role. Executive format starts as **R&D head** (Mahender Kumar). |
| Presenter guide | Opens automatically after **Load scenario…**. Close it (**Close presenter guide**, the × at the top of the panel) before opening a drawer or dialog: drawers sit above the guide, and the guide covers the right-hand 380 px of the page. Re-open it from Presenter › **Presenter guide**. |
| Fallback material | Keep `docs/collateral/screenshots/` open in an image viewer on the second screen. |
| Notifications | Silence desktop notifications on the presenting machine. |

### 1.2 Presenter controls (screenshots `33_presenter_menu.png`, `34_demo_scenario_launcher.png`, `35_presenter_guide.png`)

The presenter control is the date button in the header (accessible name "Presenter controls, demo date …"). It is presenter tooling, not part of the product.

- **Demo scenarios**
  - **Load scenario…** lists the five scenarios. **Choose** shows the starting persona, starting state and outcome; **Replace demo data and load** resets the data to the scenario start, switches persona, opens the start route and opens the guide. A toast reads "Scenario loaded: <name>". **Back** cancels without changing anything.
  - **Presenter guide** shows the loaded scenario's steps. Each step has an action, "Expected:", "Point:" and a persona button (for example **RAC engineer →**) that switches persona and opens that step's route. Steps marked **Talking point** have no tick. Other steps tick **Done** only when the demo data shows the result; the header reads "n / m verified steps done". Clicking through does not tick anything.
- **Demo clock**: demo date, **+1 day**, **+1 week**, **Run 08:30**. Not used in this script.
- **Reset demo…**: confirmation dialog, then the 13 Oct starting data. View preferences (sidebar, project view) are kept.
- **Developer utilities**: Simulated outbox, My Day in a phone frame, Styleguide, Debug. Only the outbox and the phone frame are used, and only on request.

### 1.3 General recovery procedure

Use the lightest option that works.

1. **Wrong screen or wrong persona**: open the presenter guide and click the current step's persona button. It sets the persona and the route the step expects.
2. **A drawer or dialog is in the way**: press Escape.
3. **A step went wrong (wrong date, wrong department, extra action)**: Presenter › **Load scenario…** › same scenario › **Replace demo data and load**. The scenario restarts from an identical state. Replay the completed steps quickly or move on and use the screenshot.
4. **Data looks wrong outside a scenario**: Presenter › **Reset demo…** › **Reset demo**.
5. **Page error**: the error panel offers **Reload page** and **Return to workspace**; if it persists, the root error panel offers reset of the demo data.
6. **Browser unusable**: continue from the screenshots listed for each segment.

### 1.4 What is simulated

Say this once, early, and repeat when the item appears. Simulated items carry a "Simulated", "Demo" or "Demo availability" tag on screen.

| Item | In the POC |
|---|---|
| Microsoft Teams | Meeting links are placeholders. No meeting is created. |
| Outlook and email | Every email goes to the in-app Simulated outbox. Nothing is sent. |
| Meeting transcripts and minutes | "Simulate: meeting ended" loads a fixed sample transcript; minutes are drafted by simple rules, not by AI. |
| Evidence files | Evidence is a reference (sample document or link). No file is uploaded or stored. |
| Lab availability | Lab slots and bookings are demo availability, not a lab system. |
| Demo schedules | Ten projects carry activity schedules: the MHI 2028 showcase, the Top Discharge ODU demo programme and demo schedules on imported projects (marked "Demo schedule" / "Demo"). Other projects show "No schedule". |
| Departments outside R&D | Sourcing, Plant PPC, DQA requests and others are recorded by R&D "for" the department ("entered by … for …"), as agreed in the questionnaire. |
| Sign-in and security | The persona switcher stands in for sign-in. |
| AQMS, Teamcenter | Named only. No integration. |
| Dependency graph | The DV dependency graph is illustrative and labelled "Demo dependency graph". |

### 1.5 Projects and people used

| Project | What it shows |
|---|---|
| SAC 12K 5S H&C (RAC, DV, closure committed 29 Oct, at risk) | Scenarios 01, 02, 04 |
| Top Discharge ODU 3.0 TR and 5.0 TR (demo programme, Proto) | Scenario 03, shared Electronics dependency |
| 22K 3S INV H&C Tower (CAC, Proto, +12 days, firmware root cause) | Head decision drawer |
| Amber CBU 18K 3S 10-pole (RAC, Proto, +7 days, sourcing root cause) | Date extension and recovery plan follow-up |
| MEI 36K 2S FS Cassette (CAC, DV) | Gate awaiting DQA co-approval |
| 5.5TR Inv Duct (Ductables, DV) | Gate co-approved by DQA, awaiting the head's Go |
| MHI 2028 (RAC, DV showcase) | Project overview, activities, Gantt, meetings |

| Persona (switcher label) | Person | Lands on |
|---|---|---|
| R&D head | Mahender Kumar | Control Tower `#/tower` |
| RAC team leader | Satbir Singh | Team workspace `#/team/rac` |
| RAC engineer | Jatin Sharma | My Day `#/my-day` |
| Electronics software lead | Dhiraj Gupta | Team workspace `#/team/electronics` |
| DQA approver (gates) | DQA lead | Approvals `#/approvals` |
| Lab lead (test slots) | Deepak Kumar | Labs `#/labs` |
| Management (view only) | Management lead | Portfolio `#/portfolio` |

---

## 2. Format A: 15-minute executive demonstration

Purpose: show the four first-release priorities from Amber's questionnaire (26 Nov 2026): blockers tracked with a committed date, no silent date changes, a delay ledger that names the root cause, and escalation of exceptions only. Do not tour menus.

Start: Presenter › **Reset demo…** › **Reset demo**. Persona **R&D head**. Route `#/tower`.

### A1. The problem (0:00–1:30)

| | |
|---|---|
| Persona / route | R&D head, `#/tower` (or no screen) |
| Project | Portfolio |
| Action | None. State the problem in Amber's terms: the weekly review deck is compiled by hand; blockers on other departments are chased by phone; dates change without a reason; the head sees everything rather than the exceptions. |
| Expected result | Control Tower visible in the background. |
| Business message | "This is a working model of how the review could run from one record instead of a weekly deck." |
| Screenshot | `01_head_control_tower.png` |
| Fallback | Screenshot. |

### A2. The head sees exceptions, not routine work (1:30–4:00)

| | |
|---|---|
| Persona / route | R&D head, `#/tower` |
| Project | 22K 3S INV H&C Tower |
| Action | 1. Point at the four KPI tiles: **Needs action**, **Following up**, **Red projects**, **Gate reviews**. Each count opens the list it counts. 2. In the decision inbox click the filter **Milestone risk**. 3. Click the row "Proto closure delayed by 12 days" (22K 3S INV H&C Tower). 4. In the drawer show "Decision requested", committed vs forecast milestone, the responsible team, the latest delay reason and the available actions. Press Escape. 5. Click the tab **Following up**. |
| Expected result | The drawer explains the issue in business language and offers only the relevant actions. Following up lists decisions already taken whose cause remains (Amber CBU 18K 3S 10-pole recovery plan). |
| Business message | "The head acts on exceptions. A decision stays visible until the problem is actually gone, not when someone types a reply." |
| Screenshot | `01_head_control_tower.png`, `02_head_decision_detail.png`, `27_recovery_follow_up.png` |
| Fallback | Escape closes the drawer. Screenshots 02 and 27. |

### A3. One blocker, one promise, one root cause (4:00–9:00), live, Scenario 01 steps 3–9

Load: Presenter › **Load scenario…** › **Choose scenario Cross-department delay** (button **Choose** on row 01) › **Replace demo data and load**. Close the guide.

| Step | Persona / route | Action (exact labels) | Expected result |
|---|---|---|---|
| 1 | RAC engineer, `#/projects/prj-rac-04?tab=activities` | Click activity **DV machine software validation & closer** (3.7.9). In the drawer: **More actions** › **Raise request**. **What do you need**: "Inverter controller software". **Send to**: Electronics. Click **Raise request**. | Toast "Request raised to Electronics". The activity shows it is blocked by Electronics. |
| 2 | Electronics software lead, `#/requests?queue=incoming` | Click the request "Inverter controller software". Click **Acknowledge**, then **Propose <date>**. | Phase moves to awaiting acceptance by RAC. |
| 3 | RAC engineer, same request | Click **Accept**. | Accepted. 3.7.9 is constrained by the accepted date. |
| 4 | Electronics software lead, same request | Click **Revise commitment…**. **New date**: 2 Nov. Reason **Firmware / software**. **Days lost are booked to**: Electronics. Click **Move to 2 Nov**. | Toast "Moved to 2 Nov: Inverter controller software". A reason and the responsible department were required. |
| 5 | RAC team leader, `#/projects/prj-rac-04?tab=timeline` | Show the Gantt. | DV sign-off (3.8) forecast has moved past its commitment; 3.7.6 on the parallel lab branch has not moved. |
| 6 | R&D head, `#/ledger` | Show the delay ledger. | The lost days are booked once, to Electronics, as the root cause. Knock-on moves are not counted again. |
| 7 | R&D head, `#/tower` | Filter **Milestone risk**; the row "DV closure delayed by N days" for SAC 12K 5S H&C is now present. | The exception reached the head without anyone escalating it by phone. |

| | |
|---|---|
| Project | SAC 12K 5S H&C |
| Business message | "A blocker is a tracked request with a committed date. Changing a promise needs a reason and a responsible department. The ledger counts the root cause once, and the head sees the milestone risk automatically." |
| Screenshot | `07_work_item_drawer.png`, `09_request_negotiation.png`, `17_project_gantt.png`, `23_delay_ledger.png`, `02_head_decision_detail.png` |
| Fallback | Open the guide and use the current step's persona button. If a wrong date or department was entered, reload Scenario 01 and repeat steps 1–4 (about 2 minutes), or switch to screenshots 09, 17, 23. Step 4 must use a date that pushes 3.8 past 29 Oct (2 Nov works); an earlier date will not move the milestone. |

### A4. Controlled stage gates (9:00–11:30)

Data from Scenario 01 still contains the gate demo records (every scenario starts from the reset data).

| | |
|---|---|
| Persona / route | R&D head, `#/projects/prj-cac-06?tab=gates`, then `#/approvals` |
| Project | MEI 36K 2S FS Cassette; 5.5TR Inv Duct |
| Action | 1. On MEI 36K 2S FS Cassette › **Gates**, show readiness: mandatory deliverables done and approved, no critical blockers, the exact missing list. 2. Open `#/approvals`, click **5.5TR Inv Duct**. In the "DV gate" dialog show DQA co-approval, then click **Go**. Press Escape. 3. Open `#/projects/prj-duct-02?tab=gates&stage=DV` and show the approval history. |
| Expected result | Toast starting "Go:". 5.5TR Inv Duct moves from DV to PP. History lists the DQA co-approval and the head's Go. |
| Business message | "Progress of 100 % does not open a gate. DQA reviews deliverables; the head decides Go, Conditional go, Hold, Recycle or Stop; only the gate engine moves a stage." |
| Screenshot | `19_stage_gate.png`, `10_dqa_approvals.png`, `20_gate_history.png` |
| Fallback | If **Go** is not offered, check the persona is R&D head (Switch persona). Otherwise screenshots 19, 10, 20. |

### A5. Every role sees its own part of the same record (11:30–13:30)

| | |
|---|---|
| Persona / route | RAC engineer `#/my-day`; RAC team leader `#/team/rac`; Management `#/portfolio` |
| Project | All |
| Action | Switch persona three times. Engineer: grouped work (blocked, overdue, today, upcoming) with one-click **Complete**. Team leader: KPIs and the **Needs attention** queue with a direct action on every row. Management: portfolio, read-only. |
| Expected result | Each persona lands on its own page. Management has no edit actions. |
| Business message | "One list, everyone sees their part, only exceptions travel up. Updates are entered once." |
| Screenshot | `06_engineer_my_day.png`, `03_team_workspace.png`, `11_management_portfolio.png` |
| Fallback | Screenshots. |

### A6. What this is, and what it is not (13:30–15:00)

| | |
|---|---|
| Persona / route | Any, or no screen |
| Action | Summarise section 1.4 (what is simulated). State that this is a POC: no measured savings, no production integration. Propose next steps (confirm the open questionnaire items, agree production scope). |
| Business message | "The workflow is demonstrated end to end on your own deck data; the integrations and the production platform are the next decision." |
| Screenshot | `36_mobile_navigation.png` if asked about phone use (laptop first, phone second). |
| Fallback | None needed. |

---

## 3. Format B: 30-minute functional demonstration

A connected manufacturing story: a project is initiated, a cross-department delay hits DV, a lab slot conflicts, the DV gate is passed, and a shared component affects two models. Each scenario is loaded separately and starts from the same reset data, so data created in one scenario (for example the new project in Scenario 05) is not carried into the next. Say this once at the start: "Each chapter starts from a clean state so you see the same result every time."

Timing: Scenario 05 (5 min), Scenario 01 (9 min), Scenario 04 (4 min), Scenario 02 (8 min), Scenario 03 (4 min).

Before each scenario: Presenter › **Load scenario…** › **Choose** on the scenario row › **Replace demo data and load**. Close the guide before opening any drawer; re-open it to show the ticks.

### B1. Scenario 05: New product development (5 min)

Objective: standardised project initiation (template, stages, feasible milestones, allocation, published baseline). Starts as RAC team leader on `#/team/rac`. 2 verified steps of 6.

| # | Persona / route | Action (exact labels) | Expected result | Business message |
|---|---|---|---|---|
| 1 | RAC team leader, `#/team/rac` | Click **New project**. Enter **Project name** and **Customer** (and **Product family**). | The six-step wizard opens; **Owning team** is fixed to RAC; **Project type** defaults to NPD. | One guided start for every project. |
| 2 | RAC team leader, wizard | In **Structure** choose **Mother project**, add two **Model name** / **Capacity** rows. **Project type**: Full NPD. Review stages. Enter a **Target production release** that is too early to show the block, then a feasible one. On the allocation step tick **Jatin Sharma** and click **Use suggestions**. | An infeasible target is blocked with the gap shown; **Activity owners** shows activities assigned. Choosing "Variant" with skipped stages shows "Needs R&D head approval". | Planning starts from the template, not a blank sheet. |
| 3 | RAC team leader, wizard | Click **Publish project**. | Two model projects open with baseline v1; the project page shows the tabs Overview, Activities, Timeline, Requests, Deliverables, Gates, History. | Ownership is clear from publication. |
| 4 | RAC engineer, `#/my-day` | Switch persona. View **All**. | Activities from the new project are listed. | Assignments reach people at once. |
| 5 | RAC team leader, `#/projects` | Switch **List**, **Board**, **Timeline**. | The new projects appear in all three with the same counts. | One project list, three views. |
| 6 | Management (view only), `#/portfolio` | Switch persona. | The new project is visible, read-only. | Leadership sees status without asking. |

- Screenshots: `25_project_creation.png`, `06_engineer_my_day.png`, `12_projects_list.png`, `13_projects_board.png`, `14_portfolio_timeline.png`, `11_management_portfolio.png`.
- Recovery: Escape closes the wizard without creating anything. If step 4 does not tick, Jatin was not ticked on the allocation step; reload Scenario 05 and repeat. If time is short, stop after step 3 and show screenshots for 4–6.

### B2. Scenario 01: Cross-department delay (9 min)

Objective: early visibility of a blocked activity, a traceable commitment and exception-based head intervention. Project SAC 12K 5S H&C (DV, closure committed 29 Oct). Starts as RAC team leader on `#/projects/prj-rac-04?tab=activities`. 12 verified steps of 14.

| # | Persona / route | Action (exact labels) | Expected result | Business message |
|---|---|---|---|---|
| 1 | RAC team leader, `#/projects/prj-rac-04?tab=activities` | Click **DV machine software validation & closer** (3.7.9). | The work-item drawer shows owner Jatin Sharma, committed and forecast dates. | One shared work item, the same in every view. |
| 2 | RAC engineer, `#/my-day` | Find 3.7.9 in My Day. | Work grouped as blocked, overdue, today, upcoming. | The engineer sees only their own work. |
| 3 | RAC engineer, `#/my-day` | On the 3.7.9 row: **More actions** › **Raise blocker** (or in the drawer: **More actions** › **Raise request**). **What do you need**: "Inverter controller software". **Send to**: Electronics. Click **Raise request**. | Toast "Request raised to Electronics". 3.7.9 shows Blocked → Electronics. | A blocker is a tracked request, not a phone call. |
| 4 | Electronics software lead, `#/requests?queue=incoming` | Click the request. Click **Acknowledge**. | Phase moves to Awaiting commitment. | The supporting team owns its response. |
| 5 | Electronics software lead, same request | Click **Propose <date>**. | Awaiting acceptance by RAC. | A proposed date is not yet a commitment. |
| 6 | RAC engineer, `#/requests?queue=outgoing` | Click the request; **Accept** (or counter first). | Accepted; 3.7.9 is constrained by it. | Negotiation is recorded. |
| 7 | Electronics software lead, same request | **Revise commitment…**; **New date** 2 Nov; reason **Firmware / software**; **Days lost are booked to** Electronics; **Move to 2 Nov**. | Toast "Moved to 2 Nov: Inverter controller software". Reason and department are required. | Changing a promise needs a reason. |
| 8 | RAC team leader, `#/projects/prj-rac-04?tab=timeline` | Show the Gantt. | 3.8 DV sign-off forecast moves past its commitment; 3.7.6 on the lab branch does not move. | Only driven successors move. |
| 9 | R&D head, `#/ledger` | Show the ledger. | Days booked once to Electronics as root cause. | Knock-on moves are not double-counted. |
| 10 | R&D head, `#/tower` | Filter **Milestone risk**; click the SAC 12K 5S H&C row ("DV closure delayed by N days"). In the drawer click **Request recovery plan**, enter a **Note** (for example "Parallel bench validation"), click **Request recovery plan** again. Escape. | Toast starting "Request recovery plan". The item moves to Following up; Satbir receives a recovery task. | The head acts on exceptions, not routine work. |
| 11 | Electronics software lead, same request | Click **Mark delivered**. | RAC is asked to confirm receipt. | Delivery and receipt are separate. |
| 12 | RAC engineer, same request | Click **Confirm received**. | Toast starting "Received". 3.7.9 is unblocked. | The dependency closes when the requester confirms. |
| 13 | RAC engineer, `#/my-day` (or project activities) | On 3.7.9 click **Complete**. | Toast starting "Completed:". Actual date recorded. | Actuals are recorded by the owner. |
| 14 | RAC team leader, `#/projects/prj-rac-04?tab=activities` | Click **DV Signed off** (3.8). **More actions** › **Move forecast**. **New forecast** 29 Oct; reason **Capacity**; click **Move forecast**. | Toast starting "Forecast". The head's exception for this project clears; guide shows 12 / 12. | Following up ends when the problem is gone, not when a decision was typed. |

- Screenshots: `16_project_activities.png`, `07_work_item_drawer.png`, `06_engineer_my_day.png`, `08_support_workspace.png`, `29_incoming_request_detail.png`, `09_request_negotiation.png`, `17_project_gantt.png`, `23_delay_ledger.png`, `02_head_decision_detail.png`, `27_recovery_follow_up.png`.
- Recovery: steps 4–7, 11 and 12 all happen in the same request drawer; after switching persona, the guide's persona button opens the queue, then click the request. If step 7 used a date that does not pass 29 Oct, step 8 will not tick: reload Scenario 01. To save time, skip steps 1–2 (talking points) and step 14.

### B3. Scenario 04: Resource and lab bottleneck (4 min)

Objective: a lab slot conflict caught before it happens, the revised commitment it causes, and a workload rebalance. Project SAC 12K 5S H&C. Starts as Lab lead on `#/labs`. 3 verified steps of 6.

| # | Persona / route | Action (exact labels) | Expected result | Business message |
|---|---|---|---|---|
| 1 | Lab lead (test slots), `#/labs` | In **Bookings** find "DV PSY test (SAC 12K 5S H&C)". | Lab, dates, linked activity, requester. | Tests link to engineering work. |
| 2 | Lab lead, `#/labs` | Point at the row text "Overlaps Stress test (4Tr 3S INV) …". | No plain **Book** button; only **Book <next free slot>** is offered. A move into a taken slot is refused. | Conflicts are caught, not discovered on the day. |
| 3 | Lab lead, `#/labs` | Click **Book <dates>**. | Toast "Booked <dates>: DV PSY test …". Requester notified (simulated outbox). | Demo availability (Simulated). |
| 4 | RAC team leader, `#/projects/prj-rac-04?tab=timeline` | Show the linked activity on the Gantt. | Forecast moved, reason Lab slot, booked to Lab. Ticks automatically with step 3. | The schedule follows the resource. |
| 5 | RAC team leader, `#/team/rac?view=workload` | Click an overloaded engineer (for example Jatin Sharma). | Their open, overdue and blocked work with a reassign control. | Capacity is visible per person. |
| 6 | RAC team leader, same panel | On one SAC 12K 5S H&C activity use **Reassign to…** and pick a less loaded engineer. | Toast "Reassigned to <name>: …". History records the change. | Rebalancing is deliberate, never automatic. |

- Screenshots: `24_lab_capacity.png`, `17_project_gantt.png`, `05_team_workload.png`, `30_resource_allocation.png`.
- Recovery: reload Scenario 04. If the overloaded engineer has no SAC activity in the panel, pick another engineer; step 6 ticks only for an SAC 12K 5S H&C activity.

### B4. Scenario 02: Manufacturing stage gate (8 min)

Objective: controlled DV → PP progression: evidence, DQA review with an accountable correction, co-approval and the head's Go. Prepared snapshot: every DV activity on SAC 12K 5S H&C done; 3.6.1 test plan awaiting DQA review; 3.8 DV sign-off done but without evidence. Starts as RAC engineer on `#/projects/prj-rac-04?tab=gates`. 7 verified steps of 8.

| # | Persona / route | Action (exact labels) | Expected result | Business message |
|---|---|---|---|---|
| 1 | RAC engineer, `#/projects/prj-rac-04?tab=gates` | **Add evidence: 3.8 DV Signed off** › **Add sample**; then **Submit for review: 3.8 DV Signed off**. | Toasts "Evidence added…" and "Submitted for review: 3.8 DV Signed off". Rev 1 submitted to DQA. | Evidence is a simulated reference; nothing is uploaded. |
| 2 | DQA approver (gates), `#/approvals` | Queue **Deliverables**. **Return deliverable: 3.6.1 DV machine test plan signed off**. **Observation for …**: "Add the 52 °C ambient condition". **Return for correction**. | Toast "Returned: 3.6.1 …". | Quality review is recorded against a revision. |
| 3 | RAC engineer, `#/my-day` then gates tab | View **All**: corrective task "Correct 3.6.1 … rev 1 … 52 °C" is listed. On the gates tab the deliverable shows "Corrective work". **Add evidence: 3.6.1 …** › **Add sample**; **Resubmit: 3.6.1 …**. | Rev 2 submitted; the corrective task stays linked until approval. | Corrections are accountable work. |
| 4 | DQA approver, `#/approvals` or the gates tab | **Approve deliverable: 3.6.1 …** and **Approve deliverable: 3.8 DV Signed off**. | Toasts "Deliverable approved: …". The corrective task closes. | Approval closes the observation. |
| 5 | RAC team leader, `#/projects/prj-rac-04?tab=gates` | Show "Ready · next: PP". Click **Request gate review**. | Toast "Gate review asked: DV". Goes to DQA first. | 100 % progress alone does not open a gate. |
| 6 | DQA approver, `#/approvals` | Click **SAC 12K 5S H&C**; in the "DV gate" dialog click **Approve**. Escape. | Toast starting "Approve:". Moves to the head. | Co-approval matrix (POC assumption). |
| 7 | R&D head, `#/approvals` | Click **SAC 12K 5S H&C**; click **Go**. Escape. | Toast starting "Go:". Project moves from DV to PP. | Only the gate engine moves a stage. |
| 8 | R&D head, `#/projects` | **Board** (card in the PP column), **Timeline**, then the project's **Gates** tab › **Inspect stage** DV for the approval history. | Board, Timeline and history all show the same record. | One record drives every view. |

- Screenshots: `18_project_deliverables.png`, `31_deliverable_review.png`, `19_stage_gate.png`, `10_dqa_approvals.png`, `20_gate_history.png`, `13_projects_board.png`.
- Recovery: **Submit for review** is disabled until evidence is added. If a deliverable was approved instead of returned in step 2, reload Scenario 02 (it reloads the prepared snapshot). Head actions (Go, Conditional go, Hold, Recycle, Stop) appear only for the R&D head persona.

### B5. Scenario 03: Shared model dependency (4 min)

Objective: one support requirement serving two models: one commitment, one root cause, both forecasts. Top Discharge ODU 3.0 TR and 5.0 TR (demo programme, Proto); shared request "Common inverter controller drive software" acknowledged, no date. Starts as RAC team leader on `#/programmes/prg-tdodu`. 6 verified steps of 8.

| # | Persona / route | Action (exact labels) | Expected result | Business message |
|---|---|---|---|---|
| 1 | RAC team leader, `#/programmes/prg-tdodu` | Show the mother project and the link "Common inverter controller drive software". | "Affects … 3.0 TR …, … 5.0 TR". | Shared components are visible across models. |
| 2 | Electronics software lead, `#/team/electronics?view=requests` | On the request row click **Allocate**, choose an engineer from **Allocate to…**. | Toast "Allocated to <name>: …". A support task appears in Electronics. | One allocation, not two. |
| 3 | Electronics software lead, `#/requests?id=req-tdodu-sw` | **Propose <date>**. | Toast starting "Proposed". Awaiting acceptance by RAC. | A proposal is not a promise. |
| 4 | RAC team leader, same request | **Accept**. | Toast containing "Accepted". Accepted for both models. | The primary consumer accepts for both (POC policy). |
| 5 | Electronics software lead, same request | **Revise commitment…**; **New date** 20 Nov; **Firmware / software**; **Days lost are booked to** Electronics; **Move to 20 Nov**. | Both models' 2.3.8 forecasts move. | One change, two projects affected. |
| 6 | R&D head, `#/ledger` | Show the ledger. | One root-cause entry booked to Electronics. | No double counting across models. |
| 7 | Electronics software lead, same request | **Mark delivered**. | Toast starting "Delivered". Awaiting receipt. | Delivery is not yet receipt. |
| 8 | RAC team leader, same request | **Confirm received**. | Toast starting "Received". Neither model's 2.3.8 is blocked; the link disappears from the programme page. | One confirmation for a shared release (to confirm with Amber). |

- Screenshots: `21_mother_project.png`, `22_shared_dependency.png`, `08_support_workspace.png`, `23_delay_ledger.png`.
- Recovery: the guide's persona button for step 2 opens the request drawer, which has no Allocate control; go to Electronics **Team workspace** › **Requests** tab instead. In step 5 the date must be after 17 Nov (the 5.0 TR need date) for both models to move; 20 Nov works. Otherwise reload Scenario 03.

### B6. Close (remaining time)

Recap the flow (initiation → execution → delay → resource → gate → shared component), repeat what is simulated (section 1.4) and take questions. Finish with Presenter › **Reset demo…** if the machine will be used again.

---

## 4. Format C: stakeholder walkthrough per persona (optional)

Start each from Presenter › **Reset demo…**, then **Switch persona**. Five to ten minutes each. These are views on the reset data; no scenario is needed.

### C1. R&D head (Mahender Kumar), `#/tower`

| | |
|---|---|
| Question answered | What requires my decision or intervention? |
| Show | KPI tiles (each opens its list); inbox tabs **Needs action**, **Following up**, **Resolved**, **Red projects**; filters All / **Milestone risk** / **Date approvals** / **Gate reviews** / **Resource intervention** / **Other decisions**; the decision drawer; **Export**; collapsed portfolio metrics; `#/ledger`; `#/approvals` (head view). |
| Live action | **Date approvals**: date extension "2.4.10 Proto Signoff · Amber CBU 18K 3S 10-pole to 21 Oct": open and decide. Or `#/approvals` › **5.5TR Inv Duct** › **Go**. |
| Business message | Exceptions only; decisions stay in Following up until the cause clears. |
| Screenshots | `01_head_control_tower.png`, `02_head_decision_detail.png`, `27_recovery_follow_up.png`, `23_delay_ledger.png`, `10_dqa_approvals.png`, `20_gate_history.png` |
| Fallback | Reset demo; screenshots. |

### C2. RAC team leader (Satbir Singh), `#/team/rac`

| | |
|---|---|
| Question answered | What is preventing my team from delivering? |
| Show | Header actions **New project**, **Add task**, **Raise request**; KPIs Projects / Overdue work / Blocked work / Pending approvals / Unassigned work; **Needs attention** queue (approve extension, recovery plan follow-up, accept/counter, confirm receipt, request gate review, inline assign); tabs Overview / Tasks / Workload / Requests / Approvals; `#/projects` List / Board / Timeline; project page tabs. |
| Live action | Approve the engineer's 2-day extension from Needs attention, or assign an unassigned PP activity on SAC 12K 5S H&C. |
| Business message | The lead manages blockers and approvals in one place. |
| Screenshots | `03_team_workspace.png`, `04_team_tasks.png`, `05_team_workload.png`, `30_resource_allocation.png`, `12_projects_list.png`, `13_projects_board.png`, `14_portfolio_timeline.png`, `15_project_overview.png`, `16_project_activities.png`, `17_project_gantt.png`, `28_project_requests.png`, `25_project_creation.png` |
| Fallback | Reset demo; screenshots. |

### C3. RAC engineer (Jatin Sharma), `#/my-day`

| | |
|---|---|
| Question answered | What should I work on today? |
| Show | Views Today / This week / All; groups; one-click **Complete**; **More actions** (Move forecast, Change commitment, Raise blocker, Waiting on…, Open details); blocked items with department, phase and commitment; the corrective task for 3.1.3 ("misses the brazing torque table"); My requests and My projects. Optional: Presenter › **My Day in a phone frame**. |
| Live action | Open "MHI 15K3S: DV closure" to show the work-item drawer, or **Move forecast** with a reason. |
| Business message | Quick updates by the person doing the work, with a reason for every date move. |
| Screenshots | `06_engineer_my_day.png`, `07_work_item_drawer.png`, `36_mobile_navigation.png` |
| Fallback | Reset demo; screenshots. |

### C4. Electronics software lead (Dhiraj Gupta), `#/team/electronics`

| | |
|---|---|
| Question answered | What have we committed to deliver to other teams? |
| Show | Incoming requests with phase filters (New, Awaiting commitment, Countered, Proposed, Accepted, Overdue, Awaiting receipt, Closed); the countered request; the overdue accepted request; **Allocate**; request drawer actions **Acknowledge**, **Propose**, **Revise commitment…**, **Mark delivered**. |
| Live action | Open the countered request and respond. |
| Business message | The supporting team's promises and their impact on requesting milestones are visible. |
| Screenshots | `08_support_workspace.png`, `09_request_negotiation.png`, `29_incoming_request_detail.png` |
| Fallback | Reset demo; screenshots. |

### C5. DQA approver, `#/approvals`

| | |
|---|---|
| Question answered | What requires technical or quality approval? |
| Show | Gate queue Pending / Returned / Approved; **Deliverables** queue with **Approve deliverable: …** and **Return deliverable: …**; the MEI 36K 2S FS Cassette gate awaiting co-approval; a return requires a note and does not put the project on hold. |
| Live action | Open **MEI 36K 2S FS Cassette** and **Approve** (sends it to the head). |
| Business message | Quality review recorded per revision; corrections become accountable work. |
| Screenshots | `10_dqa_approvals.png`, `31_deliverable_review.png`, `18_project_deliverables.png`, `19_stage_gate.png` |
| Fallback | Reset demo; screenshots. |

### C6. Lab lead (Deepak Kumar), `#/labs`

| | |
|---|---|
| Question answered | Which tests can run when, and what conflicts? |
| Show | "Demo availability" tag; booking grid (next two weeks); Bookings Open / All; the DV PSY test conflict and next free slot; lab history from the 13 Oct deck. |
| Live action | **Book <dates>** on the DV PSY test (as Scenario 04 step 3). |
| Business message | Conflicts are visible before the test date and move the linked schedule with a reason. |
| Screenshots | `24_lab_capacity.png` |
| Fallback | Reset demo; screenshot. |

### C7. Management (view only), `#/portfolio`

| | |
|---|---|
| Question answered | Are projects delivering according to plan? |
| Show | Portfolio view; `#/projects` List / Board / Timeline; `#/ledger`. No edit actions. |
| Live action | None (view only). |
| Business message | Leadership sees status without asking for a deck. |
| Screenshots | `11_management_portfolio.png`, `14_portfolio_timeline.png`, `23_delay_ledger.png` |
| Fallback | Screenshots. |

### C8. Meetings and minutes (any lead, optional)

| | |
|---|---|
| Route | `#/projects/prj-rac-01?tab=overview` › **Schedule meeting** › **Schedule & send invite**, then **Simulate: meeting ended** › **Draft MOM** |
| Show | Auto agenda, Simulated Teams link, minutes drafted from the sample transcript with actions linked to transcript lines; outbox entries. |
| Business message | Meeting actions become tracked work (questionnaire rank 6; second release). |
| Screenshots | `26_meeting_review.png`, `32_mom_action_workflow.png` |
| Fallback | Screenshots. Stress that Teams, transcript and email are simulated. |

---

## 5. Screenshot index

| File | State |
|---|---|
| `01_head_control_tower.png` | R&D head Control Tower, reset state |
| `02_head_decision_detail.png` | Decision drawer: 22K 3S INV H&C Tower milestone risk |
| `03_team_workspace.png` | RAC team workspace |
| `04_team_tasks.png` | RAC team tasks |
| `05_team_workload.png` | RAC workload |
| `06_engineer_my_day.png` | Jatin's My Day |
| `07_work_item_drawer.png` | Work-item drawer: MHI 15K3S DV closure |
| `08_support_workspace.png` | Electronics team workspace |
| `09_request_negotiation.png` | Countered request |
| `10_dqa_approvals.png` | DQA approvals |
| `11_management_portfolio.png` | Management portfolio |
| `12_projects_list.png` / `13_projects_board.png` / `14_portfolio_timeline.png` | Projects: List, Board, Timeline |
| `15_project_overview.png` / `16_project_activities.png` / `17_project_gantt.png` | MHI 2028: Overview, Activities, Timeline |
| `18_project_deliverables.png` | SAC 12K 5S H&C DV deliverables |
| `19_stage_gate.png` | MEI 36K 2S FS Cassette gate |
| `20_gate_history.png` | 5.5TR Inv Duct DV approval history after Go |
| `21_mother_project.png` / `22_shared_dependency.png` | Top Discharge ODU programme and shared request |
| `23_delay_ledger.png` | Delay ledger |
| `24_lab_capacity.png` | Labs |
| `25_project_creation.png` | New project wizard |
| `26_meeting_review.png` / `32_mom_action_workflow.png` | Meeting and drafted minutes |
| `27_recovery_follow_up.png` | Control Tower, Following up |
| `28_project_requests.png` | MHI 2028 requests |
| `29_incoming_request_detail.png` | New incoming request |
| `30_resource_allocation.png` | Workload: one person's work with reassign |
| `31_deliverable_review.png` | DQA deliverables queue |
| `33_presenter_menu.png` / `34_demo_scenario_launcher.png` / `35_presenter_guide.png` | Presenter tooling |
| `36_mobile_navigation.png` | Phone width (390 px) navigation |
