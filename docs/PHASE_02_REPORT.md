# Phase 02 report: core workflow restructuring and consistency

Date: 30 Nov 2026 · Branch `poc-build` (uncommitted, as instructed; it sits on top of the uncommitted Phase 01 work).
Architecture reference: `docs/WORKFLOW_ARCHITECTURE.md` · Design contract: `docs/DESIGN_SYSTEM.md` (unchanged).

## 1. Executive summary

Every role now works on the same shared state, through the same definitions:
- **Work:** one work-item read model over tasks and plan activities, with one shared drawer.
- **Permissions:** one simulated permission module, enforced at navigation, route, component, store-action and simulated-service level.
- **Requests:** one request lifecycle with honest negotiation and delivery confirmation.
- **Health:** one derived project health.
- **Delay:** a delay ledger that separates root causes from knock-on changes.
- **Decisions:** consequences that stay visible until the underlying problem is gone.

The 18-step cross-role scenario runs end to end. It is tested at store level (Vitest) and driven entirely through the UI (Playwright).

- **Results:** build passes; unit tests 97 / 97; e2e 8 / 8 (5 existing + 3 new).
- **Visuals:** the Phase 01 design and the sidebar shell are unchanged.
- **Out of scope:** no backend, no seed JSON edits, no store version bump.

## 2. Workstream 2A: unified work items

- `src/domain/workitems.ts` adds `WorkItem`, `WorkItemRef` and `WorkItemOrigin`, plus adapters `taskItem` and `activityItem`. Items are derived on read, never stored.
- Discriminated keys (`task:<id>`, `act:<project>:<activity>`) cannot collide, and the store ids stay as they were.
- **Selectors:**
  - Retrieval: `workItems`, `findWorkItem`, `itemsByProject`, `itemsByTeam`, `itemsByOwner`.
  - Filters: open, overdue, blocked, due today / this week / this month, unassigned.
  - Windows: `inWindow` (overdue is only ever in its own window).
  - Measures: `itemLoad` (equal to the existing `personLoad`), `projectScope`, `projectProgress` (basis plan / tasks / none).
  - Links: `requestsForItem`, `dateChangesForItem`, `transitions`.
  - `useWorkItems()` is a memoised hook.
