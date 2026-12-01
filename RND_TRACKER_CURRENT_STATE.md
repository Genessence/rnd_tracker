# R&D Control Tower: Current State Audit

**Repository:** `rnd_tracker/control-tower` · **Branch:** `poc-build` · **Commit audited:** `6f7a2ba` (30 Nov 2026)
**Audience:** a product consultant / software architect who has never opened this repository.
**Scope of assessment:** a **frontend-only interactive POC**. The absence of a backend, database, real authentication, server-side permissions and real integrations is intentional and is classified `OUT_OF_SCOPE`, never as a gap.

**How this audit was produced.** Every finding comes from reading the source. Core files (`src/domain/*`, `src/store/*`, `src/app/App.tsx`, `src/app/personas.ts`, `src/domain/access.ts`, seed files, tests) were read in full by the lead auditor. Screen files were read in full by three parallel reviewers and their key claims spot-checked against the source. Rendered screens were inspected with screenshots of the Control Tower, Team page and Delay ledger in both UI modes during this session. All other screens are **source-based observations** unless stated. Line numbers are file-relative and refer to commit `6f7a2ba`.

**Classification used throughout**

| Label | Meaning |
|---|---|
| INTERACTIVE | Works end to end in the frontend and correctly updates shared state |
| SIMULATED | Realistically stands in for a future backend/integration process |
| PARTIAL | Some interaction exists but the workflow is incomplete or has a defect |
| STATIC | Displays information with no meaningful interaction |
| MISSING | The required POC experience is not implemented |
| OUT_OF_SCOPE | Production infrastructure intentionally excluded from the POC |
| UNVERIFIED | Behaviour could not be established from source or runtime inspection |

---

## 1. Executive Summary

The R&D Control Tower is a **substantially built, internally consistent frontend POC**. It is not a mock-up: almost every screen reads one shared Zustand store, and the important workflows change that store through a single set of actions that log, notify, email (simulated) and recompute exceptions. Domain logic (rules engine, scheduler, propagation, ledger, gate logic, MOM extraction) is pure TypeScript in `src/domain` with 48 Vitest tests passing.

**What is genuinely demonstrable today, end to end:**
- Head's exception-first inbox driven by seven rules (R1–R7), with decide / approve / accept date / push back / bring in / recycle / stop.
- Engineer "My Day": complete, move a forecast with a mandatory reason and department attribution, flag "waiting on" (which raises a cross-department request), ask the head.
- Cross-department request lifecycle (raise → acknowledge → commit → accept → deliver → confirm), including R&D recording dates on behalf of departments that do not log in, and automatic propagation of a committed date to the blocked task and downstream plan activities.
- Project creation from the 137-activity CE→Proto→DV→PP→MP template, stage-gate checklist, co-approval (TL in CE/Proto, DQA in DV/PP/MP), Go / conditional Go / skip / recycle / hold / stop.
- Delay ledger with every date change, reason codes, days lost by reason and by department, disputes, and a delivery scorecard.
- Meetings: schedule (simulated Teams), auto agenda, simulated transcript, rule-based MOM extraction, publish MOM → tasks and emails.
- Deterministic demo: fixed demo date, seeded PRNG, one-click Reset, demo clock that fires escalations and the 08:30 digest, a 12-step guided demo script.

