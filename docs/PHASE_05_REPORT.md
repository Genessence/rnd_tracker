# Phase 05 report: final POC polish, demo readiness and client collateral

Date: 1 Dec 2026 · Branch `poc-build` (uncommitted, as instructed; on top of the uncommitted Phases 01–04). Nothing deployed, committed or pushed.

## 1. Executive summary

The R&D Control Tower POC is ready for a client demonstration. Phase 05 added no new modules. It:
- fixed the defects left open in Phase 04;
- added a labelled, deterministic demo data layer so that every persona has meaningful work at reset;
- added a presenter scenario launcher with five repeatable scenarios and a state-verified presenter guide;
- tightened duplicated controls, added route-level code splitting and error recovery;
- produced the screenshot package and the collateral sources for Phase 06.

Final verification (1 Dec 2026):

| Check | Result |
|---|---|
| `npx tsc -p tsconfig.app.json --noEmit` | Clean |
| `npm run build` | Passes. The chunk-size warning remains for the main bundle (713 kB, previously 1,475 kB) and the Ledger chunk (401 kB, recharts) |
| `npm test` | 30 files, **263 / 263** (Phase 04: 246) |
| `npm run e2e` | **29 / 29** (Phase 04: 23), including all five scenarios played through the UI |
| Visual sweep (`tests/collateral/sweep.spec.ts`) | 16 routes × 6 widths (1920–390): no page overflow, no console errors |
| Screenshot package | 36 real captures in `docs/collateral/screenshots/` |

## 2. Final product scope

A frontend-only React / TypeScript / Vite / Zustand POC, with state persisted in localStorage and hash routing. It has no backend, no real authentication and no real integrations.

It covers:
- the role workspaces (head, team lead, engineer, supporting lead, DQA, lab lead, Management);
- the project hierarchy and templates, guided creation, baselines and stage plans;
- dependency scheduling, requests and commitments, delay attribution and exceptions;
- deliverables and stage gates;
- workload and labs, meetings and MOM;
- CSV and PPTX exports;
- presenter tooling.

Capability-by-capability classification is in `docs/POC_FINAL_FEATURE_MATRIX.md`.

## 3. Functional defects resolved (5A)

| Item | Resolution | Where | Tests |
|---|---|---|---|
| A. Approved activity extension did not reach successors | An extension that moves the forecast now propagates exactly like a forecast move (`propagatePlan`: dependency engine in a graph, sequential cascade otherwise). Followers carry `originId`, so the root cause is counted once. Successor baselines and commitments, done work and parallel branches are unchanged. The critical path is still claimed only for complete graphs | `store.ts` `applyExtension` | `phase05-fixes` (2) |
| B. Corrective activities | See the policy below | `store.ts` `reviewDeliverable` / `submitDeliverable`; `DeliverablesPanel` | `phase05-fixes` (2); e2e Scenario 02 |
| C. Evidence management | Add, replace, remove (unsubmitted only) and withdraw (submitted evidence is marked superseded and kept). Nothing can change while under review or after approval. Each item is stamped with the revision it was submitted with; history is per deliverable. Still simulated: metadata only | `deliverables.ts` `withdrawEvidence`, `activeEvidence`; store `removeEvidence`, `replaceEvidence` | `phase05-fixes` (2) |
| D. Recycle / rework | The head picks the deliverables to return for rework (`ReworkPicker` in the Tower and the Approvals drawer). They become Returned with a `REWORK` event, and earlier approvals stay in history. Unpicked deliverables keep their approval. The stage stays active, the rework task is linked to the gate, and a new review is required | `store.ts` decide `RECYCLE`, `DecideOpts.rework` | `phase05-fixes` (1) |
| E. Model draft suffix loss | `updateProjectDraft` keeps "<mother> · <model>", `modelName`, `capacity` and the programme. The wizard title shows which draft is being edited | `store.ts`, `NewProjectWizard` | `phase05-fixes` (1) |
| F. "Seed data" labels | Actor shown as "Recorded before tracking". Note: "imported historical record, no evidence on file". No employee is invented | `deliverables.ts` `BEFORE_TRACKING`, `usePersonName` | `phase05-fixes` (1) |
| G. Duplicate controls | The gate tab's own stage select and Hold/Resume control are removed. One stage inspector (header `?stage=`) now also drives the Gates tab, and Hold/Resume live only in the project header. Stage rails stay non-interactive | `GateWorkspace.tsx`, `ProjectPage.tsx` | e2e phase04 C (updated) |
| Found in 5D/5E | Corrective tasks were labelled "Recovery plan" on the team page. The gate's "Previous decisions" printed the request date as if it were the decision date. The meeting agenda called a proposed request date "committed". The draft-MOM sparkle icon implied AI. The guide panel sat above non-modal drawers | `team/model.ts`, `GateWorkspace.tsx`, `sim/teams.ts`, `MeetingPage.tsx`, `Presenter.tsx` | sweep, e2e |

