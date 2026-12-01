# Dashboard analytics (Phase 05.1)

**Route:** `#/dashboard` (lazy loaded).

**Code:**
- `src/features/dashboard/DashboardPage.tsx` (UI)
- `src/features/dashboard/model.ts` (pure selectors)
- `src/features/dashboard/analytics.tsx` (sections moved from the Control Tower)

**Tests:** `tests/phase051.test.ts`, `tests/e2e/phase051.spec.ts`.

## Purpose

How is the organisation, a team or a customer's portfolio performing?

The Dashboard is analytics only:
- decisions stay on the Control Tower;
- work stays on Team workspace, My Day, Approvals, Requests and the project workspace;
- there is no decision inbox and no approval action on the Dashboard.

## Access

Enforced by `canAccessRoute` in `src/domain/access.ts`.

| Persona | Access | Default scope |
|---|---|---|
| R&D head | Yes | All teams |
| Management | Yes, read-only (its home) | All teams |
| Team lead (RAC, CAC, …) | Yes | Own team (`?team=` set on first open). "All teams" is allowed because cross-team view is read-only (POC assumption) |
| Supporting R&D lead (Electronics, Structure, Lab) | Yes | Own team |
| Engineer, DQA | No: redirected to their home | — |

**Projects in scope:** the projects come from `useProjectRows()`, which applies `canSeeProject`, so a chart can never reveal a project the persona cannot open. Drill-downs go to `/projects`, which applies the same rule.

## Filters

The Dashboard uses the same URL filters as Projects (`useProjectFilter`):
- search, team, stage (board group), customer, health.

Every number is computed from `filterRows(rows, filter)`, so a drill-down to `/projects?…` shows the same rows.

**Reporting period:** none. Only the current state as of the demo date (`demoToday`) is available; the tool holds no history from before 13 Oct 2026, so no time-period filter is offered.

**Export:** remains on the Control Tower and Portfolio (weekly review CSV / PPTX, viewer-scoped).

## Health classification (`healthBucket`, `src/features/project/views/rows.ts`)

Each project is in exactly one bucket, by precedence:

1. **Stopped**
2. **On hold:** flag or the seed's ON_HOLD stage.
3. **Unknown:** no live basis; the shown status is the 13 Oct deck RAG. Never counted as On track.
4. **On track / At risk / Delayed:** the live effective health from `projectHealth()` (calculated, or an approved override).

The Projects health filter uses the same function, so "On track 4" opens exactly 4 projects.

This changed in Phase 05.1. The old Portfolio counted deck-only greens as On track, and the old filter included held projects.

## Overview

| Element | Definition | Drill-down |
|---|---|---|
| Total projects | Rows in scope (active, held, stopped; drafts never) | `/projects?…` |
| On track / At risk / Delayed | Buckets green / amber / red (live health) | `/projects?health=green\|amber\|red` |
| On hold | Bucket hold | `/projects?stage=ON_HOLD` |
| Unknown | Bucket unknown (deck status only) | `/projects?health=unknown` |
| Stopped | Shown only when > 0 | `/projects?stage=STOPPED` |
| Project health ring | Same buckets; the legend carries the counts | Legend rows link as above |
| Projects by stage | Board groups (`boardGroup`, the Kanban rule); neutral bars | `/projects?stage=…` |
| Health by team | Buckets per owning team, stacked | Each segment → `/projects?team=…&health=…` |

## Delivery

**Project scope:** `projectScope` gives plan activities where a project has a plan, otherwise its tasks. Execution child tasks are never counted with their parent.

| Element | Definition |
|---|---|
| Open, Completed, Overdue, Due this week, Blocked | Project-scope items in the filtered projects (`isItemOpen` / `isItemOverdue` / `isItemDueThisWeek` / `isItemBlocked`) |
| Milestones forecast late | Active projects whose next committed milestone has a forecast after it (`milestoneImpact`) |
| Milestones table | Project, team, milestone, baseline (stage plan), committed → forecast, variance, health. Sorted by largest slip, then nearest date. Rows without a schedule show "no schedule" and no variance |
| On-time stage closure | Gates closed by Go / Conditional go **in the tool**: Go date vs the stage's committed end. At reset there are none, so a no-data state is shown. Synthetic pre-13-Oct stage dates on demo schedules are not counted |
| Task counts vs 13 Oct deck | Moved from the Tower: task-based counts with the deck values and per-team breakdown (`HeadlineNumbers`) |

