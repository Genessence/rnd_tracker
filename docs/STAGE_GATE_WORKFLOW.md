# Stage-gate workflow (Phase 04)

Domain: `src/domain/gate.ts`, `src/domain/deliverables.ts`. Store: the gate and deliverable actions in `src/store/store.ts`. UI: `src/features/gate/` (GateWorkspace, DeliverablesPanel), `src/features/approvals/`.

## Deliverables

- A gate activity (the stage's approval and documentation activities, per the template's stage deliverables; a POC assumption) carries `PlanActivity.deliverable`:
  - mandatory flag, status, revision
  - evidence list (metadata only)
  - submitted and reviewed by and at
  - observation, full history
- With no record it counts as PENDING, revision 0.
- **States:** PENDING → SUBMITTED → APPROVED, or RETURNED (and back to SUBMITTED on resubmit).
- Execution completion (activity DONE) is separate from technical approval.
- **Seed data:** gate activities already done at seed time are recorded as APPROVED, labelled "Approved before tracking" (history note: "imported historical record, no evidence on file"; actor shown as "Recorded before tracking"). No historical evidence is invented.

## Evidence simulation

- Evidence can be a sample document from a fixed demo list, a file reference (the browser file picker; **only name, size and type are stored**, never the file), or a document link (text; never fetched).
- It is tagged **Simulated**. Nothing is uploaded and no document storage is claimed.

## Technical review

- `addEvidence` and `submitDeliverable` (needs at least one piece of evidence; each submission adds one to the revision) are open to the owner, lead, project owner or head.
- `reviewDeliverable(storeId, 'APPROVE' | 'RETURN', observation)` is done by the stage co-approver: DQA for DV / PP / MP, the team lead for CE / Proto / Tooling, or the head.
- A **return** needs an observation. It creates a corrective child task for the activity owner (`activityId`, `followUpOf`), which appears in My Day and Team tasks, and notifies them.
- **Corrective work policy (Phase 05, POC assumption):** one open corrective task per deliverable; a further return updates it (no duplicate). Adding evidence or resubmitting never closes it. The owner can confirm the correction (complete the task) at any time; approval of the resubmission closes any corrective task still open (logged). The deliverable shows its corrective work and whether it was open at resubmission.
- **Evidence management (Phase 05):** while pending or returned, evidence not yet submitted can be removed or replaced; evidence already submitted with a revision is withdrawn (marked superseded) and kept in the revision history. Nothing changes under review or after approval.

## Gate readiness (`gateReadiness`)

- **Reported:** activity completion, mandatory deliverables submitted and approved, open critical blockers, required approvers, outstanding observations, previous decisions, and planned, committed and forecast closure dates.
- **Ready** = every mandatory deliverable done **and** approved, and no critical blocker. A critical blocker is an open blocking request on a mandatory deliverable or its child tasks.
- Other open activities and other blocking requests are warnings (POC rule, to keep the demo path practical).
- **100% progress does not mean ready.**
- `requestGate` refuses with the exact missing list ("Not ready for the DV gate: …"), and the Gates tab shows that list next to the button.

## Co-approvals (POC assumptions, unchanged)

- The team lead co-approves CE, Proto and Tooling gates. DQA co-approves DV, PP and MP gates (or the project's named DQA approver). The R&D head makes the final decision.
- A co-approver's return for correction closes the review as returned. The project stays in its stage and is **not** put on hold.

## Head decisions

| Decision | Effect |
|---|---|
| Go | Closes the stage (actual end = Go date), advances to the next applicable stage (skips SKIPPED; merged stages are reviewed together), records `advancedTo`; Board and Timeline update |
| Conditional go | As Go, plus one accountable follow-up task per condition (owner and due date), tracked after progression. **Cannot bypass unapproved mandatory deliverables** |
| Hold | Records the reason and keeps the stage. Resume restores the held stage (`heldFromStage`), or the chosen stage for seed ON_HOLD projects |
| Recycle | Keeps the stage active and links a rework task to the gate. Phase 05: the head selects which submitted or approved deliverables go back for rework (Returned, `REWORK` event; earlier approvals stay in history); the others keep their approval; a new review is needed before the gate can close. Review history is kept |
| Stop | Head only; reason recorded; terminal (no reopening policy defined by the client) |

- Outcomes are stored as `Decision.outcomeKind`, so history labels are accurate.

## Stage skip and merge

- These are `STAGE_CONFIG` asks to the head (from the creation wizard or `proposeStageChange`).
- History shows the proposal and the decision.
- A skipped stage is never completed. Merges are a POC configuration, not client rules.

## Approval history (`gateTimeline`)

Review requested → co-approval or return → resubmission → head decision (true outcome) → conditions → stage progression, each with person, date and reason.

## Cross-role

Gate status flows through shared state:
- Team workspace (gate ready)
- DQA Approvals (gate and deliverable queues)
- Head Control Tower and Approvals
- Project workspace
- Projects Board and Timeline
- Management Portfolio

## Client assumptions to confirm

- Final checklists per stage.
- Whether all open activities must be complete before a gate.
- The co-approver matrix.
- Conditional-go policy.
- Stopped-project reopening.
- Structured DQA observations.
