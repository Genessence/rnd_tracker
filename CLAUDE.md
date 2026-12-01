# R&D Control Tower POC

Front-end-only demo of an R&D project and stage-gate tracker for Amber's R&D team. The full spec is in `POC_BUILD_PLAN.md`; read the relevant sections before each phase.

## Rules
- No backend, no network calls, no API keys. All state in a Zustand store persisted to localStorage, with a working "Reset demo".
- "Today" is always `demoToday` from the store (default 2026-10-13), never `new Date()` in domain logic.
- Deterministic: no Math.random at runtime; use the seeded PRNG in src/lib/prng.ts.
- HashRouter only. `npm run build` must produce static files that work from any host.
- Domain logic (rules, scheduler, generator, ledger, MOM extractor) is pure TypeScript in src/domain with Vitest tests. UI never computes rules itself.
- Do not edit files in /seed by hand. Derive everything else from them.
- No stock component kits (MUI, Ant, etc.). One design system with Light and Dark variants (Phase 05.1; tokens only, never theme-specific classes in features). Do not copy the colours or layout of the deck mock-ups or of other client portals.
- Anything that fakes an integration (Teams, Outlook, transcripts, AQMS, Teamcenter) shows a SimulatedTag.
- Seed emails are fake (*.demo@example.com); keep them fake.

## Commands
- `npm run dev`, `npm run build`, `npm test` (Vitest), `npx playwright test` (smoke).
- Before finishing any phase: build passes, tests pass, then commit.

## Design contract (mandatory before creating or changing any UI)
Read `docs/DESIGN_SYSTEM.md` first; `#/styleguide` is the live reference.
- Layout: the left sidebar (240px, collapsible to a 64px rail, drawer on mobile) in `src/app/Shell.tsx` is the primary navigation; role items come from `src/app/nav.ts`. Compact top header with breadcrumbs, search, demo date and notifications; no horizontal nav tabs. Pages render inside the shell, start with `PageHeader`, and never add their own navigation or page padding.
- Build from `src/design` (`button()`, `Input`/`Select`/`Field`, `Badge`/`StatusBadge`, `Panel`, `SectionHeader`, `PageHeader`, `KpiStrip`, `table`, `Tabs`, `Dialog`, `Drawer`, `EmptyState`, `toast`). No hand-rolled modals, toasts, status pills or button class strings in screens; change the primitive instead.
- Colours only from semantic tokens (`foreground`, `border`, `surface`, `success`/`warning`/`danger`/`info`/`neutral`). No hex in components. Status labels and colours only from the maps in `src/design/domain.tsx`; stage names only from `STAGE_LABEL`.
- Type scale only (`text-title/section/panel/body/table/meta/kpi`), nothing below 12px, no uppercase labels. Geist Mono for identifiers only.
- 4px spacing scale; responsive grids with breakpoints; no page-level horizontal scroll down to 390px.
- Copy: noun titles, no eyebrows, no descriptive subtitles, no marketing or congratulatory text; empty states are one concrete sentence.

## Workflow contract (mandatory; details in `docs/WORKFLOW_ARCHITECTURE.md`)
- Work items: read tasks and plan activities only through `src/domain/workitems.ts` (`workItems`, `findWorkItem`, `inWindow`, `projectScope`, `projectProgress`, `itemLoad`). Never store a copy; never count a child task (`Task.activityId`) as project scope. Open details with `openWorkItem(storeId)` (one shared `WorkItemDrawer`).
- Permissions: every mutating store action and simulated service is checked with `check()` from `src/domain/access.ts` (add a `CHECKS` entry for new actions). Screens hide/disable with the same check and show its reason. A refused action must change nothing, send nothing and log nothing; never show success unless the action returned truthy.
- Requests: request state only via `src/domain/requests.ts` (`requestPhase`, `isRequestOpen`, `isRequestBlocking`). A proposed date is not a commitment; changing an accepted commitment needs a reason.
- Dates: baseline never changes in operations; forecast moves need a reason code; committed changes need approval. Health only via `projectHealth()` (`src/domain/health.ts`); `project.rag` is the frozen deck value.
- Email HTML: escape every person/seed text with `esc()` (`src/lib/html.ts`).

