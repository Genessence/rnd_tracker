# Production scope: after POC approval

What the R&D Control Tower would need beyond the POC to run a pilot and then production at Amber. The POC is frontend only: one browser, data in `localStorage`, simulated sign-in, email, Teams, transcripts and integrations (`README.md`, `POC_BUILD_PLAN.md` §2 and §12). This document lists work, not timelines or costs.

## Classification

| Class | Meaning |
|---|---|
| **Required for pilot** | Needed before real users can rely on the tool for live projects |
| **Required for production** | Needed before rollout beyond the pilot group |
| **Optional future enhancement** | Adds value; not needed to run the workflow |
| **Requires client decision** | Cannot be designed until Amber decides |

An item can carry two classes (for example, a pilot minimum and a production extension).

## Summary

| # | Item | Classification |
|---|---|---|
| 1 | Backend architecture | Required for pilot |
| 2 | Database and persistence | Required for pilot |
| 3 | Authentication and SSO | Required for pilot (sign-in); Requires client decision (identity provider) |
| 4 | Authorisation | Required for pilot; Requires client decision (open role rules) |
| 5 | Audit logging | Required for pilot (business history); Required for production (security audit) |
| 6 | Document storage | Requires client decision |
| 7 | Notification delivery | Required for pilot |
| 8 | Microsoft Teams integration | Optional future enhancement; Requires client decision |
| 9 | Data migration | Required for pilot |
| 10 | Working calendars | Required for pilot |
| 11 | Approved manufacturing templates | Required for pilot |
| 12 | Teamcenter | Optional future enhancement |
| 13 | AQMS | Optional future enhancement; Requires client decision |
| 14 | Outlook | Required for pilot (outbound mail); Optional future enhancement (reply-to-update) |
| 15 | Power BI and Planner positioning | Requires client decision |
| 16 | Reporting | Required for pilot |
| 17 | Security | Required for pilot (baseline); Required for production (full review) |
| 18 | Deployment | Required for pilot; Requires client decision (hosting) |
| 19 | User acceptance testing | Required for pilot |
| 20 | Training and adoption | Required for pilot |
| 21 | Operational support | Required for production |

---

## 1. Backend architecture
**Required for pilot.**
- **POC today:** all logic runs in the browser; each browser has its own copy of the data, so two users never see each other's changes.
- **Needed:**
  - A server API that owns state and runs the existing domain rules: request lifecycle, date and approval routing, rules R1–R7, propagation, scheduling, gate readiness, ledger.
  - The pure domain modules in `src/domain` are written to be reused; they move behind the API rather than being rewritten.
  - Scheduled jobs: rule evaluation, the 08:30 digest, reminders and escalation mail, run on the server clock with the Amber calendar instead of the demo clock.
  - Concurrency handling for simultaneous edits (for example, two people acting on the same request).
- **Removed for production:** presenter menu, demo clock, Reset demo, demo scenarios, deterministic demo data.

## 2. Database and persistence
**Required for pilot.**
- **POC today:** one Zustand store persisted to `localStorage`; demo data rebuilt on reset.
- **Needed:**
  - A relational schema for teams, people, programmes, projects, stage plans, baselines, plan activities, tasks, requests, decisions, date changes, deliverables and evidence metadata, lab bookings, meetings, MOMs and notifications. The POC types (`src/domain/types.ts`) are the starting model.
  - Date changes and decision history stored append-only (the ledger and gate history depend on them).
  - Backup, restore and retention rules.

## 3. Authentication and SSO
**Required for pilot** (users must sign in as themselves). **Requires client decision:** identity provider and whether sign-in uses Amber's existing Microsoft accounts.
- **POC today:** a persona switcher stands in for sign-in; there is no security (`README.md`).
- **Needed:** single sign-on against Amber's directory; user master (name, email, team, role, reporting line) sourced from it or maintained in the tool; deprovisioning when people leave.
- Departments outside R&D do not log in (questionnaire Q17), so accounts are needed for R&D, DQA approvers and Management only, unless Amber changes that answer.

## 4. Authorisation
**Required for pilot.** **Requires client decision** on the role rules Amber left open.
- **POC today:** one permission module (`src/domain/access.ts`) used by navigation, routes, screens and store actions. It is a UI simulation, not security.
- **Needed:**
  - Every permission enforced on the server; the client only mirrors it.
  - Confirmed rules from the questionnaire: Management view-only; DQA approver; R&D head approves all gates, Stop head-only; committed-date change by TL, head past the milestone or on a red project; project visibility restricted to team, assignees, TL, head and above.
  - Open rules (see `docs/CLIENT_ASSUMPTIONS.md`): team lead view of other teams, ledger visibility, Project Incharge, support-team co-leadership, gate co-approver matrix.

