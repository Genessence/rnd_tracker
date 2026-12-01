# Phase 04 report: manufacturing project lifecycle, planning, scheduling and stage gates

Date: 1 Dec 2026 · Branch `poc-build` (uncommitted, as instructed; on top of the uncommitted Phases 01–03).
Design docs: `docs/PROJECT_LIFECYCLE.md`, `docs/SCHEDULING_MODEL.md`, `docs/STAGE_GATE_WORKFLOW.md`. Updated: `docs/PROJECT_VIEWS.md`, `docs/ROLE_EXPERIENCES.md`, `docs/WORKFLOW_ARCHITECTURE.md`, `docs/DESIGN_SYSTEM.md`, `CLAUDE.md`, `src/CONTRACTS.md`.

## 1. Executive summary

The POC now covers the manufacturing project lifecycle end to end, still frontend-only on one shared store:
- **Structure:** a product family → programme → model hierarchy, and four lifecycle templates.
- **Creation:** a guided six-step wizard with drafts and feasibility checks.
- **Milestones:** stage plans with protected, versioned baselines.
- **Scheduling:** an explicit finish-to-start dependency scheduler with parallel branches, critical path and float, wired into forecasts, health, the ledger and head exceptions.
- **Workspace and timelines:** a seven-tab project workspace, a project Gantt, and a portfolio Timeline as the third project view.
- **Gates:** deliverables with simulated evidence and DQA review, and a stage-gate workspace with exact readiness reasons.
- **Capacity:** workload rebalancing, and a demo laboratory booking view.
- **Reviews and reporting:** project-aware meeting reviews and CSV / PPTX weekly exports.

Results:
- **Build:** passes.
- **Unit tests:** 246 / 246 (up from 146).
- **Playwright:** 23 / 23 (up from 14), including all four Phase 04 scenarios through the UI.
- **Visual sweep:** 90 captures with no page overflow and no console errors; the sidebar is unchanged.

## 2. 4A: project and model hierarchy

- **New fields and entity:**
  - `Programme` entity and store slice.
  - Project fields `productFamily`, `programmeId`, `modelName`, `capacity`, `variantOfProjectId`, `projectType`.
  - `Request.affects[]` for one support requirement serving several projects or activities.
- **Existing seed projects** stay standalone; nothing was moved into a fabricated hierarchy.
- **Demo programme** "Top Discharge ODU" (`prg-tdodu`), derived from the client's reference NPD dashboard and labelled Demo:
  - Models `prj-tdodu-30` (3.0 TR Cool Only) and `prj-tdodu-50` (5.0 TR Cool Only), both in Proto with baseline v1.
  - Shared request `req-tdodu-sw` (Electronics, "Common inverter controller drive software"), which affects A2_3_8 on both models.
- **Programme page** (`/programmes/:id`): models table, shared blockers, overall status.
- **Roll-up method:** worst model health plus the earliest slipping milestone. It is explicitly **not** an average.

## 3. 4B: configurable templates

- `src/domain/templates.ts` has four templates:
  - **FULL_NPD:** RD-CYCLE-AC-v1, unchanged.
  - **VARIANT:** Proto skip proposed, which needs the head's approval.
  - **TOOLING** and **INFRA:** generic placeholder activities per track step, marked POC.
- Each stage carries: planned days, skippable flag, co-approver, mandatory deliverables (a POC assumption) and gate conditions.
- **Stage applicability:** included, proposed or approved skip, proposed or approved merge. Changes are head asks (`STAGE_CONFIG`). A skipped stage is never completed.
- **Versioning:** a published project keeps its template version and baseline snapshot.
- **Activity count:** the 104-vs-137 discrepancy is recorded as unresolved (`TEMPLATE_ACTIVITY_DISCREPANCY`, shown as a "To confirm" badge).

## 4. 4C: guided project creation

- **Six steps:** Details, Models (standalone / mother project / variant), Workflow (template preview, skip and merge proposals marked "Needs R&D head approval"), Milestones (feasibility preview; an infeasible target is blocked with the gap in days), Team (load-aware engineer picker, suggested owners, unassigned allowed), Review (Save draft / Publish).
- **Drafts** stay out of all active views and metrics and live in a Drafts panel.
- **Publishing** creates the plan, stage plan and baseline v1, notifies engineers (their work appears in My Day) and raises the stage-config asks.

## 5. 4D: project workspace

- **Tabs** (`?tab=`): Overview / Activities / Timeline / Requests / Deliverables / Gates / History. Old links still work. The selected tab survives opening drawers.
- **Header:** team, owner, labelled stage rail (skipped and merged aware), health with its source, hold state, and permitted actions. An "Inspect stage" control filters views without changing the lifecycle.
- **Overview:** scope completion; committed vs forecast milestone and variance with its basis; stage milestone table (baseline / committed / forecast / actual); blockers; unassigned work; gate readiness; upcoming review; related models.
- **Activities:** a Stage → group → activity → child-task table with filters, inline assign and dependency counts. It opens the shared work-item drawer.
- **Requests:** project, activity, shared and related-model requests.
- **Deliverables:** deliverables by stage.
- **History:** events derived only from existing state.

