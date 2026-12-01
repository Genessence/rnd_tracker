// Seed loader: turns seed/*.json into the initial demo state. Pure and deterministic (fixed PRNG seed).
import seedJson from '../../seed/amber-rd-seed.json';
import templateJson from '../../seed/rd-cycle-template.json';
import { addDays, addWorkingDays, DEFAULT_DEMO_TODAY } from '../lib/dates';
import { DEMO_SEED, mulberry32, pick, randInt, type Rng } from '../lib/prng';
import { generateFiller } from './generator';
import { applyProgress, scheduleTemplate } from './scheduler';
import { deriveStagePlan, syncStagePlan } from './milestones';
import { projectTypeOf } from './types';
import type {
  StageCode,
  DateChange,
  Decision,
  DeckKpi,
  DomainState,
  EscalationRule,
  Lab,
  Person,
  PlanActivity,
  Programme,
  Project,
  ReasonCode,
  Request,
  Settings,
  Task,
  Team,
  Template,
} from './types';

export const template = templateJson as unknown as Template;

interface SeedFile {
  meta: { demoToday: string; heroStory: string };
  teams: Team[];
  people: Person[];
  projects: Project[];
  tasks: Omit<Task, 'lastUpdatedAt'>[];
  requests: (Omit<Request, 'committedDate'> & { committedDate: string | null })[];
  decisions: Decision[];
  labs: Lab[];
  deckKpis: Record<string, DeckKpi>;
  reasonCodes: ReasonCode[];
  escalationRules: EscalationRule[];
}
export const seed = seedJson as unknown as SeedFile;

export const SHOWCASE_PROJECT_ID = 'prj-rac-01';
export const HERO_TASK_ID = 'tsk-011';
export const HERO_REQUEST_ID = 'req-001';
export const HERO_ACTIVITY_ID = 'A3_7_9';
const SHOWCASE_DV_CLOSURE = '2026-10-30';

export interface SeedState extends DomainState {
  programmes: Programme[];
  reasonCodes: ReasonCode[];
  escalationRules: EscalationRule[];
  labs: Lab[];
  deckKpis: Record<string, DeckKpi>;
}

export function defaultSettings(rules: EscalationRule[] = seed.escalationRules): Settings {
  const p = (id: string, d: number) => rules.find((r) => r.id === id)?.param ?? d;
  return {
    r1SlipDays: p('R1', 7),
    r4StaleDays: p('R4', 14),
    r4EscalateAfterDays: 3,
    r4HeadAfterDays: 7,
    r5LoadPct: p('R5', 120),
    r5WeeklyCapacity: 10,
    r6AckWorkingDays: p('R6', 2),
    amberWithinDays: 5, // client left Q11's X blank; one review cycle of warning before red
  };
}

/**
 * The showcase project (6.3): template scheduled backwards from DV closure 30 Oct; CE + Proto done with ~15%
 * late actuals (late days mostly booked to Electronics and Sourcing); DV in progress; activity 3.7.9 blocked
 * by req-001 (DQA) with the hero task's dates.
 */
