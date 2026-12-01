# Phase 05.1 report: dark mode, semantic colours, visual hierarchy and the central Dashboard

Date: 1 Dec 2026 · Branch `poc-build`. Uncommitted, and not deployed or pushed.

## 1. Executive summary

The POC now has:
- **One design system with Light, Dark and System appearance.**
- **Semantic colour:** a consistent, contrast-checked system with clearly green on-track, completed and approved states.
- **Visible KPI borders.**
- **A central analytics Dashboard** (`#/dashboard`).
- **A decision-first Control Tower** with a Needs action banner.
- **Contextual action banners** on each operational home.

General analytics moved off the Control Tower and the Portfolio into the Dashboard. Operational pages keep only the counts needed to act.

| Check | Result |
|---|---|
| `npx tsc -p tsconfig.app.json --noEmit` | Clean |
| `npm run build` | Passes (main chunk 720 kB, chunk-size warning remains; Dashboard 39 kB lazy chunk) |
| `npm test` | 31 files, **280 / 280** (Phase 05: 263) |
| `npm run e2e` | **33 / 33** (Phase 05: 29) |
| Sweep (18 routes × 1920 / 1440 / 1280 / 1024 / 768 / 390, Light and Dark) | No page overflow, no console errors |

## 2. Dark mode implementation

- **Appearance control:** at the bottom of the sidebar (expanded label plus value, icon in the collapsed rail, also in the mobile drawer). Options are Light (Sun), Dark (Moon) and System (Monitor), using a Radix radio menu.
- **Default:** Light. An invalid saved value recovers to Light.
- **Persistence:** localStorage key `rd-appearance`, separate from demo data. It survives refresh, persona switches, Reset demo, scenario loading and navigation (tested).
- **System:** follows `prefers-color-scheme` live.
- **No flash:** `index.html` sets `data-theme` before first paint.
- **Native controls:** `color-scheme` is set per theme, so date inputs, selects and scrollbars render natively in dark.
- **Logo:** sits on a neutral light plate (`--logo-plate`) in dark mode and is never inverted.
- **Exports:** CSV and PPTX keep their own document styling.
- **Classic / Calm:** not restored.

## 3. Theme architecture

- `src/design/tokens.css`: the same semantic variable names under `:root` (Light) and `:root[data-theme='dark']`.
- `src/app/theme.ts`: `readAppearance`, `resolveTheme`, `applyTheme`, `setAppearance`, `initTheme`, `useAppearance`.
- Features use only token classes. The audit found no hard-coded colours in components. Charts and SVGs use `var(--…)`, so they follow the theme.

## 4. Semantic colour improvements

- **New tokens:** `-indicator` per family (dots, bars, stage fills, chart fills) and `--border-kpi`. Light success is now #15803d (text) / #15803d (indicator); dark success is #4ade80 / #22c55e.
- **Applied to:**
  - health labels (red now reads "Delayed");
  - stage rails;
  - portfolio Timeline stage fills;
  - Gantt bars;
  - history dots;
  - request stepper;
  - team workload and load bars;
  - KPI values;
  - Dashboard charts.
- **Stage rail:** green only where completion is backed by the stage plan. Stages inferred as passed from the imported deck stage stay neutral, and the tooltip says "Passed (from the project stage; no plan record)".
- **Health classification (`healthBucket`):** stopped > on hold > unknown (deck-only, never green) > live health. The Projects health filter now uses the same buckets, so the counts and the lists agree.

## 5. KPI border improvements

