# Contracts for screen agents

Front-end demo only: every click must visibly change the screen. Reuse what exists; the simplest state change that works is fine.

## Folder ownership (edit only your own folder)
| Agent | Owns |
|---|---|
| Team + My Day | `src/features/team/`, `src/features/myday/` |
| Projects | `src/features/project/` (ProjectsPage, ProjectPage) |
| Requests + Ledger | `src/features/requests/`, `src/features/ledger/` |
| Meetings + Outbox | `src/features/meetings/`, `src/features/outbox/`, `src/domain/mom-extractor.ts`, `src/sim/teams.ts` |

Shared (ask before changing, keep edits additive): `src/store/*`, `src/sim/{mailer,notifications,clock}.ts`, `src/app/*`, `src/design/*`, `src/domain/types.ts`.

## Routes (all inside the shell, `src/app/App.tsx`)
`#/tower` · `#/team/:teamId` · `#/my-day` · `#/projects` · `#/projects/:id` · `#/requests` (query `?id=req-001`, `?to=electronics`) · `#/meetings` · `#/meetings/:id` · `#/outbox` · `#/ledger`.
Persona homes are in `src/app/personas.ts`. Use `PageHeader` from `src/app/Shell.tsx` as the first element of every page (it renders the `h1`); `Avatar` is there too.

## Store (`src/store/store.ts`, `useStore`)
State: `demoToday`, `currentPersonId`, `teams`, `people`, `projects` (plan on `prj-rac-01`), `tasks`, `requests`, `decisions`, `dateChanges`, `reasonCodes`, `settings`, `actionLog`, `meetings[]`, `moms[]`, `emails[]`, `notifications[]`, `clearedExceptions`.
Actions: `createTask`, `updateTask`, `completeTask`, `moveForecast(entity, id, date, reasonCode, note?, attributedTo?)` (refuses without reason; activity id = `${projectId}:${activityId}`), `setWaitingOn(taskId, {kind:'TEAM'|'DEPT', id} | {kind:'HEAD'} | null)` (raises a request), `createRequest`, `acknowledgeRequest`, `commitRequest(id, date, reason?, note?, attributedTo?)` (propagates to task/activity), `acceptRequest`, `counterRequest`, `commentRequest`, `decideDecision`, `decideException`, `notify`, `sendEmail`, `markNotificationsRead`, `logAction`, `setPersona`, `resetDemo`.
For meetings/MOMs there is no action yet: add yours with `useStore.setState((s) => ({ meetings: [...s.meetings, m] }))`; ids like `` `mtg-${s.meetings.length + 1}` ``.
Already emailed automatically: assignment (createTask for someone else), request raised, request committed/re-committed, head decisions, new escalations on clock moves, the 08:30 digest.

## Selectors (`src/store/selectors.ts`)
Hooks: `useKpis(teamId?)`, `useExceptions()`. Functions: `selectTasks(s, 'open'|'overdue'|'dueThisWeek'|'waiting', teamId?)`, `selectKpis`, `selectHeadInbox`, `selectMyTasks`, `blockerHeatmap(requests, today, fromTeamId?)`, `topLoad(s, limit, teamId?)`, `isRequestLive`, `shortTeam(name)`.
Selectors return new arrays: wrap in `useMemo` over raw `useStore((s) => s.tasks)` slices, never `useStore(selectX)`.
Domain: `src/domain/metrics.ts` (counts), `rules.ts` (`evaluate`, `headId`, `leaderOf`), `ledger.ts` (`daysLostByReason`, `daysLostByDepartment`, `plannedVsActualTat`, `onTimeTrend`), `seed.ts` (`HERO_TASK_ID`, `HERO_REQUEST_ID`, `HERO_ACTIVITY_ID`, `SHOWCASE_PROJECT_ID`, `template`). Dates: `src/lib/dates.ts` (`fmtShort`, `fmtDay`, `addWorkingDays`, ...).