function buildShowcase(
  project: Project,
  heroTask: Omit<Task, 'lastUpdatedAt'>,
  people: Person[],
  today: string,
  rng: Rng,
): { plan: PlanActivity[]; dateChanges: DateChange[] } {
  const members = people
    .filter((p) => p.teamId === project.teamId && p.role === 'ENGINEER' && !p.deckNoTasksLogged)
    .map((p) => p.id)
    .filter((id) => id !== heroTask.ownerIds[0]);
  const inchargeId = heroTask.ownerIds[0];
  let plan = scheduleTemplate(
    template,
    { stage: 'DV', endDate: SHOWCASE_DV_CLOSURE },
    { leaderId: project.ownerId, inchargeId, memberIds: members, sourcingId: 'p-sourcing-lead' },
  );
  plan = applyProgress(plan, 'DV', today);

  const dateChanges: DateChange[] = [];
  const early = plan.filter((a) => a.stage === 'CE' || a.stage === 'PROTO');
  const target = Math.round(early.length * 0.15);
  const blamed = early.filter((a) => a.dependencyTeam === 'electronics' || a.dependencyTeam === 'sourcing');
  const others = early.filter((a) => !blamed.includes(a));
  const nBlamed = Math.round(target * 0.75);
  const pickN = (pool: PlanActivity[], n: number) => {
    const p = [...pool];
    const res: PlanActivity[] = [];
    while (res.length < n && p.length) res.push(p.splice(Math.floor(rng() * p.length), 1)[0]);
    return res;
  };
  const late = [...pickN(blamed, nBlamed), ...pickN(others, target - nBlamed)];
  for (const a of late) {
    const actualEnd = addWorkingDays(a.baselineEnd, randInt(rng, 2, 7));
    const attributedTo = a.dependencyTeam === 'electronics' || a.dependencyTeam === 'sourcing'
      ? a.dependencyTeam
      : pick(rng, ['lab', 'dqa', project.teamId]);
    const reasonCode =
      attributedTo === 'sourcing' ? 'SUPPLIER' : attributedTo === 'lab' ? 'LAB_SLOT'
        : attributedTo === project.teamId ? 'DESIGN_CHANGE' : attributedTo === 'dqa' ? 'TEST_FAIL' : 'WAITING_DEPT';
    Object.assign(a, { actualEnd, forecastEnd: actualEnd });
    dateChanges.push({
      id: `dc-${project.id}-${a.activityId}`,
      entity: 'activity',
      entityId: `${project.id}:${a.activityId}`,
      field: 'forecast',
      from: a.baselineEnd,
      to: actualEnd,
      reasonCode,
      attributedTo,
      byId: inchargeId,
      at: a.baselineEnd,
    });
  }

  // Hero: 3.7.9 carries the 15K3S DV closure dates and is blocked on req-001 (DQA).
  const hero = plan.find((a) => a.activityId === HERO_ACTIVITY_ID)!;
  Object.assign(hero, {
    baselineStart: addWorkingDays(heroTask.baselineDate, -((hero.plannedDays ?? 1) - 1)),
    baselineEnd: heroTask.baselineDate,
    committedEnd: heroTask.committedDate,
    forecastEnd: heroTask.forecastDate,
    status: 'BLOCKED',
    requestId: HERO_REQUEST_ID,
    ownerId: inchargeId,
  });
  return { plan, dateChanges };
}

// ---- Phase 04 demo programme ------------------------------------------------------------------------------------
// Deterministic demo data, NOT in the client seed file. Based on the client's "Top Discharge ODU" dashboard: a mother
// project with 14 models; the POC seeds only the two focus models (3.0 TR and 5.0 TR Cool Only) as published FULL_NPD
// projects in Proto, scheduled backwards from fixed Proto closure dates. Chassis (2826 / 2835 / 3035) and the other
// 12 models are not modelled. One shared support request to Electronics affects both models' software arrangement.
export const DEMO_PROGRAMME_ID = 'prg-tdodu';
export const DEMO_MODEL_IDS = ['prj-tdodu-30', 'prj-tdodu-50'] as const;
export const DEMO_SHARED_REQUEST_ID = 'req-tdodu-sw';
export const DEMO_SHARED_ACTIVITY_ID = 'A2_3_8'; // Proto: "Software arrangment" (Electronics Team/Supplier)
const DEMO_MODELS = [
  { id: DEMO_MODEL_IDS[0], model: '3.0 TR Cool Only', capacity: '3.0 TR', protoEnd: '2026-12-18', incharge: 'p-abhishek-sharma', members: ['p-sanjeev-kumar', 'p-pawan-kumar'] },
  { id: DEMO_MODEL_IDS[1], model: '5.0 TR Cool Only', capacity: '5.0 TR', protoEnd: '2027-01-15', incharge: 'p-sashi', members: ['p-suraj-mehta', 'p-pawan-kumar'] },
];