- `KpiStrip`: 1px `border-kpi` outer border and dividers (light #d4d4d4, dark #404040).
- `KpiTile` additions: `tone="ok"`, `href` (link drill-down), `selected` (aria-current and surface-active) and `emphasis` (a 3px semantic top bar).
- One component serves both the compact operational strip and the analytical tiles.

## 6. KPI inventory

`docs/KPI_INVENTORY.md`: every metric, chart and section with its page, component, selector, definition, persona, classification, destination, and whether it is retained and where it drills down to. Intentional duplicates are listed with the reason for each.

## 7. Relocated analytical sections

- **Control Tower to the Dashboard:**
  - "Portfolio metrics": the headline deck numbers, review watch, heatmap and load top 10;
  - the "Red projects" tile and tab.
- **Portfolio to the Dashboard:** the health KPI strip and "Reporting" (by team, by stage, upcoming milestones, root-cause delays, blocker ageing, commitment reliability).
- **Not moved:** the 8-week on-time trend. It is not a valid trend on imported data; a no-data state is shown instead.
- **Team workspace, My Day, Approvals, Requests, Ledger, Labs:** unchanged apart from banners and colour. Their counts are operational.

## 8. Dashboard implementation

- **Files:**
  - `src/features/dashboard/DashboardPage.tsx`;
  - `model.ts` (pure selectors);
  - `analytics.tsx` (moved Tower sections).
- **Structure:** route-level lazy loading; tabs Overview / Delivery / Dependencies / Resources / Governance (`?tab=`); the shared project filters (search, team, stage, customer, health) in the URL.
- **Access:**
  - head, Management (read-only home), and team or supporting leads (own team on first open);
  - engineers and DQA are redirected;
  - rows are permission-scoped by `canSeeProject`.
- **Drill-downs:** health tiles, ring legend, stage bars and team segments go to `/projects?…` with the same filter, so the counts reconcile (unit and e2e tests). Departments go to `/ledger?dept=`, people and teams to their workload view, and blockers and milestones to their records.
- **Visuals:** compact SVG ring and CSS bars (no new chart dependency, theme-aware, counts always shown as text).

## 9. Dashboard metric definitions

See `docs/DASHBOARD_ANALYTICS.md`. In summary:
- health buckets;
- project-scope delivery counts, with no double counting of child tasks;
- milestone table, with no variance shown without a schedule;
- on-time stage closure recorded in the tool (no-data at reset);
- request phases, overdue commitments and blocker ageing (calendar days since raised, as of the demo date);
- root-cause vs gross delay by department (root totals equal the ledger's);
- commitment reliability against the first and the latest accepted date;
- workload within capacity, above capacity, or over R5 (existing settings only), and "no work recorded" (not idle time);
- lab booking counts plus deck history (no utilisation claimed);
- governance: gates, deliverables, revisions, recovery plans, decision turnaround, meeting-action closure, milestones in the next 30 days.

## 10. Control Tower improvements

- **Order:** title, then the banner, then the KPI strip (Needs action emphasised and selected by default, Following up, Resolved in green), then the decision inbox, then the drawer.
- **Banner:** counted from the same grouped, head-routed queue as the list, one per issue (tested). Danger when a milestone is at risk; warning otherwise; hidden when the queue is empty ("No pending decisions" remains in the list).
- **Review decisions:** selects Needs action, clears the filter, and scrolls to and focuses the inbox (e2e).
- **Unchanged:** decision grouping, priority, permissions, actions, follow-up and resolved history. The Gate reviews filter remains inside the inbox.

## 11. ActionBanner implementation

`ActionBanner` in `src/design/primitives.tsx` supports tones neutral, info, success, warning and danger, with title, detail, icon, a primary action and an optional secondary action. The wording rules live in `src/features/banners.ts` and are pure and tested:

| Persona | Page | Banner | Action |
|---|---|---|---|
| Team lead | Team workspace | "n items require your intervention", with a breakdown by kind | Review items (scrolls to Needs attention) |
| Supporting lead | Team workspace | "n requests awaiting your response" | Review incoming requests (Requests tab) |
| Engineer | My Day | Overdue first, else due today | Show the group |
| DQA and co-approvers | Approvals | "n approvals pending", with deliverable reviews and gate approvals | Review approvals |
| Lab lead | Labs | Booking conflicts | Review bookings |
| Management | — | None | — |

## 12. Sidebar changes

The sidebar keeps its 240 px width, 64 px rail and mobile drawer. Changes:
- **Dashboard added:**
  - **Head:** Control Tower, Dashboard, Projects, Approvals, Requests, Teams, Delay ledger, Meetings, Labs.
  - **Team lead:** Team workspace, Dashboard, My Day, Projects, Team tasks, Requests, Workload, Delay ledger, Meetings, Labs.
  - **Supporting lead:** Team workspace, Dashboard, Incoming requests, …
  - **Management:** Dashboard (home), Portfolio, Delay ledger. The duplicate Projects item was removed.
- **Unchanged menus:** Engineer, DQA and Lab lead.
- **Appearance control** added above the persona menu.
- **Command palette:** gains Dashboard automatically, because it reads `navFor`.

## 13. Existing page cleanup

- **Control Tower:** analytics removed.
- **Portfolio:** now project exploration only (list, board and timeline, filters, export).
- **Projects, My Day, Approvals, Ledger, Labs:** unchanged apart from banners and semantic colour.
- **Team workspace:** keeps the workload table (needed for assignment), now coloured green / amber / red against capacity and R5.
- **Error page:** shows the error message in development builds only.
- **Shared date formatters** (`fmtShort` / `fmtDay` / `fmtLong` / `toISO`): render "–" for a missing or malformed date instead of throwing "Invalid time value". A saved state with an empty date had blanked the Electronics workspace in a user session.

## 14. Accessibility verification

WCAG contrast was computed, not assumed:

| Item | Light | Dark |
|---|---|---|
| Success / warning / danger / info / neutral text on surface | 5.0 / 5.0 / 6.5 / 6.7 / 5.7 | 10.8 / 11.3 / 6.8 / 7.4 / 7.5 |
| Text on own soft tint | ≥ 4.8 (neutral 5.3) | ≥ 6.4 |
| Indicators on surface | ≥ 3.2 | ≥ 4.0 |
| Labels on indicators | White on light indicators ≥ 5.0 | Dark text on dark indicators ≥ 4.8 |
| Form-control edges | 3.2 | 4.0 |
| Primary button | 17.9 | 17.2 |

Two light-theme values failed on first measurement (neutral on its tint 4.35; neutral indicator 2.5) and were corrected.

Other checks:
- **KPI borders** (1.5 light / 1.8 dark) are decorative boundaries. Tiles remain identifiable by their labels and values.
- **Banners:** a labelled region ("Attention").
- **KPI tiles:** expose `aria-current` when selected.
- **Charts:** carry text counts and an `aria-label`.
- **Appearance:** a labelled radio menu.
- **Focus:** the focus ring follows the theme.
- **Colour:** never the only signal.

## 15. Performance implications

- The Dashboard is its own 39 kB lazy chunk and uses no chart library. Recharts stays in the Ledger chunk only.
- The Control Tower chunk shrank from 52 kB to 38 kB.
- Derived data is memoised on narrow store subscriptions.
- The main bundle is 720 kB (Phase 05: 713 kB). The Vite size warning remains, as before.

## 16. Files created and modified

| Type | Files |
|---|---|
| Created | `src/app/theme.ts`, `src/features/dashboard/{DashboardPage.tsx, model.ts, analytics.tsx}`, `src/features/banners.ts`, `tests/phase051.test.ts`, `tests/e2e/phase051.spec.ts`, `tests/collateral/capture051.spec.ts`, `docs/KPI_INVENTORY.md`, `docs/DASHBOARD_ANALYTICS.md`, this report, `docs/collateral/phase05_1/*` |
| Modified (code) | `index.html`, `src/main.tsx`, `src/index.css`, `tailwind.config.ts`, `src/design/{tokens.css, primitives.tsx, domain.tsx}`, `src/app/{Shell.tsx, App.tsx, nav.ts, personas.ts, ErrorBoundary.tsx}`, `src/domain/access.ts`, `src/lib/dates.ts`, `src/features/tower/TowerPage.tsx`, `src/features/portfolio/PortfolioPage.tsx`, `src/features/project/views/{rows.ts, ProjectTimeline.tsx}`, `src/features/project/workspace/{Timeline.tsx, History.tsx}`, `src/features/gate/GateWorkspace.tsx`, `src/features/team/TeamPage.tsx`, `src/features/myday/MyDayPage.tsx`, `src/features/approvals/ApprovalsPage.tsx`, `src/features/labs/LabsPage.tsx`, `src/features/requests/RequestsPage.tsx`, `src/features/styleguide/StyleguidePage.tsx` |
| Modified (tests) | `tests/nav-p3.test.ts`, `tests/project-views.test.ts`, `tests/e2e/navigation.spec.ts`, `tests/e2e/phase02.spec.ts`, `tests/collateral/sweep.spec.ts` |
| Modified (docs) | `CLAUDE.md`, `docs/DESIGN_SYSTEM.md`, `docs/ROLE_EXPERIENCES.md`, `src/CONTRACTS.md`, `docs/POC_FINAL_FEATURE_MATRIX.md`, `docs/collateral/PRODUCT_FACT_SHEET.md`, `docs/collateral/SCREENSHOT_INDEX.md` |

Test changes, each with its reason in the test:
- the menus now include Dashboard;
- Management's home is `/dashboard`;
- the Portfolio render test now asserts that the KPIs and reporting are gone;
- the Portfolio KPI test moved to `healthCounts`, with the stricter unknown-is-never-green rule.

## 17. Unit test results

`npm test`: 31 files, **280 / 280**. New file `tests/phase051.test.ts` (17 tests) covers:
- **Appearance:** default, invalid value, Light / Dark / System, persistence across persona, reset and scenario.
- **Semantic mapping:** health; completed and approved success; unknown never green; held is neutral; stage-rail inference.
- **Dashboard reconciliation:** health, stage and team totals; drill-down counts; team scoping; no child-task double count; no variance without a schedule; root-cause total equals the ledger; ageing equals blocking; reliability bounds; no-data gate history.
- **Access and read-only:** route access; Management reads change nothing.
- **Banners:** the Tower banner count equals the grouped queue, with the correct severity and empty state; persona banners.
- **Robust dates.**

During the final runs the cross-role scenario test failed once under parallel load and passed on every re-run; the final full run was green.

## 18. Playwright results

`npm run e2e`: **33 / 33**. New file `tests/e2e/phase051.spec.ts` (4 tests):
- **Appearance:** survives reload, persona switch and Reset; System follows the OS; works in the collapsed rail.
- **Control Tower:** Needs action is the default, the banner count equals the tab count, Review decisions opens and focuses the queue, and Portfolio metrics are gone.
- **Dashboard drill-downs:** the On track / At risk / Delayed / Unknown tiles open project lists with the same row count, and every tab renders.
- **Dashboard access:** a team lead's Dashboard opens on their team; Management has no mutation controls; an engineer is redirected.

All Phase 02–05 journeys and the five demo scenarios pass unchanged.

## 19. Build results

`npm run build` passes. Chunks: main 720 kB (advisory warning), Ledger 401 kB, PPTX 372 kB, Dashboard 39 kB, Tower 38 kB.

## 20. Light-mode screenshots

`docs/collateral/phase05_1/*_light.png` (21 screens, 1600×900):
- Control Tower with the banner;
- the decision drawer;
- the five Dashboard tabs;
- Projects list, board and timeline;
- Gantt, ledger and the request drawer;
- the Appearance menu;
- team workspace, My Day, the work-item drawer, the supporting lead, DQA approvals and the lab calendar;
- the Management Dashboard.

All were inspected by eye. Capture: `npx playwright test -c playwright.collateral.config.ts tests/collateral/capture051.spec.ts`.

## 21. Dark-mode screenshots

`docs/collateral/phase05_1/*_dark.png`: the same 21 screens, inspected by eye (Gantt, ledger recharts axes, stage rails, banners, KPI borders, logo plate). The 390 px and 1024 px sweep captures were also inspected in both themes.

## 22. Remaining limitations

- **No historical trends:** none are shown (no data before 13 Oct). On-time stage closure and decision turnaround show no-data states until the demo records them.
- **Commitment reliability** rests on few delivered requests in the demo data.
- **Lab utilisation** is not calculable (demo availability). Only bookings and deck history are shown.
- **Unassigned activities** on the Dashboard is not clickable, because the team page's list has a different scope.
- **KPI border contrast** (1.5 / 1.8) is a decorative boundary, below 3:1. Increase `--border-kpi` if the client wants stronger lines.
- **Bundle-size warning** unchanged in nature.
- **Saved-state fallback:** an older saved state with malformed dates now renders "–" rather than crashing. Reset demo restores clean data.
- **Not yet done:** Phase 05 collateral documents (fact sheet, index) received an appended 05.1 section only. The Phase 06 client documents are not regenerated, as instructed.

## Addendum (same day): on-track demo data and team KPI pattern

- **Why there were few on-track projects.** The health rule (client Q11) turns a project amber when open work lands within 5 working days of the committed milestone. Every Phase 05 demo schedule finished its work exactly on the milestone, so each one was amber. The rule is unchanged.
- **On-track demo schedules.** Four imported projects with no overdue work and a milestone weeks away now have demo schedules whose work finishes 6–8 working days before the committed date (the `slack` field in `src/domain/demoData.ts`, labelled "Demo schedule"):
  - Water Dispenser Peltier evaluation (Proto)
  - Akabishi 1.5–4TR Inv Duct (PP)
  - Fire Safety Lab at new location (Infrastructure)
  - Electrical Safety external audit (Infrastructure)

  On track went from 4 to 8 and Unknown from 19 to 15, all calculated live.
- **Team KPI strip.** It follows the head's Control Tower pattern:
  - Needs attention comes first, emphasised and selected on Overview, with a red top bar when overdue work or overload is in the queue;
  - every tile has a one-line hint and a semantic colour when non-zero;
  - the tile whose list is open is shown as selected.

  Dashboard tiles gained one-line hints as well.
- **Results after the change:** 280 / 280 unit tests and 33 / 33 Playwright tests pass, and the build passes. The 05.1 screenshots were recaptured.