## 6. 4E: baselines and milestones

- **Stage plan:** `project.stagePlan` is authoritative, and `nextMilestone` stays in sync with it (tested). It was backfilled for seed projects with plans, with their dates unchanged.
- **Baselines:** v1 is created at publish. A rebaseline is a head ask with a reason; it adds a new version and keeps v1. Routine operations never change baselines (tested).
- **Health and milestone impact** use the stage plan and the schedule. They are consistent across Tower, Team, Projects List / Board / Timeline, project detail, Portfolio and the ledger. Overrides are preserved. A project with no schedule shows "unknown", never green. The amber threshold is unchanged (still a POC assumption).

## 7. 4F: parallel activities and dependencies

- **Engine:** the pure engine in `src/domain/schedule.ts`.
  - Finish-to-start dependencies with lag, using stable references.
  - Validation, cycle detection with the cycle's path, missing-reference errors.
  - Deterministic topological order, then forward and backward passes on a Mon–Fri calendar.
  - Float, critical path, driving root cause.
  - A "complete" / "partial" / "none" basis per stage.
- **Integration:** `propagatePlan` uses the engine where a graph exists and the existing sequential cascade otherwise.
  - Only accepted external commitments constrain the schedule, and confirmed delivery releases the constraint.
  - Done activities and baselines never move.
  - Knock-on changes carry `originId`, so root-cause delay is counted once.
- **Demo graph:** an illustrative DV graph (33 activities, 37 edges, not client-approved, labelled in the UI) for prj-rac-01 and FULL_NPD projects. The template itself has no reliable dependency data.

## 8. 4G: Timeline and Gantt

- **Portfolio Timeline:** the third view (List | Board | Timeline) over the same filtered rows, so counts match (tested). It shows stage segments from the stage plan, or "No schedule".
- **Project Gantt:**
  - Baseline ghost bars, forecast bars, committed ticks, actual markers.
  - Stage milestone diamonds with a popover.
  - Real dependency links only (37 on MHI 2028 DV).
  - Driving path only for complete stages, and a today marker.
- **Controls:** Week / Month / Fit, Today, and toggles for Baseline / Committed / Forecast / Dependencies / Driving path.
- **Interaction:** clicking a bar opens the drawer; clicking a link opens the predecessor. There is no drag-to-reschedule.
- **Rendering:** CSS grid and SVG, with no new library and a calendar-day scale.
- **Board:** scroll cue added (edge controls and "n more columns").

## 9. 4H: deliverables and evidence

- **Model:** `PlanActivity.deliverable` holds mandatory flag, status, revision, evidence metadata and history.
- **States:** Pending → Submitted → Approved / Returned.
- **Evidence:** a sample document, a file reference (name, size and type only, never the binary) or a link. Tagged Simulated.
- **Review:** submit needs evidence. The reviewer is DQA (DV/PP/MP), the team lead (CE/Proto/Tooling) or the head. A return needs an observation and creates a corrective task for the owner; a resubmission increments the revision.
- **Seed data:** gate items already done are recorded as "Approved before tracking".

## 10. 4I: stage-gate workspace

- **Readiness:** `gateReadiness` requires mandatory deliverables to be done **and** approved, with no critical blocker. It returns the exact missing reasons. 100% progress is not enough.
- **Request review** is refused with the missing list.
- **Co-approval:** the TL / DQA matrix is unchanged (POC assumption).
- **Decisions:**
  - Go records the actual date and advances, respecting skipped and merged stages.
  - Conditional go creates condition tasks with owners and dates, and cannot bypass unapproved deliverables.
  - Hold and Resume keep the stage.
  - Recycle links rework.
  - Stop is head-only and terminal.
- **Approval history:** a timeline with the true outcomes.
- **Approvals page:** gains a Deliverables queue.

## 11. 4J: resource and laboratory capacity

- **Workload:** `personLoadSummary` (points vs capacity, open, overdue, blocked, project count) appears in every assign picker.
- **Overload:** R5 → "Ask lead to rebalance" creates a follow-up for the team lead. The Workload member panel shows that person's work with per-item reassign. Nothing is reassigned automatically; history is recorded.
- **Labs page** (`/labs`) and a new "Lab lead" persona:
  - Seed lab history shown as historical facts only.
  - Demo availability (every working day, one test per lab, labelled Simulated).
  - Six deterministic demo bookings linked to real projects and activities, including one deliberate conflict.
  - Overlapping bookings are refused, and the next free slot is suggested.
  - Moving a slot past the linked work's date goes through the date engine (reason LAB_SLOT, booked to Lab).

