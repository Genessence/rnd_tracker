# Client assumptions register

Open items in the R&D Control Tower POC that Amber has not confirmed. Each entry gives:
- **POC:** what the POC does now, with the file;
- **Evidence:** the client evidence that exists;
- **Assumption:** the assumption made;
- **Impact:** why it matters for production;
- **Question:** the question to put to Amber.

Items Amber already answered in the 26 Nov 2026 questionnaire are not asked again; where an answer leaves a detail open, only that detail is asked.

**Evidence sources:**
- Questionnaire: Amber's answers received 26 Nov 2026.
- Deck: the 13 Oct 2026 R&D AC deck, as encoded in `seed/amber-rd-seed.json`.
- Workflow PDF: "R&D workflow.pdf", held outside the repo, as recorded in `RND_TRACKER_CURRENT_STATE.md`.
- Template: `seed/rd-cycle-template.json`, from the client's R&D cycle workbook.

Already answered, so not asked again:
- First-release priorities and goal ranking.
- Departments outside R&D do not log in; R&D records their dates.
- The R&D head approves all gates, with TL or DQA depending on stage.
- Recycle and Stop are gate decisions; Stop is head-only.
- A stage skip needs head approval.
- Tooling and infrastructure are projects with simpler stages.
- Deliverables differ per stage.
- RAG is automatic from the forecast; a TL override needs HOD approval.
- A committed-date change needs TL approval, and the HOD only if past the milestone or the project is red.
- Five extra reason codes.
- All six escalations are kept; R4 adds the head after 7 more days; R6 also informs the raising TL.
- Management is view-only; DQA is an approver.
- Project visibility is limited to the team, assignees, TL, head and above.
- Weekly export to Excel and PowerPoint.
- Laptop first, phone second.

---

## Templates and planning

### A01. 104 vs 137 template activities
- **POC:** uses the seeded RD-CYCLE-AC-v1 with 137 activities. The discrepancy is recorded as `TEMPLATE_ACTIVITY_DISCREPANCY` and shown as "To confirm" (`src/domain/templates.ts`).
- **Evidence:** the client workbook lists 104 three-level activities; the seed template derived from it has 137.
- **Assumption:** the 137-activity list is current. No activities were added or removed.
- **Impact:** every plan, workload figure, gate checklist and progress percentage depends on the activity list. A wrong list means rebuilding templates and baselines after go-live.
- **Question:** Which list is current: the 104 activities in the workbook or the 137 in the template we built from it? If 104, which 33 rows should go?

### A02. Actual activity dependencies
- **POC:**
  - Finish-to-start engine with critical path (`src/domain/schedule.ts`).
  - The only graph is an illustrative DV graph (33 activities, 37 edges), labelled as not client-approved (`src/domain/demoDependencies.ts`).
  - Other stages are scheduled in template order.
- **Evidence:** none. The template has no dependency data; its one `parallelWith` value ("45" on A3_7_6) has no clear meaning.
- **Assumption:** row order is not treated as dependency. The DV graph was inferred from activity names.
- **Impact:** without real dependencies, milestone forecasts and the critical path are only indicative outside DV.
- **Question:** For each stage, which activities must finish before others can start, and which can run in parallel? Could a team lead mark up the DV graph we drafted as a starting point?

### A03. Working-day calendar and holidays
- **POC:** Monday to Friday, no holidays (`src/lib/dates.ts`, `docs/SCHEDULING_MODEL.md`).
- **Evidence:** none.
- **Assumption:** a five-day week with no holidays or shutdowns.
- **Impact:** the calendar affects every schedule, rule R6 (2 working days), digests and the ledger's working-day figures.
- **Question:** Which days does R&D work, and which holidays and plant shutdowns should the schedule skip? Does any team or lab work a different week?

