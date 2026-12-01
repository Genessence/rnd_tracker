# R&D Control Tower design system

One design system with Light and Dark variants (Phase 05.1), Geist-inspired, for a manufacturing execution workspace. This document is the contract for every UI change. Code lives in `src/design/` (`tokens.css`, `primitives.tsx`, `domain.tsx`) and `tailwind.config.ts`. The live reference is `#/styleguide`.

## 1. Philosophy

Calm, precise, functional, restrained. Monochrome foundations; colour only where it carries meaning (status). Borders before shadows. Compact but comfortable spacing. Progressive disclosure: the action first, detail on demand. Every element must have a job.

**Prohibited:** gradients, glass, glows, decorative patterns or illustrations, hero sections, nested cards, card-per-everything layouts, decorative charts, coloured icons as decoration, entrance/staggered/bouncing animations, animated numbers, marketing-style dashboards, artificial whitespace.

## 2. Colour

Use semantic tokens only. Never hard-code a hex value in a component.

| Token | Tailwind | Value | Use |
|---|---|---|---|
| `--background` | `bg-background` | #FFFFFF | header, dialogs |
| `--background-secondary` | `bg-background-secondary` | #FAFAFA | page canvas |
| `--surface` | `bg-surface` | #FFFFFF | panels, tables, cells |
| `--surface-hover` | `bg-surface-hover` | #F5F5F5 | row and button hover |
| `--surface-active` | `bg-surface-active` | #EDEDED | selected item, pressed |
| `--foreground` | `text-foreground` | #171717 | primary text |
| `--foreground-secondary` | `text-foreground-secondary` | #666666 | labels, metadata (5.5:1) |
| `--foreground-tertiary` | `text-foreground-tertiary` | #737373 | counts, hints (4.5:1; never on hover grey) |
| `--border` | `border-border` | #E5E5E5 | dividers, panel edges |
| `--border-hover` | `border-border-hover` | #D4D4D4 | hovered edges |
| `--border-strong` | `border-border-strong` | #8F8F8F | form-control edges (3.2:1, WCAG 1.4.11) |
| `--primary` / `--primary-foreground` | `bg-primary text-primary-foreground` | #171717 / #FFF | primary buttons |
| `--focus` | `outline-focus` | #2563EB | focus ring |

**Status** (text ≥ 4.5:1 on white and on its own soft tint). Each has `DEFAULT`, `soft`, `border`.

| Meaning | Token | Text | Soft | Border |
|---|---|---|---|---|
| Completed / on track | `success` | #067647 | #ECFDF3 | #ABEFC6 |
| At risk / pending intervention | `warning` | #B45309 | #FFFBEB | #FDE68A |
| Overdue / delayed / critical | `danger` | #C81E1E | #FEF2F2 | #FECACA |
| In progress / waiting on another team | `info` | #2563EB | #EFF6FF | #BFDBFE |
| Not started / inactive / on hold | `neutral` | #737373 | #F5F5F5 | #E5E5E5 |

Rules:
- Status colour always comes with text (a label, a count, an icon with a label). Never colour alone.
- Primary actions are near-black, never orange or blue. Amber's brand colour appears in the logo only.
- Status mapping is centralised in `src/design/domain.tsx` (`TASK_STATUS`, `REQUEST_STATUS`, `DECISION_STATUS`, `MEETING_STATUS`, `MOM_STATUS`, `RAG_STATUS`) and rendered with `<StatusBadge kind=… status=… />`. Do not define status colours in a screen.
- Legacy aliases (`canvas`, `line`, `ink`, `ink-2`, `accent`, `ok`, `risk`, `late`, `wait`, `hold` and their `-soft`) still resolve to the tokens above so older code renders correctly. New and edited code uses the semantic names. `accent` now means neutral primary (near-black), not a colour.

## 3. Typography

Geist Sans for everything. Geist Mono (`font-mono` or `.num`) only for identifiers (request, project, activity IDs) and selected technical values. Use `tabular-nums` for KPI values and any aligned numbers.

| Role | Class | Size / line / weight |
|---|---|---|
| Page title | `text-title` | 24 / 32 / 600 |
| Section heading | `text-section` | 16 / 24 / 600 |
| Panel heading | `text-panel` | 14 / 20 / 600 |
| Body | `text-body` | 14 / 20 / 400 |
| Table body | `text-table` | 13 / 20 / 400 |
| Metadata | `text-meta` | 12 / 16 / 400 |
| KPI value | `text-kpi` | 28 / 36 / 600 |

