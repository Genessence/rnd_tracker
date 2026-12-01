# KPI inventory (Phase 05.1)

This is an audit of every KPI, chart and analytical section before the Dashboard was built, and where each now lives.

- **A (analytical):** how the organisation is performing. These now live on the Dashboard (`#/dashboard`).
- **O (operational):** a count needed to act. These stay on the working page.

All figures derive from the shared store through the named selector; none is stored.

## Control Tower (`src/features/tower/TowerPage.tsx`)

| Metric / section | Component · selector | Definition / source | Persona | Class | Destination | Kept on page | Drill-down |
|---|---|---|---|---|---|---|---|
| Needs action | KpiTile · `groupInbox(useInbox().open)` | Head-routed open exceptions, grouped (one per issue) | Head, Management (read-only) | O | Tower (first KPI, emphasised) + ActionBanner | Yes | Needs action tab |
| Following up | KpiTile · `useInbox().following` | Decisions recorded in monitor mode whose rule still fires | Head | O | Tower | Yes | Following up tab |
| Resolved | KpiTile · `useResolvedRows` (new count) | Head decisions that are history | Head | O | Tower | Yes (new tile) | Resolved tab |
| Red projects (tile + tab) | `useRedProjects` · `projectHealth` | Projects with live effective red | Head | A | Dashboard › Delivery › Milestones (sorted by slip) and Overview › Delayed | No | `/projects?health=red` |
| Gate reviews (tile) | groups in category GATES | Gate asks waiting for the head | Head | O | Tower filter "Gate reviews" (count in the filter) | Filter only | Filter |
| Headline numbers (open / overdue / due this week / waiting tasks, needs head, projects at red) vs 13 Oct deck, per-team hover | `HeadlineNumbers` · `useKpis`, `countTasks`, `needsHead`, `projectsRedNow` | Task-based, compared with the deck | Head | A | Dashboard › Delivery ("Task counts vs deck") | No | Hover per team |
| Reviews in 15–30 days | `ReviewWatch` · `reviewsDue` | Next milestone 15–30 days out | Head | A | Dashboard › Governance ("Committed milestones in the next 30 days") | No | Project |
| MOM actions | `ReviewWatch` · `momActions` | Tasks from published MOMs, open / overdue | Head | A | Dashboard › Governance (Meeting actions closure) | No | — |
| Date changes by project | `ReviewWatch` · `dateChangesByProject` | Count of DateChanges per project | Head | A | Dashboard › Governance (Date revisions) and the Delay ledger | No | Ledger |
| Top blockers | `ReviewWatch` · `topBlockers` | Oldest blocking requests | Head | A | Dashboard › Dependencies (oldest blockers under Blocker ageing) | No | Request |
| Who is holding work (heatmap) | `BlockerHeatmap` · `blockerHeatmap` | Blocking requests by receiver × age | Head | A | Dashboard › Dependencies (Blocker ageing) | No | Requests |
| Load top 10 | `LoadTop10` · `topLoad` | This week's points | Head | A | Dashboard › Resources (Most loaded this week) | No | Team workload |

The moved components are kept in `src/features/dashboard/analytics.tsx`. `HeadlineNumbers` is shown on Dashboard › Delivery. The rest are superseded by Dashboard panels built on `src/features/dashboard/model.ts`.

## Management Portfolio (`src/features/portfolio/PortfolioPage.tsx`)

| Metric / section | Selector | Class | Destination | Kept | Drill-down |
|---|---|---|---|---|---|
| Total / On track / At risk / Delayed / On hold / Unknown / Stopped | `portfolioKpis` (removed) → `healthCounts` | A | Dashboard › Overview (health buckets, `healthBucket`) | No | `/projects?health=…` / `stage=ON_HOLD` |
| Projects by team | `Reporting` | A | Dashboard › Overview (Health by team, stacked) | No | `/projects?team=…&health=…` |
| Projects by stage | `Reporting` · `BOARD_GROUPS` | A | Dashboard › Overview (Projects by stage) | No | `/projects?stage=…` |
| Upcoming milestones | `Reporting` | A | Dashboard › Delivery (Milestones) and Governance (next 30 days) | No | Project |
| Root-cause delays by department | `daysLostByDepartment` | A | Dashboard › Dependencies (root vs gross) | No | `/ledger?dept=…` |
| Blocker ageing | `blockerHeatmap` | A | Dashboard › Dependencies | No | Request |
| Commitment reliability | `deliveryScorecard` | A | Dashboard › Dependencies (first vs latest accepted date) | No | — |
| On-time task completion (8 weeks) | `onTimeTrend` | A | Not moved: completions recorded before 13 Oct are imported tasks, not a trend. Dashboard › Delivery shows on-time stage closure recorded in the tool, or a no-data state | No | — |
| Project list / board / timeline, filters, export | `useProjectRows`, `filterRows` | O | Portfolio (project exploration) | Yes | Project |

## Team workspace (`src/features/team/TeamPage.tsx`)

All of these are operational and stay. Phase 05.1 adds an ActionBanner from the same Needs attention queue.

| Metric | Selector | Class | Kept | Drill-down |
|---|---|---|---|---|
| Incoming requests (support teams) | `incomingRequests` · `isRequestOpen` | O | Yes | Requests tab |
| Projects | `teamLists().projects` | O | Yes | `/projects?team=…` |
| Overdue / Blocked / Pending approvals / Unassigned work | `teamLists` | O | Yes | Tasks tab with filter / Approvals tab |
| Needs attention queue | `needsAttention` | O | Yes (banner counts it) | Inline actions |
| Workload this week | `workloadRows` | O (needed for assignment) | Yes. Colours now green within capacity, amber above, red above R5 | Rebalance panel |

## Other pages

| Page | Metric | Class | Kept | Note |
|---|---|---|---|---|
| My Day | Groups Blocked / Overdue / Today / Upcoming / Completed today | O | Yes | Banner: overdue, else due today |
| Approvals | Pending / Returned / Approved / Deliverables counts | O | Yes | Banner for co-approvers (DQA, team leads) |
| Requests | Phase counts per queue | O | Yes | — |
| Project workspace | Progress, milestone variance, gate readiness, blockers | O (project-specific) | Yes | — |
| Delay ledger | Revisions, activity-days, root-cause days, net variance, by reason / department, delivery scorecard | A + O (detail) | Yes | The Dashboard shows a summary and links here with `?dept=` |
| Labs | Booking grid, bookings, September history | O | Yes | Banner for the coordinator when a request conflicts. The Dashboard shows booking counts and history (no utilisation claimed) |

## Intentional duplicates

| Metric | Operational place | Analytical place | Why both |
|---|---|---|---|
| Overdue work | Team workspace KPI (team scope, all items) | Dashboard › Delivery (project scope) | Different scopes, both labelled. The team KPI drives action; the Dashboard compares |
| Pending gate reviews | Tower filter / Approvals queue | Dashboard › Governance | Count for navigation vs governance overview |
| Root-cause days by department | Delay ledger (detail) | Dashboard › Dependencies (summary) | Summary links to the filtered ledger |
| Unassigned activities | Team workspace KPI | Dashboard › Resources | The team KPI opens the list; the Dashboard tile is not clickable (scopes differ) |
