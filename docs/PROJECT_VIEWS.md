# Project views: List and Board (Phase 03)

Shared by Projects (`/projects`), Management Portfolio (`/portfolio`), the Team workspace portfolio and the Tower's stage board. Code: `src/features/project/views/`.

## Data: one collection

- `useProjectRows()` returns the persona's visible projects (`canSeeProject`) as `ProjectRow`: `{ p, group, teamName, ownerName, health, impact, progress, open, overdue, blocked, blocking, skipped }`.
- It is built from the shared selectors:
  - `projectHealth` (effective health plus its source: calculated, override, deck, hold or stopped)
  - `milestoneImpact` (committed vs forecast milestone; a simplified sequential model)
  - `projectProgress` and `projectScope` (plan activities, otherwise tasks; "No schedule" when neither exists)
  - `isRequestBlocking`
- List and Board render the **same filtered rows**, so if the list shows 24 projects the board shows the same 24.

## Filters and preferences

- `ProjectFilters` covers search (name, id, customer, team, owner), Team, Stage (including Stopped), Customer, Health (red / amber / green / unknown = deck status) and, on Portfolio, Upcoming milestones.
- Filters live in the URL (`?q=&team=&stage=&customer=&health=&upcoming=`). Switching view, opening a drawer or reloading keeps them.
- `ProjectViewSwitcher` is a Segmented List / Board control (lucide `List` / `Columns3`) beside New project. Read-only personas see the switcher without New project.
- The chosen view is a per-viewer UI preference in `localStorage` (`ct.projects.view`, `ct.portfolio.view`, read and written with try/catch). It is never stored in business data.

## List view (`ProjectList`)

- **Columns:** Project (Team · Customer underneath), Stage (labelled rail), Health, Next milestone, Progress, Open, Blocking, Owner (an avatar below 1700px).
- Rows are 44px minimum with tabular numerals. The project name is a real link.
- Headers are sortable buttons with `aria-sort`. The default order is the board order.

## Board view (`ProjectBoard`, `ProjectBoardColumn`, `ProjectBoardCard`)

- **Columns:** CE, Proto, DV, PP, MP, Tooling, Infra, On hold, Stopped. All are always shown, even when empty, so the full lifecycle stays visible.
- **Grouping rule** (`boardGroup`), each project exactly once:
  1. Stopped
  2. On hold (the hold flag, or the seed's `ON_HOLD` stage)
  3. Tooling / Infra (their own workflow steps)
  4. The rail stage from `project.stage`
- A held card shows "From DV"; a stopped card shows "Stopped at …".
- Column counts sum to the filtered total (tested).
- **Order within a column** (`byBoardOrder`): red, then at risk, then committed milestone within 14 days, then the rest. Ties break on name, then id, so the order is stable and deterministic.
- **Cards:** project name, Team · Customer, next milestone and committed date, forecast variance, health (with source when not calculated), open work, blocking requests, owner avatar. The stage is not repeated, because the column already shows it.
- **Interaction:** a card is a link to `/projects/:id`, the same detail route as List. There are no fake menus.
- **No drag and drop.** Stage moves only through the gate engine (request, co-approval, head Go). The column is derived from `project.stage`, so after Go the card appears in the next column by itself (tested end to end).
- **Layout:** columns 260–300px. The board scrolls horizontally inside its own container, with no page-level overflow; it works at 1280px with the sidebar expanded and scrolls on tablet and phone.

## StageRail variants (`src/design/domain.tsx`)

- `size="sm"`: the stage name above a thin 5-segment rail ("DV", "DV · On hold", "Tooling · Trial").
- `size="md"`: named segments, plus an On hold or Stopped badge.
- `showLabel={false}`: rail only. The accessible label is kept.
- **Segment states:** completed, current, upcoming, skipped (from gate skip decisions), held, stopped. Each segment's tooltip reads like "Proto: Completed". The accessible label reads like "Stage: DV. CE completed, Proto completed, DV current, …".
- Tooling and Infra show their own `TRACK_STEPS`, never the NPD rail.
- Stage names come only from `STAGE_LABEL`.
- `ProjectStageRail({ project })` fills in hold, stop and skipped stages from the store.

## Future Timeline (Phase 04)

`ProjectViewSwitcher` takes a list of views. A Timeline / Gantt view can be added there once the scheduling model supports it. No Timeline option is shown now.

## Phase 04 additions
- Third view **Timeline** (`ProjectTimeline`): same filtered rows as List/Board (counts match); each row a project/model with stage segments from `stagePlan` (baseline/committed/forecast) or "No schedule" + the stored milestone diamond; calendar-day scale (Week / Month / Fit), today marker = demo date.
- Board: scroll cue (edge fade, "Scroll board left/right", "n more columns").
- Drafts are excluded from all views and listed in the Drafts panel. StageRail renders skipped and merged stages from the stage plan.
- Project Gantt (project Timeline tab) shares `src/features/timeline`: baseline ghost bars, forecast bars, committed ticks, actual markers, stage milestones, real dependency links only, driving path only for complete stages; click bar → work-item drawer; no drag-to-reschedule.
