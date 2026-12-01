# Project lifecycle (Phase 04)

Frontend-only POC. Everything lives in the shared Zustand store. Domain code: `src/domain/templates.ts`, `milestones.ts`, `gate.ts`, `types.ts`.

## 1. Project and model hierarchy

| Level | Representation |
|---|---|
| Product family | `Project.productFamily` / `Programme.productFamily` (text) |
| Mother project / programme | `Programme { id, name, productFamily, customer?, teamId, ownerId }`, held in the store's `programmes` slice |
| Model / development project | `Project` with `programmeId`, `modelName`, `capacity?`; or `variantOfProjectId` for a variant of an existing project |
| Stage | `Project.stage` plus `Project.stagePlan[]` |
| Activity group / activity | `PlanActivity.subStage` / `PlanActivity` (template activities) |
| Execution task | `Task` (`activityId` links a child task to its activity) |
| Support request | `Request` (`affects[]`: one request can serve several projects or activities) |

- **Standalone projects stay valid.** No seeded project was moved into an invented hierarchy.
- **Demo programme:** "Top Discharge ODU" (`prg-tdodu`) with models `prj-tdodu-30` (3.0 TR Cool Only) and `prj-tdodu-50` (5.0 TR Cool Only). It is derived from the client's reference NPD dashboard (which shows 14 models, with 3.0 and 5.0 TR as focus models) and marked `source: 'demo'`. The customer is left blank.
- **Shared support:** `req-tdodu-sw` "Common inverter controller drive software" (Electronics) affects activity `A2_3_8` on both models. It is tracked once and linked to both consumers.
- **Roll-up** (`programmeRollup`): the overall status is the worst model health plus the earliest slipping committed milestone. It is deliberately **not** an average of model completion, which would misstate a programme whose lead model is late.

## 2. Templates (`src/domain/templates.ts`)

| Template | Basis | Notes |
|---|---|---|
| FULL_NPD | RD-CYCLE-AC-v1 (seed), unchanged | CE, Proto, DV, PP, MP; 137 activities |
| VARIANT | FULL_NPD activities | Proto is skippable and its default is "skip proposed", which needs R&D head approval (client: variants may skip Proto; skipping needs the head) |
| TOOLING | Tooling track steps (Design, Trial, Approval) | Generic placeholder activities, two per step, **POC, not client data** |
| INFRA | Infra track steps (Plan, Execute, Commission) | Same: POC placeholders |

- Each stage spec carries: order, planned days, `skippable`, default applicability, co-approver role, mandatory deliverables, gate conditions and activity groups.
- **Mandatory deliverables** are a POC assumption: the approval and documentation activities of each stage. The client confirmed that deliverables differ by stage but has not supplied final checklists.
- **Activity count discrepancy (unresolved):** the client workbook has 104 three-level activities; RD-CYCLE-AC-v1 has 137. It is recorded as `TEMPLATE_ACTIVITY_DISCREPANCY`, and no activities were invented.
- **Versioning:** a published project stores `templateId` and `templateVersion` plus its own plan, stage plan and baseline. Template changes never alter published baselines.

## 3. Guided project creation (`src/features/project/create/`)

Six steps:
1. **Details:** name, customer, product family, team, type, owner, programme.
2. **Models:** standalone, mother project with models, or variant of an existing project.
3. **Workflow:** template preview, per-stage plan (included, proposed skip, proposed merge) with "Needs R&D head approval".
4. **Milestones:** start, target production release, stage working days, and a `proposeSchedule` preview.
5. **Team:** owner, engineers with their current load, supporting teams, DQA approver, suggested owners from template responsibilities. Activities can be left unassigned.
6. **Review:** Back / Save draft / Publish project.

Rules:
- **Drafts** (`status: 'DRAFT'`) have no plan and are excluded from work items, rules, health counts and project views. They appear only in the Drafts panel.
- **Publishing** builds the plan, stage plan and **baseline v1**, records the template version, notifies assigned engineers (their activities appear in My Day through work items), and raises `STAGE_CONFIG` asks for proposed skips and merges.
- **Infeasible targets** (target earlier than the template schedule allows) are refused with the gap in working days. The schedule is never compressed silently.
- **Ownership:** unassigned activities stay unassigned; no owner is invented.

## 4. Stage applicability

`StagePlan.applicability` is one of INCLUDED, SKIP_PROPOSED, SKIPPED, MERGE_PROPOSED, MERGED (`mergedInto`).

- Proposals are R&D head asks (`STAGE_CONFIG`). DECIDE applies them; push back or reject restores INCLUDED.
- A skipped stage is **never** shown or counted as completed.
- Gate advance skips SKIPPED stages. A MERGED stage is reviewed together with the stage it merges into.
- An approved skip does not pull later stages forward; that needs a rebaseline.
- Merging is a lightweight POC configuration (adjacent stages only, head-approved). The client has not supplied merge rules.

## 5. Milestones and baselines

- **Stage plan** (`stagePlan[]`): baseline start and end, committed end, forecast end, actual end, gate status. It is authoritative for stage milestones.
- **Next milestone:** `nextMilestone` / `nextMilestoneDate` are kept in step with it by the store (`syncStagePlan` runs after every action; tested).
- **Committed** stage dates change only at publish, on an approved rebaseline, or when a stage is merged into another.
- **Forecast** follows the scheduler.
- **Actual** is the gate Go date.
- **Baselines:**
  - v1 is created at publish (or backfilled for seed projects that already had a plan, with dates unchanged).
  - `requestRebaseline(projectId, reason)` is an R&D head ask. Approval appends a new version and keeps v1.
  - Routine operations never change baselines (tested).
- **Health:** `projectHealth` and `milestoneImpact` use the stage plan and the dependency schedule where one exists. A project with no schedule is "unknown" (it shows the deck value with its source) and never green. The amber threshold (5 working days) remains a POC assumption.

## 6. Stage transitions

Only the gate engine moves a project between stages (see `docs/STAGE_GATE_WORKFLOW.md`):
- Board and Timeline reflect `project.stage`.
- There is no drag-and-drop.
- Selecting a stage in the workspace only inspects it.

## 7. Open client assumptions

- Final mandatory deliverables per stage.
- Stage-merging rules.
- Tooling and infra activity lists.
- The template activity count (104 vs 137).
- Product family taxonomy.
- Programme customers.
- Whether a variant needs its own baseline or inherits its base project's schedule.