- **Counting rules:**
  - Project scope is the plan activities when the project has a plan, otherwise its tasks.
  - Child tasks (`Task.activityId`, created with "+ Task" from an activity) appear in work lists and count towards workload, but never towards project scope.
  - Projects with neither show "No schedule", not 0 %.
  - The headline deck KPIs stay task-based (compared with the client's 13 Oct deck) and are labelled "tasks".
- **Adopted in:**
  - My Day: own work items.
  - Team: "Team tasks" covers tasks and activities, with Overdue / Today / Week / Month / All.
  - Projects list: progress, open / overdue / blocked from scope.
  - Project detail: progress and plan, and child tasks under their activity.
  - Tower: "Open item" on exceptions.
  - Requests: "Open" the linked item.
  - Weekly export: progress column.
  - Debug.

## 3. Workstream 2B: simulated permissions

- **`src/domain/access.ts`:** `check(state, personId, permission, target)` returns `{ ok }` or `{ ok:false, reason }`. Alongside it are `can()`, `canAccessRoute()` and 30 named permissions.
- **Route enforcement:** the Control Tower is head and Management only; the Delay ledger is for team leads, department leads, the head and Management. A `Guard` in `App.tsx` sends refused routes to the persona's home with a toast.
- **Store enforcement:** a `CHECKS` table guards every mutating action at its entry point. Nested calls inside an already-authorised action are not re-checked. A refused action returns false (or `''`), changes nothing, sends nothing, logs nothing and toasts the reason.
- **Simulated services:** the meeting and MOM functions in `src/sim/teams.ts` check permission before mutating. `publishMom` is all-or-nothing.
- **Screens:** screens hide or disable controls with the same check and show its reason as a tooltip. Success toasts appear only when an action returned truthy.
- **Head team reference:** the head now has a derived "R&D head office" team (`rnd-head`, kind `office`), created at seed load and back-filled into older saves. The protected seed JSON is unchanged.

## 4. Workstream 2C: cross-department requests

- **One state definition:** `src/domain/requests.ts` provides `requestPhase`, `isRequestOpen` (accepted counts as open), `isRequestBlocking`, `hasAcceptedCommitment` and `isRequestOverdue`. `isRequestLive` is now an alias of `isRequestBlocking`.
- **Lifecycle:** raise → acknowledge → propose date → counter / propose again (no reason needed) → accept → revise accepted commitment (reason and booked department; recorded as a DateChange) → deliver (item "awaiting receipt") → confirm receipt (dependency resolved) or reject receipt (dependency restored, reason recorded, receiving lead notified). Cancellation is available to the requester.
- **Counter fix:** the commit-after-counter bug is fixed, because only an accepted commitment needs a reason to change.
- **Propagation:** the linked item's forecast moves when a commitment is accepted (or recorded on behalf of an offline department), not when a date is merely proposed.
- **Structured history:** events carry previous and new date, reason, booked department and the acting person. On-behalf entries are labelled "entered by X for DQA". The fragile display-string parser is gone.
- **Notifications:** emails and notifications are sent only after a successful mutation, from the store rather than the UI. Email text is escaped.
- **Raise request:** the previously unreachable `RaiseRequestButton` is now connected, with context pre-filled (project, stage, linked item). It is available from the Requests header, the Team header, the project plan rows and the work-item drawer.
- **Requests page:** filters by phase (awaiting acknowledgement / commitment / acceptance, accepted not delivered, overdue, awaiting receipt, closed, cancelled).

## 5. Workstream 2D: dates, forecasts and the delay ledger

- **Baseline:** never changed by forecast moves, extensions or accept-date (tested).
- **Committed:** changes only by approval (team lead normally; head past the milestone or on a red project), the head's "accept new date", or an accepted request commitment.
- **Forecast:** needs a reason code, plus a note for test failure / design change, which also raises an approval to the head.
- **Reason catalogue:** checked against the client list; all reasons are covered (CUSTOMER covers both customer change and customer approval pending).
- **Undo:** `reopenWorkItem(id, previousStatus?)` restores the previous status and clears the actual date. My Day and the drawer use it.
- **Project health:** `src/domain/health.ts` `projectHealth()` is derived for every project, every time.
  - Calculated health stands beside any approved override; the override never erases it.
  - On hold and stopped are their own sources.
  - With no dated work it shows "unknown" and displays the 13 Oct deck value labelled "13 Oct deck".
  - `project.rag` is now the frozen deck value. The live refresh of only touched projects is gone.
  - The amber threshold (5 working days) remains a POC assumption.
  - **Seed distribution:** 14 red / 41 amber / 5 green, against the deck's 16 red. Of the 60 projects, 33 are calculated, 22 have no dated work (shown with the deck value) and 5 are on hold.
- **Milestone impact:** `milestoneImpact()` gives committed vs forecast milestone, variance, affected items and blocking requests. It is labelled a simplified sequential model, not a critical path. The committed milestone is never moved.
- **Ledger:** knock-on changes carry `DateChange.originId`.
  - It shows recorded revisions, gross activity-days, root-cause days (department totals count the originating change once) and net milestone variance.
  - Periods count back from the demo date (All / 30 / 7 days); the hard-coded "Since 13 Oct" is gone.
  - It adds an "Original → revised" column, knock-on links and an "Unattributed" label.

## 6. Workstream 2E: escalations and decisions

- **Rules:** R1–R6 (client) and R7 (POC) are kept.
  - Routine items stay with the owner and team lead.
  - The head gets explicit asks, gates and approvals, milestone breaches (R2), R1 on red projects, items stale 24 days or more, and leaders' own overload.
  - Routine overdue items (R7) never reach the head.
- **Ordering and grouping:**
  - `exceptionPriority` is deterministic and explainable (milestone impact, urgency, delay days, red project, age, affected items). The inbox is sorted by it and shows the reason.
  - `groupInbox` merges rules on one item and groups items held by one request or slipping in one project. Individual items stay reachable.
- **Outcomes:** Approve date; Recovery plan (creates a follow-up task for the responsible team lead, `Task.followUpOf`); Request information; Reassign; Prioritise; Hold; Resume; Reject; Push back (now notifies the owner and lead).
- **Decision recorded vs problem resolved:** after a decision on a rule exception whose cause remains, it stays under "Following up" (`mode: 'monitor'`) until the rule stops firing. A recorded decision cannot be repeated.
- **Bulk actions:** `decideExceptions` reports each failure. The bulk buttons are disabled for personas without permission.
- **Gates:** the true outcome is stored as `Decision.outcomeKind` (Go / Conditional go / Hold / Recycle / Stop). Stop is head-only and terminal.
- **Hold and resume:** `holdProject` records `heldFromStage`; `resumeProject` restores it. Seed ON_HOLD projects must be resumed into a chosen stage (a suggestion is offered) and never default to CE.
- **Shared maps:** the exception rule labels and tones, the action labels and the gate outcome labels are centralised in `src/design/domain.tsx`.

## 7. Workstream 2F: shared work-item interactions

`src/features/workitem/WorkItemDrawer.tsx` is mounted once in the shell and opened with `openWorkItem(storeId)` (`src/store/ui.ts`) from My Day, Team, the project plan, the Projects fallback, Tower exceptions and Requests.

- **Header:** title, project link, stage and sub-stage, status (To do / In progress / Blocked / Completed), overdue, origin, sub-task.
- **Details:** assignees, team, size, deliverable type, parent activity, and the baseline, committed, forecast and actual dates.
- **Dependencies:** linked requests with department, needed date, accepted vs proposed commitment, phase and link.
- **History:** date changes (reason, booked department, knock-on), assignment, status and completion, request events, decisions.
- **Footer:** explicit transitions from `transitions()` (Start / Complete / Resume / Reopen / Back to to-do). Complete and Resume are refused while a request blocks; there is no free status picker.
- **Secondary forms:** Move forecast, Change commitment (tasks), Reassign (leads), Raise request. Every action checks permission first and shows inline validation.

## 8. Defects fixed

1. Commit after a counter-proposal failed silently.
2. Request history "booked to" never rendered (structured history replaces string parsing).
3. Ledger "Since 13 Oct" used a constant.
4. Request emails and notifications fired even when the store refused.
5. Gate history showed Recycle and Stop as "Hold".
6. Team "Today" included all overdue items, and "This month" never did.
7. "Waiting on other teams" count and bars came from different sources.
8. Bulk Accept all / Push back ignored failures and were enabled for view-only personas.
9. "Recently cleared" formatting.
10. Push back silently cleared rule exceptions.
11. Undo left the completion date behind.
12. ON_HOLD projects could not be resumed.
13. Management could mutate through meeting services; `publishMom` stored `taskId:false` and still emailed.
14. "View in Outbox" did not select the email.
15. Email HTML was not escaped, and the invite contained a real Teams link.
16. Join was an inert control.
17. Every meeting reused the MHI transcript (now only its own MHI 2028 DV review; others get an honest "No transcript" and can write or upload a MOM).
18. The head's team reference was missing.
19. `RaiseRequestButton` / `raiseRequest` were unreachable.
20. Rule tones and labels were local to the Tower.
21. Stale project health.
22. Engineers could act on the head's inbox through `#/tower`.
23. DEPT_LEADs were told to dispute bookings on a ledger they could not open.
24. "Top blockers" ignored accepted-but-undelivered requests.

## 9. Files

**Created:**
- `docs/WORKFLOW_ARCHITECTURE.md`, `docs/PHASE_02_REPORT.md`
- `src/domain/workitems.ts`, `src/domain/requests.ts`, `src/domain/health.ts`
- `src/features/workitem/WorkItemDrawer.tsx`, `src/features/workitem/history.ts`
- `src/store/ui.ts`, `src/lib/html.ts`
- Tests: `tests/workitems.test.ts`, `requests.test.ts`, `dates.test.ts`, `decisions.test.ts`, `sim.test.ts`, `workitem-ui.test.ts`, `projects-metrics.test.ts`, `scenario.test.ts`, `e2e/phase02.spec.ts`

**Modified (Phase 02):**

| Area | Files |
|---|---|
| Domain | `src/domain/access.ts`, `types.ts`, `rules.ts`, `metrics.ts`, `ledger.ts`, `gate.ts`, `seed.ts` (derived head team only) |
| Store | `src/store/store.ts`, `selectors.ts` |
| Design and app | `src/design/domain.tsx` (additive), `src/app/App.tsx` (route guard), `src/app/Shell.tsx` (drawer mount) |
| Simulated services | `src/sim/teams.ts`, `jobs.ts`, `clock.ts` |
| Screens (`src/features/`) | `tower/TowerPage`, `team/TeamPage`, `myday/MyDayPage`, `project/ProjectsPage`, `project/ProjectPage`, `project/LeadActions`, `requests/RequestsPage`, `ledger/LedgerPage`, `meetings/MeetingPage`, `meetings/MeetingsPage`, `meetings/UploadMom`, `outbox/OutboxPage`, `export/weeklyExport`, `debug/DebugPage` |
| Docs | `CLAUDE.md`, `src/CONTRACTS.md` |
| Existing tests adjusted | `tests/store.test.ts`, `tests/domain.test.ts` (see §14) |

## 10. Data-model changes

All new fields are optional and additive:
- `Task.activityId`, `Task.followUpOf`
- `Project.heldFromStage`
- `DateChange.originId`
- `Decision.outcomeKind`
- `Request.description`
- `HistoryEvent.from`, `to`, `reasonCode`, `attributedTo`, `onBehalfOf`, plus new event types RECEIVED, DELIVERY_REJECTED, CANCELLED
- `ClearedException.mode` and its follow-up fields
- `Team.kind 'office'`
- New `ExceptionAction` values

`project.rag` is no longer written; it is the frozen deck value.

## 11. Persistence implications

- No store version bump, so saved demo data is kept.
- The `merge` on load ignores the retired `uiMode` and back-fills the derived head team.
- Saves from before Phase 02 may hold a `project.rag` rewritten by the old live refresh. Health no longer reads it as live truth, but its deck-fallback display could differ for those projects. **Reset demo** gives the canonical seed.
- No user-created data is reseeded silently.

## 12. Role-permission matrix

See `docs/WORKFLOW_ARCHITECTURE.md` §2 for the full matrix. In short:

| Persona | Can do |
|---|---|
| Head | Portfolio, head-routed exceptions, final gate decisions, Stop, approvals past the milestone |
| Team lead | Own team's projects and assignment, normal commitment approvals, requests, gate requests, exceptions routed to them; other teams read-only |
| Engineer | Own items: start, complete, move forecast with a reason, request a commitment change, raise blockers. No head actions, no `#/tower`, cannot assign others |
| Support R&D lead | Own team, incoming requests: acknowledge, propose, revise, deliver. Cannot edit requesting projects |
| DQA lead | DV / PP / MP co-approvals, its requests, the ledger and disputes. No final decisions |
| Management | Read-only everywhere: navigate, search, filter, export |

## 13. Cross-role workflow results

The 18-step scenario passes at store level (`tests/scenario.test.ts`) and through the UI (`tests/e2e/phase02.spec.ts`, "complete cross-role scenario", about 20s):

1. The RAC team lead assigns plan activity 3.7.7 (MHI 2028, DV) to the engineer.
2. It appears on the engineer's My Day.
3. The engineer starts it in the drawer and raises an Electronics request from the drawer.
4. The Electronics lead sees it in Incoming.
5. Electronics acknowledges and proposes 22 Oct.
6. The RAC lead counters with 20 Oct.
7. Electronics proposes 21 Oct; no reason is asked.
8. The RAC lead accepts.
9. Electronics revises the accepted commitment to 6 Nov. It is refused without a reason, then accepted with "Firmware / software", booked to Electronics.
10. The activity forecast moves to 6 Nov (baseline unchanged), and the Delay ledger lists the change.
11. The breach of the 30 Oct DV milestone puts an exception in the head's inbox.
12. The head asks for a recovery plan; the item shows "Following up", and repeating the decision is refused.
13. The RAC lead's My Day shows "Recovery plan: 3.7.7 …".
14. Electronics marks the request delivered; the activity is now awaiting receipt.
15. The RAC lead confirms receipt, which closes the request and unblocks the activity.
16. The engineer completes the activity in the drawer.
17. Project progress goes up by exactly 1.
18. The exception leaves the active and follow-up queues but stays in the history (cleared record plus action log).

## 14. Tests added and adjusted

| Area | File | Tests |
|---|---|---|
| Work items and permissions | `tests/workitems.test.ts` | 10 |
| Requests | `tests/requests.test.ts` | 5 |
| Dates | `tests/dates.test.ts` | 11 |
| Decisions | `tests/decisions.test.ts` | 9 |
| Simulated services | `tests/sim.test.ts` | 5 |
| Drawer flow | `tests/workitem-ui.test.ts` | 4 |
| Project metrics | `tests/projects-metrics.test.ts` | 4 |
| End-to-end scenario (store) | `tests/scenario.test.ts` | 1 |
| Playwright | `tests/e2e/phase02.spec.ts` | 3 |

The Playwright tests are: non-head cannot act on the head inbox; Management cannot mutate through simulated services; the complete cross-role scenario.

**Existing tests adjusted** (each encoded old, now-corrected behaviour; none weakened):
- `store.test.ts`:
  - The RAG test now acts as the task's owner (permissions) and asserts derived health instead of a rewritten `rag`.
  - "Request closure" expects awaiting-receipt after delivery.
  - The on-behalf test checks `onBehalfOf`.
  - The override test checks the override sits beside calculated health.
- `domain.test.ts`: R1 head routing uses effective health.

## 15. Build and test results

| Command | Result |
|---|---|
| `npm run build` | Passes (existing warning: chunk over 500 kB) |
| `npm test` (Vitest) | 10 files, 97 / 97 pass |
| `npm run e2e` | 8 / 8 pass (smoke 5 + Phase 02 3) |

The first full e2e run after the final bulk-button change failed 2 tests: a selector returned a fresh object on every render, which looped and blanked the Tower for Management. Selecting a plain string fixed it, and the re-run is green.

Sweep of `src/**/*.tsx`:

| Check | Count |
|---|---|
| `text-[Npx]` | 0 |
| `uppercase` | 0 |
| Hex colours | 0 |
| Legacy colour classes | 0 |
| `Date.now`, `Math.random` or `new Date()` in code | 0 (comments only) |

## 16. Visual verification

- **Screenshots** (Playwright, dev server) of Control Tower, Team, My Day, Projects, Project detail, Requests and Delay ledger at 1440, 1280 and 390px: page width equals the viewport everywhere, with no console errors. I looked at a 1440px contact sheet including the drawer.
- **Drawer:** checked open at 1440, 1280 and 390px (560px wide on desktop, full width on phones) by the drawer workstream.
- **Mobile navigation drawer:** not re-screenshotted in Phase 02. The shell is unchanged apart from the drawer mount, and the 390px page captures show the menu button.
- **Sidebar:** structure unchanged.

Screenshots are in the session scratchpad (`p2/`, `wi2f/`, `shots-2a/`).

## 17. Remaining limitations

- **Toast Undo closes the drawer:** clicking a toast counts as an outside click for the modal drawer. The undo still applies, and Reopen is also in the drawer.
- **Status-change history:** entries from `updateTask` read "Status changed" without the new value; Completed and Reopened entries do show it.
- **Commitment-change requests** from the drawer support tasks only; activities' committed dates change through accept-date and request propagation.
- **Prioritise** records a single "High" level plus an owner; there is no priority scale.
- **Health and milestone impact** still include child tasks' dates (`health.ts`).
- **Two blocking-request counts:** the project header counts only requests blocking the current milestone, the Projects list counts all blocking requests. Both are labelled.
- **Deck comparison:** live red is 14, the deck says 16; the KPI shows both, labelled.
- **Unknown persona:** a persona id that doesn't exist (stale save) is no longer redirect-looped, but it shows no data.
- **Not built in this phase:** request groups have no bulk actions; there is no Escalate redesign; deliverable evidence is not stored (none is claimed).

## 18. Deferred to Phase 03

- Role-specific dashboards: head landing composition, team-lead workspace, engineer and DQA home.
- Exception queue visual redesign.
- Management reporting views.
- A proper priority scale in the UI.
- Activity commitment-change requests from the drawer.

## 19. Deferred to Phase 04

- Advanced project creation and template-per-product-type.
- Stage merging.
- Parallel and dependency scheduling (critical path), with true net milestone forecasting.
- Gantt / timeline.
- Deliverable evidence storage.
- Full stage-gate workspace.
- Reopening policy for stopped projects (not defined by the client).

## 20. Phase 03 readiness

Ready. The shared model (work items, requests, health, permissions, decisions) is consistent and tested, with 97 unit tests and 8 e2e tests including the full cross-role journey. Phase 03 can build role dashboards on these selectors without changing domain behaviour.

Open client questions that would change Phase 03 content (from `RND_TRACKER_CURRENT_STATE.md` §21):
- Which escalation list is authoritative.
- Project Incharge as a role.
- Positioning against Microsoft Planner + Power BI.