**Main weaknesses for a client demo** (detailed in §17 and §24):
1. **Two "worlds" of work**: seed tasks (57 + generated filler) and plan activities (only one seeded project, `prj-rac-01`, has a plan). Several screens count one but not the other (Team page, project list).
2. **Permissions are UI-only and inconsistent** (acceptable for a POC) but some role journeys hit dead ends (e.g. DEPT_LEADs told to dispute on a ledger they cannot open; anyone can act in the head's inbox via `#/tower`).
3. **A handful of real defects** that can fail live: re-commit after a counter silently does nothing; request history never shows "booked to"; Undo leaves `doneDate`; Gate history labels Recycle/Stop as "Hold"; `ON_HOLD` seed projects can never leave hold.
4. **Project RAG is live only for projects touched in the app**; untouched seed projects keep their seeded colour.
5. **No responsive layout** (fixed 1440 px grids; one simulated phone frame).

**Verdict:** preserve and restructure, do **not** rewrite. The store/domain split is sound and can support every cross-role interaction the client expects; the work needed is unification of the task/activity model, consistent role journeys, defect fixes and UX consolidation.

---

## 2. Application Purpose

From `README.md` and `POC_BUILD_PLAN.md §1`: a clickable demo of an R&D project and stage-gate tracker for Amber Enterprises' R&D team, running on seed data taken from the client's *R&D AC deck of 13 Oct 2026*. Product philosophy (client document "R&D workflow.pdf", page 1, held outside the repo): **"One list. Everyone sees their part. Only exceptions travel up."**

The POC must prove, in about 10 minutes (`POC_BUILD_PLAN.md §1`, `§11`):
- The head sees only exceptions, not 206 open items.
- Every blocker has an address (a request with a committed date).
- Dates do not move silently; every move has a reason and is attributed to a department.
- Meetings produce tracked actions.

---

## 3. Technology Stack

| Area | Choice | Evidence |
|---|---|---|
| Language | TypeScript 5.9 (strict) | `package.json`, `tsconfig.app.json` |
| UI framework | React 18.3 | `package.json` |
| Build | Vite 6.4, relative base `./` | `vite.config.ts:6` |
| Routing | `react-router-dom` 6, **HashRouter** | `src/app/App.tsx:28` |
| State | Zustand 5 with `persist` → `localStorage` key `rd-control-tower`, version 2 | `src/store/store.ts:166-757` |
| Styling | Tailwind 3.4 over CSS custom-property tokens; two UI modes via `html[data-ui]` | `tailwind.config.ts`, `src/design/tokens.css`, `src/index.css` |
| Primitives | Radix UI (5 of 19 installed packages actually imported) | see §15 |
| Icons | lucide-react | throughout |
| Charts | recharts (Ledger only) | `src/features/ledger/LedgerPage.tsx:6` |
| Dates | date-fns, wrapped in `src/lib/dates.ts` (ISO strings, demo "today" passed in) | `src/lib/dates.ts` |
| Export | pptxgenjs 4.0.0 (PowerPoint); CSV for "Excel" | `src/features/export/weeklyExport.ts` |
| Fonts | `@fontsource` IBM Plex (Classic) and Geist (Calm), bundled locally | `src/index.css:1-10` |
| Tests | Vitest (node env) 48 tests; Playwright smoke (3 tests) | `tests/` |

| Concern | Status |
|---|---|
| Backend / API | None. OUT_OF_SCOPE. No `fetch`, XHR, WebSocket, EventSource, axios or service worker anywhere in `src` (grep). |
| Database | None. Persistence is `localStorage`. OUT_OF_SCOPE. |
| Authentication | None; persona switcher sets `currentPersonId` (`store.ts:252`). OUT_OF_SCOPE. |
| Authorisation | Simulated, client-side only (§7). |
| Third-party integrations | All simulated: Teams, Outlook, transcripts, MOM upload (`src/sim/*`). |
| Environment variables | Only `PW_CHROME` (optional Playwright browser path, `playwright.config.ts:6`). No `.env` files, no secrets. |
| Deployment | Static `dist/` from `npm run build`; works from any host thanks to hash routing and relative paths (`README.md` "Deploy"). No CI config in repo. |
| Determinism | No `Math.random`, `Date.now` or `new Date()` in runtime logic; seeded mulberry32 PRNG (`src/lib/prng.ts`); demo today `2026-10-13` (`src/lib/dates.ts:14`). |

---

## 4. Repository Structure

```
control-tower/
├── CLAUDE.md                 Project rules for AI agents (frontend-only, demoToday, determinism, design tokens)
├── POC_BUILD_PLAN.md         The original 326-line build spec (data model, rules, screens, phases, demo script)
├── README.md                 Run/build/deploy, personas, 10-step demo script, team-leader workflow
├── index.html                Vite entry HTML
├── package.json              Scripts: dev, build (tsc -b && vite build), preview, test, e2e
├── vite.config.ts            base './', Vitest config (node env, tests/**/*.test.ts)
├── playwright.config.ts      Smoke tests against `vite preview` on :4173
├── tailwind.config.ts        Maps CSS tokens to Tailwind colours, type scale, radii
├── seed/                     DO NOT EDIT BY HAND (CLAUDE.md)
│   ├── amber-rd-seed.json        16 teams, 73 people, 60 projects, 57 tasks, 33 requests, 22 decisions,
│   │                             4 labs, deck KPIs (7 teams), 8 reason codes, 6 escalation rules
│   ├── rd-cycle-template.json    RD-CYCLE-AC-v1: 5 stages, 137 activities (from client's activity sheet)
│   └── demo-meeting-transcript.vtt  17-cue transcript of a 16 Oct MHI review (used by every simulated meeting)
├── src/
│   ├── main.tsx              React root (StrictMode)
│   ├── index.css             Font imports, Tailwind layers, Calm-mode overrides
│   ├── CONTRACTS.md          Store/selector/sim API contract used when screens were built in parallel
│   ├── app/                  Shell and app-wide pieces
│   │   ├── App.tsx               HashRouter route table
│   │   ├── Shell.tsx             Top bar (two variants), rail nav, persona switcher, bell, demo clock, PageHeader, Avatar
│   │   ├── personas.ts           6 demo personas and their home routes
│   │   ├── CommandPalette.tsx    Ctrl/Cmd+K search and actions
│   │   ├── DemoScript.tsx        12-step guided demo panel
│   │   └── amber-logo.png
│   ├── design/               Design system
│   │   ├── tokens.css            Classic and Calm token sets
│   │   └── index.tsx             StageRail, DatePair, WaitingChip, RagDot, KpiTile, ActionCard, Lozenge, Panel, SimulatedTag, button
│   ├── domain/               Pure business logic (no React)
│   │   ├── types.ts              All entity types
│   │   ├── seed.ts               Builds initial state from seed JSON (+ showcase plan, filler)
│   │   ├── generator.ts          Deterministic filler tasks/requests/date changes so live counts equal the deck
│   │   ├── scheduler.ts          Template → dated plan; progress as of today
│   │   ├── rules.ts              Rules engine R1–R7, approver logic, request-date propagation, plan cascade
│   │   ├── gate.ts               Gate checklist, co-approver, stage advance, readiness chips
│   │   ├── metrics.ts            Headline counts, load, live RAG, Tower tiles
│   │   ├── ledger.ts             Days lost, TAT, on-time trend, delivery scorecard
│   │   ├── access.ts             canSeeProject, canEditProject, canSeeLedger, isViewOnly, isDqaApprover
│   │   ├── mom-extractor.ts      VTT parser + regex MOM extraction
│   │   └── mom-upload.ts         Plain-text MOM template parser
│   ├── store/
│   │   ├── store.ts              The single Zustand store: state + ~35 actions, persisted
│   │   ├── selectors.ts          Shared selectors/hooks (KPIs, exceptions, My Day items, heatmap, load)
│   │   └── toast.ts              Separate tiny toast store
│   ├── sim/                  Simulated services
│   │   ├── mailer.ts             sendEmail → store.emails (nothing sent)
│   │   ├── notifications.ts      notify → store.notifications (bell)
│   │   ├── clock.ts              setDate / advanceDays: fires new escalations + 08:30 digest
│   │   ├── jobs.ts               08:30 digest (+ dead reply helpers)
│   │   └── teams.ts              Meetings, agenda, transcript, MOM draft/upload/publish
│   ├── lib/                  dates.ts (date-fns wrappers), prng.ts (mulberry32)
│   └── features/             One folder per screen
│       ├── tower/TowerPage.tsx       #/tower (780 lines)
│       ├── team/TeamPage.tsx         #/team/:teamId
│       ├── myday/MyDayPage.tsx       #/my-day (+ labels.ts)
│       ├── project/                  ProjectsPage, ProjectPage, LeadActions (dialogs)
│       ├── requests/RequestsPage.tsx #/requests
│       ├── ledger/LedgerPage.tsx     #/ledger
│       ├── meetings/                 MeetingsPage, MeetingPage, UploadMom
│       ├── outbox/OutboxPage.tsx     #/outbox
│       ├── export/weeklyExport.ts    CSV + PPTX weekly review
│       ├── debug/DebugPage.tsx       #/debug (developer)
│       └── styleguide/StyleguidePage.tsx  #/styleguide (reference)
└── tests/
    ├── domain.test.ts        Seed/generator, scheduler, rules R1–R6(+R7), propagation, MOM upload, gate, RAG, access
    ├── store.test.ts         Store actions and demo story, gates, overrides, view-only, export tables
    └── e2e/smoke.spec.ts     Route render without console errors + 2 flows
```
Excluded: `node_modules/`, `dist/`, `test-results/`, `playwright-report/`, generated screenshots (`tests/screens*.png`).

---

## 5. Application Architecture

```mermaid
flowchart LR
  subgraph Seed["seed/*.json (read-only)"]
    S1[amber-rd-seed.json]
    S2[rd-cycle-template.json]
    S3[demo transcript .vtt]
  end
  subgraph Domain["src/domain (pure TS)"]
    SEED[seed.ts + generator.ts]
    SCH[scheduler.ts]
    RULES[rules.ts]
    GATE[gate.ts]
    MET[metrics.ts]
    LED[ledger.ts]
    ACC[access.ts]
    MOM[mom-extractor / mom-upload]
  end
  subgraph Store["src/store"]
    ST[(Zustand store\npersist → localStorage)]
    SEL[selectors.ts]
  end
  subgraph Sim["src/sim"]
    MAIL[mailer] --- NOTE[notifications]
    CLK[clock + jobs] --- TEAMS[teams.ts]
  end
  subgraph UI["src/features + src/app + src/design"]
    PAGES[Screens]
  end
  S1 & S2 --> SEED --> ST
  S3 --> TEAMS
  PAGES -- actions --> ST
  ST -- slices --> SEL --> PAGES
  SEL --> RULES & MET & LED
  ST --> SCH & GATE & RULES
  PAGES --> ACC
  PAGES --> Sim --> ST
```

**Key architectural facts**
- **One store, one source of truth.** All screens subscribe to the same store (`src/store/store.ts`). There are **no per-screen mock datasets**. The only static baselines are `deckKpis` (the 13 Oct deck numbers, shown as comparison on the Tower) and the Outbox "email types" catalogue.
- **Every mutation goes through `log()`** (`store.ts:177-181`), which appends to `actionLog` and calls `refreshRag` to recompute the colour of any project the entity belongs to.
- **Exceptions are derived, never stored.** `evaluate(state, demoToday)` (`rules.ts:40-142`) runs on every render that needs it; cleared ones are filtered via `clearedExceptions` (`selectors.ts:263-264`).
- **Simulated view-only guard.** All actions except a FREE list are wrapped by `guard()` (`store.ts:237-244`), which refuses them for the Management persona.
- **Simulated services write into the same store** (emails, notifications, meetings, MOMs). `src/sim/teams.ts` uses `useStore.setState` directly (bypassing `guard`, see §17).
- **Persistence:** whole data state to `localStorage`; any version bump reseeds (`store.ts:749-756`). Reset demo restores the seed but keeps the chosen UI mode (`store.ts:249`).
- **"Today"** is `demoToday` in the store, moved only by the demo clock (`src/sim/clock.ts`).

---

## 6. Route and Screen Inventory

12 routes plus a catch-all (`src/app/App.tsx:30-43`). `/styleguide` and `/debug` render outside the Shell.

| Route | Screen | Source | Intended persona(s) | Purpose | Main data | Key actions (store action) | Actions work? | Persists | Role restriction |
|---|---|---|---|---|---|---|---|---|---|
| `#/tower` | Control Tower | `features/tower/TowerPage.tsx` | R&D head; Management (view) | Exception-first head workspace | `evaluate()` routed to head; KPIs; heatmap; red projects; review tiles; load; portfolio | Decide/approve/accept/push back/bring in/recycle/stop (`decideException`); Add task (`createTask`); New project (`createProject`); Export | Yes (push back on rule exceptions only clears) | Yes | **None on the route**; Stop button head-only (UI + store `store.ts:588`) |
| `#/team/:teamId` | Team page | `features/team/TeamPage.tsx` | Team leader | Team dashboard: projects, to-do, load, waiting, goes-to-head, heatmap, ledger, board | Live tasks, requests, decisions, dateChanges | Add task, New project (lead of own team only); everything else is navigation | Yes (read-mostly) | Yes | Lead bar UI-gated (`LeadActions.tsx:21-27`); unknown team → `/team/rac` (`TeamPage.tsx:37`) |
| `#/my-day` | My Day | `features/myday/MyDayPage.tsx` | Engineer; also leads (routed exceptions, incoming requests); DQA | Personal work list (tasks + owned plan activities) | `selectMyTasks` + `selectMyActivities`; routed exceptions; incoming requests | Done (`completeTask`), Move (`moveForecast`), Waiting on (`setWaitingOn`), Ask head (`raiseAsk`), Quick add (`createTask`), decide routed exceptions | Yes | Yes | Ask hidden for head; no ownership check in store |
| `#/projects` | Projects list | `features/project/ProjectsPage.tsx` | All | Filterable portfolio table | `projects` filtered by `canSeeProject`; open tasks/live requests per project | Filters (local), New project (TEAM_LEADER) | Yes | Filters no | List filtered by `canSeeProject` |
| `#/projects/:id` | Project detail | `features/project/ProjectPage.tsx` | Lead, head, owner, members | Plan by stage, gate panel, meetings, status override | `project.plan`, decisions, meetings | Reassign activity (`assignActivity`), +Task, Build plan (`instantiateProjectPlan`), Mark deliverable done (`completeTask`), Request gate (`requestGate`), RAG override (`requestRagOverride`/`clearRagOverride`), Schedule meeting | Yes (see PARTIAL items) | Yes | Page guarded by `canSeeProject` ("Not on this project"); edits by `canEditProject` / `useLeadTeam` (UI only) |
| `#/requests` | Requests | `features/requests/RequestsPage.tsx` | Requester and receiving teams; R&D on behalf of offline departments | Request queue + detail drawer | `requests`, linked task/activity | Acknowledge, Commit, Move commitment, Accept, Counter, Mark delivered, Confirm received / not, Comment | Yes, **except commit after counter (silent fail)** | Yes | **None**; role per request computed in UI (`RequestsPage.tsx:189-192`). **Not in the rail nav.** |
| `#/ledger` | Delay ledger | `features/ledger/LedgerPage.tsx` | Head, team leaders, Management | Every date change; days lost by reason/department; disputes; scorecard | `dateChanges`, `requests` | Filters (URL), Dispute (`disputeChange`) | Yes | Filters in URL; disputes yes | `canSeeLedger` (HEAD/TL/management); others see an empty header |
| `#/meetings` | Meetings | `features/meetings/MeetingsPage.tsx` | All | Week view + list; schedule dialog | `meetings`, `moms` | Schedule & send invite (`sim/teams.scheduleMeeting`) | Yes (simulated Teams) | Yes | None |
| `#/meetings/:id` | Meeting detail | `features/meetings/MeetingPage.tsx`, `UploadMom.tsx` | Organiser | Agenda → simulate end → transcript → draft MOM → publish | meeting, transcript, MOM | Simulate end, Draft MOM, Upload MOM, edit MOM, Publish MOM (creates tasks) | Yes (simulated) | Yes (every keystroke) | None |
| `#/outbox` | Outbox | `features/outbox/OutboxPage.tsx` | Presenter | All simulated emails + a catalogue of 9 email types | `emails` + generated samples | Filters (URL) | Read-only | — | None (all personas see all emails) |
| `#/debug` | Debug | `features/debug/DebugPage.tsx` | Developer | Live vs deck counts, exceptions, raw state | whole store | Reset demo | Yes | Yes | None; unlinked |
| `#/styleguide` | Styleguide | `features/styleguide/StyleguidePage.tsx` | Developer/designer | Token and component reference | static | UI mode toggle | Yes | Yes | None; unlinked |
| `*` | Home redirect | `App.tsx:19-22` | — | Redirects to persona home (`personas.ts`) | — | — | — | — | — |

**Navigation entry points:** rail (Tower, Team, My Day, Projects, Meetings, Delay ledger [gated], Outbox; `Shell.tsx:331-386`), Command palette (Ctrl/Cmd+K, includes Requests), in-page links, bell notifications, demo script steps. `#/requests` is reachable only via palette, links and notifications.

**Modal / drawer interfaces:** New project, Add task (`LeadActions.tsx`, Radix Dialog 600 px); Raise request dialog (**exists but unused**, `LeadActions.tsx:253-335`); Schedule meeting (Radix Dialog); Request drawer (non-modal Radix Dialog 560 px); My Day sheets Ask / Move / Waiting on (hand-rolled, `MyDayPage.tsx:300-552`); Status override popover (Radix Popover); Persona menu (Radix DropdownMenu); Command palette (Radix Dialog); Export menu.

---

## 7. Role and Permission Matrix

### 7.1 Role model
- **Role enum** (`types.ts:4`): `HEAD`, `TEAM_LEADER`, `ENGINEER`, `DEPT_LEAD`.
- **Derived roles** (`access.ts:72-74`): *Management viewer* = person in team `management`; *DQA approver* = `DEPT_LEAD` in team `dqa`.
- **Team kinds** (`types.ts:16`): `model` (RAC, CAC, Ducts, APWD), `support-rnd` (Structure, Electronics, Lab), `cross-functional` (Sourcing, DQA, Plant PPC, Stores, Costing, Cycle, Management), `external` (Supplier, Customer). Cross-functional and external teams **do not log in** (client Q17); R&D records their steps "on behalf" (`rules.ts:13-24`).
- **Seed population:** 1 HEAD, 9 TEAM_LEADER, 9 DEPT_LEAD, 54 ENGINEER.
- **Personas** (`app/personas.ts:2-9`): R&D head (Mahender), RAC team leader (Satbir), RAC engineer (Jatin), Electronics software lead (Dhiraj, TEAM_LEADER), DQA approver, Management (view only).
- **Not modelled:** Project Incharge (exists only as an owner-assignment slot in the scheduler, `scheduler.ts:22-35`), System Administrator, separate Supporting Department Member login.

**Selection mechanism:** persona dropdown in the top bar → `setPersona(id)` then navigate to the persona's home (`Shell.tsx:237-278`). No credentials. Also "View as" in the Command palette. This is simulated authentication (OUT_OF_SCOPE for real auth).

### 7.2 Matrix (as implemented)

Legend: ✅ allowed and offered in UI · 🟡 allowed by UI on some screens only · 👁 read-only · ⛔ hidden/refused · (S) store also enforces

| Capability | Head | Team leader (own team) | Team leader (other team) | Engineer | DEPT_LEAD (e.g. DQA) | Management |
|---|---|---|---|---|---|---|
| Landing page | Tower | Team page | — | My Day | My Day | Tower |
| See all projects (`canSeeProject`) | ✅ | ✅ | 👁 | Only projects they are on | ✅ (DQA) / member rule (others) | 👁 |
| Edit project (`canEditProject`): gate request, RAG override, Build plan, mark deliverable | ✅ | ✅ | ⛔ | ⛔ (unless owner) | ⛔ | ⛔ (S) |
| Reassign plan activity / +Task on plan / Add task on project | ⛔ (UI uses `useLeadTeam`, head excluded) | ✅ | ⛔ | ⛔ | ⛔ | ⛔ (S) |
| Create project | ✅ (Tower) | ✅ | ✅ for own team | 🟡 via `#/tower` button (no gate on that page) | 🟡 via `#/tower` | ⛔ (S) |
| Create task / assign | ✅ | ✅ | ✅ | ✅ quick-add for self; 🟡 via `#/tower` for others | 🟡 | ⛔ (S) |
| Move own forecast with reason | ✅ | ✅ | ✅ | ✅ | ✅ | ⛔ (S) |
| Decide head-inbox exceptions | ✅ | 🟡 if they open `#/tower` | 🟡 | 🟡 | 🟡 | ⛔ (S) |
| Stop a project | ✅ (S) | ⛔ (S) | ⛔ | ⛔ | ⛔ | ⛔ |
| Gate co-approval | — | CE/Proto/Tooling | — | — | DV/PP/MP (DQA) | ⛔ |
| Request actions (ack/commit/move/deliver) | 👁 | ✅ as requester or receiver | as requester/receiver | ✅ any engineer of receiving team can commit | ✅ for own department | ⛔ (S) |
| Delay ledger (`canSeeLedger`) | ✅ | ✅ | ✅ | ⛔ | ⛔ (yet told to dispute there) | 👁 |
| Dispute a booking | — | ✅ (if booked team's leader) | ✅ | ⛔ | ⛔ (cannot reach ledger) | ⛔ |
| Schedule meeting / publish MOM | ✅ | ✅ | ✅ | ✅ | ✅ | **✅ (bypasses guard)** |

### 7.3 Direct URL access
Routes have **no guards** (`App.tsx:32-43`). Any persona can open any route:
- `#/tower` always shows the **head's** inbox (`TowerPage.tsx:147-155`) and its action buttons to whoever is viewing; actions succeed (only Stop and the Management guard are re-checked in the store).
- `#/projects/:id` shows "Not on this project" if `canSeeProject` fails (`ProjectPage.tsx:30-38`).
- `#/ledger` shows only a header "Team leads and above." (`LedgerPage.tsx:17-19`).
- `#/requests` shows all requests of all teams to everyone, including requests on projects `canSeeProject` would hide.

### 7.4 Limitations (POC framing)
Server-side enforcement is OUT_OF_SCOPE. Within the POC the limitations that matter are **inconsistency and demo dead ends**, not security: role checks live in screens (`useLeadTeam`, `canEditProject`, `isHead`) rather than in one simulated permission layer, so the same capability is allowed on one screen and missing on another (e.g. head cannot reassign activities but can create projects; DQA cannot open the ledger it is notified about).

---

## 8. Existing Data Models

All types in `src/domain/types.ts`. Dates are ISO `yyyy-MM-dd` strings. Persistence for every entity: the Zustand store → `localStorage` (OUT_OF_SCOPE for a database). IDs: seed ids (e.g. `prj-rac-01`, `tsk-011`, `req-001`) and runtime ids `${prefix}-u${seq}` from `nextId` (`store.ts:170-174`); meetings/MOMs use `mtg-/mom-${length+1}` (`sim/teams.ts:55,91,104`).

| Entity | Exists? | Source | Key fields | Relationships | Status values | Created / updated by |
|---|---|---|---|---|---|---|
| **Team** (incl. departments) | Yes | `types.ts:13-18` | id, name, kind, leaderId | leader → Person | — | Seed only |
| **Person** (User) | Yes | `types.ts:20-32` | id, name, teamId, title, role, level, reportsTo, email (fake), deckOverdue?, deckNoTasksLogged? | → Team, → Person (reportsTo) | role enum | Seed only |
| **Role** | As enum + derived | `types.ts:4`, `access.ts` | — | — | HEAD/TEAM_LEADER/ENGINEER/DEPT_LEAD | — |
| **Project** | Yes | `types.ts:34-51` | id, name, teamId, customer, stage, onHold, nextMilestone(+Date), rag, ownerId, templateId?, plan?, trackStep?, stopped?, ragOverride? | → Team, → Person (owner), embeds PlanActivity[] | stage: CE/PROTO/DV/PP/MP/TOOLING/INFRA/ON_HOLD; rag green/amber/red | Seed; `createProject` (`store.ts:700`); gate decisions; RAG refresh |
| **Mother project** | Implicit | — | No separate entity; "mother milestone" = `Project.nextMilestoneDate` (R2) | — | — | — |
| **Model / Product** | No | — | Product appears only inside project names/customers | — | — | — |
| **Stage** | As enum | `types.ts:3,9` | `RAIL_STAGES` CE→MP; `TRACK_STEPS` for TOOLING/INFRA (`types.ts:54-57`) | — | — | — |
| **Milestone** | As fields | `Project.nextMilestone/Date` | Only the *next* milestone is stored | — | — | Gate advance (`gate.ts:35-49`) |
| **Project template** | Yes (one) | `types.ts:315-347`, `seed/rd-cycle-template.json` | templateId, stageOrder, stages → subStages → activities (plannedDays, dependencyTeam, parallelWith, responsibility, ownership, kind) | instantiated into Project.plan | — | Seed only |
| **Activity** (PlanActivity) | Yes | `types.ts:59-76` | activityId, sNo, name, stage, subStage, kind, ownerId?, dependencyTeam?, plannedDays, baselineStart, baselineEnd, committedEnd, forecastEnd, actualEnd?, status, requestId? | embedded in Project; → Request | TaskStatus | `scheduleTemplate`; `moveForecast('activity')`; `completeTask`; `assignActivity`; propagation |
| **Task** | Yes | `types.ts:83-100` | id, title, teamId, projectId?, stage?, ownerIds[], size, status, waitingOn?, baselineDate, committedDate, forecastDate, doneDate?, lastUpdatedAt, source, momId? | → Team, → Project, → Person[], → Request (via waitingOn), → Mom | OPEN/IN_PROGRESS/BLOCKED/DONE | `createTask`, `updateTask`, `completeTask`, `moveForecast`, `setWaitingOn`, request delivery |
| **Subtask** | No | — | — | — | — | — |
| **Deliverable** | Implicit | `gate.ts:4` | = plan activities with kind `approval` or `documentation` in the current stage | — | via activity status | `completeTask` |
| **Support Request** (cross-dept blocker) | Yes | `types.ts:118-138` | id, fromTeamId, toId, toKind, title, blocks, projectId?, taskId?, activityId?, raisedById, raisedAt, status, requestedDate, committedDate, plannedTatDays, deliveredAt?, receivedAt?, comments[], history[] | → Team ×2, → Project, → Task, → Activity | OPEN/ACKNOWLEDGED/COMMITTED/ACCEPTED/DONE/REJECTED (REJECTED never set) | `createRequest` and lifecycle actions (`store.ts:370-515`) |
| **Dependency / Blocker** | Via Task.waitingOn + Request | `types.ts:78-81` | WaitingOn = HEAD \| TEAM/DEPT(id, requestId) \| NOTE | — | — | `setWaitingOn` |
| **Activity predecessor** | Implicit | `rules.ts:162-181` | Sequential order within a plan only (`cascadePlan`); template `parallelWith` is carried but unused | — | — | — |
| **Date revision** (DateChange) | Yes | `types.ts:142-155` | id, entity (task/request/activity), entityId, field (forecast/committed), from, to, reasonCode, note?, attributedTo?, byId, at, dispute? | → entity, → Team (attributedTo) | dispute OPEN/UPHELD/REJECTED | `change()` (`store.ts:206-215`), propagation, cascade, seed/generator |
| **Delay event** | = DateChange with days > 0 | `ledger.ts:16-29` | — | — | — | — |
| **Reason code** | Yes | `types.ts:271-275` | code, label, system? | — | 8 seed + 4 client (BIS_CERT, TOOLING, FIRMWARE, RESOURCE_LEAVE) + 3 system | Seed (`seed.ts:183-187`) |
| **Approval / Decision** ("ask") | Yes | `types.ts:157-184` | id, teamId, title, ask, raisedById, kind, status, raisedOn, outcome?, taskId?, proposedDate?, projectId?, stage?, changeId?, lessons?, approverId?, coApprovedBy?, skipStage?, rag? | → Task, → Project, → DateChange, → Person (approver) | PENDING/DECIDED/PUSHED_BACK; kind DECISION/INPUT/APPROVAL/DATE_EXTENSION/INVOLVE/SUPPORT/ESCALATION/GATE | `raiseAsk`, `requestGate`, `requestRagOverride`, `disputeChange`, `decideException`/`decideDecision` |
| **Escalation** (Exception) | Derived, not stored | `types.ts:239-248`, `rules.ts:40-142` | id, ruleId R1–R7, entityId, teamId, title, detail, since, routedToId | → any entity | cleared via `clearedExceptions` | `evaluate()` |
| **Escalation rule** | Yes (config) | `types.ts:277-281`, `Settings` `types.ts:292-301` | thresholds r1SlipDays=7, r4StaleDays=14 (+3, +7), r5LoadPct=120, r5WeeklyCapacity=10, r6AckWorkingDays=2, amberWithinDays=5 | — | — | Seed; `updateSettings` exists but **no UI** |
| **Notification** | Yes | `types.ts:250-260` | id, at, toId, text, kind, relatedId?, link?, read? | → Person | read flag | `notify`, `markNotificationsRead` |
| **Email** (simulated) | Yes | `types.ts:225-235` | id, at, toIds, ccIds, subject, html, kind, relatedId?, replied? | → Person[] | kinds DIGEST/ASSIGNMENT/REQUEST/COMMITMENT/REMINDER/ESCALATION/MOM/INVITE/WEEKLY | `sendEmail` |
| **Meeting** | Yes | `types.ts:198-212` | id, title, scope{projectId, stage, taskId}, organiserId, attendeeIds, start, durationMin, recurrence, teamsJoinUrl, agenda[], status, transcript?, momId? | → Project, → Person[], → Mom | SCHEDULED/ENDED | `sim/teams.ts` |
| **Meeting action** (MOM) | Yes | `types.ts:214-223` | id, meetingId, status, points[], decisions[{text, sourceLine}], actions[{text, ownerId, dueDate, sourceLine, taskId}], publishedAt?, upload? | → Meeting, actions → Task | DRAFT/PUBLISHED | `draftMom`, `uploadMom`, `updateMom`, `publishMom` |
| **Workload** | Derived | `metrics.ts:46-61` | load points per person per week | — | — | `personLoad` |
| **Lab** | Seed only | `types.ts:262-269` | id, name, sepBookedPct, sepLossHours, octPlannedTests | — | — | **Not used by any screen** |
| **Deck KPI** | Seed snapshot | `types.ts:283-290` | per-team 13 Oct numbers | → Team | — | Seed only |
| **Action log** | Yes | `types.ts:305-312` | id, at, byId, action, entityId, note | — | — | `log()` |
| **Settings** | Yes | `types.ts:292-301` | see Escalation rule | — | — | Seed |

**Validation** lives in store actions: reason required for every date move (`store.ts:304`), note required for TEST_FAIL/DESIGN_CHANGE (`:308-309`), reason required for request re-commit (`:414-415`), note required for push back/recycle/stop (`:585`), owner required for reassign (`:586`), gate only when checklist ready and none pending (`:546`), RAG override needs a note (`:562`). Form-level validation (required title, min dates) lives in the screens.

---

## 9. Entity Relationship Diagram

```mermaid
erDiagram
  TEAM ||--o{ PERSON : "has members"
  PERSON ||--o| TEAM : "leads (leaderId)"
  TEAM ||--o{ PROJECT : owns
  PERSON ||--o{ PROJECT : "owner (ownerId)"
  TEMPLATE ||--o{ PROJECT : "instantiated as plan"
  PROJECT ||--o{ PLAN_ACTIVITY : "embeds plan[]"
  PERSON ||--o{ PLAN_ACTIVITY : "ownerId"
  TEAM ||--o{ PLAN_ACTIVITY : "dependencyTeam"
  PROJECT ||--o{ TASK : "projectId (optional)"
  TEAM ||--o{ TASK : teamId
  PERSON }o--o{ TASK : "ownerIds[]"
  TASK ||--o| REQUEST : "waitingOn.requestId / request.taskId"
  PLAN_ACTIVITY ||--o| REQUEST : "requestId / request.activityId"
  TEAM ||--o{ REQUEST : "fromTeamId"
  TEAM ||--o{ REQUEST : "toId (team or department)"
  REQUEST ||--o{ REQUEST_COMMENT : comments
  REQUEST ||--o{ HISTORY_EVENT : history
  DATE_CHANGE }o--|| TASK : "entity=task"
  DATE_CHANGE }o--|| REQUEST : "entity=request"
  DATE_CHANGE }o--|| PLAN_ACTIVITY : "entity=activity (projectId:activityId)"
  DATE_CHANGE }o--o| TEAM : "attributedTo"
  DATE_CHANGE }o--|| REASON_CODE : reasonCode
  DECISION }o--o| TASK : taskId
  DECISION }o--o| PROJECT : "projectId (GATE / APPROVAL)"
  DECISION }o--o| DATE_CHANGE : "changeId (dispute)"
  PERSON ||--o{ DECISION : "raisedById / approverId"
  MEETING }o--o| PROJECT : "scope.projectId"
  MEETING ||--o| MOM : momId
  MOM ||--o{ TASK : "actions[].taskId (on publish)"
  PERSON ||--o{ NOTIFICATION : toId
  PERSON }o--o{ EMAIL : "toIds/ccIds"
  EXCEPTION }o--|| TASK : "derived (R1,R3,R4,R7)"
  EXCEPTION }o--|| PLAN_ACTIVITY : "derived (R1,R2,R7)"
  EXCEPTION }o--|| DECISION : "derived (R3)"
  EXCEPTION }o--|| REQUEST : "derived (R6)"
  EXCEPTION }o--|| PERSON : "derived (R5), routedToId"
```

**Duplicated, disconnected or inconsistent data**
- **Task vs PlanActivity are two parallel work models.** Activities exist only on projects with a plan (seeded: `prj-rac-01` only; plus any project created or "Build plan"-ed in the session). My Day merges both (`selectors.ts:96-112`), but Team to-do, Team project table and Projects list count tasks only (`TeamPage.tsx:142-143,217`, `ProjectsPage.tsx:36-49`). "+ Task" from a plan row creates a task **not linked** to the activity (`store.ts:273-277` has no activityId).
- **Project RAG is stored and only recomputed for touched projects** (`store.ts:183-196`, `metrics.ts:63-65`): 53 of 60 seed projects can keep a seeded colour that disagrees with `liveRag`.
- **Decision→task link is partly heuristic:** seed decisions have no `taskId`; on DECIDE, same-team tasks waiting on the head are cleared by **title-prefix match** (`store.ts:650-653`).
- **Two definitions of an "open" request:** `isRequestLive` excludes ACCEPTED (`selectors.ts:317`); RequestsPage `isActive` counts ACCEPTED as active (`RequestsPage.tsx:171`).
- **Two "needs head" counts:** domain `needsHead` excludes co-approver steps (`metrics.ts:38-40`); Team page "With R&D head" includes them (`TeamPage.tsx:120-121`).
- **Two actual-TAT formulas:** plan table (`ProjectPage.tsx:288-289`) vs `plannedVsActualTat` (`ledger.ts:51`).
- **Request history text format mismatch:** `commitRequest` writes `"15 Oct → 20 Oct (CODE)"` (`store.ts:422`); the drawer parses `"YYYY-MM-DD -> YYYY-MM-DD (CODE)"` (`RequestsPage.tsx:199`), so "booked to" never renders for runtime re-commits.
- **Template activity count:** the seed template has 137 activities (`seed/rd-cycle-template.json`); the client's activity workbook (`R&D Cycle Team Project Workflow activity.xlsx`, outside the repo) has 104 three-level activities. How the 137 were derived is UNVERIFIED and worth confirming with the client.
- **Lab capacity seed (`labs`) is loaded but never displayed.**

---

## 10. Existing Business Workflows

Persistence for every workflow below: Zustand store → `localStorage` (simulated persistence; real DB OUT_OF_SCOPE). Error handling, unless noted: actions return `false`/`undefined` on invalid input; most screens show a toast on success only and give **no feedback on refusal**.

| ID | Workflow | Status | Trigger / entry | Rules and state changes | Downstream | Source |
|---|---|---|---|---|---|---|
| A | Project creation | INTERACTIVE | TL/Head → New project dialog (Tower, Team, Projects) | Owner forced to team leader; CE end = start + 75 WD; full 137-activity plan; baseline = committed = forecast; RAG `green` | Engineers notified + one email; navigate to project | `LeadActions.tsx:79-155`, `store.ts:700-724`, `scheduler.ts:44-114` |
| B | Project assignment | PARTIAL | Engineers picked at creation; no later edit of team/owner | Engineers rotate over "Team member" activities | — | `scheduler.ts:29-35,76` |
| C | Stage creation | INTERACTIVE (template) | Implicit in A / "Build plan" | Stage windows from template working days | — | `scheduler.ts:51-61` |
| D | Activity generation | INTERACTIVE | A, or "Build plan from template" (`instantiateProjectPlan`) | Activities sized proportionally to plannedDays inside the stage window; progress applied as of today | — | `scheduler.ts:63-127`, `store.ts:688-698` |
| E | Task creation | INTERACTIVE | Add task (TL/Head), Quick add (My Day), MOM publish, gate conditions/recycle, bring-in | baseline = committed = forecast = due; status OPEN | Assignee notified + emailed (if not self) | `store.ts:267-289` |
| F | Engineer allocation | INTERACTIVE | Plan row Owner select (lead of project team) | Sets activity owner | Notification + email | `ProjectPage.tsx:183-195`, `store.ts:737-746` |
| G | Task status update | PARTIAL | Only via Done, Waiting-on (BLOCKED), delivery (IN_PROGRESS) | No explicit "start / in progress" control | — | `store.ts:291-301,346-368` |
| H | Task completion | INTERACTIVE | My Day "Done"; gate "Mark done" | DONE + doneDate/actualEnd; RAG refresh; Undo restores status but **not doneDate** | Done-today panel; load; on-time trend data | `MyDayPage.tsx:88-94`, `store.ts:297-301` |
| I | Dependency creation | PARTIAL | Waiting-on / request link only; no activity-to-activity dependencies | Plan order is the only predecessor logic | Cascade on move | `rules.ts:162-181` |
| J | Cross-department request | INTERACTIVE (lifecycle) / PARTIAL (raising) | Raised only via My Day "Waiting on" (or `createTask({waitingOn})`); **TL "Raise request" dialog unused** | See state diagram below | Lead notified + emailed; R6 if not acknowledged in 2 WD | `store.ts:346-515`, `RequestsPage.tsx:311-484` |
| K | Blocker reporting | INTERACTIVE | My Day "Waiting on" Department / Team / Person / Head | TEAM/DEPT → request + BLOCKED; HEAD → R3; NOTE → note only | Heatmap, waiting counts | `MyDayPage.tsx:410-488` |
| L | Forecast date revision | INTERACTIVE | My Day "Move" (tasks and owned activities) | Reason required; attribution; note required for TEST_FAIL/DESIGN_CHANGE which raises an approval to the head; activity moves cascade later activities | Booked lead notified; R1/R2/R7 re-evaluated; banner lists new exceptions | `store.ts:303-344`, `rules.ts:162-181` |
| M | Committed date revision | INTERACTIVE | (1) Date extension ask → approver; (2) Head "Accept date" on R1/R2; (3) request re-commit | Approver = team lead, or head if past milestone or project red (client Q13); self-approval by approver is immediate | Two ledger entries per extension | `rules.ts:31-38`, `store.ts:217-225,517-539,665-681` |
| N | Approval workflows | INTERACTIVE | Asks: decision, input, approval, date extension, involve, support, gate, RAG override, dispute | PENDING → DECIDED / PUSHED_BACK; routed to approver or head | Notification + email to raiser and their lead | `store.ts:517-686` |
| O | Stage gate closure | INTERACTIVE | Gate tab → Request gate (checklist complete) | Co-approver first (TL in CE/Proto/Tooling, DQA in DV/PP/MP), then head; Go / conditional Go / skip / Hold / Recycle / Stop | Stage advance + next milestone; tasks for conditions/rework | `gate.ts`, `store.ts:541-557,584-634`, `ProjectPage.tsx:378-491` |
| P | Escalation generation | SIMULATED (derived) | Continuous `evaluate()`; demo clock moves notify + email new exceptions | R1–R7 (§13) | Head/lead/owner inboxes | `rules.ts:40-142`, `sim/clock.ts:10-28` |
| Q | Workload calculation | INTERACTIVE | Derived | S=1, M=2, L=4 points; activities count 1 pt; capacity 10/week; overdue carries over | Load bars; R5 | `metrics.ts:46-61`, `selectors.ts:159-167` |
| R | Notification generation | SIMULATED | Side effect of actions; 08:30 digest on clock move / button | Bell per persona; digest per person with open work | Outbox | `store.ts:255-265`, `sim/jobs.ts:16-40` |
| S | Meeting action tracking | SIMULATED → INTERACTIVE | Schedule → simulate end → draft MOM → publish | Regex extraction of decisions/actions/owners/dates; publish creates tasks (source `mom`) | MOM actions tile on Tower; agenda of later meetings | `sim/teams.ts`, `domain/mom-extractor.ts` |
| T | Reporting and exports | PARTIAL | Tower Export menu / palette | 4 tables (projects, blockers, days lost, reviews due); "Excel" is CSV; PPTX first 15 rows per table | Browser download | `features/export/weeklyExport.ts` |
| — | Reminders before due date | STATIC | REMINDER emails exist only as Outbox catalogue samples | — | — | `OutboxPage.tsx:215,221` |
| — | Project hold / restart / termination | PARTIAL | Hold via gate push-back; Stop via head | **No un-hold or un-stop action**; `ON_HOLD` seed projects can never progress | — | `store.ts:623-632`, `gate.ts:29-32` |

### 10.1 Request lifecycle (implemented)

```mermaid
stateDiagram-v2
  [*] --> OPEN: setWaitingOn / createRequest\n(lead notified + emailed)
  OPEN --> ACKNOWLEDGED: acknowledgeRequest (receiver)
  ACKNOWLEDGED --> COMMITTED: commitRequest(date)
  ACKNOWLEDGED --> ACCEPTED: commitRequest on behalf of offline dept
  COMMITTED --> ACCEPTED: acceptRequest (requester)
  COMMITTED --> ACKNOWLEDGED: counterRequest (requester)\n⚠ committedDate kept → next commit needs a reason → silent fail
  COMMITTED --> COMMITTED: re-commit (reason + attribution)\n→ DateChange + propagation
  ACCEPTED --> COMMITTED: re-commit (needs re-acceptance)
  COMMITTED --> DONE: deliverRequest (task/activity unblocked)
  ACCEPTED --> DONE: deliverRequest
  DONE --> COMMITTED: confirmDelivery(not received) → task re-blocked
  DONE --> [*]: confirmDelivery(received)
  note right of OPEN: R6 fires after 2 working days\n(receiving lead + raising lead)
  note right of DONE: REJECTED exists in the type but is never set
```

### 10.2 Forecast move with propagation (implemented)

```mermaid
flowchart TD
  A[Engineer: My Day → Move] --> B{Reason picked?}
  B -- no --> X[Submit disabled / store refuses]
  B -- yes --> C{TEST_FAIL or DESIGN_CHANGE?}
  C -- yes, no note --> X
  C -- yes, with note --> D[raiseAsk APPROVAL → head\n'design change after freeze' if DV/PP/MP]
  C -- no --> E
  D --> E[DateChange forecast from→to\nreason + attributedTo + byId]
  E --> F{Entity}
  F -- task --> G[task.forecastDate updated]
  F -- activity --> H[activity.forecastEnd updated\ncascadePlan pushes following activities\neach logged WAITING_DEPT]
  G & H --> I[log → refreshRag → liveRag]
  I --> J[evaluate: R1 slip > 7d? R2 past milestone? R7?]
  J --> K[Head / lead inbox updates\nbooked department lead notified]
```

### 10.3 Stage gate (implemented)

```mermaid
sequenceDiagram
  actor TL as Team lead (or head)
  participant P as ProjectPage Gate tab
  participant S as Store
  actor CO as Co-approver (TL or DQA)
  actor H as R&D head (Tower)
  TL->>P: Mark gate deliverables done (completeTask)
  TL->>P: Request gate (+lessons, optional skip)
  P->>S: requestGate(projectId)
  S->>S: checklist ready? none pending? not stopped?
  S->>S: raiseAsk(GATE, approverId = co-approver unless raiser is co-approver)
  S-->>CO: notification + email (R3 routed to approverId)
  CO->>S: decideException(DECIDE) — co-approve
  S-->>H: "Gate ready for you"
  H->>S: Go / Conditional go / Hold / Recycle / Stop
  alt Go
    S->>S: advanceStage (twice if skip); next milestone = max committedEnd of next stage
  else Conditional go
    S->>S: advanceStage + task "Gate conditions…" (+5 WD)
  else Hold
    S->>S: project.onHold = true
  else Recycle
    S->>S: rework task (+10 WD, size L); stage unchanged
  else Stop (head only)
    S->>S: stopped + onHold; milestone cleared (terminal)
  end
  S-->>TL: notification + email with outcome
```

### 10.4 Meeting → MOM → tasks (simulated)

```mermaid
flowchart LR
  A[Schedule meeting\nauto agenda snapshot\nsimulated Teams link] --> B[Simulate: meeting ended\nloads the one seed VTT]
  B --> C[Draft MOM\nregex: 'Decision:' / 'Action for X:'\nowner by role words, due by date phrases]
  B --> C2[or Upload .txt/.md MOM template]
  C & C2 --> D[Edit decisions/actions\nowner required to publish]
  D --> E[Publish MOM]
  E --> F[createTask per action source=mom\n+ follow-up task per dated decision]
  E --> G[MOM email to attendees\nnotifications]
  F --> H[Tasks on owners' My Day\nMOM actions tile on Tower]
```

---

## 11. Cross-Role Data Flow

All screens read one store, so the architecture **can** support every cross-role interaction the client expects. The table shows what happens today.

| Action | Source screen | Affected screen(s) | Actual behaviour | Persistence | Status |
|---|---|---|---|---|---|
| TL assigns a task | Team / Project / Tower → Add task | Engineer My Day; Team to-do; KPIs; load | Appears immediately in the engineer's My Day (`selectMyTasks`) with notification + email. If assignee is from another team, task keeps the *assigning* team's `teamId` | localStorage | INTERACTIVE |
| TL assigns a plan activity | Project plan → Owner | Engineer My Day | Shows on My Day; **not** on Team to-do or project table | localStorage | PARTIAL |
| Engineer completes a task | My Day | Project RAG, KPIs, Team to-do, load | RAG recomputed for that project; counts update | localStorage | INTERACTIVE |
| Engineer completes an activity | My Day / Gate tab | Gate checklist, plan, RAG | Checklist and plan update; next gate unlocks when all deliverables done | localStorage | INTERACTIVE |
| Engineer raises a blocker | My Day → Waiting on dept | Requests queue; receiving lead's My Day; heatmap; Team waiting panel | Request created; lead notified + emailed; task BLOCKED | localStorage | INTERACTIVE |
| Forecast slips > 7 days | My Day → Move | Team lead inbox (My Day); head inbox if project red | R1 exception appears | derived | INTERACTIVE |
| Forecast passes milestone | My Day → Move | Project owner + head inbox | R2 exception; project RAG → red | derived | INTERACTIVE |
| Is the milestone recalculated? | — | — | **No.** Milestone date is fixed until a gate Go; only RAG and exceptions react | — | PARTIAL |
| Head decides an ask | Tower | Raiser (bell + email), raiser's lead (cc), Team page "Goes to head" | Status visible on Team page; raiser notified; linked task stops waiting on head | localStorage | INTERACTIVE |
| Head pushes back a **rule** exception (R1/R2/R4/R6/R7) | Tower | — | Exception cleared and logged; **note reaches nobody** | localStorage | PARTIAL |
| Receiving dept commits a date | Requests | Requester's task + linked activity + downstream plan; ledger | Forecast moved to commit + 1 WD, cascaded, attributed | localStorage | INTERACTIVE |
| Request delivered | Requests | Linked task/activity | `waitingOn` cleared, BLOCKED → IN_PROGRESS | localStorage | INTERACTIVE |
| Dashboard metrics | all | — | Calculated from live state (`metrics.ts`); only the "13 Oct deck" comparison is a seed snapshot; initial tasks are generated so live counts equal the deck at reset | — | INTERACTIVE |
| Browser refresh | — | — | State survives (localStorage) | yes | INTERACTIVE |
| Across browser sessions / users | — | — | Per browser only; no sync | — | OUT_OF_SCOPE |
| Separate mock datasets per screen | — | — | None, except the Outbox email-type catalogue (`OutboxPage.tsx:195-238`) | — | — |

---

## 12. Manufacturing Domain Logic

| Topic | Implementation | Formula / hard-coded values | Status | Source |
|---|---|---|---|---|
| CE, Proto, DV, PP, MP | Enum + rail; template days CE 75, Proto 105, DV 66, PP 34, MP 4 (working days) | From client activity sheet | INTERACTIVE | `types.ts:3,9`, template |
| Stage-specific activity templates | One template (`RD-CYCLE-AC-v1`), 137 activities with kind, dependency team, responsibility | Kinds: task, testing, documentation, material, review, approval, witness, handover, design, follow-up | INTERACTIVE | `seed/rd-cycle-template.json` |
| Templates per product type / variants | — | — | MISSING (client left Q blank) | — |
| Tooling / infra workflow | Simpler track steps: Tooling Design → Trial → Approval; Infra Plan → Execute → Commission | No plan, no checklist, gate always "ready" | INTERACTIVE | `types.ts:54-57`, `gate.ts:9-14,35-41` |
| Laboratory workflow | Lab is a team; `labs` capacity seed unused | — | STATIC (data only) | `seed`, `types.ts:262` |
| Mother / supporting projects | No entity; R2 uses the project's next milestone as "mother milestone" | — | PARTIAL | `rules.ts:83-91` |
| Mandatory deliverables | Gate items = current-stage activities of kind `approval`/`documentation`; tick only | No file/evidence | PARTIAL | `gate.ts:4-14` |
| Stage skipping | Checkbox when a stage exists after the next; head approval; Go advances twice | — | INTERACTIVE | `gate.ts:27`, `store.ts:548,620` |
| Stage merging | — | — | MISSING | — |
| Gate approvals | Co-approver by stage then head | TL: CE/PROTO/TOOLING; DQA: DV/PP/MP; INFRA none | INTERACTIVE | `gate.ts:23-24` |
| Parallel activities | Template `parallelWith` carried, unused; plan is strictly sequential within a stage | — | MISSING | `scheduler.ts:63-95` |
| Activity predecessors | Implicit order; `cascadePlan` pushes later activities while they overlap | next = prev.forecastEnd + 1 WD; stops at first DONE or later activity | PARTIAL | `rules.ts:162-181` |
| Dependency management | Request linked to task/activity; propagation | commit later than forecast → forecast = commit + 1 WD | INTERACTIVE | `rules.ts:183-212` |
| Milestone planning | Only next milestone per project | After Go: max committedEnd of next-stage activities | PARTIAL | `gate.ts:43-48` |
| Baseline / committed / forecast / actual | All four on activities; baseline/committed/forecast/done on tasks | Created equal; forecast moves with reason; committed moves only via approval/accept | INTERACTIVE | `types.ts:59-100` |
| Date revision reasons | Required; 8 seed + 4 client + 3 system codes | TEST_FAIL/DESIGN_CHANGE need a note and head approval | INTERACTIVE | `store.ts:303-316` |
| Delay attribution | `attributedTo` on every forecast change; dispute by booked lead | Days lost = calendar days of later moves; cascade moves each counted (inflation) | INTERACTIVE | `ledger.ts:16-29` |
| Project health (RAG) | `liveRag` | Override wins; on hold keeps; red if any open task/current-stage activity forecast > next milestone; amber if within 5 WD of it or anything overdue; else green. **Only for touched projects** | PARTIAL | `metrics.ts:66-77`, `store.ts:183-196` |
| Critical milestone impact | R2 + RAG; rollups show worst slip | No critical-path analysis | PARTIAL | `TowerPage.tsx:547-588` |
| Resource allocation / capacity | Load points per week | S1/M2/L4, activity 1, capacity 10, R5 at 120% for 2 weeks | INTERACTIVE | `metrics.ts:46-61`, `rules.ts:116-129` |
| Hold and restart | Hold via gate push-back; restart only by a later Go | No explicit un-hold; `ON_HOLD` seed stage has no exit | PARTIAL | `store.ts:623-625`, `gate.ts:29-32` |
| Termination | Stop (head only, note) | Terminal; no reopen | INTERACTIVE | `store.ts:630-632` |
| Design freeze | Changes after Proto (stage DV/PP/MP) flagged "after design freeze" | — | INTERACTIVE | `store.ts:313` |
| Readiness chips | Regex on activity names: Samples, Parts & material, BOM, Customer approval | — | INTERACTIVE (heuristic) | `gate.ts:52-65` |

**Visual vs functional:** `StageRail`, heatmap, portfolio board and readiness chips are visual summaries of real state. Workload, RAG, exceptions, propagation, gating and ledger are functional logic.

---

## 13. Existing Business Rules

| Rule ID | Description | Trigger | Conditions | Action | Source | Status |
|---|---|---|---|---|---|---|
| R1 | Slip beyond committed | evaluate | forecast − committed > 7 calendar days (`r1SlipDays`) | Exception to team lead; also head if project red | `rules.ts:75-82` | INTERACTIVE |
| R2 | Past mother milestone | evaluate | not on hold; forecast > project.nextMilestoneDate; tasks always, activities only in current stage | Exception to project owner **and** head | `rules.ts:83-91` | INTERACTIVE |
| R3 | Waiting on head / pending ask | evaluate | task waitingOn HEAD without a pending ask; or any PENDING decision | Exception to head or `approverId` | `rules.ts:94-102` | INTERACTIVE |
| R4 | Stale item | evaluate | open task not updated ≥ 14 days | Owner; ≥ 17 days team lead; ≥ 24 days also head | `rules.ts:104-114` | INTERACTIVE (detection); decide = dismiss only |
| R5 | Overload | evaluate | load > 120% of 10 pts in each of last 2 full weeks | Team lead (leaders → head) | `rules.ts:116-129` | INTERACTIVE (detection); decide = dismiss only |
| R6 | Request not acknowledged | evaluate | status OPEN > 2 working days | Receiving lead + raising lead | `rules.ts:131-140` | INTERACTIVE (detection); decide = dismiss only |
| R7 | Overdue and not re-forecast | evaluate | forecast = committed and < today − 2 days | Team lead; "Nudge" notifies owner | `rules.ts:68-74` | INTERACTIVE |
| BR-DATE-1 | No silent date change | moveForecast | reason code required; date must differ | Refuse | `store.ts:304,319,330` | INTERACTIVE |
| BR-DATE-2 | Test fail / design change loop | moveForecast | TEST_FAIL or DESIGN_CHANGE | Note required; approval ask to head | `store.ts:307-316` | INTERACTIVE (tasks/activities only, not request re-commits) |
| BR-DATE-3 | Committed date approver | raiseAsk DATE_EXTENSION | head if new date > next milestone or project red; else team lead | Route ask; approver's own ask is self-approved | `rules.ts:31-38`, `store.ts:523-531` | INTERACTIVE |
| BR-DATE-4 | Accept new date | decideException ACCEPT_DATE | R1/R2 on task or activity | committed := forecast, DateChange `ACCEPTED_NEW_DATE` | `store.ts:665-681` | INTERACTIVE |
| BR-REQ-1 | Re-commit needs reason | commitRequest | committedDate exists and differs | Refuse without reason; DateChange on request | `store.ts:414-419` | INTERACTIVE (⚠ also triggers after counter) |
| BR-REQ-2 | Propagation | commitRequest | committed > linked forecast | forecast := commit + 1 WD; cascade; attributed | `rules.ts:183-212` | INTERACTIVE |
| BR-REQ-3 | On behalf of offline department | ack/commit/deliver | receiver is cross-functional/external and actor is requester side | Commit becomes ACCEPTED; delivery auto-confirmed; history notes "entered by R&D" | `rules.ts:13-24`, `store.ts:421-426,451-457` | INTERACTIVE |
| BR-REQ-4 | Delivery unblocks | deliverRequest | — | task waitingOn cleared, BLOCKED → IN_PROGRESS; activity BLOCKED → IN_PROGRESS | `store.ts:455-456` | INTERACTIVE |
| BR-GATE-1 | Gate readiness | requestGate | all current-stage approval/documentation activities DONE; none pending; not stopped | Create GATE ask | `gate.ts:9-14`, `store.ts:546` | INTERACTIVE |
| BR-GATE-2 | Co-approver first | requestGate/decide | stage-based co-approver ≠ raiser | Co-approve then head | `store.ts:549-551,590-599` | INTERACTIVE |
| BR-GATE-3 | Stop is head-only | decideException STOP | role HEAD + note | Project stopped | `store.ts:588` | INTERACTIVE |
| BR-GATE-4 | Push back / recycle / stop need a note | decideException | — | Refuse without note | `store.ts:585` | INTERACTIVE |
| BR-RAG-1 | Live RAG | log() | see §12 | Recompute touched projects | `metrics.ts:66-77` | PARTIAL |
| BR-RAG-2 | RAG override | requestRagOverride | head: immediate; others: approval ask | Override wins in liveRag; clear needs no approval | `store.ts:559-577` | INTERACTIVE |
| BR-LOAD-1 | Load points | personLoad | S1/M2/L4; activity 1; due by week end and not done | — | `metrics.ts:46-61` | INTERACTIVE |
| BR-ROLE-1 | View only | guard | persona in team `management` | Refuse non-FREE actions with toast | `store.ts:237-244` | PARTIAL (bypassed by `sim/teams.ts`) |
| BR-VIS-1 | Project visibility | canSeeProject | head/TL/management/DQA all; others if member/owner/assignee | Filter list / block detail | `access.ts:78-86` | PARTIAL (UI only; Requests ignores it) |

**Conflicting or inconsistent rules**
- Client's PDF lists 5 escalations; questionnaire says "all 6 kept"; code has 7 (R7 added). Source of truth UNVERIFIED (see §21).
- Push back means "reply to raiser" for asks but "silently dismiss" for rule exceptions.
- R4/R5/R6 have no meaningful resolution action (only dismiss), although their exceptions appear in inboxes.
- Re-commit-needs-reason rule collides with the counter flow, producing a silent failure.
- "Open request" and "needs head" have two definitions each (§9).
- R2 routes both to the owner and the head (two exceptions per slip), while the client principle is "only exceptions travel up".

---

## 14. UI/UX Audit

Source-based unless marked **[seen]** (rendered screenshot in this session).

### 14.1 By persona

**R&D Head (Tower)** **[seen]**
- ✅ Exception-first: four action cards (Decisions & input, Approvals & gates, Date extensions, Involve people) plus "Waiting on other teams" and the inbox are above the fold; KPI strip, load and portfolio are collapsed under "Full numbers…".
- ✅ Decisions take one click (Go / Approve / Accept date); push back takes two clicks and a note; an exception row shows the date-change trail and linked MOM decisions, explaining *why*.
- ⚠ Inbox order is rule ID then age (`TowerPage.tsx:152`), **not milestone impact**.
- ⚠ Density: 5 cards + inbox + 2 side panels + 4 review panels; review panels compete with the inbox.
- ⚠ R4/R5/R6 rows offer actions that only dismiss.

**Team Lead (Team page + My Day)** **[seen]**
- ✅ Projects with stage rail, to-do with Today/Week/Month/All, member load with "no tasks logged", waiting-on-others, goes-to-head, heatmap, team ledger: mirrors the client's per-team mock-ups (client PDF pages 2–8).
- ⚠ The Team page is **read-only**; the lead's own decisions live in My Day, so the lead works across two screens.
- ⚠ Plan activities are invisible in to-do and project counts.
- ⚠ Raising a cross-department request has no lead-facing entry point (dialog unused).
- ✅ Capacity visible; ✅ New project and Add task are 2–3 clicks.

**Engineer (My Day)**
- ✅ Knows what to do today: grouped Overdue / Due today / This week with red edge on overdue.
- ✅ Done = 1 tap; Move with reason = 3 taps (quick +1d/+3d/+7d chips, attribution prefilled); Waiting on department = 2 taps.
- ✅ Phone frame simulation (`?phone=1`).
- ⚠ Undo window 8 s; Undo leaves `doneDate`.
- ⚠ Count cards are capped at 3, so a lead with routed items and requests loses Overdue/Due/Week cards (`MyDayPage.tsx:112`).
- ✅ No management reports visible to engineers (ledger hidden).

**Supporting department (Requests)**
- ✅ Incoming queue, required vs committed date, TAT, stepper, "what this unblocks"; acknowledge + commit = 3 clicks; move commitment ≈ 5 clicks with reason and attribution.
- ✅ Offline departments are handled by R&D "on behalf" with explicit labels.
- ⚠ Requests page is not in the navigation rail.
- ⚠ Commit after a counter silently fails.
- ⚠ DEPT_LEAD is told to dispute bookings on a ledger they cannot open.

### 14.2 Cross-screen evaluation

| Criterion | Assessment |
|---|---|
| Information hierarchy | Strong on Tower and My Day; Project page is dense (plan + gate + meetings tabs, 622-line file) |
| Visual density | High on Tower and Team; acceptable for a 1440 px desktop demo |
| Navigation complexity | Low (7 rail items + palette); Requests hidden from the rail |
| Discoverability | Command palette (Ctrl+K) and Demo script help; Debug/Styleguide unlinked (fine) |
| Primary/secondary actions | Clear on exception rows and requests; Team page lacks primary actions |
| Interactions for common workflows | Engineer updates 1–3 taps; supporting dept 3–5 clicks; head 1–2 clicks |
| Empty states | Present on most lists; missing on Blocker heatmap and Team project table; Ledger has a duplicated contradictory empty text (`LedgerPage.tsx:293`) |
| Loading states | Not needed (synchronous local state) |
| Error states | Mostly absent: refused actions give no feedback (e.g. commit after counter); export failures uncaught |
| Responsive behaviour | **None**: 2 responsive classes in the whole codebase; fixed grids (`grid-cols-[1fr_420px]`, `grid-cols-6`), fixed modals (600/560 px). Desktop-first only |
| Accessibility | Good: `aria-pressed`, `aria-label`s, focus rings, status text beside colour. Gaps: clickable `<tr>` without keyboard access (Projects, Requests, heatmap), tabs without tabpanel/arrow keys, hand-rolled My Day sheet without focus trap, nested button inside `role=button` (`ProjectPage.tsx:234-260`), placeholder-only inputs, faint "All clear" text (~2.4:1) |
| Colour consistency | Token-only colours; two modes (Classic, Calm). Calm was reviewed by REESE this session and its must-fix items were addressed (`6f7a2ba`). Remaining hard-coded `rgba` overlays and PPTX hex values follow Classic ink |
| Typography | Consistent scale (body 13, table 12, title, KPI 28); Styleguide copy still describes Classic font/colours |
| Spacing | Consistent card/padding system; KPI strips joined in Calm |
| Component consistency | Several local duplicates of Lozenge/Panel/Dialog/Toast (§15) |
| Redundant information | KPI numbers appear in action cards, KPI strip and team hovers; "needs head" computed two ways |
| Unnecessary metrics | "13 Oct deck" comparison is useful only for the first demo minute |
| Onboarding / guidance | Demo script panel (12 steps; step 9 stale), persona homes, banners; descriptive texts were deliberately removed from screens (commit `be7a9b5`) |
| Task detail drawer / inline editing | **Missing**: no task detail view; tasks are edited only via My Day sheets; plan activities cannot be moved from the plan |
| Interactive timeline / Gantt | **Missing**: plan is a table by stage; no timeline view |

---

## 15. Component Inventory

### 15.1 Design system (`src/design/index.tsx`, all pure, no store access)

| Component | Line | Props | Used in | Responsibility | Notes / limitations |
|---|---|---|---|---|---|
| `cx` | 7 | clsx | 15 files | class merge | — |
| `StageRail` | 25 | stage, trackStep, onHold, size | Projects, Project, Team, Styleguide | CE→MP or track steps indicator | Own RAIL/RAIL_LABEL duplicating `RAIL_STAGES` and `STAGE_LABEL` |
| `DatePair` | 80 | committed, forecast | Project, Team, Requests, My Day, Tower, Styleguide | committed→forecast with slip badge | — |
| `WaitingChip` | 109 | to, onClick, title | Project, Tower, Team, My Day, Styleguide | "⟶ Department" chip | Doc comment says violet (Calm is blue) |
| `RagDot` / `RAG_LABEL` | 131/135 | rag, showLabel | Projects, Project, Tower, Team | status dot + label | — |
| `KpiTile` | 175 | label, value, delta, goodWhen, spark, tone, hint, onClick | Tower, Ledger, Styleguide | KPI with delta pill, sparkline | `Sparkline` private |
| `ActionCard` | 221 | n, title, sub, icon, tone, onClick, href, compact | Tower, Team, My Day | "do this" count card | `href` is a raw `<a>`; disabled at 0 |
| `SimulatedTag` | 201 | label | Meetings, Outbox, Shell, Styleguide | marks faked integrations | Missing on a few simulated surfaces (§17) |
| `button()` / `Button` | 251/254 | variant | `button()` in 5 features; `Button` styleguide only | button classes | `Button` effectively unused |
| `Lozenge` | 266 | tone | Project, Ledger, Styleguide | status tag | Under-used; many local copies |
| `Panel` | 272 | title, actions | Team, Tower, Styleguide | titled card | Under-used |

### 15.2 Shared components living in feature/app files

| Component | Defined | Used by | Store-bound | Comment |
|---|---|---|---|---|
| `PageHeader`, `Avatar` | `app/Shell.tsx:389,280` | 10 pages | No | Belong in design system |
| `ExceptionRow` | `TowerPage.tsx:364` | Tower, My Day | Yes (20+ subscriptions) | ~170 lines; My Day depends on Tower file |
| `BlockerHeatmap` | `TowerPage.tsx:625` | Tower, Team | Yes | Reused with team filter |
| `PortfolioBoard` | `TowerPage.tsx:710` | Tower, Team | Yes | Reused with team filter |
| `NewProjectButton`, `AddTaskButton`, `useLeadTeam` | `LeadActions.tsx:79,159,21` | Tower, Team, Projects, Project | Yes | Dialogs |
| `RaiseRequestButton` | `LeadActions.tsx:255` | **nowhere** | Yes | Dead |
| `StatusPill` | `RequestsPage.tsx:27` | Requests, Project | No | Lozenge copy |
| `StatusBadge`, `btn`, `btnPrimary`, `STAGE_LABEL` | `MeetingsPage.tsx:15-17,159` | Meeting, UploadMom, LeadActions | No | Primitives exported from a feature page |
| `CommandPalette`, `DemoScriptPanel`, Persona menu, Bell, Toasts | `app/*` | Shell | Yes | App chrome |

### 15.3 Duplicates that could be consolidated (not done)
- **Lozenge-like:** `StatusBadge`, MOM draft/published badges, agenda kind tag, Outbox `Chip`/`KindTag`, `StatusPill`, Project `StatusTag`.
- **Panel-like:** `SectionHead` (Team), `Section` (Styleguide), many `section.card + h2`.
- **Dialogs:** Radix markup duplicated in MeetingsPage and LeadActions `Modal`; My Day `Sheet` hand-rolled.
- **Toast:** My Day local banner duplicates `store/toast.ts`.
- **Field/primary class strings** repeated per file; Shell duplicates TopBar/Rail/clock for Classic vs Calm.
- **Stage label lists** in `ProjectsPage.tsx:14-17`, `LeadActions.tsx:18`, `ProjectPage.tsx:376`, `gate.ts`, `design/index.tsx`.

**Libraries:** Radix imported: dialog, dropdown-menu, popover, hover-card, tabs. Installed but unused: accordion, checkbox, collapsible, label, radio-group, scroll-area, select, separator, slot, switch, toast, toggle-group, tooltip, visually-hidden. recharts: Ledger only. No Gantt, timeline, Kanban library (portfolio board is a hand-built column layout).

**Counts:** 12 design-system exports + 10 shared cross-feature components = **22 reusable components**.

---

## 16. Feature Maturity Matrix

| # | Feature | Status | Evidence |
|---|---|---|---|
| 1 | Persona switching and role landing pages | SIMULATED | `Shell.tsx:237-278`, `personas.ts` |
| 2 | Head exception inbox (R1–R7) with decisions | INTERACTIVE | `TowerPage.tsx:302-534`, `store.ts:584-686` |
| 3 | Push back on rule-based exceptions | PARTIAL | clears only (`store.ts:661-669,683`) |
| 4 | R4 / R5 / R6 resolution | PARTIAL | dismiss only |
| 5 | Action cards and KPI strip (live, vs deck baseline) | INTERACTIVE | `selectors.ts:116-129` |
| 6 | Team dashboard | PARTIAL | read-only; plan activities not counted |
| 7 | My Day: done, move with reason, waiting on, ask head, quick add | INTERACTIVE | `MyDayPage.tsx`, `store.ts` |
| 8 | Undo completion | PARTIAL | `doneDate` not cleared |
| 9 | Phone-frame My Day | SIMULATED | `MyDayPage.tsx:28-55` |
| 10 | Projects list and filters | INTERACTIVE | `ProjectsPage.tsx` |
| 11 | New project from template | INTERACTIVE | `store.ts:700-724` |
| 12 | Plan view by stage and activity reassignment | INTERACTIVE | `ProjectPage.tsx:197-339` |
| 13 | Move activity dates from the plan | MISSING | only via My Day for the owner |
| 14 | "+ Task" from an activity | PARTIAL | task not linked to activity |
| 15 | Gate checklist, request, co-approval, Go/conditional/skip/hold/recycle/stop | INTERACTIVE | `gate.ts`, `store.ts:541-634` |
| 16 | Restart from hold / un-stop / exit `ON_HOLD` | MISSING | — |
| 17 | Deliverable evidence (files, sign-off) | PARTIAL | tick only |
| 18 | Automatic project RAG | PARTIAL | live only for touched projects |
| 19 | RAG override with approval | INTERACTIVE | `store.ts:559-577` |
| 20 | Raise request from TL dialog | MISSING (UI dead) | `LeadActions.tsx:253-335` unused |
| 21 | Waiting-on → request | INTERACTIVE | `store.ts:346-368` |
| 22 | Request lifecycle (ack, commit, accept, deliver, confirm) | INTERACTIVE | `store.ts:404-482` |
| 23 | Counter-proposal → re-commit | PARTIAL (defect) | `store.ts:498-506` + `RequestsPage.tsx:366` |
| 24 | Commit propagation and plan cascade | INTERACTIVE | `rules.ts:162-212` |
| 25 | On-behalf recording for offline departments | INTERACTIVE | `rules.ts:13-24` |
| 26 | Request history detail ("booked to") | PARTIAL (defect) | `RequestsPage.tsx:199` vs `store.ts:422` |
| 27 | Delay ledger, filters, charts | INTERACTIVE | `LedgerPage.tsx` |
| 28 | Booking dispute | INTERACTIVE | `store.ts:484-496,611-615` |
| 29 | Delivery scorecard | INTERACTIVE | `ledger.ts:84-99` |
| 30 | Planned vs actual TAT, on-time trend screens | MISSING (domain + tests exist) | `ledger.ts:42-79` |
| 31 | Team load / capacity, R5 | INTERACTIVE | `metrics.ts:46-61` |
| 32 | Meeting scheduling (Teams) | SIMULATED | `sim/teams.ts:53-74` |
| 33 | Auto agenda | SIMULATED (snapshot) | `sim/teams.ts:21-39` |
| 34 | Transcript and MOM extraction | SIMULATED | `mom-extractor.ts` |
| 35 | MOM upload | SIMULATED | `mom-upload.ts`, `UploadMom.tsx` |
| 36 | Publish MOM → tasks | INTERACTIVE | `sim/teams.ts:129-155` |
| 37 | Outbox (all emails) | SIMULATED | `OutboxPage.tsx` |
| 38 | Notification bell | SIMULATED | `Shell.tsx:288-329` |
| 39 | 08:30 digest | SIMULATED (manual / clock trigger) | `sim/jobs.ts:16-40` |
| 40 | Due-date reminders, weekly summary email | STATIC (samples only) | `OutboxPage.tsx:215,221,233` |
| 41 | Escalation emails on clock moves | SIMULATED | `sim/clock.ts:10-28` |
| 42 | Demo clock | INTERACTIVE | `sim/clock.ts`, `Shell.tsx` |
| 43 | Reset demo (deterministic) | INTERACTIVE | `store.ts:249` |
| 44 | Demo script panel | INTERACTIVE (step 9 stale) | `DemoScript.tsx` |
| 45 | Command palette | INTERACTIVE | `CommandPalette.tsx` |
| 46 | PowerPoint export | INTERACTIVE | `weeklyExport.ts:44-59` |
| 47 | Excel export | PARTIAL (CSV) | `weeklyExport.ts:38-41` |
| 48 | Classic / Calm UI modes | INTERACTIVE | `tokens.css`, `App.tsx:26` |
| 49 | Simulated role permissions | PARTIAL | UI-only, inconsistent (§7) |
| 50 | Management view-only | PARTIAL | meeting functions bypass guard |
| 51 | Escalation threshold settings UI | MISSING | `updateSettings` has no UI |
| 52 | Task detail drawer / inline edit | MISSING | — |
| 53 | Plan timeline / Gantt | MISSING | — |
| 54 | Templates per product type / project variants | MISSING | — |
| 55 | Lab capacity view | STATIC (seed only, not shown) | `labs` unused |
| 56 | Responsive layouts | MISSING | 2 responsive classes in codebase |
| 57 | Real auth, backend, DB, Graph/Teams/Outlook/AQMS/Teamcenter, multi-user sync | OUT_OF_SCOPE | `POC_BUILD_PLAN.md §12` |

**Counts (57 rows):** INTERACTIVE 23 · SIMULATED 10 · PARTIAL 12 · STATIC 2 · MISSING 9 (including 1 "UI dead") · OUT_OF_SCOPE 1 group · UNVERIFIED 0.
(Some rows carry a qualifier; the count uses the primary label.)

---

## 17. Technical Debt and Risks

Framed for a frontend POC: P0 = can break or embarrass a live demo; P1 = undermines a key client journey or cross-role consistency; P2 = maintainability / inconsistency; P3 = polish.

| # | Priority | Finding | Impact | Location |
|---|---|---|---|---|
| 1 | P0 | Commit after a counter-proposal silently fails (counter keeps `committedDate`; plain commit then needs a reason) | Live demo of negotiation dead-ends with no feedback | `store.ts:498-506`, `RequestsPage.tsx:366`, `store.ts:414-415` |
| 2 | P0 | The 5 `ON_HOLD` seed projects (`prj-rac-09`, `prj-cac-09`, `prj-duct-04`, `prj-structure-08`, `prj-structure-09`) can never request a gate or leave hold | Clicking into them shows a stuck project | `gate.ts:29-32`, `scheduler.ts:123` |
| 3 | P0 | Any persona opening `#/tower` can act on the head's inbox | Persona-switch demo can contradict "only the head decides" | `TowerPage.tsx:147-155` |
| 4 | P1 | Task vs activity split: Team to-do, project table and Projects list ignore activities; "+Task" not linked to activity | Lead assigns work that does not appear on the lead's own page | `TeamPage.tsx:142-143,217`, `ProjectsPage.tsx:36-49`, `store.ts:273-277` |
| 5 | P1 | RAG live only for touched projects | Portfolio colours can contradict the rules shown | `store.ts:183-196`, `metrics.ts:63-65` |
| 6 | P1 | Push back on rule exceptions reaches nobody; R4/R5/R6 only dismiss | Head action without visible consequence | `store.ts:661-669` |
| 7 | P1 | Raise-request dialog unused; leads cannot raise requests directly | Priority #1 business capability lacks a lead entry point | `LeadActions.tsx:253-335`, `store.ts:726-735` |
| 8 | P1 | DEPT_LEAD notified to dispute on the ledger but excluded from it | Dead-end journey | `store.ts:212-213`, `access.ts:96-99` |
| 9 | P1 | Requests page absent from rail; Requests ignore project visibility | Key screen hard to find; visibility inconsistency | `Shell.tsx:337-345`, `RequestsPage.tsx` |
| 10 | P1 | Meeting functions bypass the view-only guard; `publishMom` stores `taskId:false` and still emails | Management persona can change data | `sim/teams.ts:62,77-79,93,113,136` |
| 11 | P1 | No undo/restart for Hold and Stop | Irreversible demo actions (Reset needed) | `store.ts:623-632` |
| 12 | P2 | Request history "booked to" never shown (format mismatch) | Accountability trail incomplete | `RequestsPage.tsx:199`, `store.ts:422` |
| 13 | P2 | Gate history shows Recycle and Stop as "Hold" | Misleading history | `ProjectPage.tsx:479-480` |
| 14 | P2 | Undo leaves `doneDate`; Management-refused actions still show success banners / UI emails | Inconsistent state after demo actions | `MyDayPage.tsx:88-94,277`, `RequestsPage.tsx:323-331,356,459,474` |
| 15 | P2 | Business logic in UI (grouping, counts, TAT, closed-by-string, email side effects in Requests) | Screens disagree; harder restructuring | listed in §20 |
| 16 | P2 | Duplicate definitions: open request, needs head, actual TAT, stage labels | Counts differ by screen | §9 |
| 17 | P2 | Cascaded moves each counted as full days lost | Ledger totals inflated | `rules.ts:162-181` + `ledger.ts:16-29` |
| 18 | P2 | Oversized files and whole-store subscriptions (`useStore()`), `evaluate()` re-run on every change | Re-render cost grows with data; hard to change | TowerPage 780, store 758, MyDay 635, ProjectPage 622, RequestsPage 524; `selectors.ts:306-310` |
| 19 | P2 | Ledger "Since 13 Oct" uses constant, not store `demoToday` | Wrong period after clock moves | `LedgerPage.tsx:36,85` |
| 20 | P2 | Email HTML interpolates unescaped user text, rendered with `dangerouslySetInnerHTML` | Local self-XSS via uploaded MOM text; Teams link in emails is a real outbound URL | `OutboxPage.tsx:185`, `sim/teams.ts:66-69,144-151` |
| 21 | P2 | Every simulated meeting uses the same MHI transcript; agenda is a snapshot; weekly recurrence display-only | Realism breaks if a second meeting is demoed | `sim/teams.ts:2,21-39,82-85` |
| 22 | P2 | No responsive layout | Breaks below ~1280 px | throughout |
| 23 | P3 | Dead code: reply helpers, `RaiseRequestButton`, `Button`, REJECTED status, `plannedVsActualTat`/`onTimeTrend` UI | Noise | `sim/jobs.ts:43-86`, etc. |
| 24 | P3 | 14 unused Radix packages; `@testing-library/*` unused | Install weight | `package.json` |
| 25 | P3 | Stale copy: Demo script step 9 (reply buttons), Styleguide (Classic font/violet), README persona table (Sourcing Lead, Dhiraj → Requests) differs from `personas.ts` | Presenter confusion | `DemoScript.tsx:34`, `StyleguidePage.tsx:34,49`, `README.md` |
| 26 | P3 | IDs from array length for meetings/MOMs | Safe only while nothing is deleted | `sim/teams.ts:55,91,104` |
| 27 | P3 | Test gaps: no direct tests for `extractMom`/`parseVtt`/`resolveDate`; Playwright covers 3 routes | Regressions undetected | `tests/` |
| 28 | P3 | `SimulatedTag` missing on uploaded-file panel, Draft CTA, ProjectMeetings, Tower "also schedule a meeting" | Breaks the project rule that every fake integration is tagged | `MeetingPage.tsx:187-213`, `ProjectPage.tsx:548+`, `TowerPage.tsx:517-527` |

Not counted as debt (intentional): no backend, DB, auth, server-side permissions, real email/Teams, multi-user sync.

---

## 18. Requirement Gap Analysis

**Sources.** Confirmed client requirements come from documents read in this session that are **held outside the repository**: (a) *R&D workflow.pdf* (Mahender's overview for team leaders, 13 Oct 2026, 8 pages); (b) *R&D Cycle Team Project Workflow activity.xlsx* (the stage/activity cycle); (c) *Rnd_questionnaire (1).docx*, client answers received 26 Nov 2026 (summarised in project notes; Q-numbers cited in code comments). In-repo: `POC_BUILD_PLAN.md` and code comments referencing client Q-numbers.

| # | Capability | Intended (source) | Existing implementation | Status | Missing for the POC experience | Business impact | Relevant files | Priority |
|---|---|---|---|---|---|---|---|---|
| 1 | Exception-first HOD workspace | Only exceptions reach the head (PDF p1; Q-goal 3) | Tower inbox, 7 rules, one-click decisions | INTERACTIVE | Order by milestone impact; route guard; meaningful R4/R5/R6 actions | Core promise; strong | `TowerPage.tsx`, `rules.ts` | P1 |
| 2 | Team Lead workspace | Team dashboard per PDF pp2–8 | Team page mirrors mock-up; decisions in My Day | PARTIAL | Actions on the Team page; activities in to-do; raise request | Lead journey split across screens | `TeamPage.tsx` | P1 |
| 3 | Engineer My Day | "5 min a day", phone (PDF p1; Q laptop first, phone second) | My Day + phone frame | INTERACTIVE | Task detail view; start/in-progress | Strong | `MyDayPage.tsx` | P2 |
| 4 | Supporting dept requests | R&D enters dates for departments (Q17) | Requests + on-behalf | INTERACTIVE | Rail entry; counter fix | Priority #1 capability | `RequestsPage.tsx`, `rules.ts:13-24` | P0 (defect) |
| 5 | Shared project and task data | One list (PDF p1) | One store | INTERACTIVE | Unify tasks and activities | Consistency | `store.ts`, `selectors.ts` | P1 |
| 6 | Manufacturing stage templates | CE/Proto/DV/PP/MP + activity sheet (xlsx); tooling simpler (Q7); per-product template (blank) | One template, tooling/infra tracks | PARTIAL | Product-type templates (client to confirm); Project Incharge role | Realism | `rd-cycle-template.json`, `scheduler.ts` | P2 |
| 7 | Cross-dept blockers with committed date | Q priority 1 | Waiting-on → request → commit → propagate | INTERACTIVE | Lead "raise request" entry | Core | `store.ts:346-482` | P1 |
| 8 | Baseline, committed, forecast | Committed stays; slip shown (PDF p1) | All present | INTERACTIVE | Timeline view | Core | `types.ts` | P2 |
| 9 | Date revision history | No silent changes (Q goal 2) | Every change logged with reason/attribution | INTERACTIVE | Request history display defect | Core | `store.ts:206-215`, `LedgerPage.tsx` | P2 |
| 10 | Delay ledger | Q first-release priority | Ledger + disputes + scorecard | INTERACTIVE | TAT and on-time trend views; DEPT_LEAD access; cascade double counting | Accountability | `LedgerPage.tsx`, `ledger.ts` | P2 |
| 11 | Rule-based escalations | 5 rules (PDF p1); "all 6 kept", R4 head after 7 more days, R6 also informs raising TL (Q) | R1–R7 with those Q changes | INTERACTIVE | Settings UI; resolution actions | Core | `rules.ts` | P1 |
| 12 | Dependency-based milestone forecasting | Consultant recommendation | Cascade inside a plan; RAG reacts; milestone not recalculated | PARTIAL | Forecast milestone from activities; parallel paths | Explains *why* late | `rules.ts:162-212`, `gate.ts` | P2 |
| 13 | Stage gate approvals | Head approves all; TL or DQA by stage; Recycle/Stop; skip needs head (Q) | Implemented | INTERACTIVE | History labels; restart from hold | Core | `gate.ts`, `store.ts` | P1 |
| 14 | Mandatory deliverables | Deliverables differ per stage; tick vs file left blank (Q) | Tick on approval/documentation activities | PARTIAL | Evidence placeholder (simulated upload) if client wants files | Credibility | `gate.ts:4-14` | P2 |
| 15 | Team capacity | Load per person, balanced weekly (PDF p1) | Load points, R5 | INTERACTIVE | Capacity planning view over weeks | Useful | `metrics.ts` | P3 |
| 16 | Notifications and reminders | Reminder at 08:30 (PDF p1); reminders (Q goal 5) | Bell, digest, escalation emails | SIMULATED / PARTIAL | Due-date reminders are samples only; digest manual | Medium | `sim/jobs.ts`, `OutboxPage.tsx` | P2 |
| 17 | Meeting action tracking | MOM automation next (Q goal 6) | Schedule → MOM → tasks | SIMULATED | Per-meeting transcripts; agenda refresh | Wow factor | `sim/teams.ts` | P3 |
| 18 | Management reporting | Weekly review alongside deck (Q) | Tower tiles + CSV/PPTX | PARTIAL | Real .xlsx (client asked "Excel"); trend charts | Weekly review fit | `weeklyExport.ts` | P2 |
| 19 | Role-based permissions | Management view-only; DQA approver; visibility by team/TL/head (Q) | Simulated in UI + guard | PARTIAL | One consistent simulated permission layer; route guards | Demo credibility | `access.ts`, `store.ts:237-244` | P1 |
| 20 | Excel and PowerPoint exports | Q | PPTX yes; Excel as CSV | PARTIAL | `.xlsx` (would need a library; dependency choice) | Client expectation | `weeklyExport.ts` | P2 |

**Confirmed client requirements vs recommendations vs open questions**
- *Confirmed (client documents):* items 1, 2, 3, 4, 7, 8, 9, 10, 11, 13, 15, 16, 17, 18, 19, 20, the stage cycle, tooling simpler stages, on-behalf recording, roles Management and DQA.
- *Consultant recommendations (not client-stated):* dependency-based milestone forecasting, inbox ordering by milestone impact, timeline view, task detail drawer, threshold settings UI, unified task/activity model.
- *Unresolved (client left blank or contradictory):* see §21.

---

## 19. Reusable Existing Assets

**Five most valuable**
1. **Rules engine and propagation** (`src/domain/rules.ts`): pure, tested, configurable thresholds; R1–R7, approver routing, commit propagation and plan cascade.
2. **Single persisted store with logged actions** (`src/store/store.ts`): one mutation path that logs, notifies, emails and refreshes RAG; makes cross-role consistency achievable.
3. **Template scheduler** (`src/domain/scheduler.ts` + `seed/rd-cycle-template.json`): client's real activity cycle turned into dated, owned plans.
4. **Delay ledger domain** (`src/domain/ledger.ts` + `DateChange` model): reason-coded, attributed, disputable history with ready-but-unused TAT and on-time trend functions.
5. **Deterministic demo harness**: seed + PRNG + generator that matches the client's own 13 Oct numbers, demo clock, Reset, Demo script.

Also preserve: gate logic (`gate.ts`), access helpers (`access.ts`), design tokens and the two UI modes, `ExceptionRow`, `DatePair`, `StageRail`, `WaitingChip`, MOM extractor/upload, the request drawer's stepper and "what this unblocks", Vitest suite (48 tests).

---

## 20. Areas Requiring Restructuring

1. **Unify work items.** Treat tasks and plan activities as one "work item" view for every screen (My Day already does via `selectMyActivities`); link "+Task" to its activity.
2. **One simulated permission layer.** Move `useLeadTeam` / `canEditProject` / `isHead` / route decisions into a single `can(persona, action, entity)` helper used by screens *and* store actions; add route guards that redirect to the persona's home.
3. **Move UI business logic to `src/domain`:** Tower grouping/rollups/primary-action tree (`TowerPage.tsx:136-141,412-433,547-588`), Team counts and windows (`TeamPage.tsx:86-89,120-121,142-143,209-215`), project stats (`ProjectsPage.tsx:36-49`), plan stage state and actual TAT (`ProjectPage.tsx:214-231,288-290,389,391-397`), request roles/default tab/active definition and **email side effects** (`RequestsPage.tsx:52,171-172,189-192,323-331`), CE preview (`LeadActions.tsx:107-108`).
4. **Decompose oversized screens:** TowerPage (780), MyDayPage (635), ProjectPage (622), RequestsPage (524); move `ExceptionRow`, `BlockerHeatmap`, `PortfolioBoard`, `PageHeader`, `Avatar`, `btn*` into shared component folders.
5. **Narrow store subscriptions** and memoise `evaluate()` once per state change instead of per component.
6. **Make RAG fully derived** (compute for every project, not only touched ones).
7. **Close lifecycle gaps:** restart from hold, reopen stopped, exit `ON_HOLD`, request rejection, counter flow.
8. **Route all simulated services through guarded store actions** (meetings/MOMs) and escape email HTML.

---

## 21. Open Questions and Assumptions

| # | Question | Why it matters | Current assumption in code |
|---|---|---|---|
| 1 | Which escalation list is authoritative: PDF (5), questionnaire ("all 6 kept"), or code (7)? | Inbox noise for the head | 7 rules (R7 added) |
| 2 | Is **Project Incharge** a role? The activity sheet names it owner of every stage and ~44 activities | Ownership and routing | Mapped to first engineer / team leader |
| 3 | Amber threshold "X days" (left blank) | RAG colour | 5 working days (`seed.ts:66`) |
| 4 | Team leads' view of other teams: read-only or none (blank) | Visibility | Read-only |
| 5 | Ledger visibility (blank) | DEPT_LEAD disputes | TL and above |
| 6 | Deliverables: tick or file (blank) | Gate credibility | Tick |
| 7 | Template per product type (blank) | Realism | One template |
| 8 | How the template's 137 activities relate to the workbook's 104 | Plan accuracy | UNVERIFIED |
| 9 | Positioning vs the client's own plan to move to Microsoft Planner + Power BI (PDF p1 roadmap, Dec–Jan) | What the POC must prove that Planner cannot | Not addressed in product |
| 10 | Should push back on a rule exception notify the owner/lead? | Head action consequence | Silent dismiss |
| 11 | Should committed-date changes need both TL and head sign-off when past milestone? | Approval chain | One approver (`rules.ts:26-30` ponytail note) |
| 12 | Is calm theme's use of G-ONE tokens acceptable under the "do not copy other client portals" rule? | Design compliance | G-ONE treated as Genessence's own design system (UNVERIFIED) |

---

## 22. Recommended Investigation Order

1. Confirm open questions 1, 2 and 9 with the client (they change the head inbox, ownership model and product positioning).
2. Walk the 12-step demo script after Reset in both personas and note every dead end (start with §17 P0 items 1–3).
3. Read `src/store/store.ts` actions and `src/domain/rules.ts` together: this is the system's behaviour.
4. Read `src/store/selectors.ts` and `src/domain/metrics.ts` to see how screens count.
5. Read `TowerPage.tsx` `ExceptionRow` and `MyDayPage.tsx` for the head and engineer journeys.
6. Read `RequestsPage.tsx` `Actions` with the request state diagram (§10.1).
7. Read `ProjectPage.tsx` `Plan` and `GatePanel` with `gate.ts` and `scheduler.ts`.
8. Review `sim/teams.ts` and the meeting pages last (simulated, least central).

---

## 23. Source File Reference Index

| Topic | Files |
|---|---|
| Routes | `src/app/App.tsx:30-43` |
| Personas / roles | `src/app/personas.ts`, `src/domain/access.ts`, `src/domain/types.ts:4` |
| Store and actions | `src/store/store.ts` (actions 246-747; guard 237-244; persist 749-756) |
| Selectors | `src/store/selectors.ts` |
| Entity types | `src/domain/types.ts` |
| Seed and generator | `src/domain/seed.ts`, `src/domain/generator.ts`, `seed/amber-rd-seed.json` |
| Template and scheduler | `seed/rd-cycle-template.json`, `src/domain/scheduler.ts` |
| Rules / propagation | `src/domain/rules.ts` (R1–R7 40-142; approver 31-38; cascade 162-181; propagate 183-212) |
| Gate | `src/domain/gate.ts`, `src/store/store.ts:541-634`, `src/features/project/ProjectPage.tsx:378-491` |
| Metrics / RAG / load | `src/domain/metrics.ts` |
| Ledger | `src/domain/ledger.ts`, `src/features/ledger/LedgerPage.tsx` |
| Requests | `src/store/store.ts:370-515`, `src/features/requests/RequestsPage.tsx` |
| Head inbox | `src/features/tower/TowerPage.tsx:136-155,302-620` |
| Team page | `src/features/team/TeamPage.tsx` |
| My Day | `src/features/myday/MyDayPage.tsx`, `src/store/selectors.ts:96-112` |
| Projects | `src/features/project/ProjectsPage.tsx`, `ProjectPage.tsx`, `LeadActions.tsx` |
| Meetings / MOM | `src/sim/teams.ts`, `src/domain/mom-extractor.ts`, `src/domain/mom-upload.ts`, `src/features/meetings/*` |
| Simulated services | `src/sim/mailer.ts`, `notifications.ts`, `clock.ts`, `jobs.ts` |
| Export | `src/features/export/weeklyExport.ts` |
| Shell / nav / palette / demo script | `src/app/Shell.tsx`, `CommandPalette.tsx`, `DemoScript.tsx` |
| Design system | `src/design/index.tsx`, `src/design/tokens.css`, `src/index.css`, `tailwind.config.ts` |
| Tests | `tests/domain.test.ts`, `tests/store.test.ts`, `tests/e2e/smoke.spec.ts` |
| Spec | `POC_BUILD_PLAN.md`, `CLAUDE.md`, `src/CONTRACTS.md`, `README.md` |

---

## 24. Final Current State Assessment

**Built:** 12 routes, 6 personas over 4 roles (+2 derived), 20 business entities, 22 reusable components, ~35 store actions, 7 escalation rules, a 137-activity stage-gate template, simulated email/notification/meeting services, deterministic seed and demo harness, 48 unit tests.

**Genuinely interactive:** the head inbox and decisions, My Day updates, the request lifecycle with propagation, project creation and gates, the delay ledger and disputes, MOM publish → tasks. All share one store, persist across refresh and reset deterministically.

**Simulated:** authentication (persona switch), Teams/Outlook/transcripts/MOM upload, email and notifications, 08:30 digest and escalation mails, phone view.

**Preserve:** the store/domain architecture, rules engine, scheduler/template, ledger domain, gate logic, design tokens and core components, demo harness and tests.

**Restructure:** task/activity unification, a single simulated permission layer with route guards, UI-embedded business logic, oversized screens, derived RAG, lifecycle gaps.

**What prevents a seamless end-to-end manufacturing demo today:** work assigned on plans not appearing on the lead's page; requests not raisable by leads; silent failure in counter/commit; stuck `ON_HOLD` projects; head-only actions available to every persona on `#/tower`; RAG colours not consistently derived.

**Five most important gaps**
1. Task vs plan-activity split across screens.
2. Inconsistent simulated permissions and role dead ends (Tower open to all, DEPT_LEAD ledger, Requests not in nav).
3. Request negotiation defect (counter → commit) and missing lead "raise request" entry.
4. Lifecycle gaps: no restart from hold/stop, stuck `ON_HOLD` projects, rule exceptions without consequences.
5. No task detail / timeline view and no responsive layout.

**Five most valuable reusable assets:** rules engine + propagation; single logged store; template scheduler; ledger domain; deterministic demo harness.

A complete rewrite is **not** justified: the architecture already centralises state and logic correctly; the gaps are in wiring, consistency and UX, all addressable inside the current structure.

---

## Frontend POC Readiness Assessment

### Complete workflows that can be demonstrated today (after Reset)
1. Head opens Tower → decides an ask → it disappears, raiser notified (bell + Outbox).
2. Engineer flags "Waiting on Plant PPC" → request appears in Plant's queue → lead emailed.
3. DQA (or R&D on behalf) acknowledges and commits → engineer's DV closure forecast moves automatically → ledger books the days to the right department.
4. Engineer moves a date past the milestone with a reason → R2 lands in the head's inbox with the trail → head accepts the new date.
5. Team lead creates a project → 137-activity plan with owners and dates → engineers notified.
6. Gate: mark deliverables → request gate → DQA co-approves (DV) → head Go → next stage and milestone.
7. Meeting: schedule → simulate end → draft MOM from transcript → publish → tasks on owners' My Day.
8. Delay ledger: filter by reason/department → dispute a booking → head upholds → days come off that department.
9. Export the weekly review to PowerPoint.

### Disconnected workflows
- Plan activity assignment ↔ Team page; "+Task" ↔ activity.
- Head push back on rule exceptions ↔ owner/lead.
- Booking notification to a DEPT_LEAD ↔ ledger access.
- Planned vs actual TAT and on-time trend (computed, not shown).
- Reminders and weekly summary (Outbox samples only).

### Non-functional or misleading controls
- Re-commit after counter (silent no-op).
- "Join" button on meetings (inert, by design).
- "View in Outbox" links land on a sample, not the specific email.
- Undo (partial), Gate history labels (Recycle/Stop shown as Hold).
- Demo script step 9 references removed reply buttons.

### Screens with independent hard-coded data
- Outbox email-type catalogue (sample emails built from fixed persona ids).
- Tower "13 Oct deck" comparison (seed snapshot, intended).
- Demo script step 1 numbers (static text).

### Journeys that end without a meaningful action
- Team page (read-only; actions are elsewhere).
- Opening an `ON_HOLD` seed project.
- DEPT_LEAD following "dispute on the ledger".
- Engineer opening `#/ledger` (bare header).

### Interactions likely to impress the client
- Commit in one department automatically moving another team's forecast and the downstream plan, with the lost days booked to the right department.
- Head inbox staying quiet until a rule fires; one-click decisions with the date trail.
- Real stage-gate rules from the client's own answers (TL vs DQA co-approval, skip, recycle, stop).
- Project creation producing the client's own 137-activity cycle with dates and owners.
- Meeting transcript → MOM → tasks with line references.
- Demo clock advancing days and producing escalations and the 08:30 digest.
- Live numbers that match the client's 13 Oct deck at reset.

### Interactions that could fail during a live demo
- Counter-proposal then commit (silent failure).
- Switching persona then using Tower actions (anyone can decide).
- Clicking an `ON_HOLD` project and looking for a way forward.
- Showing a lead's Team page after assigning plan activities (they do not appear).
- Scheduling a second meeting on a different project (same MHI transcript).
- Stop / Hold (irreversible without Reset).
- Viewing on a laptop narrower than ~1280 px (no responsive layout).

### Deterministic reset
**Yes.** `resetDemo` restores `initialData()` (seed + seeded PRNG + fixed `demoToday` 2026-10-13) and keeps only the UI mode (`store.ts:249`). Available in the top bar and on `#/debug`; the demo script steps also set persona, date and screen.

### Sample data realism
Strong: real team structure (16 teams/departments, 73 people with fake `*.demo@example.com` emails), 60 projects across stages, 57 deck tasks plus deterministic filler that reproduces the client's 13 Oct numbers (206 open, 42 overdue, 59 due this week, 91 waiting, 16 at red), 33 requests, 22 decisions, the client's activity cycle, and a showcase project (`prj-rac-01`) with CE/Proto history and late days booked mainly to Electronics and Sourcing. Weaknesses: only one project has a full plan; one transcript for all meetings; lab capacity data unused; seed requests only in OPEN/ACKNOWLEDGED/COMMITTED states.

### Can the frontend architecture support the required shared-state interactions?

| Interaction | Today | Architecture supports it? |
|---|---|---|
| TL assigns task → Engineer view | Yes | Yes |
| Task update → project progress | RAG yes; no % progress | Yes (derive progress from activities) |
| Raise blocker → dependency views | Yes | Yes |
| Forecast change → project risk | Yes (touched projects) | Yes (derive RAG for all) |
| Milestone breach → HOD exception | Yes (R2) | Yes |
| HOD decision → Team Lead | Yes (asks); no (rule push back) | Yes (add notification) |
| Request resolved → unblocks activities | Yes (deliver) | Yes |

**Overall readiness:** demo-ready for a guided 10-minute story along the scripted path; **not yet** robust for free exploration by the client across personas. The fixes needed are wiring and UX consistency within the existing architecture, not new infrastructure.
