// One work item's history, merged from the records the store already keeps. Pure: no store, no React.
import type { ActionLogEntry, DateChange, Decision, HistoryEvent, Priority, Request, TaskStatus } from '../../domain/types';
import { ASK_LABEL, PRIORITY_LABEL } from '../../domain/types';
import { dateChangesForItem, WORK_STATUS_LABEL, type WorkItem } from '../../domain/workitems';
import { fmtShort } from '../../lib/dates';

export interface HistoryEntry { key: string; at: string; byId: string; text: string; detail?: string }

const ACTION: Record<string, string> = {
  TASK_CREATE: 'Created', TASK_COMPLETE: 'Completed', TASK_REOPEN: 'Reopened', TASK_UPDATE: 'Updated',
  WAITING_ON: 'Blocker set', ACTIVITY_ASSIGN: 'Assigned', PRIORITY_SET: 'Priority',
};
const REQ_EVENT: Record<HistoryEvent['type'], string> = {
  RAISED: 'raised', ACKNOWLEDGED: 'acknowledged', COMMITTED: 'date proposed', ACCEPTED: 'commitment accepted', COUNTERED: 'counter-proposed',
  COMMENTED: 'comment', DONE: 'delivered', REJECTED: 'rejected', RECEIVED: 'receipt confirmed', DELIVERY_REJECTED: 'not received', CANCELLED: 'cancelled',
};

interface HS {
  dateChanges: DateChange[]; actionLog: ActionLogEntry[]; requests: Request[]; decisions: Decision[];
  reasonCodes: { code: string; label: string }[];
}

const status = (s: string) => WORK_STATUS_LABEL[s as TaskStatus] ?? s;
const priority = (p: string) => PRIORITY_LABEL[p as Priority] ?? p;

/** Text for an action-log entry. Notes carry prev→new: "status OPEN→IN_PROGRESS", "ownerIds a→b", "a→b" (assign),
 *  "NORMAL→HIGH note" (priority). Older saves wrote field names only ("status", "ownerIds"). */
function logText(l: ActionLogEntry, name: (id: string) => string): { text: string; detail?: string } {
  const note = l.note ?? '';
  const names = (ids: string) => ids.split(',').filter(Boolean).map(name).join(', ') || 'nobody';
  switch (l.action) {
    case 'ACTIVITY_ASSIGN': {
      const [from, to] = note.includes('→') ? note.split('→') : ['', note];
      return from ? { text: 'Reassigned', detail: `${names(from)} → ${names(to)}` } : { text: 'Assigned', detail: `to ${name(to)}` };
    }
    case 'TASK_UPDATE': {
      const parts = note.split('; ');
      const st = parts.map((p) => /^status (\w+)→(\w+)$/.exec(p)).find(Boolean);
      const own = parts.map((p) => /^ownerIds (.*)→(.*)$/.exec(p)).find(Boolean);
      if (st) return { text: `Status: ${status(st[1])} → ${status(st[2])}` };
      if (own) return { text: 'Reassigned', detail: `${names(own[1])} → ${names(own[2])}` };
      if (note === 'ownerIds') return { text: 'Reassigned' };
      if (note === 'status') return { text: 'Status changed' };
      return { text: 'Updated', detail: note || undefined };
    }
    case 'PRIORITY_SET': {
      const m = /^(\w+)→(\w+)\s?(.*)$/.exec(note);
      return m ? { text: `Priority: ${priority(m[1])} → ${priority(m[2])}`, detail: m[3] || undefined } : { text: 'Priority changed' };
    }
    case 'TASK_REOPEN': return { text: 'Reopened', detail: note.replace(/[A-Z_]+$/, status) || undefined };
    case 'WAITING_ON': return { text: note === 'cleared' ? 'Blocker cleared' : 'Blocker set', detail: note && note !== 'cleared' ? (note === 'HEAD' ? 'R&D head' : name(note)) : undefined };
    default: return { text: ACTION[l.action] };
  }
}

/** Newest first. `name` resolves people and teams for the detail lines. */
export function itemHistory(w: WorkItem, s: HS, name: (id: string) => string): HistoryEntry[] {
  const reason = (c: string) => s.reasonCodes.find((r) => r.code === c)?.label ?? c;
  const out: HistoryEntry[] = [];
  for (const c of dateChangesForItem(w, s.dateChanges)) {
    out.push({
      key: c.id, at: c.at, byId: c.byId,
      text: `${c.field === 'forecast' ? 'Forecast' : 'Committed'} ${fmtShort(c.from)} → ${fmtShort(c.to)}`,
      detail: [reason(c.reasonCode), c.attributedTo && `booked to ${name(c.attributedTo)}`, c.originId && 'knock-on', c.note].filter(Boolean).join(' · '),
    });
  }
  for (const l of s.actionLog) {
    if (l.entityId !== w.storeId || !(l.action in ACTION)) continue;
    out.push({ key: l.id, at: l.at, byId: l.byId, ...logText(l, name) });
  }
  for (const r of s.requests.filter((x) => w.requestIds.includes(x.id) || x.id === w.supportsRequestId)) {
    r.history.forEach((h, i) => out.push({
      key: `${r.id}-${i}`, at: h.at, byId: h.byId, text: `${r.id} ${REQ_EVENT[h.type]}`,
      detail: [h.to && fmtShort(h.to), h.reasonCode && reason(h.reasonCode), h.onBehalfOf && `for ${name(h.onBehalfOf)}`, h.detail].filter(Boolean).join(' · ') || undefined,
    }));
  }
  for (const d of s.decisions.filter((x) => x.taskId === w.storeId || x.itemId === w.storeId)) {
    const ext = d.kind === 'DATE_EXTENSION';
    out.push({ key: d.id, at: d.raisedOn, byId: d.raisedById, text: ext ? 'Commitment change asked' : `${ASK_LABEL[d.kind]} asked`,
      detail: [d.proposedDate && fmtShort(d.proposedDate), d.status === 'PENDING' ? 'pending' : d.outcome].filter(Boolean).join(' · ') || undefined });
  }
  // Demo dates have day resolution: keep insertion order within a day, newest day first.
  return out.map((e, i) => ({ e, i })).sort((a, b) => b.e.at.localeCompare(a.e.at) || b.i - a.i).map((x) => x.e);
}
