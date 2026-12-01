// Manufacturing display components and the one status mapping. Pure (props in, markup out): no store access.
import clsx from 'clsx';
import type { ComponentType, ReactNode } from 'react';
import { daysBetween, fmtShort } from '../lib/dates';
import {
  GATE_OUTCOME_LABEL, RAIL_STAGES, STAGE_LABEL, TRACK_STEPS,
  type Decision, type DeliverableStatus, type ExceptionAction, type GateOutcome, type RuleId, type Meeting, type Mom, type Rag, type RequestStatus, type StageCode, type StagePlan, type TaskStatus,
} from '../domain/types';
import { stageStatus } from '../domain/milestones';
import { Badge, StatusDot, type Tone } from './primitives';
import { PHASE_LABEL, type RequestPhase } from '../domain/requests';
import { PRIORITY_LABEL, type LabBookingState, type Priority } from '../domain/types';
import type { HealthSource } from '../domain/health';

// ---- Status mapping: every status label and colour in the product comes from here ---------------------------
type S = { label: string; tone: Tone };
export const TASK_STATUS: Record<TaskStatus, S> = {
  OPEN: { label: 'Not started', tone: 'neutral' },
  IN_PROGRESS: { label: 'In progress', tone: 'info' },
  BLOCKED: { label: 'Blocked', tone: 'warning' },
  DONE: { label: 'Done', tone: 'success' },
};
export const REQUEST_STATUS: Record<RequestStatus, S> = {
  OPEN: { label: 'Open', tone: 'warning' },
  ACKNOWLEDGED: { label: 'Acknowledged', tone: 'info' },
  COMMITTED: { label: 'Committed', tone: 'info' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  DONE: { label: 'Delivered', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'neutral' },
};
/** Where a request stands (src/domain/requests.ts requestPhase). Prefer this over REQUEST_STATUS for request rows. */
export const REQUEST_PHASE: Record<RequestPhase, S> = {
  AWAITING_ACK: { label: PHASE_LABEL.AWAITING_ACK, tone: 'warning' },
  AWAITING_COMMITMENT: { label: PHASE_LABEL.AWAITING_COMMITMENT, tone: 'info' },
  AWAITING_ACCEPTANCE: { label: PHASE_LABEL.AWAITING_ACCEPTANCE, tone: 'info' },
  ACCEPTED: { label: PHASE_LABEL.ACCEPTED, tone: 'info' },
  AWAITING_RECEIPT: { label: PHASE_LABEL.AWAITING_RECEIPT, tone: 'warning' },
  CLOSED: { label: PHASE_LABEL.CLOSED, tone: 'success' },
  CANCELLED: { label: PHASE_LABEL.CANCELLED, tone: 'neutral' },
};
export const DECISION_STATUS: Record<Decision['status'], S> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  DECIDED: { label: 'Decided', tone: 'success' },
  PUSHED_BACK: { label: 'Pushed back', tone: 'danger' },
};
export const MEETING_STATUS: Record<Meeting['status'], S> = {
  SCHEDULED: { label: 'Scheduled', tone: 'info' },
  ENDED: { label: 'Ended', tone: 'neutral' },
};
export const MOM_STATUS: Record<Mom['status'], S> = {
  DRAFT: { label: 'Draft', tone: 'warning' },
  PUBLISHED: { label: 'Published', tone: 'success' },
};
export const RAG_STATUS: Record<Rag, S> = {
  green: { label: 'On track', tone: 'success' },
  amber: { label: 'At risk', tone: 'warning' },
  red: { label: 'Delayed', tone: 'danger' },
};
export const RAG_LABEL: Record<Rag, string> = { green: RAG_STATUS.green.label, amber: RAG_STATUS.amber.label, red: RAG_STATUS.red.label };
/** Manual priority (not calculated risk). Only Urgent and High get an indicator; Normal and Low show nothing. */
export const PRIORITY_TONE: Partial<Record<Priority, Tone>> = { URGENT: 'danger', HIGH: 'warning' };
export function PriorityBadge({ priority, className }: { priority?: Priority; className?: string }) {
  const tone = priority && PRIORITY_TONE[priority];
  return tone ? <Badge tone={tone} className={className}>{PRIORITY_LABEL[priority!]}</Badge> : null;
}
/** Where a project's shown health comes from (src/domain/health.ts projectHealth). */
export const HEALTH_SOURCE_LABEL: Record<HealthSource, string> = {
  calculated: 'Calculated', override: 'Override', deck: '13 Oct deck', hold: 'On hold', stopped: 'Stopped',
};
/** Exception rules: badge label and tone. The one map (Tower, My Day, Team). */
export const RULE_LABEL: Record<RuleId, string> = {
  R1: 'Slip', R2: 'Past milestone', R3: 'Needs decision', R4: 'Stale', R5: 'Overload', R6: 'Not acknowledged', R7: 'Overdue',
};
export const RULE_TONE: Record<RuleId, Tone> = {
  R1: 'danger', R2: 'danger', R3: 'warning', R4: 'neutral', R5: 'warning', R6: 'info', R7: 'danger',
};
/** Recorded exception decisions, as people read them ("Recently cleared", "Following up"). */
export const EXCEPTION_ACTION_LABEL: Record<ExceptionAction, string> = {
  DECIDE: 'Decided', REASSIGN: 'Reassigned', PUSH_BACK: 'Pushed back', ESCALATE: 'Escalated', ACCEPT_DATE: 'Date accepted',
  RECYCLE: 'Recycle', STOP: 'Stopped', RECOVERY_PLAN: 'Recovery plan asked', REQUEST_INFO: 'Information asked',
  PRIORITISE: 'Prioritised', HOLD: 'Put on hold', RESUME: 'Resumed', REJECT: 'Rejected', REBALANCE: 'Rebalance asked',
};
/** Lab slot booking state (Phase 04, src/domain/labs.ts). */
export const LAB_BOOKING_STATUS: Record<LabBookingState, S> = {
  REQUESTED: { label: 'Requested', tone: 'warning' },
  BOOKED: { label: 'Booked', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};
/** Gate deliverable review status (Phase 04, src/domain/deliverables.ts). Approval is separate from activity Done. */
export const DELIVERABLE_STATUS: Record<DeliverableStatus, S> = {
  PENDING: { label: 'Not submitted', tone: 'neutral' },
  SUBMITTED: { label: 'In review', tone: 'info' },
  APPROVED: { label: 'Approved', tone: 'success' },
  RETURNED: { label: 'Returned', tone: 'warning' },
};
/** Gate review outcome in history: the actual decision, never status-derived (Recycle and Stop are not Hold). */
export const GATE_OUTCOME: Record<GateOutcome, S> = {
  GO: { label: GATE_OUTCOME_LABEL.GO, tone: 'success' },
  CONDITIONAL_GO: { label: GATE_OUTCOME_LABEL.CONDITIONAL_GO, tone: 'success' },
  HOLD: { label: GATE_OUTCOME_LABEL.HOLD, tone: 'neutral' },
  RECYCLE: { label: GATE_OUTCOME_LABEL.RECYCLE, tone: 'warning' },
  STOP: { label: GATE_OUTCOME_LABEL.STOP, tone: 'danger' },
};

type StatusKind =
  | { kind: 'task'; status: TaskStatus } | { kind: 'request'; status: RequestStatus } | { kind: 'decision'; status: Decision['status'] }
  | { kind: 'meeting'; status: Meeting['status'] } | { kind: 'mom'; status: Mom['status'] } | { kind: 'rag'; status: Rag }
  | { kind: 'phase'; status: RequestPhase };
const MAPS = { task: TASK_STATUS, request: REQUEST_STATUS, phase: REQUEST_PHASE, decision: DECISION_STATUS, meeting: MEETING_STATUS, mom: MOM_STATUS, rag: RAG_STATUS };

/** The one status badge: `<StatusBadge kind="request" status={r.status} />`. `children` overrides the label. */
export function StatusBadge(props: StatusKind & { className?: string; children?: ReactNode }) {
  const s = (MAPS[props.kind] as Record<string, S>)[props.status];
  return <Badge tone={s.tone} className={props.className}>{props.children ?? s.label}</Badge>;
}

// ---- StageRail --------------------------------------------------------------------------------------------
const HATCH = { backgroundImage: 'repeating-linear-gradient(135deg, var(--neutral) 0 1px, transparent 1px 5px)' };

export type StageState = 'completed' | 'current' | 'upcoming' | 'skipped' | 'merged' | 'held' | 'stopped';
export const STAGE_STATE_LABEL: Record<StageState, string> = {
  completed: 'Completed', current: 'Current', upcoming: 'Upcoming', skipped: 'Skipped', merged: 'Merged', held: 'On hold', stopped: 'Stopped',
};

export interface StageRailProps {
  stage: StageCode;
  /** TOOLING / INFRA: which of their three steps (client Q7). */
  trackStep?: number;
  onHold?: boolean;
  stopped?: boolean;
  /** Stage the project was in when put on hold (seed ON_HOLD projects have none). */
  heldFromStage?: StageCode;
  /** Rail stages passed over by a "Go, skip next stage" gate decision. */
  skipped?: StageCode[];
  /** Phase 04 stage plan: when present, segment states come from stageStatus() (approved skips / merges included). */
  stagePlan?: StagePlan[];
  /** With stagePlan: 'Project closed' marks the last stage completed (milestones.ts convention). */
  nextMilestone?: string | null;
  /** sm: compact rail (table rows, cards); md: segments with their names (project header). */
  size?: 'sm' | 'md';
  /** sm only. Default true: current stage name above the rail. false: rail only (name stays in aria-label and tooltip). */
  showLabel?: boolean;
  className?: string;
}

/** What the rail shows, as data: the visible stage name, every segment's state and one accessible summary. Pure.
 *  Tooling and infra show their own three steps (TRACK_STEPS), never the NPD rail. */
export function stageRailModel({ stage, trackStep = 0, onHold = false, stopped = false, heldFromStage, skipped = [], stagePlan, nextMilestone }: StageRailProps) {
  const track = stage === 'TOOLING' || stage === 'INFRA' ? TRACK_STEPS[stage] : null;
  const steps = track ? track.map((t) => ({ key: t, label: t })) : RAIL_STAGES.map((s) => ({ key: s as string, label: STAGE_LABEL[s] }));
  const at = stage === 'ON_HOLD' ? heldFromStage : stage;
  const idx = track ? Math.min(Math.max(trackStep, 0), track.length - 1) : (RAIL_STAGES as readonly string[]).indexOf(at ?? '');
  const held = onHold || stage === 'ON_HOLD';
  const now: StageState = stopped ? 'stopped' : held ? 'held' : 'current';
  const base = track ? `${STAGE_LABEL[stage]} · ${track[idx]}` : idx >= 0 ? steps[idx].label : null;
  const flag = stopped ? 'Stopped' : held ? 'On hold' : null;
  const name = [base, flag].filter(Boolean).join(' · ') || STAGE_LABEL[stage];
  const plan = !track && stagePlan?.length ? stagePlan : null;
  const segments = steps.map((s, i) => {
    const key = s.key as StageCode;
    let state: StageState = idx < 0 ? 'upcoming' : i < idx ? (skipped.includes(key) ? 'skipped' : 'completed') : i === idx ? now : 'upcoming';
    if (plan && at) {
      const st = stageStatus({ stage: at, stagePlan: plan, nextMilestone }, key);
      state = st === 'current' ? now : st === 'completed' && skipped.includes(key) ? 'skipped' : st;
    }
    const into = state === 'merged' ? plan?.find((e) => e.stage === key)?.mergedInto : undefined;
    // Without a stage plan, "completed" is only inferred from the current stage: shown neutral and said so.
    const inferred = state === 'completed' && !plan;
    return { ...s, state, inferred, ...(into ? { mergedInto: into } : {}),
      tip: `${s.label}: ${into ? `Merged into ${STAGE_LABEL[into]}` : inferred ? 'Passed (from the project stage; no plan record)' : STAGE_STATE_LABEL[state]}` };
  });
  const summary = `Stage: ${name}. ${segments.map((s) => `${s.label} ${s.mergedInto ? `merged into ${STAGE_LABEL[s.mergedInto]}` : STAGE_STATE_LABEL[s.state].toLowerCase()}`).join(', ')}`;
  return { name, base, flag, segments, track: !!track, summary };
}

const SEGMENT: Record<StageState | 'passed', string> = {
  // Phase 05.1: completion backed by the stage plan (gate closed in the record) is green; a stage passed only
  // according to the imported deck stage (no plan) stays neutral, so history is never claimed without data.
  completed: 'border-success-indicator bg-success-indicator text-primary-foreground',
  passed: 'border-foreground-secondary bg-foreground-secondary text-primary-foreground',
  current: 'border-info bg-info text-primary-foreground',
  upcoming: 'border-border bg-surface text-foreground-tertiary',
  skipped: 'border-dashed border-border-strong bg-surface text-foreground-tertiary line-through',
  merged: 'border-dashed border-foreground-secondary bg-surface-active text-foreground-secondary',
  held: 'border-neutral text-foreground',
  stopped: 'border-danger bg-danger-soft text-danger',
};

/** CE / Proto / DV / PP / MP (or the tooling / infra steps). Completed = filled neutral, current = blue, upcoming =
 *  outlined, skipped = dashed, on hold = hatched, stopped = red outline. Every segment has a tooltip with its state. */
export function StageRail(props: StageRailProps) {
  const { size = 'md', showLabel = true, className } = props;
  const m = stageRailModel(props);
  const sm = size === 'sm';
  const segs = m.segments.map((s) => (
    <span
      key={s.key}
      title={s.tip}
      style={s.state === 'held' ? HATCH : undefined}
      className={clsx(
        'flex items-center justify-center rounded border',
        sm ? 'h-1.5 w-6' : clsx('h-6 px-1 text-meta font-medium', m.track ? 'min-w-[72px]' : 'min-w-[44px]'),
        SEGMENT[s.inferred ? 'passed' : s.state],
      )}
    >
      {!sm && (s.mergedInto ? `${s.label} → ${STAGE_LABEL[s.mergedInto]}` : s.label)}
    </span>
  ));
  if (sm) {
    return (
      <div className={clsx('inline-flex min-w-0 flex-col gap-1', className)} role="img" aria-label={m.summary}>
        {showLabel && (
          <span aria-hidden className="truncate text-table text-foreground">
            {m.base ?? m.flag}{m.base && m.flag && <span className={m.flag === 'Stopped' ? 'text-danger' : 'text-foreground-secondary'}> · {m.flag}</span>}
          </span>
        )}
        <span aria-hidden className="flex gap-0.5">{segs}</span>
      </div>
    );
  }
  return (
    <div className={clsx('flex items-center gap-1', className)} role="img" aria-label={m.summary}>
      {m.track && <Badge className="mr-1">{STAGE_LABEL[props.stage]}</Badge>}
      {segs}
      {m.flag && <Badge tone={m.flag === 'Stopped' ? 'danger' : 'neutral'} className="ml-1">{m.flag}</Badge>}
    </div>
  );
}

// ---- DatePair ---------------------------------------------------------------------------------------------
export interface DatePairProps { committed: string; forecast: string; className?: string }

/** `committed → forecast` with tabular figures and a slip badge when they differ. */
export function DatePair({ committed, forecast, className }: DatePairProps) {
  const slip = daysBetween(committed, forecast);
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap text-table tabular-nums', className)}>
      <span className="text-foreground-secondary" title="Committed">{fmtShort(committed)}</span>
      <span aria-hidden className="text-foreground-tertiary">→</span>
      <span className={clsx(slip > 0 ? 'text-danger' : 'text-foreground')} title="Forecast">{fmtShort(forecast)}</span>
      {slip !== 0 && (
        <Badge tone={slip > 0 ? 'danger' : 'success'} className="relative h-[18px] px-1" title={`${Math.abs(slip)} days ${slip > 0 ? 'late' : 'early'}`}>
          <span aria-hidden>{slip > 0 ? `+${slip}d` : `−${-slip}d`}</span>
          <span className="sr-only">{Math.abs(slip)} days {slip > 0 ? 'late' : 'early'}</span>
        </Badge>
      )}
    </span>
  );
}

