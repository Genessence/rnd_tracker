// #/styleguide: the live reference for docs/DESIGN_SYSTEM.md. Every sample renders the real component.
import { AlertTriangle, CalendarX, Gavel, Inbox, MoreHorizontal, Search, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAppearance } from '../../app/theme';
import {
  ActionBanner, ActionCard, Avatar, Badge, button, DatePair, Dialog, Drawer, EmptyState, Field, IconButton, Input, KpiStrip, KpiTile, PageHeader,
  Panel, RagDot, Segmented, Select, SimulatedTag, StageRail, StatusBadge, StatusDot, table, Tabs, TabsContent, TabsList, TabsTrigger,
  Textarea, WaitingChip, cx,
} from '../../design';
import { STAGE_LABEL, type StageCode } from '../../domain/types';
import { toast } from '../../store/toast';

const COLOURS: { group: string; tokens: string[] }[] = [
  { group: 'Surfaces', tokens: ['background', 'background-secondary', 'surface', 'surface-hover', 'surface-active'] },
  { group: 'Text', tokens: ['foreground', 'foreground-secondary', 'foreground-tertiary'] },
  { group: 'Lines', tokens: ['border', 'border-hover', 'border-strong'] },
  { group: 'Action', tokens: ['primary', 'focus'] },
  { group: 'Status', tokens: ['success', 'success-soft', 'warning', 'warning-soft', 'danger', 'danger-soft', 'info', 'info-soft', 'neutral', 'neutral-soft'] },
];
const TYPE: [string, string, string][] = [
  ['text-title', 'Page title', '24 / 32 / 600'],
  ['text-section', 'Section heading', '16 / 24 / 600'],
  ['text-panel', 'Panel heading', '14 / 20 / 600'],
  ['text-body', 'Body: DV closure moved to 21 Oct, waiting on DQA', '14 / 20 / 400'],
  ['text-table', 'Table: MHI 15K3S · DV closure · Jatin Sharma', '13 / 20 / 400'],
  ['text-meta', 'Metadata: raised by Abhishek Sharma · 10 Oct', '12 / 16 / 400'],
  ['text-kpi tabular-nums', '206', '28 / 36 / 600'],
];
const SPACING = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64];
const STAGES: StageCode[] = ['CE', 'PROTO', 'DV', 'PP', 'MP', 'TOOLING', 'INFRA', 'ON_HOLD'];
const ROWS = [
  { id: 'req-001', title: 'MHI 15K3S software validation', to: 'DQA', status: 'COMMITTED' as const, committed: '2026-10-15', forecast: '2026-10-20' },
  { id: 'req-014', title: 'Hitachi WAC grill tool', to: 'Plant PPC', status: 'OPEN' as const, committed: '2026-10-18', forecast: '2026-10-18' },
  { id: 'req-022', title: '22K H&C Tower proto software', to: 'Electronics', status: 'ACCEPTED' as const, committed: '2026-10-08', forecast: '2026-10-06' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-section">{title}</h2>
      <div className="card p-4 md:p-6">{children}</div>
    </section>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 border-t border-border py-3 first:border-t-0 first:pt-0 last:pb-0 md:grid-cols-[180px_1fr] md:items-center md:gap-4">
      <span className="font-mono text-meta text-foreground-secondary">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/** Semantic families: name, meaning, soft surface + border, text, indicator (literal classes for Tailwind). */
const FAMILIES = [
  ['Success', 'On track · completed · approved', 'border-success-border bg-success-soft', 'text-success', 'bg-success-indicator'],
  ['Warning', 'At risk · pending · pressure', 'border-warning-border bg-warning-soft', 'text-warning', 'bg-warning-indicator'],
  ['Danger', 'Delayed · overdue · overload', 'border-danger-border bg-danger-soft', 'text-danger', 'bg-danger-indicator'],
  ['Information', 'In progress · current stage · under review', 'border-info-border bg-info-soft', 'text-info', 'bg-info-indicator'],
  ['Neutral', 'Not started · on hold · unknown · no schedule', 'border-neutral-border bg-neutral-soft', 'text-neutral', 'bg-neutral-indicator'],
] as const;

export function StyleguidePage() {
  const [appearance, setAppearance] = useAppearance();
  const [dialog, setDialog] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [seg, setSeg] = useState<'all' | 'red' | 'amber'>('all');
  return (
    <main className="mx-auto flex w-full max-w-content flex-col gap-8 px-4 py-6 md:px-6 2xl:px-8">
      <PageHeader title="Styleguide" actions={<Link to="/tower" className={button()}>Back to app</Link>} />

      <Section title="Colour">
        {COLOURS.map(({ group, tokens }) => (
          <Row key={group} label={group}>
            {tokens.map((t) => (
              <div key={t} className="flex w-40 items-center gap-2">
                <span className="h-8 w-8 shrink-0 rounded-input border border-border" style={{ background: `var(--${t})` }} />
                <span className="font-mono text-meta text-foreground-secondary">{t}</span>
              </div>
            ))}
          </Row>
        ))}
      </Section>

      <Section title="Typography">
        {TYPE.map(([cls, sample, spec]) => (
          <Row key={cls} label={cls.split(' ')[0]}><span className={cls}>{sample}</span><span className="text-meta text-foreground-tertiary">{spec}</span></Row>
        ))}
        <Row label="font-mono"><span className="num text-table">req-001 · prj-rac-01 · A3_7_9</span><span className="text-meta text-foreground-tertiary">Identifiers only</span></Row>
      </Section>

      <Section title="Spacing">
        <div className="flex flex-wrap items-end gap-4">
          {SPACING.map((n) => (
            <div key={n} className="flex flex-col items-center gap-2">
              <span className="block bg-info" style={{ width: n, height: n }} />
              <span className="num text-meta text-foreground-secondary">{n}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Buttons">
        <Row label="variants">
          <button type="button" className={button('primary')}>New project</button>
          <button type="button" className={button('secondary')}>Add task</button>
          <button type="button" className={button('ghost')}>Cancel</button>
          <button type="button" className={button('danger')}>Stop project</button>
          <button type="button" className={button('primary')} disabled title="Complete the gate deliverables first">Request gate review</button>
        </Row>
        <Row label="sizes">
          <button type="button" className={button('secondary', undefined, 'sm')}>Small 32</button>
          <button type="button" className={button('secondary', undefined, 'md')}>Default 36</button>
          <button type="button" className={button('secondary', undefined, 'lg')}>Large 40</button>
        </Row>
        <Row label="IconButton">
          <IconButton label="Search"><Search size={15} /></IconButton>
          <IconButton label="More actions" variant="secondary"><MoreHorizontal size={15} /></IconButton>
          <IconButton label="Close"><X size={15} /></IconButton>
        </Row>
      </Section>

      <Section title="Form controls">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Project name"><Input placeholder="e.g. MHI 2028 BEE line-up" /></Field>
          <Field label="Reason"><Select defaultValue="WAITING_DEPT"><option value="WAITING_DEPT">Waiting on another department</option><option value="SUPPLIER">Supplier / material delay</option></Select></Field>
          <Field label="Committed date" hint="Working days only"><Input type="date" defaultValue="2026-10-16" /></Field>
          <Field label="Disabled"><Input value="Satbir Singh" disabled readOnly /></Field>
          <Field label="Note" className="md:col-span-2"><Textarea placeholder="What changed and why" /></Field>
        </div>
      </Section>

      <Section title="Tabs and filters">
        <Row label="Tabs">
          <Tabs defaultValue="plan" className="w-full">
            <TabsList label="Project"><TabsTrigger value="plan">Plan</TabsTrigger><TabsTrigger value="gate">Gate</TabsTrigger><TabsTrigger value="meetings">Meetings</TabsTrigger></TabsList>
            <TabsContent value="plan" className="pt-3 text-table text-foreground-secondary">137 activities across CE, Proto, DV, PP, MP.</TabsContent>
            <TabsContent value="gate" className="pt-3 text-table text-foreground-secondary">4 of 5 DV deliverables done.</TabsContent>
            <TabsContent value="meetings" className="pt-3 text-table text-foreground-secondary">No meetings scheduled.</TabsContent>
          </Tabs>
        </Row>
        <Row label="Segmented">
          <Segmented label="Status" value={seg} onChange={setSeg} options={[{ value: 'all', label: 'All' }, { value: 'red', label: 'Red' }, { value: 'amber', label: 'At risk' }]} />
        </Row>
      </Section>

      <Section title="Status">
        <Row label="Badge">
          <Badge>Not started</Badge><Badge tone="info">In progress</Badge><Badge tone="warning">Pending</Badge><Badge tone="danger">Overdue</Badge><Badge tone="success">Done</Badge>
        </Row>
        <Row label="StatusBadge request">
          {(['OPEN', 'ACKNOWLEDGED', 'COMMITTED', 'ACCEPTED', 'DONE', 'REJECTED'] as const).map((s) => <StatusBadge key={s} kind="request" status={s} />)}
        </Row>
        <Row label="StatusBadge task">
          {(['OPEN', 'IN_PROGRESS', 'BLOCKED', 'DONE'] as const).map((s) => <StatusBadge key={s} kind="task" status={s} />)}
        </Row>
        <Row label="StatusBadge decision">
          {(['PENDING', 'DECIDED', 'PUSHED_BACK'] as const).map((s) => <StatusBadge key={s} kind="decision" status={s} />)}
        </Row>
        <Row label="StatusDot / RagDot">
          <RagDot rag="green" showLabel /><RagDot rag="amber" showLabel /><RagDot rag="red" showLabel /><StatusDot tone="info" label="In progress" showLabel />
        </Row>
        <Row label="SimulatedTag"><SimulatedTag /><SimulatedTag label="Simulated Teams" /></Row>
        <Row label="Avatar"><Avatar name="Mahender Kumar" /><Avatar name="Satbir Singh" /><Avatar name="Jatin Sharma" /></Row>
      </Section>

      <Section title="Manufacturing">
        <Row label="StageRail md">
          <div className="flex w-full min-w-0 flex-col gap-2 overflow-x-auto">{STAGES.map((s) => <div key={s} className="flex items-center gap-3"><span className="w-16 text-meta text-foreground-secondary">{STAGE_LABEL[s]}</span><StageRail stage={s} trackStep={1} /></div>)}</div>
        </Row>
        <Row label="StageRail sm"><StageRail stage="DV" size="sm" /><StageRail stage="PP" size="sm" onHold /></Row>
        <Row label="DatePair"><DatePair committed="2026-10-16" forecast="2026-10-16" /><DatePair committed="2026-10-16" forecast="2026-10-21" /><DatePair committed="2026-10-16" forecast="2026-10-14" /></Row>
        <Row label="WaitingChip"><WaitingChip to="DQA" /><WaitingChip to="Electronics" onClick={() => toast('Opens req-001')} /></Row>
      </Section>

      <Section title="KPI strip">
        <div className="flex flex-col gap-4">
          <KpiStrip label="Needs your action">
            <ActionCard n={19} title="Decisions & input" icon={Gavel} tone="accent" onClick={() => undefined} />
            <ActionCard n={0} title="Approvals & gates" icon={ShieldCheck} tone="accent" />
            <ActionCard n={3} title="Date extensions" icon={CalendarX} tone="late" onClick={() => undefined} />
            <ActionCard n={5} title="Involve people" icon={UserPlus} tone="risk" onClick={() => undefined} sub="Biggest: Electronics (31)" />
          </KpiStrip>
          <KpiStrip label="Headline numbers">
            <KpiTile label="Open items" value={206} delta={0} hint="13 Oct deck: 206" />
            <KpiTile label="Overdue" value={42} tone="late" delta={3} />
            <KpiTile label="Waiting on others" value={91} tone="wait" delta={-4} />
            <KpiTile label="Projects at red" value={16} tone="late" />
          </KpiStrip>
        </div>
      </Section>

      <Section title="Appearance and semantic colour">
        <div className="flex flex-col gap-4">
          <Row label="Theme">
            {(['light', 'dark', 'system'] as const).map((a) => (
              <button key={a} type="button" aria-pressed={appearance === a} onClick={() => setAppearance(a)} className={button(appearance === a ? 'primary' : 'secondary')}>{a[0].toUpperCase() + a.slice(1)}</button>
            ))}
          </Row>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {FAMILIES.map(([k, use, box, text, dot]) => (
              <div key={k} className={cx('rounded-card border p-3', box)}>
                <div className={cx('flex items-center gap-2 text-panel', text)}><span aria-hidden className={cx('h-2.5 w-2.5 rounded-full', dot)} />{k}</div>
                <p className="mt-1 text-meta text-foreground-secondary">{use}</p>
              </div>
            ))}
          </div>
          <KpiStrip label="Analytical KPI tiles">
            <KpiTile label="Total projects" value={62} />
            <KpiTile label="On track" value={4} tone="ok" hint="Live health" />
            <KpiTile label="At risk" value={27} tone="risk" />
            <KpiTile label="Delayed" value={7} tone="late" />
            <KpiTile label="Unknown" value={19} hint="Deck status only" />
          </KpiStrip>
          <KpiStrip label="Operational KPI strip">
            <KpiTile label="Needs action" value={8} tone="late" emphasis selected onClick={() => undefined} hint="Decisions waiting for you" />
            <KpiTile label="Following up" value={1} tone="risk" onClick={() => undefined} />
            <KpiTile label="Resolved" value={3} tone="ok" onClick={() => undefined} />
          </KpiStrip>
          {(['danger', 'warning', 'info', 'success', 'neutral'] as const).map((t) => (
            <ActionBanner key={t} tone={t} icon={t === 'danger' ? AlertTriangle : Inbox} title={t === 'danger' ? '8 decisions need your attention' : t === 'warning' ? '4 approvals pending' : t === 'info' ? '2 activities due today' : t === 'success' ? 'No pending decisions' : '1 booking conflict requires resolution'}
              detail={t === 'danger' ? '3 milestone risks · 2 date approvals · 3 gate reviews' : undefined} action={t === 'success' ? undefined : { label: 'Review', onClick: () => undefined }} />
          ))}
        </div>
      </Section>

      <Section title="Panel, table and empty state">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Panel title="Requests" count={ROWS.length} actions={<button type="button" className={button()}>Raise request</button>}>
            <div className={table.wrap}>
              <table className={table.table}>
                <thead><tr><th className={table.th}>ID</th><th className={table.th}>Request</th><th className={table.th}>To</th><th className={table.th}>Committed → forecast</th><th className={table.th}>Status</th></tr></thead>
                <tbody>
                  {ROWS.map((r) => (
                    <tr key={r.id} className={table.tr}>
                      <td className={cx(table.td, 'num text-foreground-secondary')}>{r.id}</td>
                      <td className={table.td}><button type="button" className="text-left hover:underline">{r.title}</button></td>
                      <td className={table.td}><WaitingChip to={r.to} /></td>
                      <td className={table.td}><DatePair committed={r.committed} forecast={r.forecast} /></td>
                      <td className={table.td}><StatusBadge kind="request" status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Goes to head" count={0}>
            <EmptyState action={<button type="button" className={button()}>Ask R&amp;D head</button>}>No pending decisions.</EmptyState>
          </Panel>
        </div>
      </Section>

      <Section title="Overlays">
        <Row label="Dialog / Drawer / Toast">
          <button type="button" className={button()} onClick={() => setDialog(true)}>Open dialog</button>
          <button type="button" className={button()} onClick={() => setDrawer(true)}>Open drawer</button>
          <button type="button" className={button()} onClick={() => toast('Committed 15 Oct: MHI 15K3S software validation')}>Show toast</button>
          <button type="button" className={button()} onClick={() => toast('Marked done: DV closure', { undo: () => undefined })}>Toast with undo</button>
        </Row>
      </Section>

      <Dialog open={dialog} onOpenChange={setDialog} title="New project"
        footer={<><button type="button" className={button('ghost')} onClick={() => setDialog(false)}>Cancel</button><button type="button" className={button('primary')} onClick={() => setDialog(false)}>Start project</button></>}>
        <div className="flex flex-col gap-4">
          <Field label="Name"><Input placeholder="e.g. 1.5TR Inverter Split" /></Field>
          <Field label="Start date"><Input type="date" defaultValue="2026-10-13" /></Field>
        </div>
      </Dialog>
      <Drawer open={drawer} onOpenChange={setDrawer} title={<span><span className="num text-foreground-secondary">req-001</span> MHI 15K3S software validation</span>}
        footer={<button type="button" className={button('primary')} onClick={() => setDrawer(false)}>Commit 15 Oct</button>}>
        <dl className="grid grid-cols-[120px_1fr] gap-y-3 text-table">
          <dt className="text-foreground-secondary">Blocks</dt><dd>DV closure · MHI 15K3S</dd>
          <dt className="text-foreground-secondary">Needed by</dt><dd>16 Oct</dd>
          <dt className="text-foreground-secondary">Status</dt><dd><StatusBadge kind="request" status="ACKNOWLEDGED" /></dd>
        </dl>
      </Drawer>
    </main>
  );
}
