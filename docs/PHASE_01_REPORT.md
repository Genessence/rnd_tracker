# Phase 01 report: design foundation and application shell

Date: 30 Nov 2026 · Branch `poc-build` (uncommitted, as instructed) · Baseline: `RND_TRACKER_CURRENT_STATE.md`
Contract: `docs/DESIGN_SYSTEM.md` · Live reference: `#/styleguide`

## 1. Changes implemented

**One design system.** The Classic / Calm switch is retired. A single Geist-inspired light theme replaces both:
- Semantic tokens in `src/design/tokens.css`: surfaces, text, lines, primary, focus, and five status families (success / warning / danger / info / neutral, each with text, soft and border).
- Every status text colour was contrast-checked: at least 4.5:1 on white and on its own tint.
  - Danger moved from the suggested #DC2626 to #C81E1E, because #DC2626 failed on its tint.
  - The strong border is #8F8F8F (3.2:1) so form controls meet WCAG 1.4.11.
- The legacy token names (`ink`, `line`, `accent`, `late` …) now alias the semantic tokens. Every feature file has been migrated off them (0 legacy classes remain); the aliases stay as a safety net.
- Typography: Geist Sans, plus Geist Mono for identifiers only. Seven-step scale in `tailwind.config.ts`: title 24, section 16, panel 14, body 14, table 13, meta 12, kpi 28. The IBM Plex font imports were removed from `index.css`.
- Radii 4 / 6 / 8 / 12; borders before shadows; one popover shadow and one overlay token.
- `prefers-reduced-motion` disables all motion globally.

**Application shell** (`src/app/Shell.tsx`), as amended by the Phase 01 correction:
- **Left sidebar is the primary navigation.**
  - 240px wide, collapsible to a 64px icon rail.
  - Amber logo and product name at the top.
  - Role-specific items with 16px icons, 36px rows and a light-grey active item.
  - Collapse toggle and the persona switcher at the bottom.
- **Responsive:**
  - At 1280px and wider: expanded.
  - 1024–1279px: icon rail by default. The viewer's choice is remembered in localStorage, not in the demo data.
  - Below 1024px: the sidebar becomes a left drawer opened from the header.
- **Compact 56px header:** breadcrumbs on detail routes (Projects › …, Meetings › …, Teams › …), search (Ctrl K), a presenter menu and notifications. No horizontal tabs.
- **Presenter menu** groups every demo-only control: demo date, +1 day, +1 week, Run 08:30, demo script, phone frame, Outbox, Styleguide, Reset demo.
- **Main content** fills the width beside the sidebar with 24px padding (16px on phones). There is no centred max-width container.

**Role navigation** (`src/app/nav.ts`, existing routes only, no placeholders):

| Persona | Items |
|---|---|
| R&D head | Control Tower, Projects, Teams, Requests, Delay ledger, Meetings |
| Team leader (model or support R&D team) | Team, My Day, Projects, Requests, Delay ledger, Meetings |
| Department lead (DQA) | My Day, Requests, Projects, Meetings |
| Engineer | My Day, My projects, My requests, Meetings |
| Management | Control Tower, Portfolio (Projects), Delay ledger |

- Requests is now in navigation for the head, leads, DQA and engineers.
- Team leads get My Day because their routed decisions live there.
- Every route is still reachable by URL and from the command palette. Navigation visibility is presentation, not permission; that is Phase 02.

**Screens**
- Every feature screen was migrated to the shared components, tokens and type scale: Tower, Team, My Day, Projects, Project detail, the lead dialogs, Requests, Ledger, Meetings, Meeting detail, Upload MOM, Outbox, Debug, Command palette and Demo script.
- Fixed multi-column grids were replaced with breakpoint grids.
- Wide tables scroll inside their own container.
- Descriptive copy was removed and empty states shortened.

**Docs**
- `docs/DESIGN_SYSTEM.md` is new.
- `CLAUDE.md` now carries a mandatory design contract, including the sidebar requirement.

## 2. Files

**Created:**
- `docs/DESIGN_SYSTEM.md`
- `docs/PHASE_01_REPORT.md`
- `src/design/primitives.tsx`
- `src/design/domain.tsx`
- `src/app/nav.ts`

**Modified:**

