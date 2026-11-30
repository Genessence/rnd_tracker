// Signature components (plan section 4). Use these everywhere; no stock component kit.
import clsx from 'clsx';
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react';
import { daysBetween, fmtShort } from '../lib/dates';
import { TRACK_STEPS, type Rag, type StageCode } from '../domain/types';

export { clsx as cx };

// ---- StageRail ---------------------------------------------------------------------------------------------
const RAIL = ['CE', 'PROTO', 'DV', 'PP', 'MP'] as const;
const RAIL_LABEL: Record<(typeof RAIL)[number], string> = { CE: 'CE', PROTO: 'Proto', DV: 'DV', PP: 'PP', MP: 'MP' };
const HATCH = { backgroundImage: 'repeating-linear-gradient(135deg, var(--hold) 0 2px, var(--hold-soft) 2px 6px)' };

export interface StageRailProps {
  stage: StageCode;
  /** TOOLING / INFRA: which of their three steps (client Q7). */
  trackStep?: number;
  onHold?: boolean;
  /** sm: thin bar for table rows; md: labelled segments. */
  size?: 'sm' | 'md';
  className?: string;
}

/** CE / Proto / DV / PP / MP with gate diamonds. Done = ink, current = teal, future = outlined, on hold = hatched. */
export function StageRail({ stage, trackStep = 0, onHold = false, size = 'md', className }: StageRailProps) {
  const track = stage === 'TOOLING' || stage === 'INFRA' ? TRACK_STEPS[stage] : null;
  const steps: { key: string; label: string }[] = track ? track.map((t) => ({ key: t, label: t })) : RAIL.map((s) => ({ key: s, label: RAIL_LABEL[s] }));
  const idx = track ? trackStep : RAIL.indexOf(stage as (typeof RAIL)[number]);
  const held = onHold || stage === 'ON_HOLD';
  const offRail = track ? (stage === 'TOOLING' ? 'Tooling' : 'Infra') : idx < 0 && !held ? stage : null;
  const sm = size === 'sm';
  const label = `Stage: ${track ? `${offRail} · ${track[idx]}` : offRail ?? (idx >= 0 ? steps[idx].label : 'unknown')}${held ? ' (on hold)' : ''}`;
  return (
    <div className={clsx('flex items-center gap-1', className)} role="img" aria-label={label} title={label}>
      {steps.map(({ key: s, label: stepLabel }, i) => {
        const state = idx < 0 ? (held ? 'hold' : 'future') : i < idx ? 'done' : i === idx ? (held ? 'hold' : 'current') : 'future';
        return (
          <div key={s} className="flex items-center gap-1">
            {i > 0 && (
              <span
                aria-hidden
                className={clsx(
                  'block rotate-45 border',
                  sm ? 'h-1.5 w-1.5' : 'h-2 w-2',
                  idx >= 0 && i <= idx ? 'border-ink bg-ink' : 'border-ink-2 bg-surface',
                )}
              />
            )}
            <span
              aria-hidden
              style={state === 'hold' ? HATCH : undefined}
              className={clsx(
                'flex items-center justify-center rounded-[3px] border font-mono uppercase',
                sm ? 'h-1.5 w-6' : clsx('h-6 text-[11px] font-medium tracking-wide', track ? 'w-[72px] normal-case' : 'w-12'),
                state === 'done' && 'border-ink bg-ink text-surface',
                state === 'current' && 'border-accent bg-accent text-surface',
                state === 'future' && 'border-line bg-surface text-ink-2',
                state === 'hold' && 'border-hold text-ink',
              )}
            >
              {!sm && stepLabel}
            </span>
          </div>
        );
      })}
      {offRail && <span className="ml-1 rounded-input border border-line px-1.5 font-mono text-[11px] text-ink-2">{offRail}</span>}
      {held && !sm && <span className="ml-1 font-mono text-[11px] text-ink-2">ON HOLD</span>}
    </div>
  );
}

// ---- DatePair ----------------------------------------------------------------------------------------------
export interface DatePairProps {
  committed: string;
  forecast: string;
  className?: string;
}

/** `committed → forecast` in mono, with a slip badge when they differ. */
export function DatePair({ committed, forecast, className }: DatePairProps) {
  const slip = daysBetween(committed, forecast);
  return (
    <span className={clsx('inline-flex items-center gap-1.5 font-mono text-table tabular-nums', className)}>
      <span className="text-ink-2" title="Committed">{fmtShort(committed)}</span>
      <span aria-hidden className="text-ink-2">→</span>
      <span className={clsx(slip > 0 ? 'text-late' : 'text-ink')} title="Forecast">{fmtShort(forecast)}</span>
      {slip !== 0 && (
        <span
          className={clsx('rounded px-1 text-[11px] font-medium', slip > 0 ? 'bg-late-soft text-late' : 'bg-ok-soft text-ok')}
          aria-label={`${Math.abs(slip)} days ${slip > 0 ? 'late' : 'early'}`}
        >
          {slip > 0 ? `+${slip}d` : `−${-slip}d`}
        </span>
      )}
    </span>
  );
}

