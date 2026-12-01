// One definition of where a cross-department request stands. Every screen, metric and export uses these. Pure.
// An accepted request is still operationally active until it is delivered AND the requester confirms receipt.
import type { Request } from './types';

export type RequestPhase =
  | 'AWAITING_ACK' // OPEN
  | 'AWAITING_COMMITMENT' // ACKNOWLEDGED (also after a counter-proposal)
  | 'AWAITING_ACCEPTANCE' // COMMITTED: a proposed date the requester has not accepted yet
  | 'ACCEPTED' // accepted commitment, not delivered yet
  | 'AWAITING_RECEIPT' // DONE (delivered) but the requester has not confirmed receipt
  | 'CLOSED' // delivered and confirmed
  | 'CANCELLED'; // REJECTED / withdrawn

export function requestPhase(r: Request): RequestPhase {
  switch (r.status) {
    case 'OPEN': return 'AWAITING_ACK';
    case 'ACKNOWLEDGED': return 'AWAITING_COMMITMENT';
    case 'COMMITTED': return 'AWAITING_ACCEPTANCE';
    case 'ACCEPTED': return 'ACCEPTED';
    case 'DONE': return r.receivedAt ? 'CLOSED' : 'AWAITING_RECEIPT';
    case 'REJECTED': return 'CANCELLED';
  }
}

export const PHASE_LABEL: Record<RequestPhase, string> = {
  AWAITING_ACK: 'Awaiting acknowledgement',
  AWAITING_COMMITMENT: 'Awaiting commitment',
  AWAITING_ACCEPTANCE: 'Awaiting acceptance',
  ACCEPTED: 'Accepted, not delivered',
  AWAITING_RECEIPT: 'Awaiting receipt confirmation',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
};

/** Still needs someone to do something (everything except closed / cancelled). */
export const isRequestOpen = (r: Request) => { const p = requestPhase(r); return p !== 'CLOSED' && p !== 'CANCELLED'; };
/** Still holds the linked work up: open and not yet delivered. Delivered-awaiting-receipt is "awaiting verification", not blocking. */
export const isRequestBlocking = (r: Request) => isRequestOpen(r) && r.status !== 'DONE';
/** Has an accepted delivery promise (accepted, or delivered). A proposed-but-unaccepted date is not a promise. */
export const hasAcceptedCommitment = (r: Request) => !!r.committedDate && (r.status === 'ACCEPTED' || r.status === 'DONE');
/** Open, not delivered, and past its committed date. */
export const isRequestOverdue = (r: Request, today: string) => isRequestBlocking(r) && !!r.committedDate && r.committedDate < today;