**Corrective work policy (POC assumption, also in `docs/STAGE_GATE_WORKFLOW.md`):**
- A return creates one corrective child task for the owner. A further return while it is open updates that task; no duplicate is created.
- Adding evidence or resubmitting never closes it, and the resubmission records that corrective work was still open.
- The owner may confirm the correction at any time.
- Approval of the resubmission closes any corrective task still open (logged).

## 4. Remaining accepted limitations (5A-H classification of all Phase 01–04 limitations)

| Limitation | Classification |
|---|---|
| Approved extension does not push successors | **Fixed** |
| Corrective tasks don't auto-close; evidence can't be removed; Recycle doesn't reopen approved deliverables | **Fixed** (policies above) |
| Model draft suffix loss | **Fixed** |
| "Seed data" actor labels | **Fixed** |
| GateWorkspace duplicate stage select and Hold | **Fixed** |
| Portfolio Timeline mostly "No schedule" | Partly addressed: 10 projects now have schedules (7 of them demo schedules). The rest are an **accepted POC limitation**; there is no client schedule data |
| Only the DV stage has a (demo) dependency graph | **Requires client confirmation** (real dependencies) |
| Shared request receipt confirmed once by the primary consumer | **Requires client confirmation** |
| Lab availability is a demo rule | **Requires client confirmation** (capacity source) |
| Tooling and infrastructure activities are placeholders | **Requires client confirmation** |
| "Target production release" not pre-filled in the wizard | **Accepted POC limitation** |
| Clicking the stage rail does not filter (the "Inspect stage" control does) | **Accepted POC limitation** (deliberate: a rail click must never look like a stage move) |
| Mon–Fri calendar, no holidays; finish-to-start only; no resource levelling | **Deferred to production** (calendars) / **requires client confirmation** |
| Simulated Teams/Outlook/transcripts/evidence; no auth; localStorage persistence | **Deferred to production** (`docs/collateral/PRODUCTION_SCOPE.md`) |
| Route access is coarse (only Tower and Ledger are route-restricted; other pages show permission-filtered content) | **Accepted POC limitation** |
| Build chunk-size warning | **Accepted** (main chunk halved by lazy routes; a further split would need a vendor-chunk strategy) |
| Simulated Teams join links use the real `teams.microsoft.com` host with a `DEMO-` meeting id; Join only shows a "Simulated" toast | **Accepted POC limitation** (flagged for the client deployment check) |
| Workload "open" counts include all future plan activities on demo schedules (e.g. 106 for one incharge) | **Accepted POC limitation** (planned scope, not a weekly load; the load bar is weekly) |

Open client items are consolidated in `docs/CLIENT_ASSUMPTIONS.md` (A01–A28).

## 5. Demo data enrichment (5B)

`src/domain/demoData.ts` is a pure, deterministic layer applied at every reset after the seed. It works as follows:
- Nothing in `/seed` is edited.
- Records are flagged `demo: true` / `source: 'demo'` and show a "Demo" or "Demo scenario" tag.
- Schedules carry the note: "Demo schedule … Not an Amber-approved schedule; dates before 13 Oct are synthetic."
- Engineers the 13 Oct deck lists as "no tasks logged" get no demo work.