- Nothing smaller than 12px. No other sizes; do not write `text-[11px]`, `text-[15px]` and similar.
- Weights: 400, 500 (labels, selected), 600 (headings). Do not bold every field.
- No uppercase or letter-spacing on labels. Capitals only for real acronyms written in capitals (CE, DV, PP, MP, BOM, DQA, NABL, RAG).

## 4. Copy

Operational software, not marketing.
- Titles are nouns: "My Day", "Requests", "Upcoming milestones", "Needs your action", "Team workload".
- No eyebrow headings, no descriptive subtitles under titles, no sentences explaining obvious functionality. A page subtitle may only carry data (a date, a leader's name).
- Empty states: one concrete sentence, optionally one action. "No pending decisions." "No tasks due today." "No open requests." Never "You're all caught up!" or similar.
- Keep meaningful business text: validation, delay reasons, decision context, confirmations.
- Buttons: verb or verb + noun, sentence case: "New project", "Add task", "Raise request", "Approve", "Move date".

| Avoid | Use |
|---|---|
| YOUR DAILY WORKSPACE | My Day |
| Seamlessly manage your cross-functional dependencies. | Requests |
| Here's what needs your attention today. | Needs your action |
| You're all caught up! | No pending decisions. |

## 5. Spacing and layout

4px scale only: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 (Tailwind 1, 2, 3, 4, 5, 6, 8, 10, 12, 16). Use 6px (`1.5`) only between a label and its control and inside badges. Avoid 10px/14px (`2.5`, `3.5`) in new code.

| Where | Value |
|---|---|
| Page padding | 24px (16px on phones), set once by the shell's `<main>` |
| Page vertical padding | 24px |
| Page header to content | 24px (built into `PageHeader`) |
| Between major sections | 24px (`gap-6`) or 32px |
| Section heading to content | 12px (built into `SectionHeader`) |
| Panel padding | 16px (`px-4 py-3` rows, `p-4` bodies) |
| Form field spacing | 16px (`gap-4`) |
| Label to input | 6px (built into `Field`) |
| Related inline elements | 8px (`gap-2`) |
| Table cell padding | 12px, 16px at row ends (built into `table`) |
| Table row | 44px minimum |
| Controls | 32px compact (`sm`), 36px default (`md`), 40px large (`lg`) |

### Application shell (mandatory for every phase)

The shell in `src/app/Shell.tsx` is the only place navigation and global controls live. Pages never render their own navigation, header bar or page padding.

- **Left sidebar is the primary navigation.** Fixed, left-aligned, 240px expanded, collapsible to a 64px icon rail. Neutral background (`background-secondary`), 1px right border.
  - Top: Amber logo + "R&D Control Tower".
  - Middle: role-specific items from `navFor()` in `src/app/nav.ts` (existing routes only, no placeholders). 16px icons, 36px rows, active item `bg-surface-active` + medium weight, hover `bg-surface-hover`. No group headings or eyebrows.
  - Bottom: collapse toggle, then the user profile / persona switcher.
- **Top header** (56px, sticky): mobile menu button, breadcrumbs on detail routes only (e.g. Projects › MHI 2028), then search (Ctrl K), the presenter menu (demo date; scenarios and presenter guide; clock and digest; reset; developer utilities: outbox, phone frame, styleguide, debug) and notifications. No horizontal navigation tabs.
- **Main content** fills the width beside the sidebar with 24px padding. No max-width container; data-heavy pages use the width. Do not centre screens in narrow columns.
- **Responsive:** ≥1280px sidebar expanded by default; 1024–1279px 64px icon rail by default; the user's choice is remembered per browser (`localStorage`, not demo data). <1024px the sidebar is hidden and opens as a left drawer from the header menu button.
- Adding a page: add a route in `App.tsx` inside `<Shell>`, start the page with `PageHeader`, and add a nav item in `navFor()` only for the roles that use it.

Layout:
- Grids are flexible: single column by default, multi-column from `lg` (1024px) or `xl` (1280px), e.g. `grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]`. No fixed multi-column grids without a breakpoint.
- No page-level horizontal scroll at any width. Wide tables scroll inside `table.wrap`.

## 6. Radius and materials

| Radius | Use |
|---|---|
| 4px (`rounded`) | badges, chips, small internal elements |
| 6px (`rounded-input`) | inputs, buttons, menus items |
| 8px (`rounded-card`) | panels, containers |
| 12px (`rounded-xl`) | dialogs |
| full | avatars, status dots only |

- Panels: `.card` = 1px `border` + `surface`, no shadow.
- Popovers, menus, dialogs, drawers, toasts: `shadow-popover` + border. Overlay `bg-[var(--overlay)]`.
- Avoid double borders: a table inside a Panel has no outer border of its own; adjacent cells share one hairline (KpiStrip uses `gap-px` over a border-coloured background).

## 7. Components (`src/design`)

`primitives.tsx` is generic (no store, no domain). `domain.tsx` is manufacturing display (pure). Store-bound composites stay in feature folders.

| Component | Use |
|---|---|
| `button(variant, className, size)` / `Button` | `primary` (one per local context), `secondary` (default), `ghost` (tertiary), `danger` (destructive only). Sizes `sm` 32 (default), `md` 36, `lg` 40. Old names `default`/`subtle` still work. |
| `IconButton` | Icon-only; `label` required (aria-label + title). Search, close, overflow. |
| `field()` / `Input` / `Select` / `Textarea` / `Field` | All form controls. `Field` gives label + 6px gap + optional hint. |
| `Badge` (alias `Lozenge`) | Status/category label, tone = neutral/success/warning/danger/info. |
| `StatusBadge` | Domain status → Badge via the central maps. |
| `StatusDot`, `RagDot` | 8px dot + label (visible or sr-only). |
| `Avatar` | Initials circle. |
| `PageHeader` | Page title + actions. First element of every page. |
| `SectionHeader` | 16px section heading + count + actions. |
| `Panel` | Bordered container with 14px header row. |
| `EmptyState` | One sentence + optional action. |
| `KpiStrip` + `KpiTile` / `ActionCard` | Joined row of headline numbers. Tiles are cells; never put a tile in its own card. |
| `table` | Class set for data tables (`wrap`, `table`, `th`, `td`, `tr`). |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | Radix tabs (keyboard support). `tabClass(selected)` for link tabs. |
| `Segmented` | Small exclusive filter (`aria-pressed`). |
| `Dialog` | Centred modal; sizes sm 440 / md 600 / lg 760, always `calc(100vw - 32px)` max. |
| `Drawer` | Right panel, full width on phones, 560px max; `modal={false}` for list + detail. |
| `StageRail` | Stage name + compact rail (`size="sm"`), named segments (`md`), `showLabel={false}` rail-only; per-segment tooltips; completed / current / upcoming / skipped / held / stopped; tooling & infra show their own steps. Names only from `STAGE_LABEL`. |
| `DatePair`, `WaitingChip` | Committed → forecast with slip; work waiting on another team. |
| `PriorityBadge` | Only Urgent / High get an indicator; Normal shows nothing. Priority is manual importance, not risk. |
| Project views (`src/features/project/views`) | `ProjectList` / `ProjectBoard` / `ProjectFilters` / `ProjectViewSwitcher`: the one list and the one stage board for Projects, Portfolio, Team and Tower. No drag-and-drop. |
| `SimulatedTag` | Required next to anything that fakes an integration. |
| Toasts | `toast(text, { tone, undo })` from `src/store/toast.ts`. Do not build local toasts or banners. |

Do not add a primitive until a screen uses it. Do not re-style a primitive inside a screen; change the primitive.

## 8. Interaction

- Every interactive element has hover, `focus-visible` (2px `--focus` ring), selected and disabled states.
- Transitions 120–200ms on colour/opacity only (`transition-colors`). `prefers-reduced-motion` disables all motion globally.
- Dialogs, drawers, menus, popovers, tabs: Radix primitives. No hand-rolled modals.
- Clickable table rows must also contain a real link or button (keyboard path). Prefer the link on the primary cell.
- Every enabled control works. If disabled, say why (`title` or adjacent text).
- One obvious primary action per local context. Few icons in buttons; icon-only buttons need a label.

## 9. Responsive

Desktop-first, verified at 1920, 1440, 1280, 1024, 768 and 390px. Demo quality at ≥1280px; usable layouts below.
- Sidebar: expanded ≥1280px, icon rail 1024–1279px, drawer <1024px. Header utilities collapse to icons on phones.
- Multi-column page grids stack below `lg`/`xl`.
- Dialogs and drawers fit the viewport (built in).
- Never hide critical manufacturing data to fit; let wide tables scroll inside their container.
- The phone frame on My Day is a demo aid, not a substitute for responsive layout.

## 10. Accessibility

WCAG 2.2 AA: text 4.5:1, control edges and focus 3:1, visible focus, targets ≥ 24px, status never by colour alone, reduced motion respected, dialogs trap and return focus, icon-only controls labelled, form controls labelled (not placeholder-only).

## 11. Approved vs prohibited patterns

| Approved | Prohibited |
|---|---|
| `PageHeader title="Requests"` | Eyebrow "CROSS-TEAM WORKSPACE" above the title |
| `<StatusBadge kind="request" status={r.status} />` | `<span className="bg-wait-soft text-wait">committed</span>` in a screen |
| `<KpiStrip><KpiTile …/>…</KpiStrip>` | A grid of separately bordered, shadowed KPI cards |
| `className={button('primary')}` | `'inline-flex h-8 … bg-accent …'` copied into a screen |
| `<Dialog open … title="New project">` | A fixed `div` with its own overlay and no focus trap |
| `grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]` | `grid grid-cols-[1fr_420px]` with no breakpoint |
| `text-meta text-foreground-secondary` | `text-[11px] uppercase tracking-wide` |
| "No open requests." | "You're all caught up! 🎉" |

## Phase 04 components
- Timeline/Gantt (`src/features/timeline`): neutral grid, thin bars; baseline = outline, forecast = solid neutral (status colour only for late/critical), committed = tick, actual = marker, milestone = diamond; dependency links thin neutral SVG lines; scroll inside the container only; sticky name column.
- Wizard: one `Dialog` (lg) with a step nav; one primary per step; inline `role="alert"` errors.
- Evidence: always with `SimulatedTag`.

## Phase 05.1: Light and Dark, semantic colour, KPI borders, banners

**Themes.**
- One token set with a dark variant under `:root[data-theme='dark']` (`tokens.css`).
- `src/app/theme.ts` resolves Light / Dark / System and sets `data-theme` and `color-scheme`.
- `index.html` applies the saved theme before first paint.
- The Appearance control sits at the bottom of the sidebar (expanded, rail and drawer).
- Features never use theme-specific classes.
- The logo sits on `--logo-plate` in dark mode and is never inverted.
- Exports keep their own document styling.

**Semantic families.** Each family (success, warning, danger, info, neutral) provides:
- text (`text-success`, …): ≥ 4.5:1 on surface and on its soft tint, in both themes;
- `-indicator` (dots, bars, chart fills, stage fills): ≥ 3:1 on the surface, and in light mode ≥ 4.5:1 under white text;
- `-soft` (subtle backgrounds);
- `-border`.

Measured values are in `docs/PHASE_05_1_REPORT.md` §14.

| Meaning | Family |
|---|---|
| On track, completed, approved, fulfilled, resolved, within capacity | success |
| At risk, approaching, pending intervention, following up, above capacity | warning |
| Delayed, overdue, milestone breach, critical blocker, overdue commitment, overload (R5) | danger |
| In progress, current stage, submitted, under review | info |
| Not started, upcoming, on hold, stopped, unknown health, no schedule | neutral |

Colour is never the only signal; the label stays. Do not colour whole cards; use text, dots, bars, thin semantic borders and soft backgrounds.

**Stage rail.**
- Plan-backed completed stages are green.
- Stages "passed" only by inference from the imported deck stage (no plan) stay neutral, and the tooltip says so.
- The current stage is blue, upcoming stages are outlined, skipped stages are dashed.

**KPI.**
- `KpiStrip` has a visible 1px outer border and dividers (`border-kpi`: light #d4d4d4, dark #404040).
- `KpiTile` options:
  - `tone` ok / risk / late / wait for metrics with a business meaning;
  - `href` or `onClick` for a drill-down;
  - `selected` for the list showing;
  - `emphasis` for the first thing to review (a 3px semantic bar).
- Two uses: the compact operational strip (Tower, Team, Approvals) and analytical strips (Dashboard), on the same component.

**ActionBanner** (`primitives.tsx`):
- tones neutral, info, success, warning, danger;
- props: title, optional factual detail, icon, one primary action, optional secondary;
- at most one per page, below the title and above the KPI strip, counted from the page's own queue;
- none when nothing waits, and none for Management.

**Charts.**
- Neutral bars unless the series is a status.
- Semantic indicator colours.
- Theme-aware (CSS variables).
- No gradients, 3D, rainbow palettes or decorative animation.
- Every chart's counts are readable as text, and clickable only where a filtered list exists.
