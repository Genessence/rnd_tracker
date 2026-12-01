// Phase 05 (5C): five deterministic demonstration scenarios for the presenter. Presenter tooling only: nothing here is
// shown in the operational workspace. Each scenario starts from the deterministic reset (src/store/store.ts initialData
// + the demo layer) with an optional prepared snapshot, a persona, a date and a route. The presenter performs the real
// interactions; each step's `done` reads actual state, so the guide never marks a step complete because Next was clicked.
// Steps without `done` are talking points and are shown without a tick.
import { closeStage, DEMO } from '../domain/demoData';
import { evaluate } from '../domain/rules';
import { requestPhase } from '../domain/requests';
import { syncStagePlan } from '../domain/milestones';
import { DEMO_MODEL_IDS, DEMO_PROGRAMME_ID, DEMO_SHARED_ACTIVITY_ID, DEMO_SHARED_REQUEST_ID } from '../domain/seed';
import { initialData, useStore, type AppData } from '../store/store';
import type { Deliverable, PlanActivity } from '../domain/types';

export interface ScenarioStep {
  persona: string;
  route: string;
  action: string;
  expect: string;
  point: string;
  done?: (s: AppData) => boolean;
}
export interface Scenario {
  id: string;
  name: string;
  objective: string;
  persona: string;
  route: string;
  projectId: string;
  /** What the starting state contains (shown in the launcher). */
  start: string;
  outcome: string;
  prepare?: (d: AppData) => AppData;
  steps: ScenarioStep[];
}

const { head: HEAD, racLead: TL, engineer: ENG, elecLead: ELEC, dqa: DQA, labLead: LAB, sac: SAC } = DEMO;
const act = (s: AppData, pid: string, aid: string) => s.projects.find((p) => p.id === pid)?.plan?.find((a) => a.activityId === aid);
const del = (a?: PlanActivity): Deliverable | undefined => a?.deliverable;
/** The Electronics request raised on SAC 3.7.9 during Scenario 01 (the latest one). */
const s01Req = (s: AppData) => [...s.requests].reverse().find((r) => r.projectId === SAC && r.activityId === 'A3_7_9' && r.toId === 'electronics');
const headEx = (s: AppData, pid: string) => evaluate(s, s.demoToday).filter((e) => e.routedToId === HEAD && (e.entityId.startsWith(`${pid}:`)));
const sharedReq = (s: AppData) => s.requests.find((r) => r.id === DEMO_SHARED_REQUEST_ID);