Ten projects have schedules:

| Project | Team / type | State at reset | Used for |
|---|---|---|---|
| MHI 2028 BEE line-up (prj-rac-01) | RAC · NPD | DV, at risk, req-001 blocker (existing showcase) | Hero story, meetings |
| Top Discharge ODU 3.0 / 5.0 TR (programme) | RAC · NPD models | Proto. Shared Electronics request acknowledged; new, countered and awaiting-receipt requests | Scenario 03 |
| SAC 12K 5S H&C (prj-rac-04) | RAC · NPD | DV closure 29 Oct, at risk. 3.6.1 awaiting DQA; 3.1.3 returned with a corrective task for Jatin; 2 PP activities unassigned; lab request in conflict | Scenarios 01, 02, 04 |
| MEI 36K 2S FS Cassette (prj-cac-06) | CAC · NPD | DV gate awaiting DQA co-approval | DQA queue |
| 5.5TR Inv Duct (prj-duct-02) | Ductables · NPD | DV gate co-approved, awaiting the head | Head gate review |
| Amber CBU 18K 3S 10-pole (prj-rac-03) | RAC · NPD | Proto +7d (Sourcing root cause). Pending head date extension; head recovery plan already requested; accepted Electronics request | Delayed project, Following up |
| 22K 3S INV H&C Tower (prj-cac-01) | CAC · NPD | Proto +12d (Firmware, booked to Electronics); overdue accepted request | Delayed, milestone risk |
| Remote Holder (prj-structure-07) | Structure · Tooling | Trial step, on track | Tooling coverage |
| Psy Lab 1 conditioning upgrade (prj-lab-06) | Lab · Infrastructure | Plan step, on track | Infrastructure coverage |

**Coverage per persona at reset (tested in `phase05-permissions`):**

| Persona | What is waiting |
|---|---|
| Head | Milestone risks (3), date approval, gate review, resource interventions (seed support asks), one Following-up recovery plan |
| Team lead | Unassigned (2), overdue (9), blocked (23), a TL-routed date extension, incoming and outgoing commitments, a recovery action, an overloaded engineer |
| Engineer | Overdue, due today (tsk-007), upcoming, blocked, completed yesterday (SAC), corrective task |
| Electronics | New, awaiting commitment, countered, awaiting acceptance, accepted, overdue, awaiting receipt |
| DQA | A deliverable to review, a returned deliverable, approved deliverables, a gate awaiting co-approval |
| Lab | Bookings, demo availability, one conflict that needs rescheduling |
| Management | Distribution, upcoming milestones, root-cause delays, blocker ageing; no invented trends |

**Deck counts at reset:** open 208 (deck 206 + 2 demo tasks), overdue 42, due this week 61, waiting 91.

**Older saves:** they receive the demo schedules for imported projects that have no plan, plus those projects' demo records. Nothing saved is replaced; full scenario data comes with Reset demo.

## 6. Demonstration scenarios (5C)

All five load from Presenter › Load scenario…. Each load asks for confirmation, rebuilds the deterministic start, sets the persona and route, and opens the guide.

| # | Scenario | Starts as | Project | Steps (verified) | e2e |
|---|---|---|---|---|---|
| 01 | Cross-department delay | RAC team leader | SAC 12K 5S H&C | 14 (12) | Full flow, blocker → recovery → exception cleared |
| 02 | Manufacturing stage gate | RAC engineer | SAC (prepared snapshot: DV done, 3.6.1 awaiting review, 3.8 needs evidence) | 8 (7) | Full flow to PP and Board column |
| 03 | Shared model dependency | RAC team leader | Top Discharge ODU | 8 (6) | Full flow through the UI: allocate → propose → accept → revise → deliver → confirm |
| 04 | Resource and lab bottleneck | Lab lead | SAC lab test vs booked stress test | 6 (3) | Conflict shown, next slot booked, forecast moves (Lab slot) |
| 05 | New product development | RAC team leader | New project | 6 (2) | Start state; wizard covered by phase04 test A |

