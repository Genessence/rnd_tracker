// @vitest-environment jsdom
// Phase 04 / 4H: gate deliverables, simulated evidence, submit / review / return / resubmit.
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../src/store/store';
import { deliverableOf, seedDeliverables } from '../src/domain/deliverables';
import { check } from '../src/domain/access';
import { findWorkItem } from '../src/domain/workitems';
import { deliverableQueue } from '../src/features/approvals/queue';

const s = () => useStore.getState();
const HEAD = 'p-mahender', TL = 'p-satbir-singh', ENG = 'p-jatin-sharma', DQA = 'p-dqa-lead', PID = 'prj-rac-01';
const ID = `${PID}:A3_7_4`; // open DV approval activity owned by the engineer
const act = (id = ID) => s().projects.find((p) => p.id === PID)!.plan!.find((a) => a.activityId === id.split(':')[1])!;
const del = (id = ID) => deliverableOf(act(id))!;

beforeEach(() => s().resetDemo());

describe('deliverable model', () => {
  it('seed: DONE gate items are recorded approved (no evidence); open ones are pending', () => {
    expect(del(`${PID}:A3_1_1`)).toMatchObject({ status: 'APPROVED', revision: 1, evidence: [] });
    expect(del()).toMatchObject({ status: 'PENDING', revision: 0, mandatory: true });
    // non-gate activities have no deliverable; backfill is idempotent
    const p = s().projects.find((x) => x.id === PID)!;
    expect(deliverableOf(p.plan!.find((a) => a.kind === 'testing')!)).toBeUndefined();
    expect(seedDeliverables(p)).toBe(p);
  });

  it('evidence stores metadata only: no binary, links not fetched, samples from the fixed list', () => {
    s().setPersona(ENG);
    const fileLike = { kind: 'file' as const, name: 'DV_rig_photos.zip', size: 2048, ref: 'application/zip', content: 'BINARY', blob: new Uint8Array([1, 2]) };
    expect(s().addEvidence(ID, fileLike)).toBe(true);
    expect(s().addEvidence(ID, { kind: 'link', name: '', ref: 'ftp://nope' })).toBe(false);
    expect(s().addEvidence(ID, { kind: 'link', name: '', ref: 'https://plm.example.com/doc/42' })).toBe(true);
    expect(s().addEvidence(ID, { kind: 'sample', name: 'Unknown.pdf', ref: 'x' })).toBe(false);
    expect(s().addEvidence(ID, { kind: 'sample', name: '', ref: 'dfmea-dv' })).toBe(true);
    const ev = del().evidence!;
    expect(ev.map((e) => e.name)).toEqual(['DV_rig_photos.zip', 'https://plm.example.com/doc/42', 'DFMEA_DV.pdf']);
    for (const e of ev) expect(Object.keys(e).sort()).toEqual(expect.arrayContaining(['addedAt', 'addedById', 'kind', 'name', 'ref']));
    expect(JSON.stringify(ev)).not.toMatch(/BINARY|blob|content/);
    expect(ev[0]).toMatchObject({ size: 2048, ref: 'application/zip', addedById: ENG, addedAt: s().demoToday });
    expect(del().history.filter((h) => h.action === 'EVIDENCE_ADDED')).toHaveLength(3);
  });

  it('submit needs evidence; approve; return creates a corrective task; resubmit increments the revision; history kept', () => {
    s().setPersona(ENG);
    expect(s().submitDeliverable(ID)).toBe(false); // no evidence
    s().addEvidence(ID, { kind: 'sample', name: '', ref: 'dv-report' });
    expect(s().submitDeliverable(ID)).toBe(true);
    expect(del()).toMatchObject({ status: 'SUBMITTED', revision: 1, submittedById: ENG });
    expect(s().submitDeliverable(ID)).toBe(false); // already submitted
    expect(s().addEvidence(ID, { kind: 'sample', name: '', ref: 'ffr' })).toBe(false); // under review

    s().setPersona(DQA);
    expect(deliverableQueue(s(), DQA).map((x) => x.row.storeId).filter((x) => x.startsWith(PID))).toEqual([ID]); // + the demo SAC deliverable
    const tasks0 = s().tasks.length;
    expect(s().reviewDeliverable(ID, 'RETURN')).toBe(false); // observation required
    expect(s().tasks.length).toBe(tasks0);
    expect(s().reviewDeliverable(ID, 'RETURN', 'Rig calibration certificate missing')).toBe(true);
    expect(del()).toMatchObject({ status: 'RETURNED', observation: 'Rig calibration certificate missing', reviewedById: DQA });
    const fix = s().tasks.at(-1)!;
    expect(s().tasks.length).toBe(tasks0 + 1);
    expect(fix).toMatchObject({ activityId: ID, followUpOf: ID, ownerIds: [ENG], projectId: PID });
    expect(s().notifications.some((n) => n.toId === ENG && n.text.startsWith('Deliverable returned'))).toBe(true);

    s().setPersona(ENG);
    s().addEvidence(ID, { kind: 'sample', name: '', ref: 'ctrl-plan' });
    expect(s().submitDeliverable(ID)).toBe(true);
    expect(del()).toMatchObject({ status: 'SUBMITTED', revision: 2 });
    s().setPersona(DQA);
    expect(s().reviewDeliverable(ID, 'APPROVE')).toBe(true);
    expect(del()).toMatchObject({ status: 'APPROVED', revision: 2, observation: undefined });
    expect(del().history.map((h) => `${h.action}:${h.revision}`)).toEqual([
      'EVIDENCE_ADDED:0', 'SUBMITTED:1', 'RETURNED:1', 'EVIDENCE_ADDED:1', 'SUBMITTED:2', 'APPROVED:2',
    ]);
    expect(s().reviewDeliverable(ID, 'APPROVE')).toBe(false); // nothing submitted
    // approval is separate from execution
    expect(act().status).toBe('OPEN');
  });

  it('permissions: engineer cannot review, DQA cannot submit; the head may review; refusals change nothing', () => {
    s().setPersona(ENG);
    s().addEvidence(ID, { kind: 'sample', name: '', ref: 'dv-report' });
    s().submitDeliverable(ID);
    const before = JSON.stringify(del());
    expect(s().reviewDeliverable(ID, 'APPROVE')).toBe(false);
    expect(JSON.stringify(del())).toBe(before);
    expect(check(s(), TL, 'reviewDeliverable', { item: findWorkItem(s(), ID), project: s().projects.find((p) => p.id === PID) }).ok).toBe(false); // DV: DQA, not the TL
    s().setPersona(DQA);
    expect(s().addEvidence(`${PID}:A3_8`, { kind: 'sample', name: '', ref: 'ffr' })).toBe(false);
    s().setPersona(HEAD);
    expect(s().reviewDeliverable(ID, 'APPROVE')).toBe(true);
    s().setPersona('p-management-lead');
    expect(s().addEvidence(`${PID}:A3_8`, { kind: 'sample', name: '', ref: 'ffr' })).toBe(false);
  });
});
