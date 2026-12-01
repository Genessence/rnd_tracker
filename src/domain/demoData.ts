// Phase 05 (5B): deterministic demo enrichment, applied on top of the seed at every reset. Pure.
//
// Nothing in /seed is edited. Imported projects keep their names, teams, customers and stages; a selected few get an
// illustrative schedule generated from the template (source 'demo', with DEMO_SCHEDULE_NOTE), and every added
// request, decision, task and deliverable record is flagged `demo: true`. No historical performance is invented:
// dates before the demo date on these schedules are synthetic and say so. Other imported projects stay "No schedule".
import { template as seedTemplate } from './seed';
import { getTemplate } from './templates';
import { applyProgress, scheduleTemplate, type PlanOwners } from './scheduler';
import { deriveStagePlan, syncStagePlan } from './milestones';
import { cascadePlan, evaluate, type RuleState } from './rules';
import { isGateItem } from './gate';
import { planToScheduleInput, schedule } from './schedule';
import { projectDependencies } from './health';
import { addWorkingDays } from '../lib/dates';
import type { DateChange, Decision, Deliverable, Exception, PlanActivity, Project, RailStage, Request, StageCode, Task, LabBooking } from './types';

export const DEMO_SCHEDULE_NOTE =
  'Demo schedule: an illustrative plan generated from the R&D cycle template for the demonstration. Not an Amber-approved schedule; dates before 13 Oct are synthetic.';

/** Demo personas and ids the scenarios refer to. */
export const DEMO = {
  head: 'p-mahender', racLead: 'p-satbir-singh', engineer: 'p-jatin-sharma', elecLead: 'p-dhiraj-gupta', dqa: 'p-dqa-lead', labLead: 'p-deepak-kumar',
  /** Scenario 01 (cross-department delay) and 02 (DV gate, prepared snapshot) and 04 (lab slot). */
  sac: 'prj-rac-04',
  /** Gate awaiting DQA co-approval / co-approved and awaiting the head. */
  gateDqa: 'prj-cac-06', gateHead: 'prj-duct-02',
  /** Delayed with a pending commitment extension (head) and a recovery plan already requested. */
  delayed: 'prj-rac-03', overdue: 'prj-cac-01',
  tooling: 'prj-structure-07', infra: 'prj-lab-06',
} as const;

/** `slack`: the stage's work is planned to finish this many working days before `end`, the committed milestone (an
 *  on-track project has room before its commitment; health turns amber only inside the last 5 working days, Q11). */
type Cfg = { id: string; stage: RailStage | 'TOOLING' | 'INFRA'; end: string; incharge: string; members: string[]; templateId: 'FULL_NPD' | 'TOOLING' | 'INFRA'; slack?: number };
const PLANNED: Cfg[] = [
  { id: DEMO.sac, templateId: 'FULL_NPD', stage: 'DV', end: '2026-10-28', incharge: 'p-suraj-mehta', members: ['p-sashi', 'p-sanjeev-kumar'] },
  { id: DEMO.gateDqa, templateId: 'FULL_NPD', stage: 'DV', end: '2026-10-23', incharge: 'p-nishu-kumar', members: ['p-krishna-rawat', 'p-gurjant-singh'] },
  { id: DEMO.gateHead, templateId: 'FULL_NPD', stage: 'DV', end: '2026-10-30', incharge: 'p-gurkirpal-singh', members: ['p-shivani-sharma', 'p-gaurav-kulkarni-duct'] },
  { id: DEMO.delayed, templateId: 'FULL_NPD', stage: 'PROTO', end: '2026-10-16', incharge: 'p-pawan-kumar', members: ['p-abhishek-sharma', 'p-suraj-mehta'] },
  { id: DEMO.overdue, templateId: 'FULL_NPD', stage: 'PROTO', end: '2026-10-08', incharge: 'p-krishna-rawat', members: ['p-gaurav-negi-cac', 'p-nishu-kumar'] },
  { id: DEMO.tooling, templateId: 'TOOLING', stage: 'TOOLING', end: '2026-10-29', incharge: 'p-mohd-adnan', members: ['p-saurav-jha'] },
  { id: DEMO.infra, templateId: 'INFRA', stage: 'INFRA', end: '2026-11-20', incharge: 'p-deepak-kumar', members: [] },
  // On-track examples (Phase 05.1): committed milestones from the 13 Oct deck, stage work planned with slack before them.
  { id: 'prj-apwd-06', templateId: 'FULL_NPD', stage: 'PROTO', end: '2026-11-27', slack: 8, incharge: 'p-manoj-kainwal', members: [] },
  { id: 'prj-duct-09', templateId: 'FULL_NPD', stage: 'PP', end: '2026-12-04', slack: 8, incharge: 'p-shivani-sharma', members: ['p-gaurav-kulkarni-duct'] },
  { id: 'prj-lab-02', templateId: 'INFRA', stage: 'INFRA', end: '2026-11-27', slack: 6, incharge: 'p-deepak-kumar', members: [] },
  { id: 'prj-lab-04', templateId: 'INFRA', stage: 'INFRA', end: '2026-12-04', slack: 8, incharge: 'p-deepak-kumar', members: [] },
];
export const DEMO_SCHEDULED_IDS = PLANNED.map((c) => c.id);