## 12. 4K: meetings and reporting

- **Agendas** are built from shared state: milestone with slip, pending decisions (gates first), blockers.
- **Meeting page:** a live "Project review" panel.
- **Seeded transcript:** used only for its MHI DV scenario. Other meetings use manual or uploaded MOMs.
- **Duplicates:** re-publishing a MOM is refused, so no duplicate tasks (tested). MOM tasks appear in My Day, Team tasks and project activities.
- **Exports:** scoped to the viewer's visible projects. Tables: projects (committed / forecast / variance), stage milestones, root-cause delays, major blockers, pending decisions, gate readiness, meeting actions, reviews in 15–30 days.
- **Labels:** "Excel" is now honestly labelled **CSV** everywhere. PPTX is kept.
- **Phase 03 limitations fixed:**
  - single-line request stepper
  - decision drawer primary action plus a More actions menu
  - Propose date as a clear button
  - formatted dates beside native inputs where touched

## 13. New routes and components

- **Routes:** `/programmes/:id`, `/labs`.
- **Persona:** Lab lead (`/labs`).
- **Project tabs:** `?tab=` values as listed in §5.
- **Components:**
  - `NewProjectWizard`, `ProjectDrafts`
  - `src/features/project/workspace/*`
  - shared `src/features/timeline/*`
  - `ProjectTimeline`, `GateWorkspace`, `DeliverablesPanel`
  - `LabsPage`, `ProgrammePage`
- **Shell:** breadcrumbs for programme pages; menu additions (Labs for head, team leads and supporting leads).

## 14. Data-model changes

All new fields are optional, with no store version bump:
- `Programme`
- Project: `status`, `projectType`, `productFamily`, `programmeId`, `modelName`, `capacity`, `variantOfProjectId`, `templateVersion`, `stagePlan`, `baselines`, `supportTeams`, `dqaApproverId`, `source`, `draft`
- `Request.affects`
- `PlanActivity.deliverable`
- Decision: `stageConfig`, `rebaseline`, `advancedTo`
- `LabBooking` / `labBookings`
- `AskKind` STAGE_CONFIG / REBASELINE
- `ExceptionAction` REBALANCE
- `DateChange.originId` (already present) is now used throughout

## 15. Persistence implications

- Older saves load. The merge on load backfills the programme, demo projects, shared request, stage plans, project types, deliverable records for done gate items and lab bookings, without touching existing business data.
- Reset demo stays deterministic. UI preferences (views, sidebar) stay in localStorage.

## 16. Scheduling assumptions

- Mon–Fri calendar, no holidays, finish-to-start only.
- Remaining work cannot finish before today.
- Done activities are fixed facts.
- Only accepted commitments constrain the schedule.
- The demo graph is illustrative.
- Critical path is shown only for complete stages.
- Gantt bars use stored dates.
- An approved activity extension does not push successors.

## 17. Manufacturing assumptions (to confirm)

- Mandatory deliverables per stage (POC: approval and documentation activities).
- Co-approver matrix.
- Conditional-go policy.
- Stage merge rules (POC: adjacent stages only).
- Tooling and infra activity lists (placeholders).
- 104 vs 137 activities.
- Programme customers and product families.
- Lab availability (demo slots).
- Whether all open activities must close before a gate (POC: warning only).

## 18. Demonstration scenario results (Playwright, through the UI)

**A. Create and plan:** passes.
- The wizard validates name, models and infeasible target.
- A variant shows "Needs R&D head approval".
- A mother project with 2 models publishes "2 projects", and the project workspace opens.
- The engineer sees new work on My Day.
- The projects appear in List, Board and Timeline with equal counts.

**B. Parallel dependency delay:** passes.
- The team lead records DQA's acknowledgement and a 5 Nov commitment on DQA's behalf.
- On the Timeline, 3.7.9 moves to 6 Nov and is on the driving path, and 3.8 moves to 9 Nov.
- Baselines and commitments are unchanged, and parallel lab activity 3.7.6 is unchanged.
- The DV forecast milestone becomes 9 Nov while the committed date stays 30 Oct.
- Overview shows +10d.
- The head's Milestone risk view shows one row, "DV closure delayed by 10 days".

**C. Deliverable to gate:** passes.
- Evidence is added and submitted.
- DQA returns one deliverable with an observation, and a corrective task appears on the engineer's My Day.
- The engineer resubmits (rev 2), and DQA approves both.
- The team lead requests the gate, DQA co-approves and the head records Go.
- The project shows PP, the Board card is in PP, and history lists the full chain.

**D. Shared support:**
- The programme page shows `req-tdodu-sw` as a shared blocker affecting both models (Playwright).
- Store tests cover the rest:
  - The shared commitment revision moves both models and is counted once as a root cause.
  - Allocation of support work and delivery are tested at store level.
