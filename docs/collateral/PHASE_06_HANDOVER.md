# Phase 06 handover: client collateral

For the product consultant who will produce the client collateral outside the code repository. Everything needed is in the package `RND_CONTROL_TOWER_PHASE_06_HANDOVER.zip`; no repository access is required.

## 1. Deliverables to produce

| # | Deliverable | Format | Audience | Purpose |
|---|---|---|---|---|
| 1 | Amber R&D Control Tower — Product Overview | PDF | R&D head, team leaders, DQA | What the POC does, by role and workflow |
| 2 | Amber R&D Control Tower — Product Demonstration | PPTX | Demonstration audiences | Slide companion to the live demonstration; fallback if the demo cannot run |
| 3 | Amber R&D Transformation — Executive Presentation | PPTX | Amber management | Problem, proposed way of working, evidence from the POC, decision requested |
| 4 | Amber R&D Transformation — Business Value Proposition | PDF | Amber management, finance | Problems, confirmed requirements, potential benefits, KPI framework, assumptions, production scope |

## 2. How to use the package

1. Unzip `RND_CONTROL_TOWER_PHASE_06_HANDOVER.zip`. Folder layout:

   ```
   docs/
     PHASE_05_REPORT.md
     POC_FINAL_FEATURE_MATRIX.md
     CLIENT_ASSUMPTIONS.md
     ROLE_EXPERIENCES.md
     PROJECT_LIFECYCLE.md
     SCHEDULING_MODEL.md
     STAGE_GATE_WORKFLOW.md
     WORKFLOW_ARCHITECTURE.md
     DESIGN_SYSTEM.md
     collateral/
       *.md                 (this file, CLIENT_DEMO_SCRIPT.md, BUSINESS_VALUE_SOURCE.md, PRODUCTION_SCOPE.md and any other collateral notes)
       screenshots/*.png    (36 files, 1600 × 900)
   ```

2. The `.md` files are plain text in Markdown. Open them in any text editor, or in a Markdown viewer (VS Code, Typora, Obsidian, or a browser extension) to see tables formatted.
3. Read in this order: this file → `docs/collateral/BUSINESS_VALUE_SOURCE.md` → `docs/POC_FINAL_FEATURE_MATRIX.md` → `docs/CLIENT_ASSUMPTIONS.md` → `docs/collateral/PRODUCTION_SCOPE.md` → `docs/collateral/CLIENT_DEMO_SCRIPT.md` → `docs/ROLE_EXPERIENCES.md`. The remaining `docs/*.md` files are technical references; use them to check a claim, not as slide text.
4. Screenshots are 16:9 (1600 × 900) and can be placed full-bleed on a 16:9 slide or cropped. They are real application states captured on the 13 Oct 2026 demo data, not mock-ups. Do not edit their content; cropping and annotation (callouts, highlight boxes) are fine.
5. Some file paths and route names in the documents (for example `src/domain/rules.ts`, `#/tower`) are for developers. Do not reproduce them in client collateral; use the screen names instead (Control Tower, My Day, Approvals and so on).
6. Questions about a claim: if a feature is not listed as verified in `POC_FINAL_FEATURE_MATRIX.md`, do not claim it. Raise it with the delivery team.

## 3. Final product scope (POC)

A front-end-only, browser-based proof of concept of an R&D project and stage-gate tracker for Amber's R&D team.

- **Data:** the R&D AC review deck of 13 Oct 2026 (people, projects, tasks, requests, decisions), plus demonstration schedules on ten projects. Demo date is fixed at 13 Oct 2026.
- **Runs:** in a browser from a static web host. No server, no database, no sign-in; data is stored in the browser and can be reset.
- **Covers:** role-based workspaces for seven personas; project initiation from templates; activity schedules with baselines, commitments and forecasts; cross-department requests with negotiated commitments; date changes with reasons; delay ledger with root-cause attribution; exception-based escalation to the R&D head; stage gates with deliverables, evidence references, DQA review and head decisions; lab slot booking with conflict detection; workload and reassignment; meetings and minutes (simulated); export for weekly review.
- **Does not cover:** production deployment, real integrations, security, multi-user data, performance at scale. See section 10.

## 4. Verified feature list