// ---- WaitingChip ------------------------------------------------------------------------------------------
export interface WaitingChipProps { to: string; onClick?: () => void; title?: string; className?: string }

/** `⟶ DQA`: work waiting on another team (blue). Clickable when it links to a request. */
export function WaitingChip({ to, onClick, title, className }: WaitingChipProps) {
  const cls = clsx(
    'inline-flex h-5 max-w-full items-center gap-1 whitespace-nowrap rounded border border-info-border bg-info-soft px-1.5 text-meta font-medium text-info',
    onClick && 'cursor-pointer hover:border-info',
    className,
  );
  const body = (<><span aria-hidden>⟶</span><span className="truncate">{to}</span></>);
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} title={title ?? `Waiting on ${to}: open request`} aria-label={`Waiting on ${to}`}>{body}</button>
  ) : (
    <span className={cls} title={title ?? `Waiting on ${to}`} aria-label={`Waiting on ${to}`}>{body}</span>
  );
}

// ---- RagDot -----------------------------------------------------------------------------------------------
export function RagDot({ rag, showLabel = false, className }: { rag: Rag; showLabel?: boolean; className?: string }) {
  return <StatusDot tone={RAG_STATUS[rag].tone} label={RAG_STATUS[rag].label} showLabel={showLabel} className={className} />;
}