### A04. Product family taxonomy
- **POC:** `productFamily` is free text on projects and programmes (`src/domain/types.ts`).
- **Evidence:** the deck groups work by team (RAC SAC/WAC; CAC Tower and Cassette; Ductables; Air Purifier and Water Dispenser). There is no product family list.
- **Assumption:** families are entered freely.
- **Impact:** product families drive filters, reporting and any template-per-product-type choice (A05).
- **Question:** What product families should projects be grouped by (for example, split ACs, cassettes, ductables)? Is it a fixed list?

### A05. Template per product type (additional)
- **POC:** four templates: Full NPD, Variant (Proto proposed as skipped), and Tooling and Infrastructure placeholders (`src/domain/templates.ts`).
- **Evidence:** questionnaire left this blank.
- **Assumption:** one NPD template for all air-conditioning products, with a Variant form of it.
- **Impact:** product types with different stages or deliverables would need their own templates and versioning.
- **Question:** Do any product types (for example, air purifiers or water dispensers) follow a different set of activities from the AC cycle?

### A06. Programme and customer hierarchy
- **POC:**
  - A `Programme` entity (mother project) with model projects.
  - The demo programme "Top Discharge ODU" (3.0 TR and 5.0 TR models) is derived from the client's reference NPD dashboard and labelled Demo; its customer is blank.
  - Seed projects stay standalone.
  - The roll-up is the worst model health, not an average (`docs/PROJECT_LIFECYCLE.md`).
- **Evidence:**
  - Deck rule R2 refers to a "mother project milestone".
  - Seed projects carry customer names from the deck, some shared ("MHI / MEI", "Several").
- **Assumption:** a programme groups models of one family for one or more customers. The mother milestone is the project's next milestone.
- **Impact:** R2 routing, roll-up reporting and shared requests depend on the hierarchy.
- **Question:** Which current projects are mother projects and which are their models? Does one programme ever serve several customers, and should a variant inherit its base project's schedule or have its own baseline?

### A07. Tooling workflows
- **POC:**
  - Tooling track steps Design → Trial → Approval.
  - Two generic placeholder activities per step, not client data (`src/domain/templates.ts`, `src/domain/types.ts` `TRACK_STEPS`).
  - TL co-approves the Tooling gate.
- **Evidence:** questionnaire: tooling projects have simpler stages (Q7). Deck has 7 tooling projects.
- **Assumption:** the three steps and placeholder activities.
- **Impact:** tooling plans, workload and gates are not realistic until real activities exist.
- **Question:** What are the steps and activities of a tooling project, with typical durations, and who signs off each step?

### A08. Infrastructure workflows
- **POC:**
  - Infra track steps Plan → Execute → Commission, with placeholder activities.
  - No co-approver: the head decides alone (`src/domain/gate.ts` `gateCoApproverTeam`).
- **Evidence:** questionnaire (Q7) as for tooling. Deck has 9 infrastructure projects.
- **Assumption:** the three steps, placeholder activities, and head-only gates.
- **Impact:** as A07.
- **Question:** What are the steps and activities of an infrastructure project (for example, a lab upgrade), and who approves each step besides the R&D head?

### A09. Laboratory capacity source
- **POC:**
  - Every lab is bookable every working day, one test at a time. This is a demo rule, labelled Simulated (`src/domain/labs.ts`).
  - Seed lab figures are shown as history only.
- **Evidence:** deck September utilisation (all four psy labs 100% booked; loss hours 3.5 / 11.5 / 2 / 0) and October planned tests (7 / 25 / 0 / 10).
- **Assumption:** labs are exclusive and always available on working days.
- **Impact:** booking conflicts and LAB_SLOT delays are only meaningful against real capacity.
- **Question:** Where is lab booking kept today, and what limits a lab's capacity: shifts, maintenance, tests that can share a chamber? Who owns the booking calendar?

## Stage gates and deliverables