The authoritative list is `docs/POC_FINAL_FEATURE_MATRIX.md`. Use its status column; claim only features marked verified. Supporting evidence from Phase 05 (`docs/PHASE_05_REPORT.md`):

- 263 automated unit and logic tests and 29 end-to-end browser tests pass, including all five demonstration scenarios played through the user interface.
- Visual check of 16 screens at six widths (1920 to 390 px): no horizontal overflow, no console errors.
- The 36 screenshots were captured from the built application.

These are quality facts about the POC build, not business results. Do not present them as benefits.

## 5. Persona workflows

Detail: `docs/ROLE_EXPERIENCES.md`. Live demonstration steps: `docs/collateral/CLIENT_DEMO_SCRIPT.md`.

| Persona | Question the screen answers | Main screen | Key workflow | Screenshots |
|---|---|---|---|---|
| R&D head (Mahender Kumar) | What requires my decision or intervention? | Control Tower | Exception inbox → decision drawer → decision → Following up until the cause clears; gate Go / Conditional go / Hold / Recycle / Stop | 01, 02, 27, 23 |
| RAC team leader (Satbir Singh) | What is preventing my team from delivering? | Team workspace | Needs attention queue; approvals; accept or counter commitments; workload and reassignment; new project; request gate review | 03, 04, 05, 30, 25 |
| RAC engineer (Jatin Sharma) | What should I work on today? | My Day | Complete, move forecast with reason, raise blocker, corrective work after a DQA return | 06, 07, 36 |
| Electronics software lead (Dhiraj Gupta) | What have we committed to deliver to other teams? | Team workspace (incoming requests) | Acknowledge → propose → revise with reason → allocate → mark delivered | 08, 09, 29 |
| DQA approver | What requires technical or quality approval? | Approvals | Review deliverables per revision; return with observation; co-approve gates | 10, 31, 18, 19 |
| Lab lead (Deepak Kumar) | Which tests can run when? | Labs | Conflict shown before booking; book next free slot; linked schedule moves with reason | 24 |
| Management (view only) | Are projects delivering according to plan? | Portfolio | Read-only portfolio, project views, delay ledger | 11, 12, 13, 14 |

Screenshot numbers refer to `docs/collateral/screenshots/NN_*.png`; the full index is section 5 of `CLIENT_DEMO_SCRIPT.md`.

The five demonstration scenarios (connected workflow):

| Scenario | Business problem shown | Screenshots |
|---|---|---|
| 05 New product development | Inconsistent project starts; plans built from blank sheets | 25, 12, 13, 14 |
| 01 Cross-department delay | Blockers chased by phone; silent date changes; delays not attributed | 07, 09, 17, 23, 02, 27 |
| 04 Resource and lab bottleneck | Lab conflicts found on the day; unbalanced workload | 24, 05, 30 |
| 02 Manufacturing stage gate | Gates passed on progress percentage; corrections untracked | 18, 31, 19, 10, 20, 13 |
| 03 Shared model dependency | One component delay affecting several models, counted twice | 21, 22, 23 |

## 6. Business problems and confirmed client requirements

Source: `docs/collateral/BUSINESS_VALUE_SOURCE.md` (problem statements, questionnaire answers and their mapping to features). Summary of Amber's design questionnaire answers received 26 Nov 2026:

- **First-release priority:** blocker requests with committed dates, date changes with reasons, delay ledger, escalations. Gate deliverables and minutes next.
- **Goal ranking:** (1) blockers tracked with a committed date; (2) no silent date changes; (3) R&D head sees exceptions only; (4) quick updates; (5) reminders; (6) minutes of meeting.
- **Other departments** do not log in; R&D enters their dates.
- **Gates:** R&D head approves all; team leader or DQA also, depending on stage; Recycle and Stop are head only; stage skip needs head approval; tooling and infrastructure are projects with simpler stages; deliverables differ per stage.
- **Dates and health:** RAG calculated from forecast; team-leader override needs head approval. Committed-date change needs team-leader approval; head only if past the milestone or the project is red. Additional reason codes: certification/BIS, customer approval pending, tooling, firmware/software, resource leave.
- **Escalations:** all six rules kept; R4 adds the head after 7 more days; R6 informs the raising team leader.
- **Roles:** Management view-only; DQA approver.
- **Output:** export to Excel and PowerPoint for the weekly review; laptop first, phone second.
- **Left blank by Amber (open):** amber threshold days; team-leader view of other teams; ledger visibility; Project Incharge / PMO role; tick versus file for deliverables; template per product type. Present these as open decisions, not as features.