/** Minimal slice of the app data the enrichment reads and writes. */
export interface DemoData {
  demoToday: string;
  teams: { id: string; leaderId: string }[];
  projects: Project[];
  tasks: Task[];
  requests: Request[];
  decisions: Decision[];
  dateChanges: DateChange[];
  labBookings: LabBooking[];
}

/** Progress for a single-stage track template (TOOLING / INFRA): ended → done, spanning today → in progress. */
const trackProgress = (plan: PlanActivity[], today: string) => plan.map((a) =>
  a.baselineEnd < today ? { ...a, status: 'DONE' as const, actualEnd: a.baselineEnd }
    : a.baselineStart <= today ? { ...a, status: 'IN_PROGRESS' as const } : a);

function scheduled(p: Project, c: Cfg, leaderId: string, today: string): Project {
  const owners: PlanOwners = { leaderId, inchargeId: c.incharge, memberIds: c.members, sourcingId: 'p-sourcing-lead' };
  const t = getTemplate(c.templateId)!;
  const workEnd = c.slack ? addWorkingDays(c.end, -c.slack) : c.end;
  const raw = scheduleTemplate(c.templateId === 'FULL_NPD' ? seedTemplate : t.template, { stage: c.stage as RailStage, endDate: workEnd }, owners);
  let plan = c.templateId === 'FULL_NPD' ? applyProgress(raw, c.stage as RailStage, today) : trackProgress(raw, today);
  // The template's proportional layout ignores the DV dependency durations; align the generated (synthetic) dates of
  // open DV work with the engine so the demo starts consistent (baseline = committed = forecast, nothing slipping).
  if (c.templateId === 'FULL_NPD' && c.stage === 'DV') {
    const r = schedule(planToScheduleInput(p.id, plan, []), projectDependencies({ ...p, plan, templateId: 'FULL_NPD' }), today);
    if (r.ok) plan = plan.map((a) => {
      const ef = r.rows[`${p.id}:${a.activityId}`]?.ef;
      return a.status !== 'DONE' && ef && ef > a.forecastEnd ? { ...a, baselineEnd: ef, committedEnd: ef, forecastEnd: ef } : a;
    });
  }
  const stages = t.stages.map((x) => x.code);
  // With slack, the current stage's committed and baseline end is the milestone itself, after the planned work.
  const stagePlan = deriveStagePlan(plan, stages).map((e) => (c.slack && e.stage === c.stage ? { ...e, committedEnd: c.end, baselineEnd: c.end } : e));
  const groups = t.stages[0].groups.map((g) => g.name.replace(/\s+/g, ' ').trim());
  const firstOpen = plan.find((a) => a.status !== 'DONE');
  const trackStep = c.templateId === 'FULL_NPD' ? undefined : Math.max(0, groups.indexOf(firstOpen?.subStage ?? groups[0]));
  return {
    ...p, plan, stagePlan, templateId: t.id, templateVersion: t.version, status: 'ACTIVE', source: 'demo', note: DEMO_SCHEDULE_NOTE,
    stage: c.stage as StageCode, ...(trackStep != null ? { trackStep } : {}),
    baselines: [{ version: 1, at: plan[0].baselineStart, byId: leaderId, reason: 'Demo schedule (illustrative)', stages: stagePlan.map((x) => ({ stage: x.stage, start: x.baselineStart, end: x.baselineEnd })) }],
  };
}