### A10. Mandatory deliverables by stage
- **POC:**
  - Mandatory deliverables are the stage's approval and documentation activities: 31 in total (CE 4, Proto 9, DV 5, PP 11, MP 2) (`src/domain/gate.ts` `isGateItem`, `src/domain/templates.ts`).
  - Activity kinds were inferred from activity names (template note).
- **Evidence:**
  - Questionnaire: deliverables differ per stage.
  - `POC_BUILD_PLAN.md` §9 lists BOM / NPL-CPL, CCL, DFMEA, FFR checklist, test reports, production guideline, AQMS upload link and approver sign-off.
  - No per-stage list was supplied.
- **Assumption:** the 31 inferred activities are the checklist.
- **Impact:** gate readiness and the DQA queue depend on this list.
- **Question:** For each stage (CE, Proto, DV, PP, MP), which deliverables must be approved before the gate review?

### A11. Evidence requirements
- **POC:** a deliverable needs at least one piece of evidence to be submitted. Evidence is metadata only (name, size and type, a sample document, or a link), tagged Simulated, with no file stored (`src/domain/deliverables.ts`, `docs/STAGE_GATE_WORKFLOW.md`).
- **Evidence:** questionnaire left "tick vs file" blank.
- **Assumption:** a reference is enough.
- **Impact:** files would require document storage or links to Teamcenter, AQMS or SharePoint (see `docs/collateral/PRODUCTION_SCOPE.md` §6).
- **Question:** Is a tick with a reference enough for a deliverable, or must the file itself be attached? If attached, where do these documents live today?