Scenarios are repeatable: loading the same scenario again gives the same start (tested). The shared-receipt simplification (the primary consumer confirms for all) is shown in the guide and documented in `docs/CLIENT_ASSUMPTIONS.md`.

## 7. Presenter mode

The presenter menu (`src/app/Presenter.tsx`) has four sections:
- **Demo scenarios:** Load scenario…, Presenter guide.
- **Demo clock:** date, +1 day, +1 week, Run 08:30.
- **Reset demo…:** confirmation dialog; view preferences are kept.
- **Developer utilities** (visually secondary): Simulated outbox, phone frame, Styleguide, Debug.

How the guide works:
- It shows the objective and, per step, the persona, action, expected result and business point, with a jump button.
- Ticks come only from state checks (`done(state)`), and some read the recorded changes so that a later recovery does not untick them. Talking points carry no tick.
- It sits below drawers and dialogs.

The old "Demo script" panel (a stale 10-step 13 Oct story) was removed.

## 8. Role-specific usability (5E)

| Persona | Start | Daily workflow | Routine interactions | Issues found → fixed | Remaining |
|---|---|---|---|---|---|
| R&D head | Control Tower | Needs action → filter (Milestone risk / Date approvals / Gate reviews / Resource) → decision drawer → primary or second action | Decide: 2–3 clicks (row, action, optional note) | Recycle now selects rework; gate history date clarified | Following up lists only monitor-mode decisions |
| Team lead | Team workspace | Needs attention list (approvals, recovery, proposals, receipts, overdue) → inline action | Approve, accept, confirm receipt: 1 click | Corrective tasks no longer shown as recovery plans | The long Needs-attention list relies on caps and "All n" links |
| Engineer | My Day | Today / This week / All → row actions (Complete, Resume, Open request, ⋯) | Complete: 1 click. Raise blocker: row ⋯ or drawer More actions | Corrective task visible with its observation | Date change sits under More actions in the drawer |
| Supporting lead | Team workspace (Electronics) | Requests tab filters by phase → Acknowledge / Propose / Allocate / Deliver | Acknowledge: 1 click. Propose: 1–2 clicks | All seven request phases populated | Allocate lives in the team Requests tab, not the request drawer |
| DQA | Approvals | Pending gates / Deliverables queue → Approve / Return with observation | Approve: 1 click. Return: 2 + note | Pending gate and deliverable at reset | — |
| Lab lead | Labs | Two-week grid + bookings; a conflict is shown on the row with the next free slot | Book next slot: 1 click | Linked activity now real (SAC) | Availability is a demo rule |
| Management | Portfolio | KPIs, filters, List/Board/Timeline, export | Read-only; mutations refused (tested) | — | — |

## 9. Visual consistency improvements (5D)

- Duplicate gate controls were removed and the stage inspector is now single.
- Demo records are tagged with the existing `SimulatedTag`, which no longer wraps.
- Deliverables show per-item History, corrective work with status, and Replace / Withdraw links. No new primitives were added.
- Scenario launcher and guide use `Dialog`, `Badge`, `button()` and type-scale tokens only. No hex, no uppercase, no eyebrows.
- The draft-MOM icon is now a neutral pen.
- The 1440/1600 captures and the 390 and 1024 contact sheets were inspected by eye.

## 10. Performance improvements (5F)

- Route-level `React.lazy` + `Suspense` (fallback: a screen-reader "Loading" status, no animation). First load fell from 1,475 kB to 713 kB; pages load in 4–58 kB chunks, Ledger 401 kB (recharts) and PPTX export 372 kB (already dynamic).
- `ReworkPicker` uses narrow store selectors. The presenter guide subscribes to the whole store only while it is open.
- No architectural refactor.

## 11. Persistence and recovery