## Role experience contract (Phase 03; details in `docs/ROLE_EXPERIENCES.md`, `docs/PROJECT_VIEWS.md`)
- Each persona has one landing page and a role menu from `src/app/nav.ts` (head `/tower`, team lead `/team/:id`, engineer `/my-day`, supporting lead `/team/:id`, DQA `/approvals`, Management `/portfolio`). Add destinations there, never as top tabs; items sharing a route differ by query and `activeNavKey` keeps one active.
- Projects in any view come from `useProjectRows()` + `ProjectList` / `ProjectBoard` (`src/features/project/views`); never a second list or board. Stages show `StageRail` with a visible label. No drag-and-drop: stage moves only through the gate engine.
- Exception titles come from `describeException` (`src/domain/describe.ts`); rule IDs are technical detail only. Decision actions come from `actionsFor`.
- Every actionable count must open the list it counts, with the same number.

## Lifecycle, scheduling and gate contract (Phase 04; `docs/PROJECT_LIFECYCLE.md`, `docs/SCHEDULING_MODEL.md`, `docs/STAGE_GATE_WORKFLOW.md`)
- Templates only from `src/domain/templates.ts`; projects record template id + version; published baselines never change except by a head-approved rebaseline (new version; v1 kept). Stage milestones come from `project.stagePlan` (keep `nextMilestone*` in sync via `syncStagePlan`).
- Stage skip/merge and rebaseline are head asks (`STAGE_CONFIG`, `REBASELINE`); a skipped stage is never completed. Stage moves only through the gate engine; never drag-and-drop.
- Dependencies are explicit finish-to-start edges with stable refs (`src/domain/schedule.ts`); never infer them from row order or titles. The DV demo graph is illustrative and must show `DEMO_GRAPH_NOTE`. Show critical path only for stages with a complete graph; label partial schedules. Gantt bars use stored dates.
- Gate readiness via `gateReadiness`: mandatory deliverables done AND approved, no critical blockers; show the exact missing list. Evidence is metadata only and marked Simulated; never store binaries.
- Delay: report gross slippage, root-cause delay (changes without `originId`) and net milestone variance separately.

## Demo and presenter contract (Phase 05; `docs/PHASE_05_REPORT.md`)
- Demo data beyond the seed lives only in `src/domain/demoData.ts` (deterministic, flagged `demo: true` / `source: 'demo'`, shown with a "Demo" tag). Never present it as Amber history; never give demo work to people the deck lists as "no tasks logged".
- Scenarios live in `src/app/scenarios.ts`; each step's `done` reads state. Loading or resetting always asks first. Presenter controls stay in the presenter menu, never in operational screens.
- Corrective work: one open corrective task per deliverable; evidence or resubmission never closes it; approval does. Submitted evidence is superseded, never deleted.
- One stage inspector per project (header `?stage=`); Hold/Resume only in the project header.
- `npm test`, `npm run e2e` (incl. `tests/e2e/phase05.spec.ts`) and the collateral sweep must pass before a phase is done.

## Appearance, colour and analytics contract (Phase 05.1; `docs/PHASE_05_1_REPORT.md`, `docs/DASHBOARD_ANALYTICS.md`)
- One design system, Light and Dark variants: colours only from semantic tokens in `src/design/tokens.css` (`:root` and `:root[data-theme='dark']`). Appearance (Light / Dark / System) is a per-browser preference (`src/app/theme.ts`, key `rd-appearance`), never demo data. Never invert the logo; it sits on `--logo-plate`.
- Semantic colour: success = on track / completed / approved / resolved; warning = at risk / pending / pressure; danger = delayed / overdue / overload; info = in progress / current stage / under review; neutral = not started / on hold / unknown / no schedule. Unknown health is never green. Status text needs 4.5:1, indicators 3:1, in both themes.
- KPI strips use `border-kpi` (visible borders and dividers). KPI values are coloured only when the metric has a business meaning (`tone` ok / risk / late / wait); neutral counts stay neutral.
- Analytics live on `#/dashboard` only (pure selectors in `src/features/dashboard/model.ts`; health buckets via `healthBucket`). Operational pages keep action counts; every clickable count opens a list with the same number. No fabricated trends; show a no-data state.
- Operational pages are action-first: at most one `ActionBanner` per page, below the title, counted from the page's own queue; none when nothing waits; none for Management.