const approvedRecord = (a: PlanActivity, reviewerId: string, at: string): Deliverable => ({
  mandatory: true, status: 'APPROVED', revision: 1, demo: true,
  evidence: [{ kind: 'sample', name: 'Stage_signoff_minutes.pdf', ref: 'signoff', size: 128_900, addedAt: at, addedById: a.ownerId ?? reviewerId, submittedRev: 1 }],
  submittedAt: at, submittedById: a.ownerId, reviewedAt: at, reviewedById: reviewerId,
  history: [
    { at, byId: a.ownerId ?? reviewerId, action: 'SUBMITTED', revision: 1, note: 'Demo scenario' },
    { at, byId: reviewerId, action: 'APPROVED', revision: 1, note: 'Demo scenario' },
  ],
});

/** Marks every activity of a stage done by `by` (latest actual = min(baseline end, by)) with approved deliverables. */
export function closeStage(p: Project, stage: StageCode, by: string, reviewerId: string): Project {
  return { ...p, plan: p.plan!.map((a) => {
    if (a.stage !== stage) return a;
    const actualEnd = a.baselineEnd < by ? a.baselineEnd : by;
    const done = { ...a, status: 'DONE' as const, actualEnd, forecastEnd: a.forecastEnd > actualEnd ? actualEnd : a.forecastEnd };
    return isGateItem(a) ? { ...done, deliverable: approvedRecord(done, reviewerId, actualEnd) } : done;
  }) };
}

const patchAct = (p: Project, aid: string, fn: (a: PlanActivity) => PlanActivity): Project =>
  ({ ...p, plan: p.plan!.map((a) => (a.activityId === aid ? fn(a) : a)) });

const req = (r: Omit<Request, 'comments' | 'toKind' | 'fromTeamId'> & Partial<Pick<Request, 'comments' | 'toKind' | 'fromTeamId'>>): Request =>
  ({ toKind: 'TEAM', fromTeamId: 'rac', comments: [], demo: true, ...r });

/**
 * Applies the demo layer. Deterministic: fixed ids (`*-demo-*`), fixed dates relative to the 13 Oct demo date.
 * Every record links to a real project, activity or task in the data it is given.
 */