## Simulated services
- `sendEmail({ kind, toIds, ccIds?, subject, html, relatedId?, at? })` from `src/sim/mailer.ts` → `emails[]`. Kinds: DIGEST, ASSIGNMENT, REQUEST, COMMITMENT, REMINDER, ESCALATION, MOM, INVITE, WEEKLY. Digest items are `<li data-task="tsk-…">` (for Reply "Done").
- `notify(personId, text, link?, kind = 'INFO')` from `src/sim/notifications.ts` → bell. `link` is a route like `/requests?id=req-001`.
- `src/sim/clock.ts`: `setDate`, `advanceDays`, `run0830` (top bar uses them).

## Design (`src/design/index.tsx`)
`StageRail`, `DatePair`, `WaitingChip`, `RagDot`, `KpiTile`, `SimulatedTag`, `cx`. Classes: `card`, `num`, tokens `text-ink-2`, `bg-accent`, `bg-wait-soft`, `text-late`, `rounded-input`, `shadow-popover`, `text-title|table|kpi`. Radix primitives and lucide icons are installed. Anything Teams/Outlook/transcript shows `<SimulatedTag />`. Design at 1440 px; no new tests needed.

## Phase 02 additions (see docs/WORKFLOW_ARCHITECTURE.md)
- Work items: `src/domain/workitems.ts` (`WorkItem`, `WorkItemRef`, `workItems`, `findWorkItem`, `refFromStoreId`, `inWindow`, `projectScope`, `projectProgress`, `itemLoad`, `transitions`). Drawer: `openWorkItem(storeId)` / `closeWorkItem()` from `src/store/ui.ts`.
- Permissions: `src/domain/access.ts` `check(state, personId, permission, target)` / `can()` / `canAccessRoute()`. Store actions are guarded centrally (CHECKS table in store.ts); refused actions return `false` (or `''` for id-returning actions) and toast the reason.
- Requests: `src/domain/requests.ts` (`requestPhase`, `PHASE_LABEL`, `isRequestOpen`, `isRequestBlocking`, `hasAcceptedCommitment`, `isRequestOverdue`). Actions now return boolean: `acknowledgeRequest`, `commitRequest(id, date, reason?, note?, attributedTo?)` (reason only when changing an ACCEPTED commitment), `acceptRequest`, `counterRequest`, `deliverRequest`, `confirmDelivery(id, received, note?)`, `commentRequest`; new `cancelRequest(id, reason)`. `raiseRequest({ toId, toKind, title, teamId, neededBy, ownerId?, projectId?, stage?, activityId?, taskId?, description? })`. UI: `RaiseRequestButton` (LeadActions) with optional `teamId, projectId, stage, itemId, title, toId, small`.
- Dates and health: `reopenWorkItem(id, previousStatus?)` (undo completion), `holdProject(projectId, note)`, `resumeProject(projectId, stage?, note?)`; `src/domain/health.ts` `projectHealth`, `projectsRedNow`, `milestoneImpact`, `netMilestoneVariance`; ledger `daysLost(changes, by, { gross?, all? })`, `isRootCause`, `ledgerSummary`, `periodStart/inPeriod`.
- Exceptions: `decideException(ex, action, note, { ownerId?, conditional?, stage? })` with actions DECIDE, ACCEPT_DATE, PUSH_BACK, REASSIGN, RECOVERY_PLAN, REQUEST_INFO, PRIORITISE, HOLD, RESUME, REJECT, RECYCLE, STOP; `decideExceptions(list, …)` → `{ ok, failed[] }`; selectors `useInbox()` → `{ open, following }`, `selectFollowUps`; rules `exceptionPriority`, `groupInbox`, `splitInbox`.
- Data model (all optional, persisted shape compatible): `Task.activityId`, `Task.followUpOf`, `Project.heldFromStage`, `DateChange.originId`, `Decision.outcomeKind`, `Request.description`, `HistoryEvent.{from,to,reasonCode,attributedTo,onBehalfOf}`, `Team.kind 'office'` (derived head team `rnd-head`).
- Simulated services: meeting/MOM functions in `src/sim/teams.ts` are permission-gated; `publishMom` is all-or-nothing; seeded transcript only for the MHI 2028 (prj-rac-01) DV review; Join is an explicit simulation.