- **Malformed saves:** a non-array list, an invalid date or a missing settings object falls back field by field to the seed. Well-formed data is kept.
- **Stale persona:** falls back to the head (unchanged).
- **Pre-Phase-05 saves:** receive the demo schedules (§5).
- **Unchanged since earlier phases:** sidebar collapse, project view and filters (URL and localStorage) and the stage inspector (URL).
- **Error boundaries:** a route error shows "This page could not be shown" with Reload page and Return to workspace, and the shell stays. A root error additionally offers "Reset demo data". Errors go to the console only; no stack traces are shown.
- **Reset demo:** byte-identical across resets (tested).

## 12. Regression verification

All Phase 02–04 e2e journeys pass unchanged, with these exceptions:
- the phase04 C history check uses the shared stage inspector;
- the projects-board approval count is scoped to its project panel, because a demo SAC deliverable is also waiting.

Unit tests adjusted for the demo layer, each with a comment giving the reason:
- unassigned and recovery counts are relative to the demo baseline;
- approvals queues follow MHI 2028 only;
- the deliverable queue is filtered to MHI 2028;
- the "calculated green" example project changed from prj-rac-04 (now demo-scheduled) to prj-duct-06;
- the graph list includes the FULL_NPD demo schedules;
- the deck counts reset to 208 open, asserting exactly 2 open demo tasks.

Workflows covered across the suites include:
- creation, drafts and models, templates, skip/merge and rebaseline approvals, baseline protection;
- assignment, priority, execution, commitment change, request negotiation, counter-proposals, revision, delivery confirm and reject;
- propagation, parallel branches, critical path, health, attribution, escalation, recovery plans, follow-ups;
- deliverable submit, return, correction, resubmission and approval; head Go, Conditional go, Hold/Resume, Recycle, Stop;
- view consistency, reassignment, lab conflict, MOM, CSV/PPTX, Management read-only, reset.

## 13. Final unit test results

`npm test`: **30 files, 263 tests, all passing.**
- New: `tests/phase05-fixes.test.ts` (9) — extension propagation, corrective dedupe and close, evidence remove/replace/withdraw, refusals, history label, Recycle rework, model drafts.
- New: `tests/phase05-permissions.test.ts` (8) — routes per persona; head-only final gate decision (DQA, TL, engineer and Management refused, state unchanged); DQA co-approves but cannot decide; Electronics lead cannot edit RAC projects; Management refused on every scenario mutation; demo-record integrity; byte-identical reset; content per persona.

## 14. Final Playwright results

`npm run e2e`: **29 passed** (about 1 min). New in `tests/e2e/phase05.spec.ts`:
- presenter menu, confirmations and repeatability;
- Scenario 01 (full);
- Scenario 02 (full);
- Scenario 03 (full shared-support workflow through the UI, including commitment revision and delivery);
- Scenario 04;
- Scenario 05 start.

## 15. Build results

`npm run build` passes, with static output in `dist/` (2.4 MB, relative asset paths, hash routing). Warning: the main chunk (713 kB) and the Ledger chunk (401 kB) exceed Vite's 500 kB advisory limit; this is accepted.

## 16. Visual verification results

- **Automated:** `tests/collateral/sweep.spec.ts`, 16 persona routes at 1920 / 1440 / 1280 / 1024 / 768 / 390. No page-level horizontal overflow and no console errors.
- **By eye:** all 36 collateral captures at 1600, and contact sheets at 390 and 1024.
- **Findings fixed:** the corrective-task badge, the gate decision date, agenda "committed" wording, tag wrapping at 390, toasts and focus rings in captures, and the guide panel over drawers.
- **Observed, not fixed:** the Electronics incoming table scrolls inside its panel at 1600 px (no page overflow). At 1024 the collapsed rail shows a cropped logo, which predates this phase.

## 17. Screenshot package location

`docs/collateral/screenshots/` holds 36 PNGs (35 at 1600×900, plus mobile navigation at 390×844).
- Index: `docs/collateral/SCREENSHOT_INDEX.md`.
- Recapture: `npx playwright test -c playwright.collateral.config.ts tests/collateral/capture.spec.ts`.
- Each test is a fresh reset, and all states are produced through the UI.