## 5. Audit logging
**Required for pilot** for business history; **Required for production** for security audit.
- **POC today:** date changes, request history, decisions, gate and deliverable history are recorded in the store with person, time, reason and booked department. Nothing is tamper-evident and history lives in one browser.
- **Needed:** server-side, append-only history for all business actions (already modelled); a security audit log of sign-ins, permission refusals and administrative changes (templates, thresholds, users); export for internal audit.

## 6. Document storage
**Requires client decision.**
- **POC today:** deliverable evidence is metadata only (sample document, file name, size and type, or a link), tagged Simulated; no binaries are stored (`docs/STAGE_GATE_WORKFLOW.md`).
- **Decision needed:** whether a deliverable needs a tick or a file (left blank in the questionnaire); if files, whether they live in the tool or stay in Teamcenter, AQMS or SharePoint with the tool holding links.
- **If files are held in the tool:** document store with access control, virus scanning, versioning tied to deliverable revisions, retention.

## 7. Notification delivery
**Required for pilot.**
- **POC today:** emails and in-app notifications are generated into a simulated Outbox and bell; nothing is sent. Reminders are questionnaire goal 5.
- **Needed:**
  - Real email for assignment, request received or committed, the 08:30 digest, due-date reminders, escalations, MOM published and the weekly summary.
  - Send-once guarantees for every mail kind (the POC only de-duplicates the 08:30 digest per person per day, `src/sim/jobs.ts`).
  - User preferences for digest and reminders.
  - In-app notifications backed by the server.
- **Optional future enhancement:** Teams chat notifications.

## 8. Microsoft Teams integration
**Optional future enhancement.** **Requires client decision** on tenant permissions and on transcript use.
- **POC today:** scheduling creates a fake join link and invite; "Simulate: meeting ended" loads a fixed transcript; the MOM is drafted by rules, not AI. Everything is tagged Simulated.
- **Needed if adopted:**
  - Create meetings through Microsoft Graph from a project or stage.
  - Read transcripts where tenant policy allows, and keep the draft-review-publish step before tasks are created.
  - Store links back to the meeting.
- MOM is ranked sixth of Amber's goals and follows the first release, so this is not a pilot prerequisite; manual and uploaded MOMs already work in the POC.

## 9. Data migration
**Required for pilot** for live data. **Requires client decision** on how much history to import.
- **POC today:** data comes from the 13 Oct 2026 deck (`seed/amber-rd-seed.json`), topped up with generated filler so counts match the deck, plus labelled demo schedules. None of the filler or demo data can be migrated.
- **Needed:**
  - Import of people and teams, active projects (stage, milestone, owner, customer), open tasks, open cross-team requests with their current dates, and pending decisions, from Amber's current team files.
  - Plans instantiated from the approved template for pilot projects, with baselines set at import.
  - Reconciliation of imported counts with the latest deck.
- **History:** imported date history cannot carry reasons that were never recorded; the ledger starts at go-live.

## 10. Working calendars
**Required for pilot.**
- **POC today:** Monday to Friday, no holidays (`src/lib/dates.ts`, `docs/SCHEDULING_MODEL.md`).
- **Needed:**
  - Amber's working-day calendar and holidays (affects scheduling, R6 and digests).
  - Plant shutdowns.
  - Optionally per-site or per-lab calendars.
- **Calendar administration:** who maintains it.

## 11. Approved manufacturing templates
**Required for pilot.**
- **POC today:**
  - One client-derived template (RD-CYCLE-AC-v1, 137 activities) plus a Variant form of it.
  - Placeholder Tooling and Infrastructure templates.
  - Mandatory deliverables assumed from activity kinds; no client-approved dependencies (`src/domain/templates.ts`).
- **Needed:**
  - Confirmed activity list (104 vs 137).
  - Per-stage mandatory deliverables and evidence rules.
  - Activity dependencies.
  - Tooling and infrastructure steps and activities.
  - Templates per product type, if Amber wants them.
  - A template administration screen with versioning; published baselines must never change.
- **Inputs:** all listed in `docs/CLIENT_ASSUMPTIONS.md`.

## 12. Teamcenter
**Optional future enhancement.**
- **POC today:** named only, tagged Simulated.
- **Possible scope:** link deliverables (drawings, BOM) to Teamcenter items by reference; read-only status of released items.
- **Requires client decision:** which deliverables originate in Teamcenter.

