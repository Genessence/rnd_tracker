// @vitest-environment jsdom
// Phase 05 (5A): approved extension propagation, corrective-work policy, evidence management, Recycle rework,
// model draft names, history labels.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { BEFORE_TRACKING, deliverableOf } from '../src/domain/deliverables';
import { isRootCause } from '../src/domain/ledger';
import { SHOWCASE_PROJECT_ID } from '../src/domain/seed';
import { gateReadiness } from '../src/domain/gate';
import { addWorkingDays } from '../src/lib/dates';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', DQA = 'p-dqa-lead';
const PID = SHOWCASE_PROJECT_ID;
const proj = (id = PID) => s().projects.find((p) => p.id === id)!;
const act = (aid: string, pid = PID) => proj(pid).plan!.find((a) => a.activityId === aid)!;
const del = (aid: string) => deliverableOf(act(aid))!;
const GATE_ITEM = `${PID}:A3_7_4`;

beforeEach(() => s().resetDemo());

describe('approved activity extension', () => {
  it('moves driven successors through the dependency engine; parallel work, baselines and other commitments stay', () => {
    const sign0 = act('A3_8'), lab0 = act('A3_7_6'), sw0 = act('A3_7_9');
    const date = addWorkingDays(sign0.forecastEnd, 5);
    s().setPersona(HEAD); // the head's own ask is the approval
    const ask = s().raiseAsk({ kind: 'DATE_EXTENSION', title: sw0.name, ask: 'Controller software late', itemId: `${PID}:A3_7_9`, proposedDate: date });
    expect(ask).toBeTruthy();
    expect(act('A3_7_9')).toMatchObject({ forecastEnd: date, committedEnd: date, baselineEnd: sw0.baselineEnd });
    const sign = act('A3_8');
    expect(sign.forecastEnd > sign0.forecastEnd).toBe(true);
    expect(sign.baselineEnd).toBe(sign0.baselineEnd);
    expect(sign.committedEnd).toBe(sign0.committedEnd);
    expect(act('A3_7_6')).toEqual(lab0); // independent parallel branch untouched
    // One root cause: the extension's forecast change; the successor's move points at it.
    const root = s().dateChanges.find((c) => c.entityId === `${PID}:A3_7_9` && c.field === 'forecast' && c.to === date)!;
    const follow = s().dateChanges.find((c) => c.entityId === `${PID}:A3_8` && c.originId === root.id);
    const byId = new Map(s().dateChanges.map((c) => [c.id, c]));
    expect(isRootCause(root, byId)).toBe(true);
    expect(follow).toBeTruthy();
    expect(isRootCause(follow!, byId)).toBe(false);
  });

  it('an extension that only confirms the current forecast moves nothing else', () => {
    const sw = act('A3_7_9');
    const sign0 = act('A3_8');
    s().setPersona(HEAD);
    s().raiseAsk({ kind: 'DATE_EXTENSION', title: sw.name, ask: 'Confirm', itemId: `${PID}:A3_7_9`, proposedDate: sw.forecastEnd });
    expect(act('A3_7_9').committedEnd).toBe(sw.forecastEnd);
    expect(act('A3_8')).toEqual(sign0);
  });
});

describe('corrective work and evidence', () => {
  const submit = (ref = 'dv-report') => { s().setPersona(ENG); s().addEvidence(GATE_ITEM, { kind: 'sample', name: '', ref }); return s().submitDeliverable(GATE_ITEM); };
  const corrective = () => s().tasks.filter((t) => t.followUpOf === GATE_ITEM && t.activityId === GATE_ITEM);

  it('a second return reuses the open corrective task; evidence alone never closes it; approval closes it', () => {
    submit();
    s().setPersona(DQA);
    s().reviewDeliverable(GATE_ITEM, 'RETURN', 'Calibration certificate missing');
    expect(corrective()).toHaveLength(1);
    submit('ffr');
    expect(corrective()[0].status).not.toBe('DONE'); // new evidence + resubmission: still open
    expect(del('A3_7_4').history.at(-1)!.note).toMatch(/Corrective work still open/);
    s().setPersona(DQA);
    s().reviewDeliverable(GATE_ITEM, 'RETURN', 'Signature missing on page 2');
    expect(corrective()).toHaveLength(1); // no duplicate
    expect(corrective()[0].title).toMatch(/Signature missing/);
    submit('ctrl-plan');
    s().setPersona(DQA);
    expect(s().reviewDeliverable(GATE_ITEM, 'APPROVE')).toBe(true);
    expect(corrective()[0].status).toBe('DONE');
  });

  it('the owner can confirm the correction before resubmitting', () => {
    submit();
    s().setPersona(DQA);
    s().reviewDeliverable(GATE_ITEM, 'RETURN', 'Fix units');
    s().setPersona(ENG);
    s().completeTask(corrective()[0].id);
    expect(corrective()[0].status).toBe('DONE');
  });

  it('unsubmitted evidence can be removed; submitted evidence is withdrawn but kept; approved evidence is locked', () => {
    s().setPersona(ENG);
    s().addEvidence(GATE_ITEM, { kind: 'sample', name: '', ref: 'bom-b' });
    expect(s().removeEvidence(GATE_ITEM, 0)).toBe(true);
    expect(del('A3_7_4').evidence).toHaveLength(0);
    expect(del('A3_7_4').history.at(-1)!.action).toBe('EVIDENCE_REMOVED');
    submit('dv-report');
    expect(s().removeEvidence(GATE_ITEM, 0)).toBe(false); // under review
    s().setPersona(DQA);
    s().reviewDeliverable(GATE_ITEM, 'RETURN', 'Wrong report');
    s().setPersona(ENG);
    expect(s().replaceEvidence(GATE_ITEM, 0, { kind: 'sample', name: '', ref: 'ffr' })).toBe(true);
    const ev = del('A3_7_4').evidence!;
    expect(ev.map((e) => [e.name, !!e.supersededAt, e.submittedRev ?? 0])).toEqual([['DV_test_report.pdf', true, 1], ['FFR_checklist.pdf', false, 0]]);
    expect(s().submitDeliverable(GATE_ITEM)).toBe(true);
    expect(del('A3_7_4').evidence![1].submittedRev).toBe(2);
    s().setPersona(DQA);
    s().reviewDeliverable(GATE_ITEM, 'APPROVE');
    s().setPersona(ENG);
    expect(s().removeEvidence(GATE_ITEM, 1)).toBe(false);
    expect(s().replaceEvidence(GATE_ITEM, 1, { kind: 'sample', name: '', ref: 'bom-b' })).toBe(false);
  });

  it('a refused evidence change changes nothing (management, DQA)', () => {
    s().setPersona(ENG);
    s().addEvidence(GATE_ITEM, { kind: 'sample', name: '', ref: 'bom-b' });
    const before = JSON.stringify(del('A3_7_4'));
    for (const who of ['p-management-lead', DQA]) {
      s().setPersona(who);
      expect(s().removeEvidence(GATE_ITEM, 0)).toBe(false);
    }
    expect(JSON.stringify(del('A3_7_4'))).toBe(before);
  });

  it('seeded approvals read as recorded before tracking, never "Seed data"', () => {
    expect(del('A3_1_1').history[0].note).not.toMatch(/seed data/i);
    expect(BEFORE_TRACKING).toBe('Recorded before tracking');
  });
});