// ---- WaitingChip -------------------------------------------------------------------------------------------
export interface WaitingChipProps {
  /** Who it waits on: "DQA", "Electronics", "R&D head". */
  to: string;
  onClick?: () => void;
  title?: string;
  className?: string;
}

/** Violet pill `⟶ DQA`. Clickable when it links to a request. */
export function WaitingChip({ to, onClick, title, className }: WaitingChipProps) {
  const cls = clsx(
    'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-wait bg-wait-soft px-2 py-px text-[12px] font-medium text-wait',
    onClick && 'cursor-pointer hover:bg-wait hover:text-surface',
    className,
  );
  const body = (
    <>
      <span aria-hidden>⟶</span>
      <span className="truncate">{to}</span>
    </>
  );
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} title={title ?? `Waiting on ${to}: open request`} aria-label={`Waiting on ${to}`}>
      {body}
    </button>
  ) : (
    <span className={cls} title={title ?? `Waiting on ${to}`} aria-label={`Waiting on ${to}`}>{body}</span>
  );
}

// ---- RagDot ------------------------------------------------------------------------------------------------
export const RAG_LABEL: Record<Rag, string> = { green: 'On track', amber: 'At risk', red: 'Red' };
const RAG_COLOR: Record<Rag, string> = { green: 'bg-ok', amber: 'bg-risk', red: 'bg-late' };

/** 8 px dot with a text label (visible or screen-reader only). */
export function RagDot({ rag, showLabel = false, className }: { rag: Rag; showLabel?: boolean; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5', className)} title={RAG_LABEL[rag]}>
      <span aria-hidden className={clsx('inline-block h-2 w-2 shrink-0 rounded-full', RAG_COLOR[rag])} />
      <span className={showLabel ? 'text-table text-ink-2' : 'sr-only'}>{RAG_LABEL[rag]}</span>
    </span>
  );
}

// ---- KpiTile -----------------------------------------------------------------------------------------------
export interface KpiTileProps {
  label: string;
  value: number | string;
  /** Change vs a reference; `goodWhen` decides the colour. */
  delta?: number;
  goodWhen?: 'up' | 'down';
  spark?: number[];
  tone?: 'default' | 'late' | 'risk' | 'wait' | 'accent';
  hint?: ReactNode;
  onClick?: () => void;
  className?: string;
}