## 13. AQMS
**Optional future enhancement.** **Requires client decision.**
- **POC today:** named only. The original gate checklist includes an "AQMS upload link" (`POC_BUILD_PLAN.md` §9).
- **Possible scope:** store the AQMS reference against the deliverable; later, read DQA observation status.
- **Decision needed:** whether DQA observations stay in AQMS or move into the tool as structured records.

## 14. Outlook
**Required for pilot** for outbound mail (item 7). **Optional future enhancement** for inbound reply handling.
- **POC today:** "Reply Done" and "Reply with new date" are buttons in the simulated Outbox.
- **Possible scope:** parse replies to update tasks. This needs mailbox access and careful identity matching. Links back to the tool achieve most of the value with less risk.

## 15. Power BI and Planner positioning
**Requires client decision.**
- **Client evidence:** the workflow PDF roadmap (p1) mentions moving to Microsoft Planner and Power BI (as recorded in `RND_TRACKER_CURRENT_STATE.md` §21).
- **Overlap and gaps:**
  - The tool and Planner overlap on task lists.
  - Planner does not provide the stage-gate engine, request commitments, date reasons and ledger, or rule-based escalation shown in the POC.
- **Options for Amber to choose between:**
  - (a) the tool replaces Planner for R&D project work;
  - (b) the tool is the system of record and Power BI reads its reporting data;
  - (c) Planner is kept for personal or non-project tasks.
- **If Power BI is used:** a read-only reporting dataset or API is needed.

## 16. Reporting
**Required for pilot.**
- **POC today:**
  - Tower and Portfolio KPIs.
  - The ledger.
  - The weekly review export as CSV and PowerPoint.
  - Excel is honestly labelled CSV (`src/features/export/weeklyExport.ts`).
- **Needed:**
  - A native .xlsx export, since Amber asked for Excel.
  - Exports generated from server data with the viewer's permissions.
  - The pilot KPI set (`BUSINESS_VALUE_SOURCE.md`, KPI framework) with history kept for trend reporting.
- **Optional future enhancement:** scheduled weekly pack by email.

## 17. Security
**Required for pilot** (baseline). **Required for production** (full review).
- **Pilot baseline:**
  - Encrypted transport.
  - SSO.
  - Server-side authorisation.
  - Secrets held outside the client.
  - Output escaping (the POC already escapes email HTML).
  - Data hosted where Amber's policy allows.
- **Production:**
  - Amber IT security review.
  - Penetration test.
  - Dependency and vulnerability scanning.
  - Data classification of R&D project data.
  - Retention and deletion rules.
  - Incident response contacts.

## 18. Deployment
**Required for pilot.** **Requires client decision** on hosting (Amber cloud tenant, on-premises or vendor-hosted).
- **POC today:** static files deployable to any web host.
- **Needed:**
  - Separate pilot and production environments.
  - Repeatable build and release pipeline.
  - Monitoring and error reporting (the POC only logs to the browser console).
  - Backups.
  - Laptop-first responsive web, phone second (questionnaire). A native mobile app is an optional future enhancement.

## 19. User acceptance testing
**Required for pilot.**
- **Basis:** test scripts based on the five POC demo scenarios (cross-department delay, stage gate, shared model dependency, resource and lab bottleneck, new product development) using Amber's own projects.
- **Testers:** each pilot persona (head, team lead, engineer, supporting lead, DQA, Management, lab lead).
- **Acceptance criteria:** agreed in advance and tied to the confirmed client requirements.
- **Retained:** the existing automated tests (263 unit, 29 end-to-end at 1 Dec 2026) become the regression base.

## 20. Training and adoption
**Required for pilot.**
- **Training per role:**
  - Engineers: My Day.
  - Team leads: team workspace, approvals, requests.
  - Head: Control Tower decisions.
  - DQA: approvals and deliverables.
- **Data hygiene:** R&D staff recording dates for offline departments.
- **Working agreement:** the reason codes and when to use each.
- **Adoption measures:** active users, items with no update for 14 days (R4), people with no logged work. The deck already flags 25 people as "no tasks logged".
- **Transition plan:** when the deck pages are replaced by the tool's views, so teams do not keep two systems.

## 21. Operational support
**Required for production.** A pilot needs a named support contact and a feedback route.
- **Support model:** first-line support and a defect and change process.
- **Administration:**
  - Users and teams.
  - Templates.
  - Escalation thresholds.
  - Reason codes.
  - Calendars.
- **Service terms:** service levels, release notes, and ownership of business configuration on Amber's side (for example, who approves template changes).