## 7. Potential benefits

State as potential, qualitative benefits tied to a confirmed problem. No figures.

| Problem (Amber's words where possible) | Potential benefit | Shown in |
|---|---|---|
| Blockers on other departments chased informally | Every blocker has an owner, a committed date and a visible phase | Scenario 01, 03 |
| Dates change without a reason | Every forecast or commitment change carries a reason and a responsible department; baselines are kept | Scenario 01, 04 |
| Delay causes argued in the review | Delay ledger books lost days once to the root-cause department; knock-on moves are not double-counted | Scenario 01, 03; screenshot 23 |
| R&D head reviews everything | Head inbox lists exceptions only; decisions are followed until the cause clears | Screenshots 01, 02, 27 |
| Weekly deck compiled by hand | Portfolio views and export generated from the same record | Screenshots 11–14 |
| Gates passed without complete evidence | Gate readiness requires mandatory deliverables done and approved; DQA returns become tracked corrective work | Scenario 02 |
| Lab and people conflicts discovered late | Conflicts shown before booking; workload visible per person | Scenario 04 |
| Inconsistent project initiation | Template-based initiation with feasibility check and baseline v1 | Scenario 05 |

## 8. KPI framework

Use the KPI framework in `docs/collateral/BUSINESS_VALUE_SOURCE.md`. Present KPIs as measures Amber could track in production, each with a baseline still to be measured. The POC's own counts (for example open 208, overdue 42, due this week 61, waiting 91 at reset) are the 13 Oct deck figures plus demonstration records; they are not measured performance and must not be shown as before/after results.

## 9. POC assumptions

Authoritative list: `docs/CLIENT_ASSUMPTIONS.md`. Assumptions most likely to be questioned in a presentation:

- Gate co-approval matrix (DQA then head) is a POC assumption pending confirmation per stage.
- Shared component receipt: the primary consuming team confirms receipt for all models (to confirm with Amber).
- Corrective work policy after a DQA return (one corrective task per deliverable, closed on approval).
- Dependency graph for DV on the demonstration project is illustrative.
- Demonstration schedules on imported projects are invented for the demo and marked as such.

## 10. Production limitations

Authoritative list: `docs/collateral/PRODUCTION_SCOPE.md`. In summary, the POC has no backend, no multi-user data, no sign-in or permissions enforcement beyond the demo, no real integrations (Microsoft Teams, Outlook, transcripts, AQMS, Teamcenter, lab systems), no file storage for evidence, and no data migration. Present production as a separate scope and decision.

## 11. Recommended presentation sequence

Screenshot filenames are in `docs/collateral/screenshots/`.

### 11.1 Product Overview (PDF)

| Section | Content | Screenshots |
|---|---|---|
| 1. Purpose | One page: what the Control Tower is for; POC status | `01_head_control_tower.png` |
| 2. How it works | One record, role-based views, exceptions travel up | `12_projects_list.png`, `13_projects_board.png`, `14_portfolio_timeline.png` |
| 3. Roles | One half-page per persona (section 5 table) | `01`, `03`, `06`, `08`, `10`, `24`, `11` |
| 4. Project lifecycle | Template, stages CE → Proto → DV → PP → MP, baseline, initiation wizard | `25_project_creation.png`, `15_project_overview.png`, `16_project_activities.png`, `17_project_gantt.png` |
| 5. Cross-department requests | Request phases, commitments, revisions with reasons | `09_request_negotiation.png`, `29_incoming_request_detail.png`, `28_project_requests.png` |
| 6. Delay ledger | Root cause versus knock-on | `23_delay_ledger.png` |
| 7. Stage gates | Readiness, deliverables, DQA review, head decisions, history | `18_project_deliverables.png`, `31_deliverable_review.png`, `19_stage_gate.png`, `20_gate_history.png` |
| 8. Shared components | Mother project and shared dependency | `21_mother_project.png`, `22_shared_dependency.png` |
| 9. Resources and labs | Lab conflicts, workload, reassignment | `24_lab_capacity.png`, `05_team_workload.png`, `30_resource_allocation.png` |
| 10. Meetings | Agenda, minutes, actions (simulated) | `26_meeting_review.png`, `32_mom_action_workflow.png` |
| 11. Phone use | Laptop first, phone second | `36_mobile_navigation.png` |
| 12. What is simulated | Table from `CLIENT_DEMO_SCRIPT.md` section 1.4 | — |

### 11.2 Product Demonstration (PPTX)

Follows the 30-minute functional demonstration (`CLIENT_DEMO_SCRIPT.md` format B). One section per scenario: a title slide with the business problem, then one slide per key step with the screenshot and the business message from the script.

| Slide(s) | Content | Screenshots |
|---|---|---|
| 1 | Title | — |
| 2 | Agenda and the connected story | — |
| 3 | Personas | `01`, `03`, `06`, `08`, `10`, `24`, `11` (thumbnails) |
| 4–6 | Scenario 05: New product development | `25_project_creation.png`, `06_engineer_my_day.png`, `13_projects_board.png` |
| 7–12 | Scenario 01: Cross-department delay | `07_work_item_drawer.png`, `09_request_negotiation.png`, `17_project_gantt.png`, `23_delay_ledger.png`, `02_head_decision_detail.png`, `27_recovery_follow_up.png` |
| 13–15 | Scenario 04: Resource and lab bottleneck | `24_lab_capacity.png`, `05_team_workload.png`, `30_resource_allocation.png` |
| 16–20 | Scenario 02: Manufacturing stage gate | `18_project_deliverables.png`, `31_deliverable_review.png`, `19_stage_gate.png`, `10_dqa_approvals.png`, `20_gate_history.png` |
| 21–22 | Scenario 03: Shared model dependency | `21_mother_project.png`, `22_shared_dependency.png` |
| 23 | What is simulated | — |
| 24 | Questions | — |
| Appendix (optional, internal) | Presenter tooling for whoever runs the demo | `33_presenter_menu.png`, `34_demo_scenario_launcher.png`, `35_presenter_guide.png` |

Do not show the presenter tooling screenshots (33–35) to the client as product features; they are demonstration controls.

### 11.3 Executive Presentation (PPTX)

Follows the 15-minute executive demonstration (`CLIENT_DEMO_SCRIPT.md` format A). Ten to twelve slides.

| Slide | Content | Screenshots |
|---|---|---|
| 1 | Title | — |
| 2 | Today: how the weekly R&D review runs (problems from `BUSINESS_VALUE_SOURCE.md`) | — |
| 3 | What Amber asked for: questionnaire priorities and goal ranking (section 6) | — |
| 4 | Proposed way of working: one record, role views, exceptions only | `01_head_control_tower.png` |
| 5 | Exceptions reach the head with a decision to take | `02_head_decision_detail.png`, `27_recovery_follow_up.png` |
| 6 | Blockers with committed dates; no silent date changes | `09_request_negotiation.png`, `17_project_gantt.png` |
| 7 | Delay ledger: root cause counted once | `23_delay_ledger.png` |
| 8 | Controlled stage gates | `19_stage_gate.png`, `20_gate_history.png` |
| 9 | Every role sees its part | `06_engineer_my_day.png`, `03_team_workspace.png`, `11_management_portfolio.png` |
| 10 | Potential benefits (section 7, qualitative) and KPI framework (section 8) | — |
| 11 | POC status: what is simulated; what production needs (`PRODUCTION_SCOPE.md`) | — |
| 12 | Decisions requested: open questionnaire items; production scope | — |

### 11.4 Business Value Proposition (PDF)

| Section | Content | Source | Screenshots |
|---|---|---|---|
| 1. Executive summary | Problem, proposal, decision requested | This file, sections 3, 6, 7 | `01_head_control_tower.png` |
| 2. Current situation | Problem statements | `BUSINESS_VALUE_SOURCE.md` | — |
| 3. Confirmed requirements | Questionnaire answers 26 Nov 2026, incl. open items | Section 6 | — |
| 4. Proposed solution | Capabilities mapped to requirements | `POC_FINAL_FEATURE_MATRIX.md` | `02`, `09`, `23`, `19` |
| 5. Potential benefits | Qualitative, per problem | Section 7 | — |
| 6. KPI framework | Measures, owners, baselines to be measured | `BUSINESS_VALUE_SOURCE.md` | — |
| 7. Evidence from the POC | Scenarios demonstrated; quality checks (section 4) | `PHASE_05_REPORT.md` | `13_projects_board.png`, `20_gate_history.png` |
| 8. Assumptions | | `CLIENT_ASSUMPTIONS.md` | — |
| 9. Production scope and limitations | | `PRODUCTION_SCOPE.md` | — |
| 10. Next steps | Confirm open items; agree production scope | — | — |

## 12. Do not claim

- That the POC is production-ready, secure, multi-user or deployed at Amber.
- Any measured saving, time reduction, percentage improvement, ROI or payback. None has been measured. Benefits are potential and qualitative.
- That Microsoft Teams, Outlook, meeting transcripts, AQMS, Teamcenter or lab systems are integrated. They are simulated or named only.
- That minutes are drafted by AI. They are drafted by simple rules from a fixed sample transcript.
- That evidence files are uploaded, stored or verified. Evidence is a reference only.
- That lab availability reflects Amber's labs. It is demonstration availability.
- That demonstration schedules, the DV dependency graph or demonstration records are Amber's real plans.
- That open questionnaire items (section 6, "Left blank") are decided.
- That POC assumptions (section 9) are confirmed Amber policy.
- That the KPI counts on screen are performance results.
- That test counts are business outcomes.

Also: do not show developer file paths or route names, the Debug or Styleguide pages, or presenter tooling as product features. Seed email addresses are fake (`*.demo@example.com`); do not replace them with real addresses.

## 13. Source documents

| Document | Use |
|---|---|
| `docs/PHASE_05_REPORT.md` | Phase 05 results: fixes, demonstration data, presenter tooling, test results |
| `docs/POC_FINAL_FEATURE_MATRIX.md` | Verified feature list (authoritative for claims) |
| `docs/CLIENT_ASSUMPTIONS.md` | POC assumptions and open client decisions |
| `docs/ROLE_EXPERIENCES.md` | Per-persona screens and actions |
| `docs/PROJECT_LIFECYCLE.md` | Templates, stages, baselines, rebaseline |
| `docs/SCHEDULING_MODEL.md` | Baseline, commitment, forecast; dependencies; delay attribution |
| `docs/STAGE_GATE_WORKFLOW.md` | Gate readiness, deliverables, approvals, decisions |
| `docs/WORKFLOW_ARCHITECTURE.md` | Work items, permissions, requests, date rules |
| `docs/DESIGN_SYSTEM.md` | Visual language; use for colour and type consistency in collateral if wanted |
| `docs/collateral/CLIENT_DEMO_SCRIPT.md` | Demonstration script (15 min, 30 min, per persona) |
| `docs/collateral/BUSINESS_VALUE_SOURCE.md` | Problem statements, confirmed requirements, KPI framework |
| `docs/collateral/PRODUCTION_SCOPE.md` | Production limitations and scope |
| `docs/collateral/PRODUCT_FACT_SHEET.md` | Short product facts for the overview and slide text |
| `docs/collateral/PHASE_06_HANDOVER.md` | This file |
| `docs/collateral/screenshots/*.png` | 36 screenshots |

Underlying client sources (not in the package; referenced by the documents above): the R&D AC review deck of 13 Oct 2026 and Amber's design questionnaire answers of 26 Nov 2026.

## 14. Package contents: `RND_CONTROL_TOWER_PHASE_06_HANDOVER.zip`

```
docs/PHASE_05_REPORT.md
docs/POC_FINAL_FEATURE_MATRIX.md
docs/CLIENT_ASSUMPTIONS.md
docs/ROLE_EXPERIENCES.md
docs/PROJECT_LIFECYCLE.md
docs/SCHEDULING_MODEL.md
docs/STAGE_GATE_WORKFLOW.md
docs/WORKFLOW_ARCHITECTURE.md
docs/DESIGN_SYSTEM.md
docs/collateral/*.md
docs/collateral/screenshots/*.png   (01_head_control_tower.png … 36_mobile_navigation.png)
```

Paths inside the ZIP match the paths quoted in every document, so cross-references resolve after unzipping.