| Area | Files |
|---|---|
| Design system and config | `src/design/index.tsx` (now re-exports both files), `src/design/tokens.css`, `src/index.css`, `tailwind.config.ts` |
| App | `src/app/Shell.tsx`, `src/app/App.tsx`, `src/app/CommandPalette.tsx`, `src/app/DemoScript.tsx` |
| Store and domain | `src/store/store.ts` (UI mode retired, saved `uiMode` ignored on load), `src/domain/types.ts` (additive: shared `STAGE_LABEL`) |
| Tests and docs | `tests/store.test.ts` (the UI-style reset test replaced, see §6), `CLAUDE.md` |
| Feature screens | `debug/DebugPage`, `ledger/LedgerPage`, `meetings/MeetingPage`, `meetings/MeetingsPage`, `meetings/UploadMom`, `myday/MyDayPage`, `outbox/OutboxPage`, `project/LeadActions`, `project/ProjectPage`, `project/ProjectsPage`, `requests/RequestsPage`, `styleguide/StyleguidePage`, `team/TeamPage`, `tower/TowerPage` (all under `src/features/`) |

Not touched: seed JSON, domain logic (rules, scheduler, gate, ledger, generator, metrics, access), `src/sim/*`, selectors, store actions.

## 3. Components consolidated

| Before | After |
|---|---|
| `Lozenge`, `StatusPill` (Requests), `StatusBadge` (Meetings), `StatusTag` (Project), MOM / agenda / Outbox chips, Team PENDING chips | `Badge` + `StatusBadge kind=task / request / decision / meeting / mom / rag`, with all labels and tones in one map in `src/design/domain.tsx` |
| Button strings in Requests, Meetings and LeadActions, plus `btn` / `btnPrimary` exported from MeetingsPage | `button(variant, className, size, square)`, `Button`, `IconButton` |
| `field` / `label` strings in 4 files | `field()`, `Input`, `Select`, `Textarea`, `Field` |
| LeadActions `Modal`, MeetingsPage dialog markup, My Day hand-rolled `Sheet` (no focus trap) | `Dialog` (Radix) |
| Requests drawer (fixed 560px) | `Drawer` (responsive; non-modal drawers start below the header) |
| Team `SectionHead`, styleguide `Section`, many card + h2 blocks | `Panel` (now accepts `id` / `aria-label`), `SectionHeader` |
| Stage lists in ProjectsPage, ProjectPage, LeadActions, MeetingsPage and StageRail | `STAGE_LABEL` / `RAIL_STAGES` in `src/domain/types.ts` |
| My Day local banner (simple messages), Shell toasts | Global `toast()`. Two multi-line notices with links stay local (see §7). |
| `.kpi-row` mode-specific CSS | `KpiStrip`: flex-wrap with hairline dividers, no empty cells at any width |
| Classic / Calm duplicated top bar, rail and clock | One shell |
| `Avatar`, `PageHeader` in Shell | Design system (Shell re-exports them for compatibility) |
| Hand-rolled tabs (Team to-do, My Day "Waiting on", Project) | Radix `Tabs` (keyboard support). Filter-style toggles use `Segmented`. |

Removed now that nothing imports them:
- the deprecated `btn` / `btnPrimary` / `STAGE_LABEL` / `StatusBadge` exports from MeetingsPage;
- the `StatusPill` / `STATUS_TONE` exports from RequestsPage.

## 4. Existing functionality preserved

- Domain behaviour is unchanged: no store action, rule, scheduler, gate, ledger or simulation code was edited.
- Persona switching, the command palette, the bell, the demo clock, Run 08:30, the demo script, Reset and the phone frame all work. They now live in the sidebar footer and the presenter menu.
- Routes are unchanged.
- Saved state from before Phase 01 loads with the old `uiMode` key ignored and all demo data kept. No version bump, so nothing is reseeded.

## 5. Visual verification (rendered, not assumed)

- **Method:** Playwright with the installed headless Chromium against the dev server. Screenshots are in the session scratchpad (`p1/before`, `p1/after`, plus per-agent folders).
- **Before set:** 8 screens at 1440, 1280, 1024 and 390px. Every page scrolled sideways at 390px (page width 585–1004px).
- **After set:** 8 screens (Control Tower, Team, My Day, Projects, Project detail, Requests, Delay ledger, Styleguide) at 1920, 1440, 1280, 1024, 768 and 390px. **Page width equals the viewport on all 48 screen/width combinations**, with no console errors.
- **Looked at by eye:**
  - contact sheets at 1440 and 1024 (icon rail);
  - 1280 Tower;
  - 390 Tower, My Day, Requests, Project detail;
  - the mobile navigation drawer;
  - engineer and team-lead navigation at 1440;
  - the new shell at 1440 before and after the sidebar correction.