## Phase 03 additions (docs/ROLE_EXPERIENCES.md, docs/PROJECT_VIEWS.md)
- Routes: `/approvals` (ApprovalsPage: DQA co-approval queue; head final gate decisions), `/portfolio` (PortfolioPage, Management home). Persona homes: DQA `/approvals`, Management `/portfolio`, Electronics lead `/team/electronics`. Deep links: `/team/:id?view=overview|tasks|workload|requests|approvals` (+ tasks filters `win, project, stage, assignee, priority, status, unassigned`), `/requests?queue=incoming|outgoing|all`, `/projects?q=&team=&stage=&customer=&health=&upcoming=`.
- Navigation: `navFor(state, personId)` → `NavItem { to, label, icon, match? }`; `activeNavKey(items, pathname, search)`.
- Project views: `useProjectRows()`, `useProjectFilter()`, `buildProjectRows`, `filterRows`, `boardGroup`, `groupRows`, `byBoardOrder`, `BOARD_GROUPS`; components `ProjectFilters`, `ProjectViewSwitcher`, `ProjectList`, `ProjectBoard`, `ProjectBoardColumn`, `ProjectBoardCard`, `ProjectStageRail`. `StageRail` gains `showLabel`, `stopped`, `heldFromStage`, `skipped`; pure `stageRailModel`.
- Exceptions: `src/domain/describe.ts` — `describeException(e, state)` → facts (title, category, milestone, delayDays, ageDays, critical…), `describeGroup`, `categoryOf`, `INBOX_FILTERS`, `actionsFor(e, decisions)`.
- Work items: `Priority` ('URGENT'|'HIGH'|'NORMAL'|'LOW'; `Task.priority`, `PlanActivity.priority`, default NORMAL), `setPriority(storeId, priority, note?)`, `hasPriority`, `byPriorityThenDate`, `sortByPriorityThenDate`, `PriorityBadge`. Activity commitment change: `raiseAsk({ kind: 'DATE_EXTENSION', itemId: storeId, proposedDate, … })` (stored as `Decision.itemId`). Support work: `Task.supportsRequestId`, `allocateSupportWork(requestId, ownerId, title?, dueDate?)`, `supportWorkForRequest(state, requestId)`.
- History notes carry before→after (`status OPEN→IN_PROGRESS`, owners, priority). Drawer primitive: optional `meta`, `actions`; ignores outside clicks inside the toast region.
- Gates: a co-approver's PUSH_BACK = "Return for correction" (decision PUSHED_BACK, no project hold).
- Access: a team's lead = its recorded leader or any TEAM_LEADER in that team.