- **Simplification:** for shared requests, the primary consumer's team confirms receipt for all consumers.

**Regressions** (all pass):
- Phase 02 cross-role scenario (now via the Activities tab).
- Phase 03 List → Board → gate → next column (now with deliverable evidence and approval).
- Navigation, smoke and Management read-only tests.

## 19. Tests added

| Area | File | Tests |
|---|---|---|
| Lifecycle | `lifecycle-p4` | 16 |
| Schedule engine | `schedule-p4` | 18 |
| Schedule integration | `schedule-integration-p4` | 9 |
| Wizard | `wizard-p4` | 11 |
| Deliverables | `deliverables-p4` | 4 |
| Gates | `gate-p4` | 9 |
| Resources | `resources-p4` | 7 |
| Labs | `labs-p4` | 8 |
| Reporting | `reporting-p4` | 5 |
| Workspace | `workspace-p4` | see file |
| Timeline | `timeline-p4` | see file |

- **Playwright:** `phase04.spec.ts`, 6 tests (A, B, C, D, shared programme, department-proposes-then-requester-accepts regression). Smoke gained the project, labs and programme routes.
- **Adjusted with reasons:**
  - gate helpers in older tests now also approve deliverables;
  - `dates.test` expects the dependency model for prj-rac-01;
  - `project-views` keeps 'timeline' as a valid view;
  - the export test expects the new tables;
  - the e2e specs follow the new tabs and gate flow.

## 20. Build and test results

| Command | Result |
|---|---|
| `npx tsc -p tsconfig.app.json --noEmit` | Clean |
| `npm run build` | Passes (existing chunk-size warning) |
| `npm test` | 28 files, **246 / 246** |
| `npm run e2e` | **23 / 23** (1.1 min) |

Sweep:

| Check | Count |
|---|---|
| `text-[Npx]` | 0 |
| `uppercase` | 0 |
| Hex colours in TSX | 0 |
| `Date.now` / `Math.random` / `new Date()` in code | 0 |

## 21. Visual verification

- **Captures:** 90 Playwright captures of 16 required views at 1920 / 1440 / 1280 / 1024, plus key flows at 390 (`scratchpad/p4/after/`). No page overflow, no console errors; the sidebar is expanded at 1280 and wider, a rail at 1024, a drawer at 390.
- **Viewed by eye:** all 16 views at 1440, plus contact sheets at 1024 and 390. 1920 and 1280 were checked automatically only.
- **Ten defects** were found and fixed before this report. Those fixes were re-captured at 1440 / 1024 / 390 (`scratchpad/p4/fix/`), with no overflow and no errors:
  - "No schedule" overlapping timeline markers
  - Workload panel below the fold
  - development notes visible to users
  - Gantt opening on an empty window
  - 390px wizard and tab truncation
  - wizard dates without year
  - counts in mono
  - table edge clipping
  - Tower row alignment
  - empty related-models table
- **DQA approval detail** has no seed content (nothing pending at seed). It is verified through Scenario C in Playwright, not a static capture.

## 22. Known limitations

- Only the DV stage has a (demo) dependency graph; other stages are partial or sequential.
- The portfolio Timeline shows stage segments only for projects with a stage plan (3 seeded plus newly published); the rest show "No schedule".
- "Target production release" isn't pre-filled in the wizard (shows "Not set" until entered).
- Corrective tasks don't auto-close on resubmit. Evidence can't be removed. Recycle doesn't reopen approved deliverables.
- Renaming a model draft while continuing it can drop its model suffix (`updateProjectDraft`).
- "Seed data" still appears as the actor on seeded evidence and history entries.
- Shared requests: receipt is confirmed once by the primary consumer's team.
- Lab availability is a demo rule.
- Tooling and infra activities are placeholders.
- GateWorkspace keeps its own stage select and Hold control (duplicated in the header).
- Clicking the stage rail itself doesn't filter (a separate "Inspect stage" control does).

## 23. Open client questions

- Mandatory deliverables per stage, and evidence expectations.
- Stage-merge rules and the conditional-go policy.
- Co-approver matrix and the stopped-project reopening policy.
- Real activity dependencies (the template has none).
- 104 vs 137 activities.
- Programme, customer and product-family taxonomy.
- Lab capacity source.
- Amber threshold.
- Earlier questions still open: escalation list authority, Project Incharge role, Planner / Power BI positioning.

## 24. Phase 05 readiness

Ready. Build, 246 unit tests and 23 Playwright tests (including all Phase 02–04 cross-role journeys) pass, and the visual sweep is clean.

Phase 05 can focus on:
- seed and demo enrichment (more stage plans and dependency graphs, project links on seed asks);
- confirming the client assumptions above.

The lifecycle, scheduling or gate architecture doesn't need to change.