## 18. Product collateral source files

| File | Contents |
|---|---|
| `docs/collateral/PRODUCT_FACT_SHEET.md` | 25 sections: behaviour, files, screenshots, tests, assumptions, production needs |
| `docs/collateral/BUSINESS_VALUE_SOURCE.md` | 14 challenges with evidence labels; KPI and ROI framework with an illustrative model only |
| `docs/collateral/CLIENT_DEMO_SCRIPT.md` | 15-min executive, 30-min functional, persona walkthroughs, recovery steps |
| `docs/collateral/PRODUCTION_SCOPE.md` | Pilot / production / optional / client-decision |
| `docs/collateral/SCREENSHOT_INDEX.md` | Index of the screenshot package |
| `docs/collateral/PHASE_06_HANDOVER.md` | Handover for the four Phase 06 deliverables |
| `docs/POC_FINAL_FEATURE_MATRIX.md` | 69 capabilities, classified |

## 19. Client assumptions

`docs/CLIENT_ASSUMPTIONS.md`: 28 entries (A01–A28). Each gives the POC behaviour, the client evidence, the assumption, the production impact and a suggested question. Questions already answered in Amber's 26 Nov questionnaire are not repeated.

## 20. Deployment readiness

Checklist:
- [x] `npm run build` → static `dist/`, `base: './'`, HashRouter: works from any static host or subfolder. Direct links and refresh work (hash routes).
- [x] No environment variables, no `.env`, no Vercel or Netlify config required. For Vercel, use the framework preset "Vite" with output `dist`.
- [x] No `fetch` / XHR / WebSocket; no secrets or tokens in source.
- [x] Seed emails are `*.demo@example.com`.
- [x] Teams links are `https://teams.microsoft.com/l/meetup-join/DEMO-…` and are never opened (Join shows a Simulated toast). Consider switching to a non-routable host before a public deployment.
- [x] `public/` is empty; no uploaded files ship; evidence is metadata only.
- [x] Reset demo and scenario loading need no manual localStorage deletion.
- [ ] Confirm with Amber that the 13 Oct deck people, project and customer names may appear on a client-reachable URL. (The deployment is private, but the data is client-derived.)
- [ ] Do not deploy, commit or push until separately authorised.

## 21. Final POC readiness assessment

**Ready for the client demonstration.**
- **Every persona has a populated workspace at reset.**
- **Repeatable scenarios:** five scenarios are repeatable and verified through the UI, and Reset recovers a failed demo.
- **Permissions:** permissions hold and Management is read-only.
- **Honest labelling:** generated schedules and demo records are labelled, and limitations are listed honestly.
- **Not production software:** this is a frontend simulation; persistence, identity, integrations and calendars are out of scope (`docs/collateral/PRODUCTION_SCOPE.md`).

## 22. Recommended executive demo sequence (15 min)

1. Head Control Tower: exceptions only.
2. Scenario 01, steps 3–9: blocker → negotiated commitment → revision with a reason → only driven successors move → ledger root cause.
3. Head recovery plan, and Following up.
4. Gate review: Go on 5.5TR Inv Duct; the Board column moves.
5. Management portfolio.

Details: `docs/collateral/CLIENT_DEMO_SCRIPT.md` §A.

## 23. Recommended detailed demo sequence (30 min)

Scenario 05 (start a project) → 01 (cross-department delay) → 04 (lab bottleneck) → 02 (stage gate) → 03 (shared model dependency). Use Load scenario… before each one.

## 24. Phase 06 handover

`docs/collateral/PHASE_06_HANDOVER.md` lists the four deliverables, sources, presentation outlines and the do-not-claim list.

Package: `RND_CONTROL_TOWER_PHASE_06_HANDOVER.zip` (repository root). It contains:
- this report;
- the feature matrix and client assumptions;
- the role, lifecycle, scheduling, stage-gate, workflow and design-system docs;
- all collateral Markdown files;
- the 36 screenshots.

It excludes source code, node_modules, build output, environment files and raw seed data.