describe('Recycle', () => {
  it('returns only the selected approved deliverables for rework; others keep their approval; a new review is needed', () => {
    // Approve every mandatory DV deliverable, then request the gate through DQA to the head.
    const p0 = proj();
    const rows = gateReadiness(p0, p0.stage, s()).deliverables;
    for (const r of rows) {
      s().setPersona(HEAD);
      if (r.a.status !== 'DONE') s().completeTask(r.storeId);
      if (r.d.status !== 'APPROVED') {
        s().addEvidence(r.storeId, { kind: 'sample', name: '', ref: 'signoff' });
        s().submitDeliverable(r.storeId);
        s().reviewDeliverable(r.storeId, 'APPROVE');
      }
    }
    const [a, b] = rows;
    s().setPersona(TL);
    const ask = s().requestGate(PID)!;
    expect(ask).toBeTruthy();
    s().setPersona(DQA);
    const exDqa = { id: `R3:${ask}:${DQA}`, ruleId: 'R3' as const, entityId: ask, teamId: 'rac', title: 'gate', detail: '', since: s().demoToday, routedToId: DQA };
    expect(s().decideException(exDqa, 'DECIDE', '')).toBe(true);
    s().setPersona(HEAD);
    const ex = { id: `R3:${ask}`, ruleId: 'R3' as const, entityId: ask, teamId: 'rac', title: 'gate', detail: '', since: s().demoToday, routedToId: HEAD };
    expect(s().decideException(ex, 'RECYCLE', 'Psychrometric data incomplete', { rework: [a.a.activityId] })).toBe(true);
    expect(proj().stage).toBe(p0.stage);
    expect(del(a.a.activityId)).toMatchObject({ status: 'RETURNED', observation: 'Recycle: Psychrometric data incomplete' });
    expect(del(a.a.activityId).history.some((h) => h.action === 'APPROVED')).toBe(true); // history kept
    expect(del(b.a.activityId).status).toBe('APPROVED');
    expect(gateReadiness(proj(), proj().stage, s()).ready).toBe(false);
    expect(s().tasks.at(-1)!.title).toMatch(/rework/);
  });
});

describe('model draft editing', () => {
  it('keeps the model suffix and model fields when the mother name or model is edited', () => {
    s().setPersona(TL);
    const r = s().createProjectDraft({ name: 'Inverter ODU', teamId: 'rac', templateId: 'FULL_NPD', projectType: 'NPD', startDate: s().demoToday,
      models: [{ name: '1.5 TR', capacity: '1.5 TR' }, { name: '2.0 TR', capacity: '2.0 TR' }] });
    expect(r && r.ok).toBe(true);
    const [id1] = (r as { projectIds: string[] }).projectIds;
    expect(proj(id1).name).toBe('Inverter ODU · 1.5 TR');
    expect(s().updateProjectDraft(id1, { name: 'Inverter ODU Gen 2' })).toBe(true);
    expect(proj(id1)).toMatchObject({ name: 'Inverter ODU Gen 2 · 1.5 TR', modelName: '1.5 TR', capacity: '1.5 TR' });
    expect(s().updateProjectDraft(id1, { models: [{ name: '1.6 TR', capacity: '1.6 TR' }] })).toBe(true);
    expect(proj(id1)).toMatchObject({ name: 'Inverter ODU Gen 2 · 1.6 TR', modelName: '1.6 TR', capacity: '1.6 TR' });
    expect(proj(id1).programmeId).toBeTruthy();
  });
});