## Phase 04 additions (docs/PROJECT_LIFECYCLE.md, docs/SCHEDULING_MODEL.md, docs/STAGE_GATE_WORKFLOW.md)
- Routes: `/programmes/:id` (ProgrammePage), `/labs` (LabsPage). Persona: Lab lead `p-deepak-kumar` (home /labs). Project tabs `?tab=overview|activities|timeline|requests|deliverables|gates|history` (+ `stage`, activity filters `owner,status,priority,flag`). Projects views List | Board | Timeline.
- Types: `Programme`, `ProjectType`, `StagePlan` (applicability INCLUDED|SKIP_PROPOSED|SKIPPED|MERGE_PROPOSED|MERGED, gateStatus), `Baseline`, `ProjectDraftInput`; Project `status?`, `projectType?`, `productFamily?`, `programmeId?`, `modelName?`, `capacity?`, `variantOfProjectId?`, `templateVersion?`, `stagePlan?`, `baselines?`, `heldFromStage?`; `Request.affects?`; `PlanActivity.deliverable?`; `Decision.stageConfig? | rebaseline? | advancedTo? | outcomeKind`; `LabBooking`; ExceptionAction `REBALANCE`.
- Domain: `templates.ts` (TEMPLATES, getTemplate, templateForType, templateStages); `milestones.ts` (deriveStagePlan, syncStagePlan, stageStatus, proposeSchedule, programmeRollup); `schedule.ts` (schedule, recomputeForecasts, criticalPath, slippageRootCause, milestoneVariance, gross/rootCauseSlippage, acceptedExternalFinish, planToScheduleInput, BASIS_LABEL); `demoDependencies.ts`; `health.ts` (projectDependencies, projectSchedule, milestoneImpact basis/basisLabel/criticalPath/rootCause, committedMilestone); `rules.ts` (propagatePlan); `gate.ts` (gateReadiness, gateTimeline, coApproverId, stageGroup); `deliverables.ts`; `labs.ts`; `resources.ts` (personLoadSummary).
- Store: `createProjectDraft`, `updateProjectDraft`, `publishProject`, `proposeStageChange`, `requestRebaseline`, `addEvidence`, `submitDeliverable`, `reviewDeliverable`, `requestLabSlot`, `bookLabSlot`, `moveLabBooking`, `completeLabBooking`, `cancelLabBooking`; decideException `REBALANCE`, gate `conditions`.
- UI: `NewProjectWizard`, `ProjectDrafts`, project `workspace/*`, `src/features/timeline/*` (shared scale/bars/grid), `ProjectTimeline`, `GateWorkspace`, `DeliverablesPanel`, `LabsPage`, `ProgrammePage`.

## Phase 05 additions (docs/PHASE_05_REPORT.md)
- Demo layer: `src/domain/demoData.ts` (`enrichDemo`, `demoFollowUps`, `DEMO`, `DEMO_SCHEDULED_IDS`, `closeStage`), applied in `initialData()`. `demo?: boolean` on Task, Request, Decision, Deliverable.
- Scenarios and presenter: `src/app/scenarios.ts` (`SCENARIOS`, `loadScenario`, `currentStep`), `src/app/Presenter.tsx` (`PresenterMenu`, `PresenterGuide`); `AppData.scenario`. `DemoScript.tsx` removed.
- Store: `removeEvidence`, `replaceEvidence`; `DecideOpts.rework` (Recycle); approved activity extensions propagate (`applyExtension` → `propagatePlan`); corrective-task dedupe and close-on-approval; `updateProjectDraft` keeps model names.
- Domain: `deliverables.ts` `activeEvidence`, `withdrawEvidence`, `BEFORE_TRACKING`; `Evidence.submittedRev/supersededAt`; DeliverableEvent `EVIDENCE_REMOVED | EVIDENCE_SUPERSEDED | REWORK`.
- UI: `ReworkPicker` (gate), `ErrorBoundary` (app), lazy routes in `App.tsx`; GateWorkspace takes `stageFilter` from the header inspector.

## Phase 05.1 additions (docs/PHASE_05_1_REPORT.md)
- Theme: `src/app/theme.ts` (`readAppearance`, `setAppearance`, `resolveTheme`, `applyTheme`, `initTheme`, `useAppearance`), key `rd-appearance`; dark tokens in `tokens.css`; `AppearanceMenu` in `Shell.tsx`.
- Tokens: `--{family}-indicator`, `--border-kpi`, `--logo-plate`; Tailwind `bg-success-indicator`, `border-border-kpi` etc.
- Primitives: `ActionBanner`; `KpiTile` `tone: 'ok'`, `href`, `selected`, `emphasis`. `RAG_STATUS.red.label` is now "Delayed". `stageRailModel` segments carry `inferred`.
- Rows: `healthBucket`, `HEALTH_BUCKETS`; `filterRows` health uses buckets (deck-only = unknown; held excluded from colours).
- Dashboard: route `/dashboard` (access head, view-only, TEAM_LEADER), `src/features/dashboard/{DashboardPage,model,analytics}`. Banners: `src/features/banners.ts`; Tower `bannerModel`. `portfolioKpis` removed (use `healthCounts`).
