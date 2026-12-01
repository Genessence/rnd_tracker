# Business value source: Amber R&D Control Tower

Source document for client collateral. It links each R&D operating challenge to the evidence available, what the POC does about it, and how a pilot would measure the result. It does not report measured savings: none have been measured.

## How to read this document

Every claim carries one label:

| Label | Meaning |
|---|---|
| **Confirmed client requirement** | Stated by Amber in the 26 Nov 2026 questionnaire answers or a client document |
| **Consultant interpretation** | Our reading of client data or practice; not stated by Amber |
| **POC implementation** | Behaviour built and testable in the POC today (frontend only, simulated data and integrations) |
| **Potential business benefit** | What could improve if the workflow is adopted; not measured |
| **Outcome requiring pilot validation** | Can only be shown by measuring a pilot against a baseline |

Quoted client data (figures from the 13 Oct 2026 deck) is cited with its source and not labelled; anything inferred from it is.

**Sources cited**

| Short name | Source |
|---|---|
| Deck | 13 Oct 2026 R&D AC deck, as encoded in `seed/amber-rd-seed.json` (`meta.source`: "RD_workflow_1.pdf … team files 9–12 Oct"): `deckKpis`, `escalationRules`, `labs`, `reasonCodes`, `people[].deckNoTasksLogged`, `projects`, `requests`, `decisions` |
| Deck totals | Sum of `deckKpis` over the seven R&D teams: open 206, overdue 42, due this week 59, waiting on others 91, needs R&D head 25, projects at red 16 |
| Questionnaire | Amber's design questionnaire answers, received 26 Nov 2026 (Q-numbers where the code cites them) |
| Workflow PDF | "R&D workflow.pdf" (client overview for team leaders, 13 Oct 2026), held outside the repo; cited as recorded in `RND_TRACKER_CURRENT_STATE.md` §2, §18, §21 |
| Template | `seed/rd-cycle-template.json` (RD-CYCLE-AC-v1, from the client's R&D cycle workbook) |
| Plan §n | `POC_BUILD_PLAN.md` section n |

---

## 1. Fragmented project tracking

| Aspect | Content | Label |
|---|---|---|
| Problem | Project status, open items, cross-team requests and decisions are kept in per-team files and brought together in a periodic deck. No single list shows the current state of every model. | Consultant interpretation |
| Evidence | Deck covers 60 projects across 7 R&D teams with 206 open items; its source note says it was built from "team files 9–12 Oct". Workflow PDF p1 principle: "One list. Everyone sees their part. Only exceptions travel up." | Confirmed client requirement (principle) |
| Intervention | One shared data store. Tasks and template activities are read through one work-item model (`src/domain/workitems.ts`); every project view uses the same rows (`useProjectRows`). | POC implementation |
| Workflow | `#/projects` (List / Board / Timeline), `#/projects/:id`, `#/portfolio` | POC implementation |
| Expected improvement | Team leads, the head and Management read the same status without re-keying it. | Potential business benefit |
| KPI | Share of active projects with a published schedule; number of parallel tracking files retired during the pilot. | Outcome requiring pilot validation |
| Assumptions and validation | Only 10 projects carry schedules in the POC (`prj-rac-01`, the two demo programme models and 7 demo schedules); the rest show "No schedule". The single list only works if every team enters its work. Validate adoption per team in the pilot. | Consultant interpretation |

## 2. Manual status consolidation

| Aspect | Content | Label |
|---|---|---|
| Problem | Team KPIs (open, overdue, due this week, waiting, needs head, red) are counted by hand for each review. | Consultant interpretation |
| Evidence | Deck shows per-team KPI blocks (`deckKpis`) adding to the deck totals above. Questionnaire: export to Excel and PowerPoint for the weekly review; the tool sits alongside the deck. No direct evidence of the effort spent compiling it. | Confirmed client requirement (export); effort: no direct evidence |
| Intervention | KPIs derived live from the store on every change; deck counts are reproduced exactly at 13 Oct (`tests/domain.test.ts`). Weekly review export as CSV and PowerPoint, scoped to the viewer's visible projects (`src/features/export/weeklyExport.ts`). | POC implementation |
| Workflow | `#/tower` (portfolio metrics, each against the deck), `#/team/:id`, `#/portfolio`, weekly export | POC implementation |
| Expected improvement | Less time preparing the weekly pack; figures consistent between teams. | Potential business benefit |
| KPI | Weekly report preparation time (see KPI framework). | Outcome requiring pilot validation |
| Assumptions and validation | Export is CSV, not native .xlsx. Whether the exported tables replace the current deck pages must be agreed with the R&D head. | Consultant interpretation |

## 3. Cross-department follow-ups

| Aspect | Content | Label |
|---|---|---|
| Problem | Work blocked by another department is chased by phone and message; the blocking department has no shared record of what it owes and by when. | Consultant interpretation |
| Evidence | Deck: 91 open items waiting on other teams. Seed holds 33 named cross-team requests from the deck: 14 to Electronics, 3 each to DQA, Sourcing, Plant PPC, Cycle team and Supplier, 2 to Lab, 1 to Structure, 1 to Customer. Questionnaire: first-release priority 1 is "blocker requests with committed dates"; goal rank 1 "blockers tracked with committed date"; other departments will not log in, R&D enters their dates (Q17). | Confirmed client requirement |
| Intervention | "Waiting on…" raises a request with a receiver; lifecycle acknowledge → propose → accept / counter → deliver → confirm receipt (`src/domain/requests.ts`). R&D records steps on behalf of offline departments, shown as "entered by X for DEPT". Accepted dates propagate to the blocked work. | POC implementation |
| Workflow | My Day "Waiting on…", `#/requests` (incoming / outgoing), Team workspace Needs attention, support workspace `#/team/electronics` | POC implementation |
| Expected improvement | Each blocker has an owner, a phase and a committed date visible to both sides; fewer status-chasing calls. | Potential business benefit |
| KPI | Average blocker resolution time; average blocker ageing; daily coordination time. | Outcome requiring pilot validation |
| Assumptions and validation | Because departments outside R&D do not log in, data quality depends on R&D recording their dates promptly. Validate how often on-behalf entries lag the real event. | Consultant interpretation |

## 4. Changing delivery commitments

| Aspect | Content | Label |
|---|---|---|
| Problem | Dates move without a record of who moved them or why, so commitments lose meaning. | Consultant interpretation |
| Evidence | Questionnaire: goal rank 2 "no silent date changes"; first-release priority "date changes with reasons"; committed-date change needs TL approval, R&D head only if past the milestone or the project is red (Q13); extra reason codes: certification/BIS, customer approval pending, tooling, firmware/software, resource leave. Deck reason codes: 8 (`reasonCodes`). | Confirmed client requirement |
| Intervention | Four dates per item (baseline, committed, forecast, actual). Forecast moves need a reason code and a booked department; committed changes are approval asks routed by `dateChangeApprover` (`src/domain/rules.ts`); baselines never change in operations; a proposed request date is not a commitment. | POC implementation |
| Workflow | Work-item drawer: Move forecast, Change commitment; Team workspace approvals; `#/tower` Date approvals | POC implementation |
| Expected improvement | Commitments change only through a visible, approved step; slips are visible early as forecast-vs-committed gaps. | Potential business benefit |
| KPI | Date revision frequency; commitment adherence. | Outcome requiring pilot validation |
| Assumptions and validation | One approver per change (head replaces the TL in the escalated cases, TL copied). Confirm whether both sign-offs must be recorded. | Consultant interpretation |

## 5. Late identification of milestone risks

| Aspect | Content | Label |
|---|---|---|
| Problem | A model's milestone risk is often seen only when the milestone is missed. | Consultant interpretation |
| Evidence | Deck: 16 projects at red, 37 amber, 7 green of 60. Deck escalation rules R1 ("forecast slips more than 7 days past committed date") and R2 ("forecast later than mother project milestone"). Questionnaire: RAG automatic from forecast; TL override needs HOD approval (Q11); amber threshold left blank. | Confirmed client requirement |
| Intervention | Health derived for every project from forecasts against the stage milestone (`src/domain/health.ts`); milestone impact shows committed vs forecast variance; R1/R2 raise exceptions; a dependency engine forecasts the DV milestone where a graph exists (`src/domain/schedule.ts`). | POC implementation |
| Workflow | `#/tower` Milestone risk filter, `#/projects/:id` Overview and Timeline, `#/projects` Timeline | POC implementation |
| Expected improvement | Risk visible as soon as a forecast moves past the milestone, not at the review after. | Potential business benefit |
| KPI | On-time milestone delivery; lead time between first R1/R2 signal and the milestone date. | Outcome requiring pilot validation |
| Assumptions and validation | Amber threshold of 5 working days is a POC default. The only dependency graph (DV, 33 activities, 37 edges) is illustrative, not client-approved; other stages are forecast sequentially. | Consultant interpretation |

## 6. Excessive leadership involvement in routine work

| Aspect | Content | Label |
|---|---|---|
| Problem | The R&D head reviews a large volume of items, many of them routine, to find the few that need a decision. | Consultant interpretation |
| Evidence | Deck: 25 items "needs R&D head" across teams; seed holds 22 decisions waiting on the head (13 decisions, 5 support, 4 escalations). Questionnaire: goal rank 3 "HOD sees exceptions only". Workflow PDF p1: "Only exceptions travel up". | Confirmed client requirement |
| Intervention | Rule routing keeps routine items with owner and TL; the head receives explicit asks and gates (R3), milestone breaches (R2), R1 on red projects, items stale for 24 days (R4), leaders' own overload (R5). Grouped, prioritised inbox; one decision per row from `actionsFor`; decisions whose cause persists move to Following up. | POC implementation |
| Workflow | `#/tower` (Needs action / Following up / Resolved), `#/approvals` | POC implementation |
| Expected improvement | Fewer items reach the head; each arrives with the context needed to decide. | Potential business benefit |
| KPI | Management decision turnaround; items routed to the head per week. | Outcome requiring pilot validation |
| Assumptions and validation | Depends on the confirmed escalation list (R7 is a POC addition). Validate that the head's weekly item count falls without important items being missed. | Consultant interpretation |

## 7. Limited accountability for dependencies

| Aspect | Content | Label |
|---|---|---|
| Problem | Supporting teams and departments are not held to dates they gave; unacknowledged requests go unnoticed. | Consultant interpretation |
| Evidence | Deck escalation rule R6 "Request not acknowledged within 2 working days". Seed requests at 13 Oct: 20 committed, 12 acknowledged, 1 open. Questionnaire: all six escalations kept; R6 also informs the raising TL. | Confirmed client requirement |
| Intervention | Each request has a receiving team, a phase and an accepted commitment; R6 fires to the receiving and raising leads; delivery needs receipt confirmation; one shared request can serve several models (`Request.affects`). | POC implementation |
| Workflow | `#/requests`, support workspace, `#/programmes/:id` shared blockers | POC implementation |
| Expected improvement | Dependency owners see and are measured against their own commitments. | Potential business benefit |
| KPI | Commitment adherence by department; share of requests acknowledged within 2 working days. | Outcome requiring pilot validation |
| Assumptions and validation | Shared-request receipt is confirmed once by the primary consumer's team (POC policy). | Consultant interpretation |

## 8. Weak delay attribution

| Aspect | Content | Label |
|---|---|---|
| Problem | When a milestone slips, the days are not booked to a cause or department, so recurring causes are argued rather than fixed. | Consultant interpretation |
| Evidence | Questionnaire: delay ledger is a first-release priority. Plan §8: days are attributed to the department the request's own change blamed. Plan §6.3 states that late days booked mostly to Electronics and Sourcing "matches the deck's pattern"; Electronics receives 14 of the 33 seeded requests. | Confirmed client requirement (ledger); pattern: Consultant interpretation |
| Intervention | Every date change stores reason, booked department and, for knock-ons, `originId`. Ledger separates gross slippage, root-cause delay and net milestone variance; booked leads can dispute and the head rules (`src/domain/ledger.ts`). | POC implementation |
| Workflow | `#/ledger` | POC implementation |
| Expected improvement | Delay causes ranked by root-cause days instead of anecdote; disputes resolved on record. | Potential business benefit |
| KPI | Root-cause delay days by department and reason; dispute rate and upheld share. | Outcome requiring pilot validation |
| Assumptions and validation | Attribution is only as accurate as the reason chosen at entry. Ledger visibility (left blank by Amber) is set to leads and above. | Consultant interpretation |

## 9. Resource visibility

| Aspect | Content | Label |
|---|---|---|
| Problem | Team leads cannot see who is overloaded or idle across projects; work is assigned without load information. | Consultant interpretation |
| Evidence | Deck flags 25 people as "no tasks logged" (`deckNoTasksLogged`: Ductables 7, CAC 6, Lab 6, RAC 3, APWD 2, Electronics 1). Deck rule R5 "Person above 120% load for two weeks". Workflow PDF: load per person, balanced weekly. | Confirmed client requirement (R5) |
| Intervention | Load points (S1 / M2 / L4, activity 1, weekly capacity 10) in every assign picker; Workload tab with per-item reassign; R5 → "Ask lead to rebalance"; "No work logged" shown instead of idle. | POC implementation |
| Workflow | `#/team/:id?view=workload`, assign pickers, `#/tower` Resource intervention | POC implementation |
| Expected improvement | Assignment decisions made against visible load; unlogged work becomes visible. | Potential business benefit |
| KPI | Workload imbalance; unassigned activity count; people with no logged work. | Outcome requiring pilot validation |
| Assumptions and validation | Load points are a POC scale, not hours. Validate whether leads accept points or need hours. | Consultant interpretation |

## 10. Laboratory scheduling

| Aspect | Content | Label |
|---|---|---|
| Problem | Lab slots are scarce; tests are queued without visibility of conflicts, and slot loss is not linked to project delay. | Consultant interpretation |
| Evidence | Deck labs (September): Psy Labs 3, 4/5, 6 and 7 all 100% booked; loss hours 3.5, 11.5, 2 and 0; October planned tests 7, 25, 0 and 10; Psy Lab 6 "not in plan". Deck reason code `LAB_SLOT` "Lab slot not available". | Consultant interpretation (that lab capacity constrains schedules); figures quoted from the deck |
| Intervention | Week × lab booking grid linked to test activities; overlapping bookings refused with the next free slot offered; moving a slot past the linked work's date goes through the date engine (reason LAB_SLOT, booked to Lab) (`src/domain/labs.ts`). | POC implementation |
| Workflow | `#/labs` (Lab lead persona) | POC implementation |
| Expected improvement | Conflicts found at booking time; lab-caused delay visible in the ledger. | Potential business benefit |
| KPI | Delay days with reason LAB_SLOT; booking conflicts per month; loss hours per lab. | Outcome requiring pilot validation |
| Assumptions and validation | Availability is a demo rule (every lab, every working day, one test at a time). The real capacity source is unknown. | Consultant interpretation |

## 11. Deliverable readiness

| Aspect | Content | Label |
|---|---|---|
| Problem | Gate reviews start before deliverables are complete or approved, causing returns and repeat reviews. | Consultant interpretation |
| Evidence | Questionnaire: deliverables differ per stage; gate deliverables are the next priority after the first release; tick vs file left blank. Plan §9 lists gate deliverables (BOM / NPL-CPL, CCL, DFMEA, FFR checklist, test reports, production guideline, AQMS upload link, approver sign-off). | Confirmed client requirement (per-stage deliverables) |
| Intervention | Deliverable record per gate activity (Pending → Submitted → Approved / Returned) with evidence metadata (Simulated); review by the stage co-approver; a return needs an observation and creates a corrective task; `gateReadiness` lists exactly what is missing (`src/domain/deliverables.ts`, `src/domain/gate.ts`). | POC implementation |
| Workflow | `#/projects/:id?tab=deliverables`, `#/approvals` Deliverables queue, My Day (corrective tasks) | POC implementation |
| Expected improvement | Fewer gate reviews requested while items are missing; returns tracked to closure. | Potential business benefit |
| KPI | Gate return / rework frequency; first-pass deliverable approval rate. | Outcome requiring pilot validation |
| Assumptions and validation | Mandatory deliverables are the template's approval and documentation activities (31 across CE 4, Proto 9, DV 5, PP 11, MP 2), a POC assumption. No files are stored. | Consultant interpretation |

## 12. Manufacturing stage governance

| Aspect | Content | Label |
|---|---|---|
| Problem | Stage progression decisions, skips and holds are not recorded consistently against an approved plan. | Consultant interpretation |
| Evidence | Questionnaire: R&D head approves all gates; TL or DQA also, depending on stage (Q8); Recycle and Stop added, Stop head-only (Q6); stage skip needs head approval; tooling and infrastructure are projects with simpler stages (Q7). Template stage durations CE 75, Proto 105, DV 66, PP 34, MP 4 working days. Deck stage mix: DV 15, Proto 13, Infra 9, Tooling 7, PP 6, CE 5, on hold 5. | Confirmed client requirement |
| Intervention | Gate engine: co-approval then head decision (Go, Conditional go, Hold, Recycle, Stop); skip and merge as head asks; baseline v1 at publish and head-approved rebaseline; no drag-and-drop stage moves. | POC implementation |
| Workflow | `#/projects/:id?tab=gates`, `#/approvals`, `#/tower` Gate reviews, project creation wizard | POC implementation |
| Expected improvement | Each stage change has a recorded decision, approver and reason; baselines remain comparable. | Potential business benefit |
| KPI | Gate return / rework frequency; gate decision turnaround (part of management decision turnaround). | Outcome requiring pilot validation |
| Assumptions and validation | The stage-by-stage co-approver matrix, conditional go, merging and the tooling / infrastructure activity lists are POC assumptions (see `docs/CLIENT_ASSUMPTIONS.md`). | Consultant interpretation |

## 13. Meeting action execution

| Aspect | Content | Label |
|---|---|---|
| Problem | Actions agreed in reviews are recorded in minutes but not tracked as owned, dated work. | Consultant interpretation |
| Evidence | Questionnaire: MOM is goal rank 6 and follows the first release. No direct evidence of current action closure rates. | Confirmed client requirement (priority) |
| Intervention | Meeting scheduled from a project or stage (simulated Teams link); agenda built from live state; simulated transcript; rule-based MOM draft with source-line links; publishing creates owned, dated tasks once (re-publish refused). | POC implementation |
| Workflow | `#/meetings`, `#/meetings/:id`, project Meetings | POC implementation |
| Expected improvement | Meeting actions appear in owners' My Day and in project scope. | Potential business benefit |
| KPI | Meeting action closure rate. | Outcome requiring pilot validation |
| Assumptions and validation | Transcript ingestion and Teams scheduling are simulated; a real integration needs tenant decisions (see `PRODUCTION_SCOPE.md`). | Consultant interpretation |

## 14. Management reporting

| Aspect | Content | Label |
|---|---|---|
| Problem | Management sees status only through the periodic deck. | Consultant interpretation |
| Evidence | Questionnaire: Management role view-only; DQA approver role; weekly review export to Excel and PowerPoint; laptop first, phone second. Workflow PDF p1 roadmap: move to Microsoft Planner and Power BI (Dec–Jan). | Confirmed client requirement |
| Intervention | Read-only Portfolio with health KPIs (calculated vs deck shown separately), projects by team and stage, root-cause delays, blocker ageing, commitment reliability; exports. | POC implementation |
| Workflow | `#/portfolio`, `#/projects`, `#/ledger` (Management persona) | POC implementation |
| Expected improvement | Management reads current status between reviews without requesting updates. | Potential business benefit |
| KPI | Weekly report preparation time; ad hoc status requests to team leads. | Outcome requiring pilot validation |
| Assumptions and validation | Positioning against Amber's Planner and Power BI plan is unresolved. | Consultant interpretation |

---

## KPI and ROI framework

All KPIs below are **Outcome requiring pilot validation**. Baselines must be collected before the pilot starts; targets are set from the baseline, not assumed.

General rules:
- Measurement uses system records where they exist and a structured time sample where they do not.
- "Working days" means the agreed Amber calendar (not yet supplied; see `docs/CLIENT_ASSUMPTIONS.md`).
- Compare pilot teams with their own baseline; where possible also with a non-pilot team over the same period.

### 1. On-time milestone delivery
- **Definition:** share of stage milestones due in the period that were achieved on or before their committed date.
- **Formula:** milestones with actual ≤ committed (as recorded at period start) ÷ milestones whose committed date falls in the period.
- **Inputs:** stage plan per project (committed and actual stage end); gate Go dates.
- **Period:** rolling quarter, reported monthly (milestones are infrequent).
- **Baseline:** previous two quarters' milestones reconstructed from deck history and gate records.
- **Target-setting:** agree an improvement over baseline with the R&D head after one full quarter of pilot data.
- **Limitations:** small sample per team; renegotiated committed dates can flatter the result, so also report against baseline dates.

### 2. Commitment adherence
- **Definition:** share of accepted request commitments delivered on or before the first accepted date.
- **Formula:** requests delivered ≤ first accepted date ÷ accepted requests due in the period; per receiving department.
- **Inputs:** request history (accepted date, delivered date, revisions).
- **Period:** monthly.
- **Baseline:** no system record exists; sample open deck items (seed shows 20 committed requests at 13 Oct) and track them for four weeks before go-live.
- **Target-setting:** per department, from its own baseline.
- **Limitations:** offline departments' dates are entered by R&D, so recording lag affects accuracy.

### 3. Average blocker resolution time
- **Definition:** time from raising a blocking request to confirmed receipt.
- **Formula:** mean and median of (receipt confirmed − raised) in working days, closed requests in the period.
- **Inputs:** request raised and closed events.
- **Period:** monthly.
- **Baseline:** survey of current blockers' raised dates and closure for four weeks before the pilot.
- **Target-setting:** reduce the median; report the 90th percentile separately.
- **Limitations:** cancelled requests excluded; a few long blockers skew the mean.

### 4. Average blocker ageing
- **Definition:** age of currently open blocking requests at a weekly snapshot.
- **Formula:** mean (snapshot date − raised) over open blocking requests; distribution in buckets 0–7 / 8–14 / 15–30 / 30+ days (Plan §9 heatmap buckets).
- **Inputs:** open requests and raised dates.
- **Period:** weekly snapshot.
- **Baseline:** the deck's 91 waiting items have no ages recorded; take a dated snapshot of current blockers before the pilot.
- **Target-setting:** reduce the share over 15 days.
- **Limitations:** a snapshot measure; falls when blockers are cancelled as well as when they are resolved.

### 5. Management decision turnaround
- **Definition:** time from an ask routed to the R&D head (decision, date approval, gate) to the decision.
- **Formula:** mean and median of (decided − raised) in working days.
- **Inputs:** decision records (raised, decided, kind).
- **Period:** monthly.
- **Baseline:** the deck lists 22 pending decisions without raised-to-decided history; sample current asks for four weeks.
- **Target-setting:** per decision kind (gates vs date approvals).
- **Limitations:** decisions made outside the tool and recorded late understate turnaround.

### 6. Daily coordination time
- **Definition:** minutes per person per working day spent chasing status, following up blockers and compiling updates.
- **Formula:** mean self-reported minutes per day, by role.
- **Inputs:** structured time sample (short daily log or sampled days).
- **Period:** two sample weeks before the pilot, two during, two at the end.
- **Baseline:** the pre-pilot time sample.
- **Target-setting:** after the baseline sample; no figure assumed.
- **Limitations:** self-reported; subject to recall and to the novelty of the pilot.

### 7. Weekly report preparation time
- **Definition:** hours spent preparing the weekly review pack (team pages and consolidated deck).
- **Formula:** sum of hours across team leads and whoever consolidates the deck, per week.
- **Inputs:** time log for each preparation cycle.
- **Period:** each weekly cycle.
- **Baseline:** log the current process for at least four cycles.
- **Target-setting:** after the baseline.
- **Limitations:** depends on whether the exported pack replaces or supplements the deck.

### 8. Date revision frequency
- **Definition:** how often root-cause date changes occur on active work.
- **Formula:** forecast changes without `originId` ÷ active work items, per month; committed-date changes reported separately.
- **Inputs:** date change log.
- **Period:** monthly.
- **Baseline:** none exists (dates are currently overwritten); the first pilot month becomes the reference.
- **Target-setting:** interpret with care: a rise early in the pilot can mean changes that used to be silent are now recorded.
- **Limitations:** not comparable with any pre-pilot figure.

### 9. Unassigned activity count
- **Definition:** open plan activities due within the next four weeks with no owner.
- **Formula:** count at weekly snapshot, per team.
- **Inputs:** plan activities, owner, forecast.
- **Period:** weekly.
- **Baseline:** first snapshot after plans are loaded.
- **Target-setting:** zero for activities due in the next two weeks, if Amber agrees.
- **Limitations:** only applies to projects with a published plan.

### 10. Workload imbalance
- **Definition:** spread of weekly load across members of a team.
- **Formula:** coefficient of variation of weekly load points per team; plus count of people above 120% of capacity (R5) and people with no logged work.
- **Inputs:** load points per person per week.
- **Period:** weekly.
- **Baseline:** deck "no tasks logged" list (25 people) and first pilot week.
- **Target-setting:** with team leads once the load scale is accepted.
- **Limitations:** load points are a proxy, not hours; unlogged work is invisible.

### 11. Gate return / rework frequency
- **Definition:** share of gate and deliverable reviews returned or recycled.
- **Formula:** (deliverable returns + gate returns by co-approver + Recycle decisions) ÷ reviews requested.
- **Inputs:** deliverable and gate history.
- **Period:** rolling quarter.
- **Baseline:** DQA and gate records for the previous two quarters, if available; otherwise first pilot quarter.
- **Target-setting:** after one quarter.
- **Limitations:** few gates per quarter; returns may be informal today and so under-recorded.

### 12. Meeting action closure rate
- **Definition:** share of meeting actions closed by their due date.
- **Formula:** MOM tasks done ≤ due ÷ MOM tasks due in the period.
- **Inputs:** published MOMs and their tasks.
- **Period:** monthly.
- **Baseline:** sample recent minutes and check action status manually.
- **Target-setting:** after the baseline sample.
- **Limitations:** only meetings whose MOM is published in the tool are counted.

### Illustrative ROI model

> **Illustrative only.** The inputs below are placeholders chosen to show the arithmetic. They are not Amber data and no saving has been measured.

**Variables**

| Symbol | Meaning | Source in a pilot |
|---|---|---|
| E | Engineers using the tool daily | Pilot roster |
| m | Admin minutes saved per engineer per working day | KPI 6 (before vs during) |
| D | Working days per year | Amber calendar |
| L | Team leads | Pilot roster (7 R&D teams in the deck) |
| h | Reporting hours saved per team lead per week | KPI 7 |
| W | Reporting weeks per year | Amber calendar |
| C | Loaded hourly cost of an engineer or lead (assumed, to be supplied by Amber Finance) | Amber Finance |

**Recovered hours per year:** H = E × (m ÷ 60) × D + L × h × W

**Value of recovered capacity:** V = H × C

**Worked example with placeholder inputs:** E = 40, m = 10, D = 220, L = 7, h = 2, W = 46.
H = 40 × (10 ÷ 60) × 220 + 7 × 2 × 46 = 1,467 + 644 = **2,111 hours per year**, so V = 2,111 × C.

**What the result means**

| Term | Meaning | How it would be shown |
|---|---|---|
| Recovered engineering capacity | Hours released from admin and reporting (H). Capacity, not cash: it has value only if used for engineering work. | KPI 6 and 7, before vs during the pilot |
| Potential cost avoidance | Costs that may not be incurred, for example overtime or contract hours, or customer penalties and repeat lab slots avoided through earlier risk visibility. | Only with Amber records linking the avoided cost to the change; not assumed here |
| Actual cash savings | A reduction in spend that appears in the accounts (fewer contract hours, retired tools or licences). | Finance-confirmed; none is claimed |
| Financial ROI | (Cash savings + cost avoidance accepted by Finance − total cost of ownership) ÷ total cost of ownership. | Needs production cost of ownership, which this document does not estimate |

V is not ROI. Present H as capacity, and quote financial ROI only after Finance has accepted savings and costs.
