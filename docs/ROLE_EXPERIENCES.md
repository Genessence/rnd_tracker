# Role experiences (Phase 03)

**One list. Everyone sees their part. Only exceptions travel up.**

Every screen reads the same persisted store (`src/store/store.ts`) through shared selectors:
- work items: `src/domain/workitems.ts`
- requests: `src/domain/requests.ts`
- health and milestone impact: `src/domain/health.ts`
- exceptions: `src/domain/rules.ts` and `src/domain/describe.ts`
- permissions: `src/domain/access.ts`

An update made once (an engineer moves a forecast, a department commits a date) shows everywhere it matters. The left sidebar (`src/app/Shell.tsx`) is the only primary navigation.

## Personas, questions and landing pages

| Persona | The question the screen answers | Lands on | Sidebar (`src/app/nav.ts`) |
|---|---|---|---|
| R&D head (Mahender) | What requires my decision or intervention? | `/tower` Control Tower | Control Tower · Projects · Approvals · Requests · Teams · Delay ledger · Meetings |
| Team lead (Satbir, RAC) | What is preventing my team from delivering? | `/team/rac` | Team workspace · My Day · Projects · Team tasks (`?view=tasks`) · Requests · Workload (`?view=workload`) · Delay ledger · Meetings |
| Engineer (Jatin) | What should I work on today? | `/my-day` | My Day · My projects · My requests · Meetings |
| Supporting R&D lead (Dhiraj, Electronics) | What have we committed to deliver to other teams? | `/team/electronics` | Team workspace · Incoming requests (`/requests?queue=incoming`) · Team tasks · My Day · Projects · Workload |
| DQA approver | What requires technical or quality approval? | `/approvals` | Approvals · My Day · Requests · Projects · Delay ledger |
| Management | Are projects delivering according to plan? | `/portfolio` | Portfolio · Projects · Delay ledger |

- Items sharing a route are told apart by query (`activeNavKey`), so exactly one is active.
- Debug tools, Outbox, Styleguide, the demo clock, Reset, the scenario launcher and the presenter guide stay in the presenter menu.
- Routes are permission-checked (`canAccessRoute`): only the head and Management open `/tower`, and the ledger is for leads and above. A refused route redirects home with a notice.

## R&D head: Control Tower (`src/features/tower/*`)

- **KPI strip** (each opens its list, and the count equals that list):
  - **Needs action:** grouped rows in the head's open inbox.
  - **Following up:** decisions recorded whose cause remains.
  - **Red projects:** effective health red.
  - **Gate reviews:** gate asks awaiting the head.
- **Inbox views:**
  - **Needs action:** filters All / Milestone risk / Date approvals / Gate reviews / Resource intervention / Other decisions.
  - **Following up**.
  - **Resolved**.
  - **Red projects**.
- **Rows** are compact table rows in business language from `describeException`, e.g. "DV closures delayed by 7 days" or "Electronics workload above capacity". Rule IDs appear only under the drawer's technical details. Each row shows project, responsible team and owner, milestone, delay or urgency, age and status. Phase 02 grouping and priority order are kept.
- **Decision drawer:** shows the issue, the decision requested, project and stage, committed vs forecast milestone and variance, responsible person, supporting department, linked request and phase, latest delay reason, affected work items (open in the shared drawer), and previous actions.
  - It offers only the actions relevant to the issue (`actionsFor`); all of them go through `decideException`.
  - Recording a decision moves the item to Following up while the cause remains. It reaches Resolved when the rule stops firing.
- **Portfolio metrics** (collapsed): the client's additional numbers.
  - Open, overdue, due this week, waiting on others, needs R&D head and projects at red, each against the 13 Oct deck.
  - Reviews in 15–30 days, MOM actions, date changes by project, top blockers, blocker heatmap, team workload.

## Team lead: Team workspace (`src/features/team/*`)