### A12. Gate co-approver matrix
- **POC:**
  - The team lead co-approves CE, Proto and Tooling gates.
  - DQA co-approves DV, PP and MP gates (or the project's named DQA approver).
  - Infrastructure has no co-approver.
  - The R&D head decides last (`src/domain/gate.ts` `gateCoApproverTeam`).
- **Evidence:** questionnaire: R&D head approves all; TL or DQA also, depending on stage (Q8).
- **Assumption:** the stage-to-approver mapping above.
- **Impact:** wrong routing sends gates to the wrong queue.
- **Question:** Please confirm the mapping: TL for CE, Proto and Tooling; DQA for DV, PP and MP; head only for Infrastructure. Does any stage need both TL and DQA?

### A13. Conditional Go policy
- **POC:**
  - Conditional go advances the stage and creates one follow-up task per condition, with an owner and due date.
  - It cannot bypass unapproved mandatory deliverables (`src/store/store.ts` decide gate, `docs/STAGE_GATE_WORKFLOW.md`).
- **Evidence:** none. The questionnaire names Recycle and Stop, not conditional go.
- **Assumption:** Amber allows progression with open conditions.
- **Impact:** if Amber does not use conditional approval, the option should be removed. If it does, the rules for what may be left open matter.
- **Question:** Does the R&D head ever let a project move to the next stage with conditions still open? If so, what may be left open, and who checks the conditions are closed?

### A14. Stage skipping (detail)
- **POC:**
  - Skips are head asks (`STAGE_CONFIG`).
  - The Variant template proposes skipping Proto by default.
  - A skipped stage is never shown as completed.
  - An approved skip does not pull later stages forward; that needs a rebaseline (`docs/PROJECT_LIFECYCLE.md` §4).
- **Evidence:** questionnaire: a stage skip needs head approval.
- **Assumption:** only Proto is skipped in practice, and only for variants. The plan is not shortened automatically.
- **Impact:** skip rules change templates and milestone dates.
- **Question:** Which stages are skipped in practice, and for which kinds of project? When a stage is skipped, should later milestones move earlier automatically?

### A15. Stage merging
- **POC:** adjacent stages can be merged by a head-approved ask. They are reviewed at one gate (`src/domain/gate.ts` `stageGroup`).
- **Evidence:** none.
- **Assumption:** merging exists and is limited to adjacent stages.
- **Impact:** if merging is not used, the option should be removed. If it is, gate checklists must combine correctly.
- **Question:** Are two stages ever reviewed at a single gate (for example, PP and MP)? If so, which ones?

### A16. Gate with open activities (additional)
- **POC:** activities still open, other than mandatory deliverables, are warnings, not blockers (`src/domain/gate.ts` `gateReadiness`).
- **Evidence:** none.
- **Assumption:** a gate can be requested with non-mandatory work open.
- **Impact:** a stricter rule blocks more gate requests.
- **Question:** Must every activity in a stage be finished before its gate review, or only the mandatory deliverables?

### A17. Corrective-work completion policy
- **POC:**
  - A return creates one corrective task for the owner; a further return updates it.
  - Adding evidence or resubmitting does not close it.
  - The owner can confirm the correction at any time.
  - Approval of the resubmission closes any still-open corrective task, logged as "Closed: deliverable approved at rev N" (`src/store/store.ts`, `tests/phase05-fixes.test.ts`).
- **Evidence:** none.
- **Assumption:** approval of the resubmitted deliverable settles the observation.
- **Impact:** affects rework counts and engineers' open work.
- **Question:** When DQA returns a deliverable, who decides the correction is complete: the engineer, the team lead, or DQA's next approval?

### A18. Recycle rework policy
- **POC:**
  - On Recycle the head picks which deliverables go back for rework. Those return to Returned; the others keep their approval.
  - The stage stays.
  - A rework task is linked to the gate.
  - A new review is needed (`src/store/store.ts` Recycle, ReworkPicker).
- **Evidence:** questionnaire: Recycle is a gate decision (Q6). Its effect on deliverables was not described.
- **Assumption:** the decision is selective by deliverable.
- **Impact:** affects rework scope and gate return metrics.
- **Question:** When the head recycles a stage, is all of that stage's work repeated, or only the deliverables the head names? Who owns the rework?

### A19. Stopped-project reopening
- **POC:** Stop is head-only, needs a reason and is terminal; there is no reopen (`src/store/store.ts`, `docs/STAGE_GATE_WORKFLOW.md`).
- **Evidence:** questionnaire confirms Stop (head only). It does not say whether a stopped project can return.
- **Assumption:** stopped projects never restart.
- **Impact:** if projects are revived, the tool needs a reopen decision and a rebaseline.
- **Question:** Does a stopped project ever restart? If so, who decides, and does it resume at the stage where it stopped?

### A20. DQA observations
- **POC:**
  - A return carries one free-text observation (`src/domain/types.ts` `Deliverable.observation`).
  - A co-approver's gate return is a note.
- **Evidence:** questionnaire: DQA is an approver role. Nothing on observation format.
- **Assumption:** a note is enough.
- **Impact:** structured observations (severity, category, due date, closure) would change the data model and reporting, and may overlap AQMS.
- **Question:** When DQA returns work, do they record observations in a set format today (for example, with severity or category)? Should those be recorded here, or remain in AQMS with a reference?

## Roles and visibility

### A21. Project Incharge role
- **POC:** Project Incharge is a project responsibility, not a login. Template activities owned by Project Incharge go to the project owner or assigned engineer (`docs/WORKFLOW_ARCHITECTURE.md` §2, `src/domain/access.ts`).
- **Evidence:**
  - The template lists Project Incharge in the responsibility of 71 of 137 activities and in every stage's owner field (CE and Proto alone; DV with DQA; PP and MP with Plant R&D and Plant Purchase).
  - Questionnaire left Project Incharge / PMO blank.
- **Assumption:** the Project Incharge is the project owner.
- **Impact:** routing, approvals and permissions change if this is a distinct person or PMO role.
- **Question:** Who is the Project Incharge on a typical project: the team lead, a named engineer, or someone from a PMO? Do they approve anything the team lead does not?

### A22. Cross-team visibility for team leads
- **POC:** team leads see other teams' projects read-only (`src/domain/access.ts`).
- **Evidence:** questionnaire restricts visibility to the team, assignees, TL, head and above. It left blank whether a TL sees other teams.
- **Assumption:** read-only access.
- **Impact:** affects shared dependencies and programme views across teams.
- **Question:** Should a team lead see other teams' projects read-only, or not at all?

### A23. Delay ledger visibility (additional)
- **POC:** team leads, department leads (so they can dispute bookings) and above (`src/domain/access.ts` `canSeeLedger`).
- **Evidence:** questionnaire left this blank.
- **Assumption:** as above.
- **Impact:** decides who can see days booked to their department and dispute them.
- **Question:** Who should see the delay ledger, and can a department lead dispute days booked to their department?

### A24. Supporting team co-leadership
- **POC:** a team's lead is its recorded leader or any team leader in that team. Electronics has several coordinators, including the Electronics software lead persona (`src/domain/access.ts`, `docs/ROLE_EXPERIENCES.md`).
- **Evidence:** the deck lists three Electronics team leaders: Coordinator RAC & other, Coordinator CAC & Duct, and Software lead. There is no rule for who acts as lead.
- **Assumption:** any team leader in a supporting team can acknowledge, commit and deliver its requests.
- **Impact:** decides who receives R6 escalations and who can commit dates for a supporting team.
- **Question:** In Electronics and other supporting teams, who may commit a delivery date to another team: only the team head, or each coordinator for their area?

## Requests and escalation

### A25. Authoritative escalation rule list
- **POC:**
  - R1–R6 as in the deck, with the questionnaire changes: R4 adds the head after 7 more days; R6 also informs the raising TL.
  - Plus **R7**, a POC addition: an item past its date, not done and not re-forecast for 2 days goes to the team lead (`src/domain/rules.ts`).
- **Evidence:**
  - Deck `escalationRules` (R1–R6 with thresholds 7 days, 14 days, 120%, 2 working days).
  - Questionnaire: all six kept.
  - The workflow PDF listed five rules; the questionnaire answer supersedes it.
- **Assumption:** R7 is useful.
- **Impact:** inbox volume for team leads.
- **Question:** Should we keep the seventh rule we added: an overdue item nobody has re-forecast goes to the team lead after 2 days? Or should we keep only the six?

### A26. Amber health threshold
- **POC:** amber when work is within 5 working days of the milestone, or anything is overdue (`src/domain/seed.ts` `amberWithinDays`, `src/domain/health.ts`).
- **Evidence:** questionnaire: RAG is automatic from forecast; the "X days" threshold was left blank.
- **Assumption:** 5 working days.
- **Impact:** decides how many projects show amber and when leaders are warned.
- **Question:** How many days before a milestone should a project turn amber when its forecast is close to the date?

### A27. Shared request receipt policy
- **POC:** when one request serves several models (`Request.affects`), the primary consumer's team accepts the date and confirms receipt for all consumers. Only the primary consumer's delay counts as root cause (`src/domain/rules.ts`, `src/app/scenarios.ts` Scenario 03).
- **Evidence:** none.
- **Assumption:** one confirmation covers all models.
- **Impact:** if each model must confirm separately, the request needs per-consumer receipt.
- **Question:** When one release (for example, common inverter software) serves several models, does one team confirm receipt for all, or does each model's team confirm its own?

## Positioning

### A28. Microsoft Planner and Power BI positioning
- **POC:** not addressed. The POC is its own system of record with CSV and PowerPoint exports (`src/features/export/weeklyExport.ts`).
- **Evidence:** workflow PDF p1 roadmap: move to Microsoft Planner and Power BI (Dec–Jan), as recorded in `RND_TRACKER_CURRENT_STATE.md` §21.
- **Assumption:** the Control Tower holds R&D project work. Planner and Power BI were not considered in the design.
- **Impact:** running both for the same work would split the "one list", and the reporting route changes.
- **Question:** Is the Planner and Power BI move still planned for R&D? If so, which work should stay in Planner, and should Power BI dashboards read their figures from this tool?