// ---- KpiTile (a cell of KpiStrip) ---------------------------------------------------------------------------
export interface KpiTileProps {
  label: string;
  value: number | string;
  /** Change vs a reference; `goodWhen` decides the colour. */
  delta?: number;
  goodWhen?: 'up' | 'down';
  spark?: number[];
  /** Semantic value colour (Phase 05.1): only when the metric has a clear business meaning. ok = success (on track,
   *  completed, resolved), risk = warning, late = danger, wait = info. Neutral metrics stay 'default'. */
  tone?: 'default' | 'ok' | 'late' | 'risk' | 'wait' | 'accent';
  hint?: ReactNode;
  onClick?: () => void;
  /** Link-style drill-down (renders <a>); prefer over onClick when the target is a route. */
  href?: string;
  /** The tile whose list is showing (aria-current). */
  selected?: boolean;
  /** The first thing to look at: a 3px semantic bar on top (e.g. Needs action when non-zero). */
  emphasis?: boolean;
  className?: string;
}
const KPI_TONE: Record<NonNullable<KpiTileProps['tone']>, string> = {
  default: 'text-foreground', ok: 'text-success', late: 'text-danger', risk: 'text-warning', wait: 'text-info', accent: 'text-foreground',
};
const KPI_BAR: Record<NonNullable<KpiTileProps['tone']>, string> = {
  default: 'bg-foreground', ok: 'bg-success-indicator', late: 'bg-danger-indicator', risk: 'bg-warning-indicator', wait: 'bg-info-indicator', accent: 'bg-foreground',
};

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 64, h = 20;
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="text-foreground-tertiary">
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