export function enrichDemo<T extends DemoData>(d: T): T {
  const today = d.demoToday;
  const lead = (teamId: string) => d.teams.find((t) => t.id === teamId)?.leaderId ?? '';
  const dateChanges: DateChange[] = [];
  const decisions: Decision[] = [];
  const requests: Request[] = [];
  const tasks: Task[] = [];
  let seq = 0;
  const ctx = { byId: '', at: today, nextId: () => `dc-demo-${++seq}` };

  let projects = d.projects.map((p) => {
    const c = PLANNED.find((x) => x.id === p.id);
    return c && !p.plan ? scheduled(p, c, p.ownerId || lead(p.teamId), today) : p;
  });
  const P = (id: string) => projects.find((p) => p.id === id);
  const set = (p: Project) => { projects = projects.map((x) => (x.id === p.id ? p : x)); };
  const yesterday = addWorkingDays(today, -1);

  // ---- SAC 12K 5S H&C (DV, Scenario 01 / 04): software validation 3.7.9 owned by the engineer, unblocked; one DV
  // deliverable waiting for DQA review; two upcoming PP activities unassigned; one engineer activity completed yesterday.
  let sac = P(DEMO.sac);
  if (sac?.plan) {
    sac = patchAct(sac, 'A3_7_9', (a) => ({ ...a, ownerId: DEMO.engineer }));
    const doneYesterday = sac.plan!.filter((a) => a.stage === 'DV' && a.status === 'DONE' && !isGateItem(a)).at(-1);
    if (doneYesterday) sac = patchAct(sac, doneYesterday.activityId, (a) => ({ ...a, ownerId: DEMO.engineer, actualEnd: yesterday }));
    sac = patchAct(sac, 'A3_6_1', (a) => ({ ...a, deliverable: {
      mandatory: true, status: 'SUBMITTED', revision: 1, demo: true, submittedAt: yesterday, submittedById: a.ownerId,
      evidence: [{ kind: 'sample', name: 'DV_test_report.pdf', ref: 'dv-report', size: 1_204_800, addedAt: yesterday, addedById: a.ownerId ?? DEMO.engineer, submittedRev: 1 }],
      history: [{ at: yesterday, byId: a.ownerId ?? DEMO.engineer, action: 'EVIDENCE_ADDED', revision: 0, note: 'DV_test_report.pdf' }, { at: yesterday, byId: a.ownerId ?? DEMO.engineer, action: 'SUBMITTED', revision: 1, note: 'Demo scenario' }],
    } }));
    for (const aid of ['A4_2', 'A4_3']) sac = patchAct(sac, aid, (a) => ({ ...a, ownerId: undefined }));
    set(sac);
  }

  // ---- SAC: DV production guideline returned by DQA with an observation; the corrective task is on Jatin's My Day.
  const sacR = P(DEMO.sac);
  const RET = 'A3_1_3';
  if (sacR?.plan?.some((a) => a.activityId === RET && a.status === 'DONE')) {
    const sub = addWorkingDays(today, -3);
    const obs = 'Production guideline misses the brazing torque table';
    const a0 = sacR.plan.find((a) => a.activityId === RET)!;
    set(patchAct(sacR, RET, (a) => ({ ...a, ownerId: DEMO.engineer, deliverable: {
      mandatory: true, status: 'RETURNED', revision: 1, demo: true, submittedAt: sub, submittedById: DEMO.engineer, reviewedAt: yesterday, reviewedById: DEMO.dqa, observation: obs,
      evidence: [{ kind: 'sample', name: 'Control_plan_rev_A.xlsx', ref: 'ctrl-plan', size: 61_300, addedAt: sub, addedById: DEMO.engineer, submittedRev: 1 }],
      history: [
        { at: sub, byId: DEMO.engineer, action: 'SUBMITTED', revision: 1, note: 'Demo scenario' },
        { at: yesterday, byId: DEMO.dqa, action: 'RETURNED', revision: 1, note: obs },
      ],
    } })));
    tasks.push({ id: 'tsk-demo-corr-1', title: `Correct ${a0.sNo} ${a0.name} (rev 1): ${obs}`,
      teamId: 'rac', projectId: DEMO.sac, stage: 'DV', ownerIds: [DEMO.engineer], size: 'S', status: 'OPEN', waitingOn: null,
      baselineDate: addWorkingDays(today, 2), committedDate: addWorkingDays(today, 2), forecastDate: addWorkingDays(today, 2), lastUpdatedAt: yesterday,
      source: 'generated', activityId: `${DEMO.sac}:${RET}`, followUpOf: `${DEMO.sac}:${RET}`, demo: true });
  }

  // ---- Gates: MEI 36K Cassette waits for DQA co-approval; 5.5TR Inv Duct is co-approved and waits for the head.
  for (const [id, raisedOn, coApproved] of [[DEMO.gateDqa, yesterday, false], [DEMO.gateHead, addWorkingDays(today, -2), true]] as const) {
    const p0 = P(id);
    if (!p0?.plan) continue;
    const p = closeStage(p0, 'DV', raisedOn, DEMO.dqa);
    set(p);
    const n = p.plan!.filter((a) => a.stage === 'DV' && isGateItem(a)).length;
    decisions.push({ id: `dec-demo-gate-${id}`, teamId: p.teamId, kind: 'GATE', status: 'PENDING', raisedById: p.ownerId, raisedOn, projectId: p.id, stage: 'DV',
      title: `${p.name}: DV gate`, ask: `All ${n} DV deliverables done and approved. Go to PP?`, demo: true,
      ...(coApproved ? { coApprovedBy: DEMO.dqa } : { approverId: DEMO.dqa }) });
  }

  // ---- Amber CBU 18K 3S 10-pole (Proto, delayed): Sourcing slip on one open Proto activity cascades to Proto sign-off;
  // the team lead asks the head for a new Proto commitment (date past the milestone → head).
  let late = P(DEMO.delayed);
  if (late?.plan) {
    const i = late.plan.findIndex((a) => a.stage === 'PROTO' && a.status !== 'DONE' && a.dependencyTeam === 'sourcing');
    const k = i >= 0 ? i : late.plan.findIndex((a) => a.stage === 'PROTO' && a.status !== 'DONE');
    if (k >= 0) {
      const a = late.plan[k];
      const to = addWorkingDays(a.forecastEnd, 5);
      const root: DateChange = { id: 'dc-demo-root-1', entity: 'activity', entityId: `${late.id}:${a.activityId}`, field: 'forecast', from: a.forecastEnd, to,
        reasonCode: 'SUPPLIER', note: 'Compressor samples delayed at supplier (demo scenario)', attributedTo: 'sourcing', byId: a.ownerId ?? late.ownerId, at: addWorkingDays(today, -3) };
      const plan = [...late.plan];
      plan[k] = { ...a, forecastEnd: to };
      const follow: DateChange[] = [];
      late = { ...late, plan: cascadePlan(late.id, plan, k, 'sourcing', { ...ctx, byId: root.byId, at: root.at }, follow, root.id) };
      dateChanges.push(root, ...follow);
      set(late);
      const proto = late.plan!.filter((x) => x.stage === 'PROTO');
      const sign = [...proto].reverse().find((x) => /sign ?off/i.test(x.name)) ?? proto.at(-1)!;
      decisions.push({ id: 'dec-demo-ext-1', teamId: late.teamId, kind: 'DATE_EXTENSION', status: 'PENDING', raisedById: DEMO.racLead, raisedOn: yesterday,
        title: `${sign.sNo} ${sign.name} · ${late.name}`, ask: 'Sourcing: compressor samples delayed. New Proto sign-off commitment needed.', itemId: `${late.id}:${sign.activityId}`,
        proposedDate: sign.forecastEnd, projectId: late.id, demo: true });
    }
  }

  // ---- 22K 3S INV H&C Tower (Proto closure 8 Oct, overdue): Electronics software late; sign-off re-forecast.
  let od = P(DEMO.overdue);
  if (od?.plan) {
    const sign = od.plan.filter((x) => x.stage === 'PROTO').at(-1)!;
    const to = addWorkingDays(today, 5);
    dateChanges.push({ id: 'dc-demo-root-2', entity: 'activity', entityId: `${od.id}:${sign.activityId}`, field: 'forecast', from: sign.forecastEnd, to,
      reasonCode: 'FIRMWARE', note: 'Proto software release from Electronics overdue (demo scenario)', attributedTo: 'electronics', byId: sign.ownerId ?? od.ownerId, at: addWorkingDays(today, -2) });
    od = patchAct(od, sign.activityId, (a) => ({ ...a, forecastEnd: to, requestId: 'req-demo-overdue' }));
    set(od);
    requests.push(req({ id: 'req-demo-overdue', fromTeamId: 'cac', toId: 'electronics', title: 'Proto controller software release (22K H&C Tower)', blocks: `${sign.sNo} ${sign.name}`,
      projectId: od.id, taskId: null, activityId: sign.activityId, raisedById: od.ownerId, raisedAt: '2026-09-28', status: 'ACCEPTED', requestedDate: '2026-10-02', committedDate: '2026-10-07', plannedTatDays: 5,
      description: 'Demo scenario: accepted commitment passed without delivery.',
      history: [{ at: '2026-09-28', byId: od.ownerId, type: 'RAISED', to: '2026-10-02' }, { at: '2026-09-29', byId: DEMO.elecLead, type: 'ACKNOWLEDGED' },
        { at: '2026-09-30', byId: DEMO.elecLead, type: 'COMMITTED', to: '2026-10-07' }, { at: '2026-10-01', byId: od.ownerId, type: 'ACCEPTED', to: '2026-10-07' }] }));
  }

  // ---- Electronics queue: new, countered and awaiting-receipt requests on the Top Discharge ODU models; one accepted
  // commitment on the delayed project. Each links to an open plan activity.
  const openAct = (pid: string, ids: string[]) => P(pid)?.plan?.find((a) => ids.includes(a.activityId) && a.status !== 'DONE' && !a.requestId);
  const link = (pid: string, aid: string, rid: string, blocked = true) => {
    const p = P(pid);
    if (p) set(patchAct(p, aid, (a) => ({ ...a, requestId: rid, ...(blocked ? { status: 'BLOCKED' as const } : {}) })));
  };
  const SW = ['A2_1_16', 'A2_1_17', 'A2_3_21', 'A2_4_7'];
  const t50 = openAct('prj-tdodu-50', ['A2_3_21', 'A2_4_7']);
  if (t50) {
    const by = 'p-sashi';
    requests.push(req({ id: 'req-demo-new', toId: 'electronics', title: 'Final software after tube vibration test (5.0 TR)', blocks: `${t50.sNo} ${t50.name}`, projectId: 'prj-tdodu-50', taskId: null,
      activityId: t50.activityId, raisedById: by, raisedAt: yesterday, status: 'OPEN', requestedDate: t50.baselineEnd, committedDate: null, plannedTatDays: t50.plannedDays ?? null,
      description: 'Demo scenario: new requirement, not yet acknowledged.', history: [{ at: yesterday, byId: by, type: 'RAISED', to: t50.baselineEnd }] }));
    link('prj-tdodu-50', t50.activityId, 'req-demo-new');
  }
  const t30a = openAct('prj-tdodu-30', ['A2_4_7', 'A2_3_21']);
  if (t30a) {
    const by = 'p-abhishek-sharma', proposed = addWorkingDays(t30a.baselineEnd, 6), want = t30a.baselineEnd;
    requests.push(req({ id: 'req-demo-counter', toId: 'electronics', title: 'Software validation report for AQMS upload (3.0 TR)', blocks: `${t30a.sNo} ${t30a.name}`, projectId: 'prj-tdodu-30', taskId: null,
      activityId: t30a.activityId, raisedById: by, raisedAt: '2026-10-05', status: 'ACKNOWLEDGED', requestedDate: want, committedDate: proposed, plannedTatDays: t30a.plannedDays ?? null,
      description: 'Demo scenario: the requester countered the proposed date.',
      comments: [{ id: 'cmt-demo-1', byId: by, at: '2026-10-08', text: 'Proto build needs the report a week earlier; can the validation run in parallel?' }],
      history: [{ at: '2026-10-05', byId: by, type: 'RAISED', to: want }, { at: '2026-10-06', byId: DEMO.elecLead, type: 'ACKNOWLEDGED' },
        { at: '2026-10-07', byId: DEMO.elecLead, type: 'COMMITTED', to: proposed }, { at: '2026-10-08', byId: by, type: 'COUNTERED', from: proposed, to: want, detail: 'Proto build needs the report a week earlier; can the validation run in parallel?' }] }));
    link('prj-tdodu-30', t30a.activityId, 'req-demo-counter');
  }
  const t30b = openAct('prj-tdodu-30', SW.filter((x) => x !== t30a?.activityId));
  if (t30b) {
    const by = 'p-abhishek-sharma';
    requests.push(req({ id: 'req-demo-receipt', toId: 'electronics', title: 'Proto build 1 software (3.0 TR)', blocks: `${t30b.sNo} ${t30b.name}`, projectId: 'prj-tdodu-30', taskId: null,
      activityId: t30b.activityId, raisedById: by, raisedAt: '2026-09-29', status: 'DONE', requestedDate: '2026-10-09', committedDate: '2026-10-09', deliveredAt: yesterday, plannedTatDays: t30b.plannedDays ?? null,
      description: 'Demo scenario: delivered, waiting for the requesting team to confirm receipt.',
      history: [{ at: '2026-09-29', byId: by, type: 'RAISED', to: '2026-10-09' }, { at: '2026-09-30', byId: DEMO.elecLead, type: 'ACKNOWLEDGED' },
        { at: '2026-10-01', byId: DEMO.elecLead, type: 'COMMITTED', to: '2026-10-09' }, { at: '2026-10-01', byId: by, type: 'ACCEPTED', to: '2026-10-09' },
        { at: yesterday, byId: DEMO.elecLead, type: 'DONE', detail: 'Released build 1.0.3' }] }));
    link('prj-tdodu-30', t30b.activityId, 'req-demo-receipt');
  }
  const lateSw = late?.plan?.find((a) => a.stage === 'PROTO' && a.status !== 'DONE' && !a.requestId && a.dependencyTeam === 'electronics');
  if (late && lateSw) {
    const by = late.plan!.find((a) => a.stage === 'PROTO')?.ownerId ?? DEMO.racLead;
    const at = addWorkingDays(lateSw.forecastEnd, -1);
    requests.push(req({ id: 'req-demo-accepted', toId: 'electronics', title: 'Proto software arrangement (18K 3S 10-pole)', blocks: `${lateSw.sNo} ${lateSw.name}`, projectId: late.id, taskId: null,
      activityId: lateSw.activityId, raisedById: by, raisedAt: '2026-10-01', status: 'ACCEPTED', requestedDate: at, committedDate: at, plannedTatDays: lateSw.plannedDays ?? null,
      description: 'Demo scenario: accepted commitment, not yet due.',
      history: [{ at: '2026-10-01', byId: by, type: 'RAISED', to: at }, { at: '2026-10-02', byId: DEMO.elecLead, type: 'ACKNOWLEDGED' },
        { at: '2026-10-05', byId: DEMO.elecLead, type: 'COMMITTED', to: at }, { at: '2026-10-06', byId: by, type: 'ACCEPTED', to: at }] }));
    link(late.id, lateSw.activityId, 'req-demo-accepted', false);
  }

  // ---- Team lead's pending approval: the engineer asks for a short extension inside the milestone (routes to the TL).
  const t7 = d.tasks.find((t) => t.id === 'tsk-007' && t.status !== 'DONE');
  if (t7) decisions.push({ id: 'dec-demo-ext-tl', teamId: 'rac', kind: 'DATE_EXTENSION', status: 'PENDING', raisedById: DEMO.engineer, raisedOn: yesterday,
    title: t7.title, ask: 'Coil supplier drawing comments came back late; two more working days.', taskId: t7.id, proposedDate: addWorkingDays(t7.committedDate, 2),
    approverId: DEMO.racLead, demo: true });

  // ---- Lab: the conflicting SAC DV PSY request belongs to a real open DV activity on the SAC demo schedule.
  const psy = P(DEMO.sac)?.plan?.find((a) => a.stage === 'DV' && a.status !== 'DONE' && /lab|testing/i.test(`${a.name} ${a.kind}`) && a.activityId !== 'A3_7_9');
  const labBookings = d.labBookings.map((b) => (b.id === 'lb-005' && psy ? { ...b, workItemId: `${DEMO.sac}:${psy.activityId}` } : b));

  projects = projects.map((p) => (DEMO_SCHEDULED_IDS.includes(p.id) || p.id === 'prj-rac-01' || p.programmeId ? syncStagePlan(p, [...d.decisions, ...decisions]) : p));
  return {
    ...d, projects, labBookings,
    tasks: [...d.tasks, ...tasks],
    requests: [...d.requests, ...requests],
    decisions: [...d.decisions, ...decisions],
    dateChanges: [...d.dateChanges, ...dateChanges],
  };
}