## Dependencies

**Requests in scope:**
- requests on the shown projects;
- with only a team filter, also that team's requests without a project;
- with no filter, every request.

| Element | Definition |
|---|---|
| Open requests | `isRequestOpen` (accepted and awaiting-receipt included) |
| Awaiting acknowledgement | `requestPhase = AWAITING_ACK` |
| Accepted commitments | `requestPhase = ACCEPTED` |
| Overdue commitments | `isRequestOverdue`: blocking and committed date before the demo date |
| Awaiting receipt | `requestPhase = AWAITING_RECEIPT` |
| Average blocker age | Mean calendar days since raised, over blocking requests (`isRequestBlocking`) |
| Blocker ageing | Blocking requests in 0–2 / 3–7 / 8–14 / 15+ calendar days since raised, as of the demo date. The five oldest are listed and link to the request |
| Delay by responsible department | See below |
| Commitment reliability | See below |

### Delay by responsible department (`delayByDepartment`, using `isRootCause` from the ledger)

- **Root-cause days:** only changes without a knock-on origin, so propagated successor delays are not counted as independent failures. The total equals the ledger's root-cause days (tested).
- **Gross activity-days:** every later forecast move on activities and tasks.
- **Knock-on moves:** counted once at their origin.
- **Net milestone variance:** shown in the ledger and in the Delivery milestone table.
- Each department links to `/ledger?dept=…`.

### Commitment reliability

Measured over delivered requests that had an accepted commitment. Two comparisons are reported side by side, so revisions are not hidden:
- delivered by the **first** accepted date;
- delivered by the **latest** accepted date.

The panel also reports how many had the accepted date revised. With no qualifying record, it shows "Not enough data".

## Resources

**Points model:** S = 1, M = 2, L = 4; activities count 1. Weekly capacity is 10 (`settings.r5WeeklyCapacity`). The R5 threshold is `settings.r5LoadPct` (120%).

| Element | Definition |
|---|---|
| Within capacity (green) | ≤ capacity |
| Above capacity (amber) | Above capacity and ≤ R5. Uses existing values only; no new threshold |
| Overloaded (red) | Above R5 |
| No work recorded | Members with no open work and no points. Explicitly **not** idle time |
| Unassigned activities | Project-scope items with no owner (not clickable: the team page's list has a different scope) |
| Weekly load by team | Team points vs members × capacity → team Workload view |
| Most loaded this week | People by points → their workload |
| Laboratories | Booking counts by state and requested-slot conflicts (demo availability, so no utilisation claimed); September booked %, loss hours and October tests from the 13 Oct deck (historical) |

## Governance

| Element | Definition |
|---|---|
| Gate reviews pending | Pending GATE decisions on shown projects (with co-approver count) → Approvals |
| Gates approved | Gate decisions with outcome Go / Conditional go |
| Deliverables returned | Current-stage mandatory deliverables in RETURNED |
| Deliverable status | Current-stage mandatory deliverables by status (projects with a plan) |
| Date revisions | `ledgerSummary` over in-scope DateChanges (with root-cause days) |
| Open recovery plans | Open tasks titled "Recovery plan…" on shown projects |
| Decision turnaround | Mean days from an ask being raised to the head's recorded decision; "–" until one exists |
| Meeting actions | Closed / total tasks from published minutes; a no-data state until minutes are published |
| Committed milestones in the next 30 days | Active projects, nearest first |

## Data honesty

| Kind of data | How it is labelled |
|---|---|
| Imported (13 Oct deck) | Health of projects without a live basis is **Unknown**. Lab September figures are labelled as deck history. Deck task counts are compared openly |
| Deterministic demo records (Phase 05) | Counted like any other record (they are the demo data). Their schedules carry the "Demo schedule" note in the project workspace |
| Calculated | Everything else, as of `demoToday` |
| Not calculable | Historical trends, pre-13-Oct on-time delivery, lab utilisation, decision turnaround before any head decision. Each shows a no-data state; nothing is fabricated |
