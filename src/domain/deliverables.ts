// Phase 04 (4H): gate deliverables and simulated evidence. Pure.
//
// POC assumptions (not client-approved checklists):
// - Mandatory deliverables of a stage = its approval / documentation plan activities (gate.ts isGateItem, the same
//   rule as templates.ts StageSpec.deliverables). The deliverable record lives on the activity (PlanActivity.deliverable).
// - Execution (activity status DONE) and technical approval (deliverable APPROVED) are separate; a gate needs both.
// - Reviewer = the stage's co-approver (DQA for DV / PP / MP, the team lead for CE / Proto / Tooling) or the R&D head
//   (access.ts 'reviewDeliverable').
// - Evidence is simulated: metadata only (name, size, type / URL text / sample id). No file content is read or stored,
//   nothing is uploaded and no link is fetched.
// - Seed: gate items already DONE at seed load are recorded as APPROVED (no evidence) so the demo starts from a
//   believable state; only work completed in the demo needs evidence and review.
import { isGateItem } from './gate';
import type { Deliverable, Evidence, PlanActivity, Project } from './types';

/** Predefined sample documents for the evidence simulation (names only; there is no file behind them). */
export const SAMPLE_DOCS: { id: string; name: string; size: number }[] = [
  { id: 'bom-b', name: 'BOM_rev_B.xlsx', size: 48_640 },
  { id: 'dfmea-dv', name: 'DFMEA_DV.pdf', size: 312_400 },
  { id: 'ffr', name: 'FFR_checklist.pdf', size: 96_210 },
  { id: 'dv-report', name: 'DV_test_report.pdf', size: 1_204_800 },
  { id: 'ctrl-plan', name: 'Control_plan_rev_A.xlsx', size: 61_300 },
  { id: 'signoff', name: 'Stage_signoff_minutes.pdf', size: 128_900 },
];

export const SEED_BY = 'seed';
/** How a history actor with no person record reads (Phase 05): never "Seed data", never an invented employee. */
export const BEFORE_TRACKING = 'Recorded before tracking';
const empty = (): Deliverable => ({ mandatory: true, status: 'PENDING', revision: 0, history: [] });

/** The deliverable of a plan activity: its record, PENDING for a gate item without one, undefined otherwise. */
export const deliverableOf = (a: PlanActivity): Deliverable | undefined => a.deliverable ?? (isGateItem(a) ? empty() : undefined);

export const isDeliverableApproved = (a: PlanActivity) => deliverableOf(a)?.status === 'APPROVED';

/** Seed load: DONE gate items without a record are recorded as approved before tracking began (POC, no evidence). */
export function seedDeliverables(p: Project): Project {
  if (!p.plan?.some((a) => isGateItem(a) && a.status === 'DONE' && !a.deliverable)) return p;
  return {
    ...p,
    plan: p.plan.map((a) => (!isGateItem(a) || a.status !== 'DONE' || a.deliverable ? a : {
      ...a,
      deliverable: {
        mandatory: true, status: 'APPROVED', revision: 1, evidence: [], reviewedAt: a.actualEnd, reviewedById: SEED_BY,
        history: [{ at: a.actualEnd ?? '', byId: SEED_BY, action: 'APPROVED', revision: 1, note: 'Approved before tracking began (imported historical record, no evidence on file)' }],
      },
    })),
  };
}

export type EvidenceInput = Pick<Evidence, 'kind' | 'name' | 'ref' | 'size'>;

/** Validates and normalises evidence input to metadata only. Returns the evidence fields or the reason. */
export function cleanEvidence(ev: EvidenceInput): Pick<Evidence, 'kind' | 'name' | 'ref' | 'size'> | string {
  const name = ev.name?.trim();
  if (ev.kind === 'sample') {
    const doc = SAMPLE_DOCS.find((d) => d.id === ev.ref || d.name === ev.name);
    return doc ? { kind: 'sample', name: doc.name, ref: doc.id, size: doc.size } : 'Pick a sample document';
  }
  if (ev.kind === 'link') {
    const url = ev.ref?.trim() ?? '';
    if (!/^https?:\/\/\S+$/i.test(url)) return 'Enter a link starting with http:// or https://';
    return { kind: 'link', name: name || url, ref: url };
  }
  if (ev.kind === 'file') {
    if (!name) return 'Pick a file';
    const size = Number(ev.size);
    return { kind: 'file', name, ref: String(ev.ref ?? '').slice(0, 100), ...(Number.isFinite(size) && size >= 0 ? { size } : {}) };
  }
  return 'Unknown evidence type';
}

/** "1.2 MB", "47 KB". */
export const fmtBytes = (n?: number) => (n == null ? '' : n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Evidence that goes into the next submission: everything not superseded. */
export const activeEvidence = (d: Deliverable) => (d.evidence ?? []).filter((e) => !e.supersededAt);

/**
 * Phase 05 evidence management. Pending or returned only (never under review or approved). Evidence not yet submitted is
 * removed; evidence that went into an earlier revision is marked superseded and kept, so review history stays intact.
 * Returns the new deliverable record or the reason it is refused.
 */
export function withdrawEvidence(d: Deliverable, index: number, at: string, byId: string): Deliverable | string {
  if (d.status === 'SUBMITTED') return 'Under review: evidence can change after the review';
  if (d.status === 'APPROVED') return 'Approved evidence is kept as the record';
  const e = d.evidence?.[index];
  if (!e || e.supersededAt) return 'Evidence not found';
  if (e.submittedRev) return {
    ...d, evidence: d.evidence!.map((x, i) => (i === index ? { ...x, supersededAt: at } : x)),
    history: [...d.history, { at, byId, action: 'EVIDENCE_SUPERSEDED', revision: d.revision, note: `${e.name} (submitted with rev ${e.submittedRev}, kept in history)` }],
  };
  return {
    ...d, evidence: d.evidence!.filter((_, i) => i !== index),
    history: [...d.history, { at, byId, action: 'EVIDENCE_REMOVED', revision: d.revision, note: e.name }],
  };
}