- **Header:** the team's short name, with New project, Add task and Raise request for the team's leads.
- **Tabs** (`?view=`): Overview / Tasks / Workload / Requests / Approvals. Filters live in the URL, so they survive the drawer.
- **KPIs:** Projects, Overdue work, Blocked work, Pending approvals, Unassigned work. Each opens its filtered list.
- **Needs attention:** one prioritised queue where every row has a direct action.

| Row | Action |
|---|---|
| Approval routed to the lead | Approve date extension (one click) or Review |
| Head recovery plan | Open follow-up |
| Incoming request | Acknowledge / Propose / Respond to counter |
| Proposed date from another team | Accept / Counter |
| Delivered to the team | Confirm receipt / Not received |
| Gate checklist complete | Request gate review |
| Overload | Workload |
| Overdue item | Open |
| Unassigned item | Inline assign |

- **Projects:** the shared `ProjectList` with labelled stage rail, progress, committed vs forecast milestone, health with its source, open work and blocking requests.
- **Team tasks:** unified work items. Windows Overdue / Today / This week / This month / All; filters Project, Stage, Assignee, Status, Priority, Unassigned.
- **Workload:** S1 / M2 / L4 points against capacity 10. "No work logged" is shown instead of idle; clicking a person opens their tasks.
- **Dependencies and approvals** are on the same page, so the lead doesn't need My Day for routed decisions. My Day stays for the lead's own work.

## Engineer: My Day (`src/features/myday/*`)

- **Views:** Today / This week / All (default All).
- **Groups:** each item appears once, by precedence (`groups.ts`). Completed today takes priority over Blocked, which takes priority over Overdue, then Today, then Upcoming; blocked items keep their overdue text.
- **Rows:** a one-click Complete (respects blocking dependencies), the title opening the shared drawer, project · stage, priority (Urgent / High only), dates, one contextual action (Start / Resume / Open request / Move forecast), and a More actions menu (Move forecast, Change commitment, Raise blocker, Waiting on…, Open details).
- **Blocked items** show the department, request, phase, accepted vs proposed commitment, and "Delivered, awaiting receipt".
- **Side sections:** My requests and My projects. There are no management charts.

## Supporting R&D lead (same workspace, `support-rnd` teams)

- **Incoming requests** come first: requesting team and project, linked activity, needed date, proposed vs accepted commitment, phase (marked when countered or delivery rejected), and the requesting project's milestone impact.
- **Filters:** Open, New, Awaiting commitment, Countered, Proposed, Accepted, Overdue, Awaiting receipt, Closed.
- **Actions:** Acknowledge, Propose / Respond to counter / Revise (request drawer), Mark delivered, Allocate.
- **Allocate** (`allocateSupportWork`) creates an internal support task in the receiving team, linked by `Task.supportsRequestId`. It counts in that team's workload and never adds scope to the requesting project. Completing it means "ready for delivery review", not delivered.
- **On behalf:** departments outside R&D (Sourcing, Plant PPC, Stores, Costing, suppliers) don't log in. R&D records their steps, shown as "entered by X for DEPT".

## DQA: Approvals (`src/features/approvals/*`)

- **DQA queue:** Pending / Returned / Approved. The same page works for a team lead on CE / Proto / Tooling gates.
- **Head view:** Awaiting decision / With co-approver / Decided.
- **Rows:** project, stage, requested by, requested and reviewed dates, readiness (done / total checklist), outstanding deliverables, status.
- **Detail:** the gate checklist (template approval and documentation activities), the stage's validation and testing activities as context, lessons, previous gate outcomes, health and milestone impact. No evidence verification is claimed.
- **Actions:**
  - DQA: Approve, which sends the gate to the head; or Return for correction, which needs a note. A return closes the review and does **not** put the project on hold.
  - Head: Go, Conditional go, Hold, Recycle, Stop (head only).
  - The project advances only on the head's Go.

## Dashboard (Phase 05.1, `src/features/dashboard/*`)
The central analytics workspace for the head, team leads (own team by default), supporting leads and Management (its home). Overview, Delivery, Dependencies, Resources and Governance tabs on the shared project filters. Definitions: `docs/DASHBOARD_ANALYTICS.md`. Engineers and DQA keep their operational homes.