const TONE: Record<NonNullable<KpiTileProps['tone']>, string> = {
  default: 'text-ink', late: 'text-late', risk: 'text-risk', wait: 'text-wait', accent: 'text-accent',
};

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 64, h = 20;
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / (max - min || 1)) * (h - 4)}`);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="text-ink-2">
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

/** Label, big mono number, optional delta and sparkline. */
export function KpiTile({ label, value, delta, goodWhen = 'down', spark, tone = 'default', hint, onClick, className }: KpiTileProps) {
  const good = delta !== undefined && delta !== 0 && (delta < 0) === (goodWhen === 'down');
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={clsx('card flex min-w-[140px] flex-col gap-1 px-4 py-3 text-left', onClick && 'hover:border-accent', className)}
    >
      <span className="text-[12px] font-medium uppercase tracking-wide text-ink-2">{label}</span>
      <span className="flex items-center gap-2">
        <span className={clsx('ui-kpi-value font-mono text-kpi font-medium tabular-nums', TONE[tone])}>{value}</span>
        {delta !== undefined && (
          <span className={clsx('rounded-full px-1.5 font-mono text-[11px] font-medium leading-5', delta === 0 ? 'bg-hold-soft text-ink-2' : good ? 'bg-ok-soft text-ok' : 'bg-late-soft text-late')}>
            {delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '±0'}
          </span>
        )}
        {spark && <span className="ml-auto"><Sparkline values={spark} /></span>}
      </span>
      {hint && <span className="text-table text-ink-2">{hint}</span>}
    </Tag>
  );
}

// ---- SimulatedTag ------------------------------------------------------------------------------------------
/** Tiny outlined tag next to anything that fakes an integration (Teams, Outlook, transcripts, AQMS, Teamcenter). */
export function SimulatedTag({ label = 'Simulated', className }: { label?: string; className?: string }) {
  return (
    <span
      className={clsx('inline-flex items-center rounded border border-dashed border-ink-2 px-1 font-mono text-[10px] uppercase leading-4 tracking-wider text-ink-2', className)}
      title="No real service is called: this integration is simulated for the demo"
    >
      {label}
    </span>
  );
}

// ---- ActionCard --------------------------------------------------------------------------------------------
/** Big, coloured "do this" card: count, title, one-line hint. Click jumps to the work (onClick) or a route (href, "#/..."). */
const ACTION_TONE = {
  accent: { edge: 'border-l-accent', chip: 'bg-accent-soft text-accent', num: 'text-accent' },
  late: { edge: 'border-l-late', chip: 'bg-late-soft text-late', num: 'text-late' },
  risk: { edge: 'border-l-risk', chip: 'bg-risk-soft text-risk', num: 'text-risk' },
  wait: { edge: 'border-l-wait', chip: 'bg-wait-soft text-wait', num: 'text-wait' },
  ok: { edge: 'border-l-ok', chip: 'bg-ok-soft text-ok', num: 'text-ok' },
} as const;
export function ActionCard({ n, title, sub, icon: Icon, tone, onClick, href, compact }: {
  n: number; title: string; sub?: ReactNode; icon: ComponentType<{ size?: string | number; 'aria-hidden'?: boolean | 'true' | 'false' }>; tone: keyof typeof ACTION_TONE;
  onClick?: () => void; href?: string; compact?: boolean;
}) {
  const t = ACTION_TONE[tone];
  const cls = clsx('ui-action card flex min-w-0 items-start gap-3 border-l-4 text-left transition hover:-translate-y-px hover:shadow-popover', compact ? 'px-3 py-2.5' : 'px-4 py-3.5', t.edge, !n && 'opacity-55');
  const body = (
    <>
      {!compact && <span className={clsx('ui-action-icon grid h-10 w-10 shrink-0 place-items-center rounded-full', t.chip)}><Icon size={20} aria-hidden /></span>}
      <span className="min-w-0 flex-1">
        <span className={clsx('ui-action-title flex items-center gap-1.5 font-semibold', compact ? 'text-[12px] leading-4' : 'text-[14px]')}>
          <span className={clsx('ui-action-mini hidden', n ? t.num : 'text-ink-2')}><Icon size={14} aria-hidden /></span>{title}
        </span>
        <span className={clsx('ui-action-num block font-mono font-semibold', compact ? 'text-[22px] leading-7' : 'text-[30px] leading-8', n ? t.num : 'text-ink-2')}>{n}</span>
        {!compact && (sub || !n) && <span className="block truncate text-table text-ink-2">{n ? sub : 'All clear'}</span>}
      </span>
    </>
  );
  return href ? <a href={href} className={cls}>{body}</a> : <button type="button" onClick={onClick} disabled={!n && !href} className={cls}>{body}</button>;
}

// ---- Button ------------------------------------------------------------------------------------------------
const BTN = {
  default: 'border border-line bg-surface text-ink hover:border-accent hover:text-accent disabled:hover:border-line disabled:hover:text-ink',
  primary: 'bg-accent text-surface hover:brightness-110',
  subtle: 'text-ink-2 hover:bg-canvas hover:text-ink',
} as const;
export type ButtonVariant = keyof typeof BTN;

/** Button classes, for anything that should look like a button (button, a, NavLink). */
export const button = (variant: ButtonVariant = 'default', className?: string) =>
  clsx('inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-input px-3 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-40', BTN[variant], className);

export function Button({ variant, className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type={type} className={button(variant, className)} {...rest} />;
}

// ---- Lozenge -----------------------------------------------------------------------------------------------
export type Tone = 'neutral' | 'accent' | 'ok' | 'risk' | 'late' | 'wait';
const LOZENGE: Record<Tone, string> = {
  neutral: 'bg-hold-soft text-ink-2', accent: 'bg-accent-soft text-accent', ok: 'bg-ok-soft text-ok',
  risk: 'bg-risk-soft text-risk', late: 'bg-late-soft text-late', wait: 'bg-wait-soft text-wait',
};

/** Small status label: PENDING, DECIDED, OPEN. Colour from `tone`, text always visible. */
export function Lozenge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={clsx('inline-flex shrink-0 items-center rounded-input px-1.5 py-px text-[11px] font-medium', LOZENGE[tone], className)}>{children}</span>;
}

// ---- Panel -------------------------------------------------------------------------------------------------
/** Card with an optional header row (title left, actions right). */
export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('card', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <h2 className="text-[14px] font-semibold">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
