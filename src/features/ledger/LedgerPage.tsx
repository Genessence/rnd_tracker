// Delay ledger (plan section 9): where the lost days went, by reason and by department, plus every date change.
import { X } from 'lucide-react';
import { canSeeLedger } from '../../domain/access';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, button, cx, EmptyState, Input, KpiStrip, KpiTile, PageHeader, Panel, Segmented, Select, table } from '../../design';
import { daysLostByDepartment, daysLostByReason, deliveryScorecard, inPeriod, ledgerSummary, periodStart, type Bucket, type LedgerPeriod } from '../../domain/ledger';
import { netMilestoneVariance } from '../../domain/health';
import type { DateChange } from '../../domain/types';
import { daysBetween, fmtShort } from '../../lib/dates';
import { shortTeam } from '../../store/selectors';
import { useStore } from '../../store/store';

export function LedgerPage() {
  const allowed = useStore((s) => canSeeLedger(s, s.currentPersonId));
  return allowed ? <Ledger /> : <PageHeader title="Delay ledger" subtitle="Team leads and above." />;
}

function Ledger() {
  const allChanges = useStore((s) => s.dateChanges);
  const reasonCodes = useStore((s) => s.reasonCodes);
  const teams = useStore((s) => s.teams);
  const people = useStore((s) => s.people);
  const tasks = useStore((s) => s.tasks);
  const projects = useStore((s) => s.projects);
  const requests = useStore((s) => s.requests);
  const [params, setParams] = useSearchParams();
  const reason = params.get('reason') ?? '';
  const dept = params.get('dept') ?? '';
  const entity = params.get('entity') ?? '';
  const q = params.get('q') ?? '';
  const today = useStore((s) => s.demoToday);
  const period = (['7d', '30d'].includes(params.get('period') ?? '') ? params.get('period') : 'all') as LedgerPeriod;
  const changes = useMemo(() => inPeriod(allChanges, period, today), [allChanges, period, today]);
  const byId = useMemo(() => new Map(allChanges.map((c) => [c.id, c])), [allChanges]);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };

  const reasonLabel = (c: string) => reasonCodes.find((r) => r.code === c)?.label ?? c.replace(/_/g, ' ').toLowerCase();
  const deptLabel = (id: string) => (id === 'unattributed' ? 'Unattributed' : shortTeam(teams.find((t) => t.id === id)?.name ?? id));
  const personName = (id: string) => people.find((p) => p.id === id)?.name ?? id;

  // Attribution counts root causes only (a cascade counts once, on its origin); gross days include every knock-on.
  const byReason = useMemo(() => daysLostByReason(changes, allChanges), [changes, allChanges]);
  const byDept = useMemo(() => daysLostByDepartment(changes, allChanges), [changes, allChanges]);
  const sum = useMemo(() => ledgerSummary(changes, allChanges), [changes, allChanges]);
  const net = useMemo(() => netMilestoneVariance({ tasks, requests, projects, demoToday: today }), [tasks, requests, projects, today]);
  const total = sum.rootDays;

  const itemOf = (c: DateChange): { label: string; sub?: string; to?: string } => {
    if (c.entity === 'task') {
      const t = tasks.find((x) => x.id === c.entityId);
      return { label: t?.title ?? c.entityId, sub: c.entityId, to: t?.projectId ? `/projects/${t.projectId}` : undefined };
    }
    if (c.entity === 'request') {
      const r = requests.find((x) => x.id === c.entityId);
      return { label: r?.title ?? c.entityId, sub: c.entityId, to: `/requests?id=${c.entityId}` };
    }
    const [pid, aid] = c.entityId.split(':');
    const p = projects.find((x) => x.id === pid);
    const a = p?.plan?.find((x) => x.activityId === aid);
    return { label: a ? `${a.sNo} ${a.name}` : aid, sub: p?.name, to: `/projects/${pid}` };
  };

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return changes
      .filter((c) => (!reason || c.reasonCode === reason) && (!dept || (c.attributedTo ?? 'unattributed') === dept) && (!entity || c.entity === entity))
      .filter((c) => !needle || JSON.stringify(itemOf(c)).toLowerCase().includes(needle) || c.note?.toLowerCase().includes(needle))
      .slice()
      .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  }, [changes, reason, dept, entity, q, tasks, requests, projects]);

  const topDept = byDept[0];
  const filtered = !!(reason || dept || entity || q);

  return (
    <>
      <PageHeader
        title="Delay ledger"
        subtitle={periodStart(period, today) ? <span className="tabular-nums">{fmtShort(periodStart(period, today)!)} – {fmtShort(today)}</span> : undefined}
        actions={
          <Segmented<LedgerPeriod>
            label="Period"
            value={period}
            onChange={(v) => set('period', v === 'all' ? '' : v)}
            options={[{ value: 'all', label: 'All history' }, { value: '30d', label: 'Last 30 days' }, { value: '7d', label: 'Last 7 days' }]}
          />
        }
      />

      <KpiStrip label="Delay summary" className="mb-6">
        <KpiTile label="Revisions recorded" value={sum.revisions} />
        <KpiTile label="Activity-days lost" value={sum.grossDays} tone="late" hint="Gross: every later move, knock-ons included" />
        <KpiTile label="Root-cause days" value={sum.rootDays} hint={<span><span className="tabular-nums">{sum.followOns}</span> knock-on move{sum.followOns === 1 ? '' : 's'} not counted again</span>} />
        <KpiTile label="Net milestone variance" value={`${net.days} d`} hint={<span><span className="tabular-nums">{net.projects}</span> of <span className="tabular-nums">{net.derivable}</span> projects late today</span>} />
        <KpiTile
          label="Most days booked to"
          value={topDept ? `${topDept.days} d` : '—'}
          hint={topDept && <span><span className="font-medium text-foreground">{deptLabel(topDept.key)}</span> · <span className="tabular-nums">{Math.round((100 * topDept.days) / (total || 1))}%</span> of root-cause days</span>}
          onClick={topDept ? () => set('dept', topDept.key) : undefined}
        />
      </KpiStrip>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartCard title="Root-cause days by reason" data={byReason} label={reasonLabel} active={reason} onPick={(k) => set('reason', reason === k ? '' : k)} />
        <ChartCard title="Root-cause days by department" data={byDept} label={deptLabel} active={dept} onPick={(k) => set('dept', dept === k ? '' : k)} />
      </div>

      <BookedToMyTeam />
      <Scorecard />

      <Panel title={<>Every date change <span className="ml-2 font-normal tabular-nums text-foreground-tertiary">{rows.length} of {changes.length}</span></>}>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <Input fieldSize="sm" value={q} onChange={(e) => set('q', e.target.value)} placeholder="Search item or note" className="sm:w-56" aria-label="Search" />
          <Select fieldSize="sm" value={entity} onChange={(e) => set('entity', e.target.value)} className="sm:w-auto" aria-label="Item type">
            <option value="">All items</option>
            <option value="task">Tasks</option>
            <option value="activity">Plan activities</option>
            <option value="request">Requests</option>
          </Select>
          <Select fieldSize="sm" value={reason} onChange={(e) => set('reason', e.target.value)} className="sm:w-auto" aria-label="Reason">
            <option value="">All reasons</option>
            {[...new Set(changes.map((c) => c.reasonCode))].sort().map((c) => <option key={c} value={c}>{reasonLabel(c)}</option>)}
          </Select>
          <Select fieldSize="sm" value={dept} onChange={(e) => set('dept', e.target.value)} className="sm:w-auto" aria-label="Booked to">
            <option value="">All departments</option>
            {[...new Set(changes.map((c) => c.attributedTo ?? 'unattributed'))].sort().map((d) => <option key={d} value={d}>{deptLabel(d)}</option>)}
          </Select>
          {filtered && (
            <button type="button" onClick={() => setParams(period !== 'all' ? { period } : {}, { replace: true })} className={button('ghost')}>
              <X size={14} aria-hidden /> Clear
            </button>
          )}
        </div>
        <div className={cx(table.wrap, 'max-h-[560px] overflow-y-auto')}>
          <table className={table.table}>
            <thead className="sticky top-0 bg-surface">
              <tr>
                {['Logged', 'Item', 'Date', 'Original → revised', 'Moved', 'Reason', 'Booked to', 'By', 'Note'].map((h) => (
                  <th key={h} className={cx(table.th, h === 'Moved' && 'text-right')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={9}><EmptyState>No date changes match these filters.</EmptyState></td></tr>}
              {rows.map((c) => {
                const item = itemOf(c);
                const d = daysBetween(c.from, c.to);
                return (
                  <tr key={c.id} className={table.tr}>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums text-foreground-secondary')}>{fmtShort(c.at)}</td>
                    <td className={cx(table.td, 'min-w-[200px] max-w-[320px]')}>
                      {item.to ? <Link to={item.to} className="block truncate font-medium hover:underline">{item.label}</Link> : <span className="block truncate font-medium">{item.label}</span>}
                      {item.sub && <span className={cx('block truncate text-meta text-foreground-secondary', c.entity !== 'activity' && 'font-mono')}>{item.sub}</span>}
                    </td>
                    <td className={cx(table.td, 'text-foreground-secondary')}>{c.field === 'committed' || c.entity === 'request' ? 'Commitment' : 'Forecast'}</td>
                    <td className={cx(table.td, 'whitespace-nowrap tabular-nums')}>{fmtShort(c.from)} <span className="text-foreground-tertiary">→</span> {fmtShort(c.to)}</td>
                    <td className={cx(table.td, 'text-right font-medium tabular-nums', d > 0 ? 'text-danger' : d < 0 ? 'text-success' : 'text-foreground-secondary')}>{d > 0 ? `+${d}d` : d < 0 ? `−${-d}d` : '0d'}</td>
                    <td className={table.td}>
                      {reasonLabel(c.reasonCode)}
                      {c.originId && (
                        <span className="block text-meta text-foreground-secondary" title={`Caused by ${c.originId}`}>
                          Knock-on of {byId.get(c.originId) ? itemOf(byId.get(c.originId)!).label : c.originId}
                        </span>
                      )}
                    </td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>
                      {c.attributedTo ? (
                        <button type="button" onClick={() => set('dept', c.attributedTo!)} title={`Filter by ${deptLabel(c.attributedTo)}`} className="rounded font-medium text-foreground hover:underline">
                          {deptLabel(c.attributedTo)}
                        </button>
                      ) : <span className="text-foreground-secondary">{c.field === 'forecast' && c.entity !== 'request' ? 'Unattributed' : '–'}</span>}
                    </td>
                    <td className={cx(table.td, 'whitespace-nowrap')}>{personName(c.byId)}</td>
                    <td className={cx(table.td, 'max-w-[220px] truncate text-foreground-secondary')} title={c.note}>{c.note ?? ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-border px-4 py-3 text-meta text-foreground-secondary">
          Request commitment changes are listed for the trail but not counted: their effect is booked on the tasks and activities they moved. Knock-on moves (plan cascades) count in activity-days lost, not again in root-cause days. Net milestone variance uses a simplified sequential model (latest open forecast vs the committed milestone), not a critical path.
        </p>
      </Panel>
    </>
  );
}

// ---- Booked to my team: the lead sees every day booked to their department and can dispute it once ----------------

function BookedToMyTeam() {
  const s = useStore();
  const myTeam = s.teams.find((t) => t.leaderId === s.currentPersonId && t.kind !== 'office'); // the head's derived office is never booked
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  if (!myTeam) return null;
  const rows = s.dateChanges.filter((c) => (c.attributedTo === myTeam.id || c.dispute) && c.field === 'forecast' && c.entity !== 'request' && daysBetween(c.from, c.to) > 0)
    .filter((c) => c.attributedTo === myTeam.id || s.decisions.find((d) => d.id === c.dispute?.askId)?.raisedById === s.currentPersonId)
    .reverse();
  const what = (c: DateChange) => {
    if (c.entity === 'task') return s.tasks.find((t) => t.id === c.entityId)?.title ?? c.entityId;
    const [pid, aid] = c.entityId.split(':');
    const p = s.projects.find((x) => x.id === pid);
    const a = p?.plan?.find((x) => x.activityId === aid);
    return a ? `${a.name} · ${p!.name}` : c.entityId;
  };
  const reason = (code: string) => s.reasonCodes.find((r) => r.code === code)?.label ?? code;
  const by = (id: string) => s.people.find((p) => p.id === id)?.name ?? id;
  return (
    <Panel title={`Booked to ${shortTeam(myTeam.name)}`} count={rows.length} className="mb-6">
      <ul className="max-h-[280px] overflow-y-auto">
        {rows.length === 0 && <li><EmptyState>No days booked to your team.</EmptyState></li>}
        {rows.map((c) => (
          <li key={c.id} className="border-b border-border px-4 py-2 last:border-0">
            <div className="flex min-h-8 items-center gap-3 text-table">
              <span className="w-12 shrink-0 font-medium tabular-nums text-danger">+{daysBetween(c.from, c.to)}d</span>
              <span className="min-w-0 flex-1 truncate">{what(c)} <span className="text-foreground-secondary">· {reason(c.reasonCode)} · by {by(c.byId)} · {fmtShort(c.at)}</span></span>
              {c.dispute ? (
                <Badge tone={c.dispute.status === 'OPEN' ? 'warning' : c.dispute.status === 'UPHELD' ? 'success' : 'danger'}>
                  {c.dispute.status === 'OPEN' ? 'Disputed · with head' : c.dispute.status === 'UPHELD' ? 'Dispute upheld' : 'Dispute rejected'}
                </Badge>
              ) : open !== c.id && <button type="button" className={button()} onClick={() => { setOpen(c.id); setNote(''); }}>Dispute</button>}
            </div>
            {open === c.id && !c.dispute && (
              <form className="mt-2 flex flex-wrap gap-2 sm:pl-[60px]" onSubmit={(e) => { e.preventDefault(); if (s.disputeChange(c.id, note)) setOpen(null); }}>
                <Input fieldSize="sm" autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this is not on your team (required)" aria-label="Dispute reason" className="min-w-0 flex-1 basis-56" />
                <button type="submit" disabled={!note.trim()} className={button('primary')}>Send to head</button>
                <button type="button" onClick={() => setOpen(null)} className={button('ghost')}>Cancel</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---- Delivery scorecard: did departments deliver what they committed? ----------------------------------------------

function Scorecard() {
  const requests = useStore((s) => s.requests);
  const teams = useStore((s) => s.teams);
  const rows = useMemo(() => deliveryScorecard(requests), [requests]);
  return (
    <Panel title="Delivery scorecard" className="mb-6">
      <div className={table.wrap}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>Department</th>
              <th className={cx(table.th, 'text-right')}>Open</th>
              <th className={cx(table.th, 'text-right')}>Delivered</th>
              <th className={cx(table.th, 'text-right')}>On time</th>
              <th className={cx(table.th, 'text-right')}>Avg days late</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.dept} className={table.tr}>
                <td className={cx(table.td, 'whitespace-nowrap')}>{shortTeam(teams.find((t) => t.id === r.dept)?.name ?? r.dept)}</td>
                <td className={cx(table.td, 'text-right tabular-nums')}>{r.open}</td>
                <td className={cx(table.td, 'text-right tabular-nums')}>{r.delivered}</td>
                <td className={cx(table.td, 'text-right tabular-nums', r.delivered && r.onTime < r.delivered ? 'text-danger' : r.delivered ? 'text-success' : 'text-foreground-secondary')}>{r.delivered ? `${Math.round((100 * r.onTime) / r.delivered)}%` : '–'}</td>
                <td className={cx(table.td, 'text-right tabular-nums')}>{r.delivered ? r.avgDaysLate : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ChartCard({ title, data, label, active, onPick }: {
  title: string; data: Bucket[]; label: (k: string) => string; active: string; onPick: (key: string) => void;
}) {
  const rows = data.map((b) => ({ ...b, name: label(b.key) }));
  return (
    <Panel title={title} actions={rows.length > 0 && <span className="hidden text-meta text-foreground-secondary sm:inline">Click a bar to filter</span>} bodyClassName="px-4 py-3">
      {rows.length === 0 ? (
        <EmptyState className="h-[160px] justify-center">No days lost in this period.</EmptyState>
      ) : (
        <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 34 + 16)}>
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 48, bottom: 4, left: 0 }} barCategoryGap={6}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={170} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--foreground)' }} />
            <Tooltip
              cursor={{ fill: 'var(--surface-hover)' }}
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12, boxShadow: 'var(--shadow-popover)' }}
              formatter={(v: number, _n, p) => [`${v} days · ${(p.payload as Bucket).count} changes`, 'Lost']}
            />
            <Bar isAnimationActive={false} dataKey="days" radius={[0, 4, 4, 0]} barSize={18} onClick={(d: { key?: string }) => d.key && onPick(d.key)} className="cursor-pointer">
              {rows.map((r) => (
                <Cell key={r.key} fill={!active || active === r.key ? 'var(--foreground-secondary)' : 'var(--border)'} />
              ))}
              <LabelList dataKey="days" position="right" formatter={(v: number) => `${v}\u00a0d`} style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', fill: 'var(--foreground)' }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </Panel>
  );
}