/**
 * The head has already asked for a recovery plan on the delayed project's milestone risk (Following up at reset):
 * the decision record plus the team lead's follow-up task. Returns the cleared-exception map to start from; the task
 * is added to `d.tasks` in place (called once on a fresh initial state).
 */
export function demoFollowUps(d: DemoData & RuleState & { clearedExceptions?: Record<string, unknown> }): Record<string, {
  action: 'RECOVERY_PLAN'; note: string; byId: string; at: string; mode: 'monitor'; title: string; ruleId: Exception['ruleId']; entityId: string; followUpTaskId: string; ownerId: string;
}> {
  const ex = evaluate(d, d.demoToday).find((e) => e.routedToId === DEMO.head && e.ruleId === 'R2' && e.entityId.startsWith(`${DEMO.delayed}:`));
  if (!ex) return {};
  const at = addWorkingDays(d.demoToday, -1);
  const id = 'tsk-demo-recovery-1';
  d.tasks.push({ id, title: `Recovery plan: ${ex.title}`, teamId: 'rac', projectId: DEMO.delayed, ownerIds: [DEMO.racLead], size: 'M', status: 'OPEN', waitingOn: null,
    baselineDate: addWorkingDays(d.demoToday, 2), committedDate: addWorkingDays(d.demoToday, 2), forecastDate: addWorkingDays(d.demoToday, 2), lastUpdatedAt: at,
    source: 'generated', followUpOf: ex.entityId, demo: true });
  return { [ex.id]: { action: 'RECOVERY_PLAN', note: 'Recover Proto closure: second compressor source or air freight', byId: DEMO.head, at, mode: 'monitor',
    title: ex.title, ruleId: ex.ruleId, entityId: ex.entityId, followUpTaskId: id, ownerId: DEMO.racLead } };
}
