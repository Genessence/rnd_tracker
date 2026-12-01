// @vitest-environment jsdom
// Workstream 3A: Control Tower decision inbox in business language (src/domain/describe.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { selectExceptions } from '../src/store/selectors';
import { evaluate, groupInbox, headId } from '../src/domain/rules';
import { actionsFor, categoryOf, describeException, describeGroup } from '../src/domain/describe';
import type { Exception } from '../src/domain/types';

const s = () => useStore.getState();
const HEAD = 'p-mahender', ENG = 'p-jatin-sharma';
const head = () => selectExceptions(s()).filter((e) => e.routedToId === headId(s()));
const ex = (fn: (e: Exception) => boolean) => evaluate(s(), s().demoToday).find(fn)!;

beforeEach(() => s().resetDemo());

describe('describeException', () => {
  it('R2: milestone name and variance, critical, no rule id in the title', () => {
    s().setPersona(ENG); s().moveForecast('task', 'tsk-011', '2026-11-20', 'SUPPLIER'); s().setPersona(HEAD);
    const e = ex((x) => x.ruleId === 'R2' && x.entityId === 'tsk-011' && x.routedToId === HEAD);
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    const f = describeException(e, s());
    expect(f.delayDays).toBe(21); // 30 Oct milestone -> 20 Nov
    expect(f.title).toBe(`${p.nextMilestone} delayed by 21 days`);
    expect(f.title).not.toMatch(/R\d/);
    expect(f.critical).toBe(true);
    expect(f.category).toBe('MILESTONE');
    expect(f.project?.id).toBe('prj-rac-01');
    expect(actionsFor(e, s().decisions).map((a) => a.action)).toEqual(['ACCEPT_DATE', 'RECOVERY_PLAN', 'REQUEST_INFO', 'REASSIGN', 'PUSH_BACK']);
  });

  it('asks keep their own title; waiting-on-head tasks say so', () => {
    const d = ex((x) => x.id === 'R3:dec-002');
    expect(describeException(d, s()).title).toBe('BSL WAC 18K 2S NABL failed 4x on ISEER');
    expect(describeException(d, s()).ask).toBe('Decide redesign vs model change');
    const t = ex((x) => x.id === 'R3:tsk-003');
    expect(describeException(t, s()).title).toBe('Waiting on your input: K-series CFF: development schedule go-ahead');
  });

  it('gate review and date extension titles come from structured data', () => {
    s().setPersona(HEAD);
    const id = 'dec-test';
    useStore.setState((st) => ({ decisions: [...st.decisions,
      { id, teamId: 'rac', title: 'x', ask: 'Close DV', raisedById: ENG, kind: 'GATE', status: 'PENDING', raisedOn: st.demoToday, projectId: 'prj-rac-01', stage: 'DV' },
      { id: 'dec-ext', teamId: 'rac', title: 'y', ask: 'More time', raisedById: ENG, kind: 'DATE_EXTENSION', status: 'PENDING', raisedOn: st.demoToday, taskId: 'tsk-011', proposedDate: '2026-10-20' }] }));
    const g = ex((x) => x.entityId === id);
    const p = s().projects.find((x) => x.id === 'prj-rac-01')!;
    expect(describeException(g, s()).title).toBe(`Gate review: ${p.name} · DV`);
    expect(categoryOf(g, s().decisions)).toBe('GATES');
    expect(actionsFor(g, s().decisions).map((a) => a.label)).toEqual(['Go', 'Conditional go', 'Hold', 'Recycle', 'Stop']);
    const x = ex((e) => e.entityId === 'dec-ext');
    const t = s().tasks.find((t) => t.id === 'tsk-011')!;
    expect(describeException(x, s()).title).toBe(`Date extension: ${t.title} to 20 Oct`);
    expect(categoryOf(x, s().decisions)).toBe('DATES');
    expect(actionsFor(x, s().decisions)[0].label).toBe('Approve 20 Oct');
  });

  it('R6 and R5 read as business issues', () => {
    const r6 = evaluate(s(), '2026-12-01').find((e) => e.ruleId === 'R6');
    if (r6) expect(describeException(r6, { ...s(), demoToday: '2026-12-01' }).title).toMatch(/^Request to .+ not acknowledged for \d+ working days$/);
    const r5: Exception = { id: 'R5:x', ruleId: 'R5', entityId: 'p-satbir-singh', teamId: 'rac', title: 'Satbir overloaded', detail: '', since: s().demoToday, routedToId: HEAD };
    const f = describeException(r5, s());
    expect(f.title).toMatch(/workload above capacity$/);
    expect(f.category).toBe('RESOURCE');
    expect(f.ownerId).toBe('p-satbir-singh');
  });

  it('every head inbox item gets a filter and a primary action; filters partition All', () => {
    const list = head();
    const cats = list.map((e) => categoryOf(e, s().decisions));
    expect(cats.length).toBe(list.length);
    for (const e of list) expect(actionsFor(e, s().decisions).filter((a) => a.tone === 'primary')).toHaveLength(1);
    expect(cats.filter((c) => c === 'MILESTONE').length).toBe(list.filter((e) => e.ruleId === 'R2' || e.ruleId === 'R1').length);
  });

  it('a project group is titled by its milestone and worst delay', () => {
    const g = groupInbox(head(), s()).find((x) => x.kind === 'project')!;
    const p = s().projects.find((x) => x.id === g.projectId)!;
    expect(describeGroup(g, s())).toMatch(new RegExp(`^${p.nextMilestone} delayed by \\d+ days? · ${g.items.length} items$`));
  });

  it('every offered action is accepted by the store (gate Go, R2 recovery plan)', () => {
    s().setPersona(ENG); s().moveForecast('task', 'tsk-011', '2026-11-20', 'SUPPLIER'); s().setPersona(HEAD);
    const r2 = ex((x) => x.ruleId === 'R2' && x.entityId === 'tsk-011' && x.routedToId === HEAD);
    const rp = actionsFor(r2, s().decisions).find((a) => a.action === 'RECOVERY_PLAN')!;
    expect(s().decideException(r2, rp.action, '', undefined)).toBe(true);
    expect(s().clearedExceptions[r2.id]).toMatchObject({ mode: 'monitor', action: 'RECOVERY_PLAN' });
    expect(s().clearedExceptions[r2.id].followUpTaskId).toBeTruthy();
    s().setPersona(HEAD);
    // Phase 04: Go needs the mandatory deliverables done and approved.
    useStore.setState((st) => ({ projects: st.projects.map((p) => (p.id !== 'prj-rac-01' ? p
      : { ...p, plan: p.plan!.map((a) => (a.stage === p.stage && (a.kind === 'approval' || a.kind === 'documentation') ? { ...a, status: 'DONE' as const, deliverable: { mandatory: true, status: 'APPROVED' as const, revision: 1, history: [] } } : a)) })) }));
    useStore.setState((st) => ({ decisions: [...st.decisions,
      { id: 'dec-gate', teamId: 'rac', title: 'x', ask: 'Close stage', raisedById: ENG, kind: 'GATE', status: 'PENDING', raisedOn: st.demoToday, projectId: 'prj-rac-01', stage: s().projects.find((p) => p.id === 'prj-rac-01')!.stage }] }));
    const before = s().projects.find((p) => p.id === 'prj-rac-01')!.stage;
    const g = ex((x) => x.entityId === 'dec-gate');
    const go = actionsFor(g, s().decisions)[0];
    expect(s().decideException(g, go.action, '', undefined)).toBe(true);
    expect(s().projects.find((p) => p.id === 'prj-rac-01')!.stage).not.toBe(before);
  });
});