function buildDemoProgramme(teams: Team[], today: string): { programme: Programme; projects: Project[]; request: Request } {
  const leaderId = teams.find((t) => t.id === 'rac')!.leaderId;
  const productFamily = 'Room AC · outdoor units';
  const programme: Programme = {
    id: DEMO_PROGRAMME_ID, name: 'Top Discharge ODU', productFamily, teamId: 'rac', ownerId: leaderId, source: 'demo',
    note: 'Demo programme (not in the client seed): 14 models in the client dashboard; the two focus models are seeded. Dates are illustrative.',
  };
  const stages = template.stageOrder;
  const projects = DEMO_MODELS.map((m): Project => {
    const plan = applyProgress(
      scheduleTemplate(template, { stage: 'PROTO', endDate: m.protoEnd }, { leaderId, inchargeId: m.incharge, memberIds: m.members, sourcingId: 'p-sourcing-lead' }),
      'PROTO', today,
    ).map((a) => (a.activityId === DEMO_SHARED_ACTIVITY_ID && m.id === DEMO_MODEL_IDS[0] ? { ...a, requestId: DEMO_SHARED_REQUEST_ID } : a)); // 5.0 TR links via Request.affects
    const stagePlan = deriveStagePlan(plan, stages);
    const p: Project = {
      id: m.id, name: `Top Discharge ODU · ${m.model}`, teamId: 'rac', customer: null, stage: 'PROTO', onHold: false,
      nextMilestone: 'Proto closure', nextMilestoneDate: m.protoEnd, rag: 'green', ownerId: leaderId,
      templateId: 'FULL_NPD', templateVersion: 1, projectType: 'NPD', productFamily, programmeId: DEMO_PROGRAMME_ID,
      modelName: m.model, capacity: m.capacity, status: 'ACTIVE', source: 'demo', note: 'Demo programme model (not in the client seed); dates are illustrative.',
      plan, stagePlan,
      baselines: [{ version: 1, at: plan[0].baselineStart, byId: leaderId, reason: 'Published (demo seed)', stages: stagePlan.map((x) => ({ stage: x.stage, start: x.baselineStart, end: x.baselineEnd })) }],
    };
    return syncStagePlan(p, []);
  });
  const a = projects[0].plan!.find((x) => x.activityId === DEMO_SHARED_ACTIVITY_ID)!;
  const raisedAt = addWorkingDays(today, -3);
  const elecLead = teams.find((t) => t.id === 'electronics')!.leaderId;
  const request: Request = {
    id: DEMO_SHARED_REQUEST_ID, fromTeamId: 'rac', toId: 'electronics', toKind: 'TEAM',
    title: 'Common inverter controller drive software', blocks: `${a.sNo} ${a.name} (3.0 TR and 5.0 TR)`,
    projectId: projects[0].id, taskId: null, activityId: DEMO_SHARED_ACTIVITY_ID,
    affects: projects.map((p) => ({ projectId: p.id, activityId: DEMO_SHARED_ACTIVITY_ID })),
    raisedById: DEMO_MODELS[0].incharge, raisedAt, status: 'ACKNOWLEDGED', requestedDate: a.baselineEnd, committedDate: null, plannedTatDays: null,
    description: 'One PCB / inverter controller drive software release for both Top Discharge ODU focus models (demo).',
    comments: [],
    history: [{ at: raisedAt, byId: DEMO_MODELS[0].incharge, type: 'RAISED' }, { at: addWorkingDays(raisedAt, 1), byId: elecLead, type: 'ACKNOWLEDGED' }],
  };
  return { programme, projects, request };
}

/**
 * Phase 04: a project with a plan but no stage plan (the seeded showcase prj-rac-01, or an older save) gets one derived
 * from its plan plus baseline v1, without changing any date: the current stage keeps its stored committed milestone.
 * Projects without a plan, or with a stagePlan already, are returned unchanged.
 */