/** Label, value, optional delta pill and hint. Place inside KpiStrip. */
export function KpiTile({ label, value, delta, goodWhen = 'down', spark, tone = 'default', hint, onClick, href, selected, emphasis, className }: KpiTileProps) {
  const good = delta !== undefined && delta !== 0 && (delta < 0) === (goodWhen === 'down');
  const Tag = href ? 'a' : onClick ? 'button' : 'div';
  const live = !!(href || onClick);
  return (
    <Tag
      type={onClick && !href ? 'button' : undefined}
      href={href}
      onClick={onClick}
      aria-current={selected ? 'true' : undefined}
      className={clsx('relative flex h-full min-w-0 flex-col gap-1 bg-surface px-4 py-3 text-left',
        live && 'cursor-pointer transition-colors hover:bg-surface-hover', selected && 'bg-surface-active hover:bg-surface-active', className)}
    >
      {emphasis && <span aria-hidden className={clsx('absolute inset-x-0 top-0 h-[3px]', KPI_BAR[tone])} />}
      <span className="truncate text-table text-foreground-secondary">{label}</span>
      <span className="flex items-center gap-2">
        <span className={clsx('text-kpi tabular-nums', KPI_TONE[tone])}>{value}</span>
        {delta !== undefined && (
          <Badge tone={delta === 0 ? 'neutral' : good ? 'success' : 'danger'} className="tabular-nums">
            {delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '±0'}
          </Badge>
        )}
        {spark && <span className="ml-auto"><Sparkline values={spark} /></span>}
      </span>
      {hint && <span className="truncate text-meta text-foreground-secondary">{hint}</span>}
    </Tag>
  );
}