- **Dialogs and drawers:** the rollout agents opened the New project, Add task, Schedule meeting and My Day Move / Waiting-on / Ask dialogs and the request drawer at 1440 and 390 without overflow. I saw their screenshots only in summary.
- **Two layout fixes made during verification:**
  1. The screen-reader text in `DatePair` escaped scroll containers and widened pages. It is now contained.
  2. The Tower's side column moved its split from 1280px to 1536px so the inbox is readable with the sidebar expanded.

## 6. Tests

| Command | Result |
|---|---|
| `npm run build` (tsc + vite) | Passes (pre-existing warning: chunk over 500 kB) |
| `npm test` (Vitest) | 48 / 48 pass |
| `npm run e2e` (Playwright: styleguide, debug, tower render without console errors; engineer → team lead date extension flow; Ctrl+K) | 5 / 5 pass |

**Test change:** `resetDemo restores data but keeps the chosen UI style` tested the retired Classic/Calm switch. It was replaced by `resetDemo restores the seed state`, which still checks that the persona resets and that a created task disappears. No other test was edited or weakened.

**Style sweep across `src/**/*.tsx`:**

| Check | Count |
|---|---|
| `text-[Npx]` arbitrary font sizes | 0 |
| `uppercase` | 0 |
| Hex colours | 0 |
| Legacy colour classes | 0 |

## 7. Known limitations

- **Spacing:** a few arbitrary widths and heights remain where they carry layout meaning: truncation caps, scroll-area heights, the history-timeline dot, the phone-frame device mock-up. A handful of `py-2.5` / `px-2.5` remain in dense rows and the nav (10px is outside the 4px scale).
- **Kept local:** two multi-line confirmations in My Day (Move forecast and Waiting on) stay as tokenised local notices, because they carry several lines and a follow-up link that `toast()` cannot show.
- **Phone frame:** dialogs open centred over the viewport, not inside the device frame.
- **Not on primitives:** the command palette and the demo-script panel use tokens but not `Dialog` / `Drawer`, because a search palette and a side-by-side script panel don't fit those primitives.
- **No primitive yet:** Popover (the RAG override uses Radix Popover directly) and Checkbox (native, styled with `accent-color`).
- **Unused packages:** the IBM Plex packages are still in `package.json` (no longer imported). Removing them is a dependency change left for a cleanup pass.
- **Not re-screenshotted after the final tweaks:** 1920 / 768 for every screen after the last two layout fixes (overflow was re-checked at 390 for all 8 screens), and the Projects table's last-row border fix.

## 8. Deferred to Phase 02 (found, not fixed)

Functional defects (from the rollout and the current-state audit):
1. Request commit after a counter-proposal fails silently.
2. Request history "booked to" never renders (format mismatch).
3. Ledger "Since 13 Oct" uses a constant, not the demo date.
4. Requests UI sends emails and notifications even when the store refuses (Management persona).
5. Gate history shows Recycle and Stop as "Hold" (all stored as PUSHED_BACK).
6. Team to-do: "Today" includes all overdue items, "This month" never does. The "Waiting on other teams" count and bars use different sources.
7. Tower roll-up "Push back all" / "Accept all dates" ignore failures. "Recently cleared" replaces only the first underscore.
8. Meeting simulation functions bypass the view-only guard. Every meeting uses the same transcript. Join is inert. "View in Outbox" doesn't select the email. Email HTML is unescaped.
9. The head persona's team ID (`rnd-head`) has no team record. The two page subtitles now omit it; the seed gap remains.
10. `RaiseRequestButton` / `store.raiseRequest` are unreachable (no lead entry point for raising a request).
11. The rule-to-tone map for exception badges still lives in TowerPage; it belongs with the central status maps.
12. Over-broad `useStore()` subscriptions (GatePanel, RequestDetail, Team, My Day) cause re-renders on any change.

Plus everything in `RND_TRACKER_CURRENT_STATE.md` §17 (permissions layer, task/activity unification, derived RAG, lifecycle gaps).

## 9. Readiness for Phase 02

Ready. One token set, one shell, one component library with a live styleguide, and a written contract in `CLAUDE.md` and `docs/DESIGN_SYSTEM.md`. Build, unit and e2e tests are green. Phase 02 can focus on the permission layer and the functional defects above without visual rework.