export function backfillStagePlan(p: Project, decisions: Decision[]): Project {
  if (!p.plan?.length || p.stagePlan) return p;
  const stages = template.stageOrder.filter((st) => p.plan!.some((a) => a.stage === st)) as StageCode[];
  const stagePlan = deriveStagePlan(p.plan, stages).map((e) =>
    (e.stage === p.stage && p.nextMilestoneDate ? { ...e, committedEnd: p.nextMilestoneDate } : e));
  const baselines = [{ version: 1, at: stagePlan[0]?.baselineStart ?? '', byId: p.ownerId, reason: 'Baseline derived from the seeded plan',
    stages: stagePlan.map((x) => ({ stage: x.stage, start: x.baselineStart, end: x.baselineEnd })) }];
  return syncStagePlan({ ...p, stagePlan, baselines }, decisions);
}

export function buildInitialState(today: string = DEFAULT_DEMO_TODAY): SeedState {
  const rng = mulberry32(DEMO_SEED);
  const s = structuredClone(seed);

  const tasks: Task[] = s.tasks.map((t) => ({
    ...t,
    projectId: t.projectId ?? null,
    waitingOn: t.waitingOn ?? null,
    lastUpdatedAt: addDays(today, -randInt(rng, 0, 20)),
  }));
  const requests: Request[] = s.requests.map((r) => {
    const { demoHero: _drop, ...rest } = r as typeof r & { demoHero?: boolean };
    void _drop;
    return {
      ...rest,
      activityId: r.id === HERO_REQUEST_ID ? HERO_ACTIVITY_ID : null,
      history: r.history.length ? r.history : [{ at: r.raisedAt, byId: r.raisedById, type: 'RAISED' as const }],
    };
  });

  const filler = generateFiller(
    { today, deckKpis: s.deckKpis, people: s.people, projects: s.projects, tasks, template },
    rng,
  );

  const heroTask = s.tasks.find((t) => t.id === HERO_TASK_ID)!;
  const showcase = buildShowcase(s.projects.find((p) => p.id === SHOWCASE_PROJECT_ID)!, heroTask, s.people, today, rng);
  const demo = buildDemoProgramme(s.teams, today);
  const projects = [
    ...s.projects.map((p) => backfillStagePlan({ ...(p.id === SHOWCASE_PROJECT_ID ? { ...p, plan: showcase.plan } : p), projectType: projectTypeOf(p) }, s.decisions)),
    ...demo.projects,
  ];

  return {
    demoToday: today,
    settings: defaultSettings(s.escalationRules),
    // The head's teamId ("rnd-head") has no record in the seed file (protected). Derive one so every team lookup
    // resolves; kind 'office' keeps it out of R&D team pickers and offline-department logic.
    teams: s.teams.some((t) => t.id === 'rnd-head') ? s.teams
      : [...s.teams, { id: 'rnd-head', name: 'R&D head office', kind: 'office' as const, leaderId: s.people.find((p) => p.role === 'HEAD')?.id ?? '' }],
    people: s.people,
    projects,
    tasks: [...tasks, ...filler.tasks],
    requests: [...requests, ...filler.requests, demo.request],
    decisions: s.decisions,
    programmes: [demo.programme],
    dateChanges: [...showcase.dateChanges, ...filler.dateChanges],
    reasonCodes: [...s.reasonCodes, { code: 'ACCEPTED_NEW_DATE', label: 'New date accepted by R&D head', system: true }, { code: 'HEAD_APPROVED_EXTENSION', label: 'Extension approved by R&D head', system: true },
      // Client questionnaire Q14 (CUSTOMER already covers "customer approval pending").
      { code: 'BIS_CERT', label: 'Certification / BIS' }, { code: 'TOOLING', label: 'Tooling' },
      { code: 'FIRMWARE', label: 'Firmware / software' }, { code: 'RESOURCE_LEAVE', label: 'Resource on leave' },
      { code: 'TL_APPROVED_EXTENSION', label: 'Extension approved by team lead', system: true }],
    escalationRules: s.escalationRules,
    labs: s.labs,
    deckKpis: s.deckKpis,
  };
}