export const SCENARIOS: Scenario[] = [
  {
    id: 's01', name: 'Cross-department delay', projectId: SAC, persona: TL, route: `/projects/${SAC}?tab=activities`,
    objective: 'Show early visibility of a blocked activity, a traceable commitment and exception-based head intervention.',
    start: 'SAC 12K 5S H&C in DV (demo schedule). 3.7.9 DV machine software validation is assigned to Jatin, not blocked. DV closure committed 29 Oct.',
    outcome: 'The Electronics delay is attributed once, DV sign-off moves while the parallel lab branch does not, and the head\'s exception is followed through to closure.',
    steps: [
      { persona: TL, route: `/projects/${SAC}?tab=activities`, action: 'Open 3.7.9 DV machine software validation and confirm Jatin owns it.', expect: 'The work-item drawer shows owner, committed and forecast dates.', point: 'One shared work item, the same in every view.' },
      { persona: ENG, route: '/my-day', action: 'Open My Day and find 3.7.9 under this week.', expect: 'Overdue, due today, blocked and upcoming work are grouped.', point: 'The engineer sees only their own work.' },
      { persona: ENG, route: '/my-day', action: 'Open 3.7.9 (Activities tab), More actions › Raise request to Electronics: "Inverter controller software".', expect: 'The activity shows Blocked → Electronics.', point: 'A blocker is a tracked request, not a phone call.',
        done: (s) => !!s01Req(s) },
      { persona: ELEC, route: '/requests?queue=incoming', action: 'As Electronics, acknowledge the request.', expect: 'Phase moves to Awaiting commitment.', point: 'The supporting team owns its response.',
        done: (s) => { const r = s01Req(s); return !!r && requestPhase(r) !== 'AWAITING_ACK'; } },
      { persona: ELEC, route: '/requests?queue=incoming', action: 'Propose a commitment date.', expect: 'Awaiting acceptance by RAC.', point: 'A proposed date is not yet a commitment.',
        done: (s) => !!s01Req(s)?.history.some((h) => h.type === 'COMMITTED') },
      { persona: ENG, route: '/requests?queue=outgoing', action: 'Counter if needed, then accept the proposed date.', expect: 'The request is Accepted; 3.7.9 is constrained by it.', point: 'Negotiation is recorded.',
        done: (s) => !!s01Req(s)?.history.some((h) => h.type === 'ACCEPTED') },
      { persona: ELEC, route: '/requests?queue=incoming', action: 'Revise commitment… to a date after 29 Oct (e.g. 2 Nov), pick a reason and book it to Electronics.', expect: 'A reason and the responsible department are required.', point: 'Changing a promise needs a reason.',
        done: (s) => { const r = s01Req(s); return !!r && s.dateChanges.some((c) => c.entity === 'request' && c.entityId === r.id && c.field === 'committed' && !!c.reasonCode && !!c.attributedTo); } },
      { persona: TL, route: `/projects/${SAC}?tab=timeline`, action: 'Open the project Gantt.', expect: 'DV sign-off (3.8) forecast moves past its commitment; 3.7.6 on the lab branch does not move.', point: 'Only driven successors move.',
        // From the recorded changes (stays true after a later recovery): 3.8 was pushed past its commitment as a knock-on;
        // 3.7.6 on the parallel lab branch never moved.
        done: (s) => { const a = act(s, SAC, 'A3_8'); return !!a && s.dateChanges.some((c) => c.entityId === `${SAC}:A3_8` && c.field === 'forecast' && !!c.originId && c.to > a.committedEnd)
          && !s.dateChanges.some((c) => c.entityId === `${SAC}:A3_7_6`); } },
      { persona: HEAD, route: '/ledger', action: 'Open the delay ledger.', expect: 'The days are booked once to Electronics as the root cause.', point: 'Knock-on moves are not double-counted.',
        done: (s) => { const r = s01Req(s); return !!r && s.dateChanges.some((c) => c.entityId === r.id && c.attributedTo === 'electronics' && !c.originId); } },
      { persona: HEAD, route: '/tower', action: 'Milestone risk › SAC 12K 5S H&C › Request recovery plan, add a note, Request recovery plan again to send.', expect: 'The item moves to Following up; Satbir gets a recovery task.', point: 'The head acts on exceptions, not routine work.',
        done: (s) => s.tasks.some((t) => t.projectId === SAC && t.title.startsWith('Recovery plan') && t.ownerIds.includes(TL)) },
      { persona: ELEC, route: '/requests?queue=incoming', action: 'Mark the software delivered.', expect: 'RAC is asked to confirm receipt.', point: 'Delivery and receipt are separate.',
        done: (s) => !!s01Req(s)?.deliveredAt },
      { persona: ENG, route: '/requests?queue=outgoing', action: 'Confirm receipt.', expect: '3.7.9 is unblocked.', point: 'The dependency closes when the requester confirms.',
        done: (s) => !!s01Req(s)?.receivedAt },
      { persona: ENG, route: '/my-day', action: 'Complete 3.7.9.', expect: 'The activity shows Completed with today\'s actual date.', point: 'Actuals are recorded by the owner.',
        done: (s) => act(s, SAC, 'A3_7_9')?.status === 'DONE' },
      { persona: TL, route: `/projects/${SAC}?tab=activities`, action: 'Open "DV Signed off" (3.8), More actions › Move forecast back to 29 Oct with a reason (e.g. Capacity); or as head approve the revised date.', expect: 'The head\'s exception for this project clears.', point: 'Following up ends when the problem is gone, not when a decision was typed.',
        done: (s) => !!s01Req(s)?.receivedAt && headEx(s, SAC).length === 0 },
    ],
  },
  {
    id: 's02', name: 'Manufacturing stage gate', projectId: SAC, persona: ENG, route: `/projects/${SAC}?tab=gates`,
    objective: 'Show controlled DV → PP progression: evidence, DQA review with an accountable correction, co-approval and the head\'s Go.',
    start: 'Prepared snapshot: SAC 12K 5S H&C with every DV activity done. 3.6.1 test plan is awaiting DQA review; 3.8 DV sign-off is done but has no evidence. Both owned by Jatin.',
    outcome: 'The project moves to PP; Board, Timeline and gate history update from the same record.',
    prepare: (d) => ({
      ...d,
      projects: d.projects.map((p) => {
        if (p.id !== SAC || !p.plan) return p;
        const c = closeStage(p, 'DV', '2026-10-12', DQA);
        const plan = c.plan!.map((a) => a.activityId === 'A3_6_1' ? { ...a, ownerId: ENG, deliverable: { ...a.deliverable!, status: 'SUBMITTED' as const, reviewedAt: undefined, reviewedById: undefined,
          history: a.deliverable!.history.filter((h) => h.action !== 'APPROVED') } }
          : a.activityId === 'A3_8' ? { ...a, ownerId: ENG, deliverable: { mandatory: true, status: 'PENDING' as const, revision: 0, demo: true, history: [] } } : a);
        return syncStagePlan({ ...c, plan }, d.decisions);
      }),
      labBookings: d.labBookings.map((b) => (b.id === 'lb-005' ? { ...b, workItemId: undefined } : b)),
      // The DV production guideline is approved in this snapshot, so its corrective task is already closed.
      tasks: d.tasks.map((t) => (t.id === 'tsk-demo-corr-1' ? { ...t, status: 'DONE' as const, doneDate: '2026-10-12' } : t)),
    }),
    steps: [
      { persona: ENG, route: `/projects/${SAC}?tab=gates`, action: 'On 3.8 DV sign-off, add evidence (sample document) and submit for review.', expect: 'Rev 1 is Submitted to DQA.', point: 'Evidence is a simulated reference; nothing is uploaded.',
        done: (s) => (del(act(s, SAC, 'A3_8'))?.revision ?? 0) >= 1 },
      { persona: DQA, route: '/approvals', action: 'As DQA, open the deliverable queue and return 3.6.1 with an observation.', expect: 'The deliverable is Returned with the observation.', point: 'Quality review is recorded against a revision.',
        done: (s) => !!del(act(s, SAC, 'A3_6_1'))?.history.some((h) => h.action === 'RETURNED') },
      { persona: ENG, route: '/my-day', action: 'Open My Day (view All): the corrective task is there. On the Gates tab add corrected evidence and resubmit 3.6.1.', expect: 'Rev 2 Submitted; the corrective task stays linked until approval.', point: 'Corrections are accountable work.',
        done: (s) => (del(act(s, SAC, 'A3_6_1'))?.revision ?? 0) >= 2 },
      { persona: DQA, route: '/approvals', action: 'Approve 3.6.1 and 3.8.', expect: 'Both Approved; the corrective task closes.', point: 'Approval closes the observation.',
        done: (s) => del(act(s, SAC, 'A3_6_1'))?.status === 'APPROVED' && del(act(s, SAC, 'A3_8'))?.status === 'APPROVED' },
      { persona: TL, route: `/projects/${SAC}?tab=gates`, action: 'Review readiness and request the DV gate review.', expect: 'Readiness is green; the review goes to DQA first.', point: '100% progress alone does not open a gate.',
        done: (s) => s.decisions.some((d) => d.kind === 'GATE' && d.projectId === SAC) },
      { persona: DQA, route: '/approvals', action: 'Co-approve the gate.', expect: 'It moves to the head.', point: 'Co-approval matrix (POC assumption).',
        done: (s) => s.decisions.some((d) => d.kind === 'GATE' && d.projectId === SAC && !!d.coApprovedBy) },
      { persona: HEAD, route: '/approvals', action: 'Record Go.', expect: 'SAC 12K 5S H&C moves from DV to PP.', point: 'Only the gate engine moves a stage.',
        done: (s) => s.projects.find((p) => p.id === SAC)?.stage === 'PP' },
      { persona: HEAD, route: '/projects', action: 'Open Projects in Board view, then Timeline, then the project\'s gate history.', expect: 'The card is in the PP column; history lists the full chain.', point: 'One record drives every view.' },
    ],
  },
  {
    id: 's03', name: 'Shared model dependency', projectId: DEMO_MODEL_IDS[0], persona: TL, route: `/programmes/${DEMO_PROGRAMME_ID}`,
    objective: 'Show one support requirement serving two models: one commitment, one root cause, both forecasts.',
    start: 'Top Discharge ODU (demo programme) with 3.0 TR and 5.0 TR Cool Only in Proto. Shared Electronics request "Common inverter controller drive software" acknowledged, no date yet.',
    outcome: 'Both models\' 2.3.8 forecasts follow the revised commitment; the ledger counts one root cause; receipt unblocks both.',
    steps: [
      { persona: TL, route: `/programmes/${DEMO_PROGRAMME_ID}`, action: 'Open the mother project and its two models.', expect: 'The shared blocker lists both models.', point: 'Shared components are visible across models.' },
      { persona: ELEC, route: '/team/electronics?view=requests', action: 'As Electronics, on the Requests tab click Allocate on the shared request and pick an engineer.', expect: 'A support task appears in the Electronics team.', point: 'One allocation, not two.',
        done: (s) => s.tasks.some((t) => t.supportsRequestId === DEMO_SHARED_REQUEST_ID) },
      { persona: ELEC, route: `/requests?id=${DEMO_SHARED_REQUEST_ID}`, action: 'Propose a commitment date.', expect: 'Awaiting acceptance by RAC.', point: 'A proposal is not a promise.',
        done: (s) => !!sharedReq(s)?.history.some((h) => h.type === 'COMMITTED') },
      { persona: TL, route: `/requests?id=${DEMO_SHARED_REQUEST_ID}`, action: 'As RAC, accept the date.', expect: 'Accepted for both models.', point: 'The primary consumer accepts for both (POC policy).',
        done: (s) => !!sharedReq(s)?.history.some((h) => h.type === 'ACCEPTED') },
      { persona: ELEC, route: `/requests?id=${DEMO_SHARED_REQUEST_ID}`, action: 'Revise the accepted date later (e.g. 20 Nov, past both models\' needs) with a reason.', expect: 'Both models\' 2.3.8 forecasts move.', point: 'One change, two projects affected.',
        done: (s) => DEMO_MODEL_IDS.every((pid) => { const a = act(s, pid, DEMO_SHARED_ACTIVITY_ID); return !!a && a.forecastEnd > a.committedEnd; }) },
      { persona: HEAD, route: '/ledger', action: 'Open the ledger.', expect: 'One root-cause entry booked to Electronics.', point: 'No double counting across models.' },
      { persona: ELEC, route: `/requests?id=${DEMO_SHARED_REQUEST_ID}`, action: 'Record delivery.', expect: 'Awaiting receipt.', point: 'Delivery is not yet receipt.',
        done: (s) => !!sharedReq(s)?.deliveredAt },
      { persona: TL, route: `/requests?id=${DEMO_SHARED_REQUEST_ID}`, action: 'Confirm receipt (primary consumer, documented POC policy).', expect: 'Both models\' 2.3.8 are no longer blocked.', point: 'One confirmation for a shared release (to confirm with Amber).',
        done: (s) => !!sharedReq(s)?.receivedAt && DEMO_MODEL_IDS.every((pid) => act(s, pid, DEMO_SHARED_ACTIVITY_ID)?.status !== 'BLOCKED') },
    ],
  },
  {
    id: 's04', name: 'Resource and lab bottleneck', projectId: SAC, persona: LAB, route: '/labs',
    objective: 'Show a lab slot conflict caught before it happens, the revised commitment it causes, and a workload rebalance.',
    start: 'DV PSY test for SAC 12K 5S H&C requested in Psy Lab 4/5 on 15–19 Oct, which overlaps a booked stress test. The request is linked to a DV activity.',
    outcome: 'The test is booked in the next free slot, the linked forecast moves with reason Lab slot, and the team lead reassigns work.',
    steps: [
      { persona: LAB, route: '/labs', action: 'Open the requested DV PSY test (SAC 12K 5S H&C).', expect: 'Lab, dates, linked activity and requester.', point: 'Tests link to engineering work.' },
      { persona: LAB, route: '/labs', action: 'Point at the conflict on the request row.', expect: 'It names the overlapping stress test; only the next free slot can be booked (a move into a taken slot is refused).', point: 'Conflicts are caught, not discovered on the day.' },
      { persona: LAB, route: '/labs', action: 'Book the suggested slot.', expect: 'Booked; the requester is notified.', point: 'Demo availability (Simulated).',
        done: (s) => s.labBookings.find((b) => b.id === 'lb-005')?.state === 'BOOKED' },
      { persona: TL, route: `/projects/${SAC}?tab=timeline`, action: 'Show the linked activity on the Gantt.', expect: 'Its forecast moved, reason Lab slot, booked to Lab.', point: 'The schedule follows the resource.',
        done: (s) => s.dateChanges.some((c) => c.reasonCode === 'LAB_SLOT' && c.entityId.startsWith(`${SAC}:`)) },
      { persona: TL, route: '/team/rac?view=workload', action: 'Open Workload and pick an overloaded engineer.', expect: 'Their open, overdue and blocked work with a reassign control.', point: 'Capacity is visible per person.' },
      { persona: TL, route: '/team/rac?view=workload', action: 'Reassign one SAC 12K 5S H&C activity (e.g. 3.7.9 on Jatin) to a less loaded engineer.', expect: 'The new owner is notified; history records the change.', point: 'Rebalancing is deliberate, never automatic.',
        done: (s) => s.actionLog.some((l) => l.action === 'ACTIVITY_ASSIGN' && l.entityId.startsWith(`${SAC}:`)) },
    ],
  },
  {
    id: 's05', name: 'New product development', projectId: '', persona: TL, route: '/team/rac',
    objective: 'Show standardised project initiation: template, stages, feasible milestones, allocation and a published baseline.',
    start: 'Reset state. Satbir (RAC team leader) on his team page.',
    outcome: 'The new project is published with baseline v1; the engineer sees assigned work; it appears in List, Board and Timeline.',
    steps: [
      { persona: TL, route: '/team/rac', action: 'Click New project; enter product name and customer.', expect: 'The six-step wizard opens.', point: 'One guided start for every project.' },
      { persona: TL, route: '/team/rac', action: 'Add two models (mother project), pick Full NPD, review stages and milestone feasibility; on Team tick Jatin and apply suggestions.', expect: 'Infeasible targets are blocked with the gap in days.', point: 'Planning uses the template, not a blank sheet.' },
      { persona: TL, route: '/team/rac', action: 'Publish.', expect: 'Two projects with baseline v1 open in the workspace.', point: 'Ownership is clear from publication.',
        done: (s) => s.projects.some((p) => p.source === 'user' && p.status === 'ACTIVE' && !!p.baselines?.length) },
      { persona: ENG, route: '/my-day', action: 'As Jatin, open My Day.', expect: 'Activities from the new project are listed.', point: 'Assignments reach people at once.',
        done: (s) => s.projects.some((p) => p.source === 'user' && p.status === 'ACTIVE' && !!p.plan?.some((a) => a.ownerId === ENG)) },
      { persona: TL, route: '/projects', action: 'Switch List, Board and Timeline.', expect: 'The new projects appear in all three with the same counts.', point: 'One project list, three views.' },
      { persona: 'p-management-lead', route: '/portfolio', action: 'As Management, open the portfolio.', expect: 'The new project is visible, read-only.', point: 'Leadership sees status without asking.' },
    ],
  },
];

export const scenarioById = (id?: string) => SCENARIOS.find((x) => x.id === id);

/** Index of the first verifiable step not yet done (-1 when every verifiable step is done). */
export function currentStep(sc: Scenario, s: AppData): number {
  return sc.steps.findIndex((st) => st.done && !st.done(s));
}

/** Replaces the demo data with the scenario's starting state (the caller confirms first). UI preferences live in their
 *  own localStorage keys and are kept. */
export function loadScenario(id: string): Scenario | undefined {
  const sc = scenarioById(id);
  if (!sc) return undefined;
  const base = initialData();
  useStore.setState({ ...(sc.prepare ? sc.prepare(base) : base), currentPersonId: sc.persona, scenario: sc.id });
  return sc;
}