// ---- ActionCard (a cell of KpiStrip) ------------------------------------------------------------------------
const ACTION_TONE = { accent: 'text-foreground', late: 'text-danger', risk: 'text-warning', wait: 'text-info', ok: 'text-success' } as const;

/** A count of work that needs doing, its label and one line of context. Click jumps to the work (onClick) or a route (href). */
export function ActionCard({ n, title, sub, icon: Icon, tone, onClick, href, compact }: {
  n: number; title: string; sub?: ReactNode; icon: ComponentType<{ size?: string | number; 'aria-hidden'?: boolean | 'true' | 'false' }>; tone: keyof typeof ACTION_TONE;
  onClick?: () => void; href?: string; compact?: boolean;
}) {
  const color = n ? ACTION_TONE[tone] : 'text-foreground-tertiary';
  const cls = clsx('flex h-full min-w-0 flex-col bg-surface text-left transition-colors hover:bg-surface-hover disabled:hover:bg-surface', compact ? 'px-3 py-2.5' : 'px-4 py-3');
  const body = (
    <>
      <span className={clsx('flex items-center gap-1.5 text-foreground-secondary', compact ? 'text-meta' : 'text-table')}>
        <span className={color}><Icon size={14} aria-hidden /></span><span className="truncate">{title}</span>
      </span>
      <span className={clsx('mt-1 block tabular-nums', compact ? 'text-title' : 'text-kpi', color)}>{n}</span>
      {!compact && (sub || !n) && <span className="block truncate text-meta text-foreground-secondary">{n ? sub : 'None'}</span>}
    </>
  );
  return href ? <a href={href} className={cls}>{body}</a> : <button type="button" onClick={onClick} disabled={!n} className={cls}>{body}</button>;
}

// ---- ProgressBar ------------------------------------------------------------------------------------------
/** Done of total as a thin neutral bar plus `done/total`. Progress is not status: no status colour. */
export function ProgressBar({ done, total, className }: { done: number; total: number; className?: string }) {
  const pct = total ? (done / total) * 100 : 0;
  return (
    <span className={clsx('flex items-center gap-2', className)} title={`${done} of ${total} done`}>
      <span aria-hidden className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-surface-active">
        <span className="block h-full bg-foreground-secondary" style={{ width: `${pct}%` }} />
      </span>
      <span className="whitespace-nowrap tabular-nums text-foreground-secondary">{done}/{total}</span>
    </span>
  );
}