**Action banners (05.1).** One per page from the page's own queue:
- **Head:** Control Tower, "n decisions need your attention", by category.
- **Team lead:** "n items require your intervention" from Needs attention.
- **Supporting lead:** "n requests awaiting your response".
- **Engineer:** overdue, else due today.
- **DQA:** "n approvals pending".
- **Lab lead:** booking conflicts.
- **Management:** none.

The Control Tower is decision-first: banner, Needs action / Following up / Resolved, inbox. Portfolio analytics moved to the Dashboard.

## Management: Portfolio (`src/features/portfolio/*`)

- **Read-only.** Management can navigate, search, filter, inspect and export. Every mutating action is refused by the permission layer.
- **KPIs:** Total, On track, At risk, Delayed, On hold, Unknown health, and Stopped when present. The hints show calculated vs deck counts, so the two sources are never silently mixed.
- **Views:** List and Board use the same shared project views as Projects. Filters are Team, Stage, Customer, Health and Upcoming milestones.
- **Reporting** from existing data only: projects by team and by stage, upcoming milestones, root-cause delays by department, blocker ageing, commitment reliability, on-time trend. Each shows a concise no-data state where the seed has nothing.

## Shared work-item interactions

- One `WorkItemDrawer`, opened with `openWorkItem(storeId)`, everywhere.
- **Header:** title, project · stage, status, priority, and a More actions menu (Move forecast, Change commitment for tasks **and** plan activities, Reassign, Set priority, Raise request).
- **Body:** aligned property rows, dependencies, and history with before → after values ("To do → In progress", "Normal → High", "Reassigned · A → B").
- **Priority** (Urgent / High / Normal / Low) is manual operational importance, not calculated risk. It can be set by the team lead, the head or the project owner, and changes are logged.

## Cross-role interaction

```mermaid
flowchart LR
  TL[Team lead\nTeam workspace] -- assigns activity --> ENG[Engineer\nMy Day]
  ENG -- raises blocker --> EL[Electronics lead\nIncoming requests]
  EL -- propose / revise date --> TL
  TL -- accept / counter --> EL
  EL -- slip past milestone --> H[R&D head\nControl Tower]
  H -- recovery plan --> TL
  EL -- delivered --> TL
  TL -- confirms receipt --> ENG
  ENG -- completes --> P[Project progress\nProjects · Portfolio]
  TL -- gate review --> DQA[DQA\nApprovals]
  DQA -- co-approved --> H
  H -- Go --> B[Projects board\nnext column]
  M[Management\nPortfolio] -. reads .-> P
```

## Permission assumptions (POC)

- Team leads see other teams' projects read-only.
- A team's lead is its recorded leader or any team leader in that team. Electronics has several coordinators, including the "Electronics software lead" persona.
- Department leads (DQA) see the ledger so they can dispute bookings.
- Project Incharge is a project responsibility, not a login.
- Management is view-only.

## Open client questions

- Which escalation list is authoritative (5 in the PDF, "all 6" in the questionnaire, 7 in the POC)?
- Is Project Incharge a role?
- How should the product be positioned against Amber's own plan to move to Microsoft Planner and Power BI?
- The amber threshold (5 working days) and the team-lead cross-team visibility policy.
- Should DQA's return for correction carry structured observations beyond a note?

## Phase 04 additions
- Team lead: guided **New project** wizard (drafts, templates, stage skip/merge proposals, milestones, suggested owners); Workload member panel with per-item reassign and **Rebalance** follow-ups from the head.
- Head: approves stage skips/merges and rebaselines (asks); R5 overload → "Ask lead to rebalance".
- DQA: reviews deliverables (evidence metadata) on Approvals → Deliverables queue and the project Gates tab; returns create corrective tasks for the owner.
- Lab lead (new persona, home `/labs`): coordinates demo test slots (no overlaps; delays flow through the date engine with reason LAB_SLOT).
- Everyone: the project workspace (Overview / Activities / Timeline / Requests / Deliverables / Gates / History) and the programme page show the same shared state.
