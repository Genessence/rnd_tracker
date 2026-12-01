// Generic design primitives: no store, no manufacturing logic. Spec: docs/DESIGN_SYSTEM.md.
import * as RDialog from '@radix-ui/react-dialog';
import * as RTabs from '@radix-ui/react-tabs';
import clsx from 'clsx';
import { X } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ComponentType, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export { clsx as cx };

// ---- Button -----------------------------------------------------------------------------------------------
const VARIANT = {
  primary: 'bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] disabled:hover:bg-primary',
  secondary: 'border border-border bg-surface text-foreground hover:border-border-hover hover:bg-surface-hover disabled:hover:bg-surface disabled:hover:border-border',
  ghost: 'text-foreground-secondary hover:bg-surface-hover hover:text-foreground',
  danger: 'bg-danger text-primary-foreground hover:bg-[var(--danger-hover)]',
} as const;
/** `default` and `subtle` are the old names for secondary and ghost. */
export type ButtonVariant = keyof typeof VARIANT | 'default' | 'subtle';
export type ButtonSize = 'sm' | 'md' | 'lg';
const SIZE: Record<ButtonSize, string> = { sm: 'h-8 px-3 text-table', md: 'h-9 px-3.5 text-body', lg: 'h-10 px-4 text-body' };
const SQUARE: Record<ButtonSize, string> = { sm: 'h-8 w-8', md: 'h-9 w-9', lg: 'h-10 w-10' };
const variantOf = (v: ButtonVariant) => (v === 'default' ? 'secondary' : v === 'subtle' ? 'ghost' : v);

/** Button classes for anything that should look like a button (button, a, NavLink). Default size is sm (32px)
 *  for dense screens. `square` drops the horizontal padding for icon-only buttons. */
export const button = (variant: ButtonVariant = 'secondary', className?: string, size: ButtonSize = 'sm', square = false) =>
  clsx(
    'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-input font-medium transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-50',
    square ? SQUARE[size] : SIZE[size], VARIANT[variantOf(variant)], className,
  );

export function Button({ variant = 'secondary', size = 'sm', className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={button(variant, className, size)} {...rest} />;
}

/** Square icon-only button. `label` is required: it becomes aria-label and the tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; variant?: ButtonVariant; size?: ButtonSize }>(
  function IconButton({ label, variant = 'ghost', size = 'sm', className, type = 'button', ...rest }, ref) {
    return <button ref={ref} type={type} aria-label={label} title={label} className={button(variant, className, size, true)} {...rest} />;
  },
);

// ---- Form fields ------------------------------------------------------------------------------------------
/** Classes for input / select / textarea. Default control height 36px; pass 'sm' for 32px. */
export const field = (className?: string, size: 'sm' | 'md' = 'md') =>
  clsx(
    'w-full rounded-input border border-border-strong bg-surface px-3 text-body text-foreground placeholder:text-foreground-tertiary',
    'hover:border-foreground focus:border-foreground focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-foreground-tertiary',
    size === 'sm' ? 'h-8 text-table' : 'h-9',
    className,
  );

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { fieldSize?: 'sm' | 'md' }>(
  function Input({ className, fieldSize, ...rest }, ref) { return <input ref={ref} className={field(className, fieldSize)} {...rest} />; },
);
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 3, ...rest }, ref) { return <textarea ref={ref} rows={rows} className={field(clsx('h-auto py-2', className))} {...rest} />; },
);
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { fieldSize?: 'sm' | 'md' }>(
  function Select({ className, fieldSize, ...rest }, ref) { return <select ref={ref} className={field(clsx('pr-8', className), fieldSize)} {...rest} />; },
);

/** Label above a control, optional hint below. Label-to-control gap 6px. */
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('flex flex-col gap-1.5', className)}>
      <span className="text-meta font-medium text-foreground-secondary">{label}</span>
      {children}
      {hint && <span className="text-meta text-foreground-tertiary">{hint}</span>}
    </label>
  );
}

// ---- Badge / StatusDot ------------------------------------------------------------------------------------
/** Semantic tones. ok/risk/late/wait/accent are the old names and map onto these. */
export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'ok' | 'risk' | 'late' | 'wait';
export const toneOf = (t: Tone): 'neutral' | 'success' | 'warning' | 'danger' | 'info' =>
  t === 'ok' ? 'success' : t === 'risk' ? 'warning' : t === 'late' ? 'danger' : t === 'wait' ? 'info' : t === 'accent' ? 'neutral' : t;
const BADGE = {
  neutral: 'border-neutral-border bg-neutral-soft text-foreground-secondary',
  success: 'border-success-border bg-success-soft text-success',
  warning: 'border-warning-border bg-warning-soft text-warning',
  danger: 'border-danger-border bg-danger-soft text-danger',
  info: 'border-info-border bg-info-soft text-info',
} as const;
const DOT = { neutral: 'bg-neutral-indicator', success: 'bg-success-indicator', warning: 'bg-warning-indicator', danger: 'bg-danger-indicator', info: 'bg-info-indicator' } as const;

/** Small status label. Text is always visible, so colour is never the only signal. */
export function Badge({ tone = 'neutral', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx('inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded border px-1.5 text-meta font-medium', BADGE[toneOf(tone)], className)}>
      {children}
    </span>
  );
}
/** Old name for Badge. */
export const Lozenge = Badge;

/** 8px status dot with a label (visible, or for screen readers only). */
export function StatusDot({ tone = 'neutral', label, showLabel = false, className }: { tone?: Tone; label: string; showLabel?: boolean; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5', className)} title={label}>
      <span aria-hidden className={clsx('inline-block h-2 w-2 shrink-0 rounded-full', DOT[toneOf(tone)])} />
      <span className={showLabel ? 'text-table text-foreground-secondary' : 'sr-only'}>{label}</span>
    </span>
  );
}

// ---- Avatar -----------------------------------------------------------------------------------------------
export const initials = (name: string) =>
  name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={clsx('grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-surface-hover text-meta font-medium text-foreground', className)}>
      {initials(name)}
    </span>
  );
}

// ---- Layout -----------------------------------------------------------------------------------------------
/** Page title row: title left, actions right. `subtitle` is for real data only (a date, a leader), never a description. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-title text-foreground">{title}</h1>
        {subtitle && <p className="mt-1 text-body text-foreground-secondary">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Heading for a page section (16px) with an optional count and actions. */
export function SectionHeader({ title, count, actions, className }: { title: ReactNode; count?: number; actions?: ReactNode; className?: string }) {
  return (
    <div className={clsx('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="text-section text-foreground">
        {title}{count !== undefined && <span className="tabular-nums ml-2 text-body font-normal text-foreground-tertiary">{count}</span>}
      </h2>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Bordered container with an optional header row (14px title left, actions right). No shadow. */
export function Panel({ title, count, actions, children, className, bodyClassName, id, 'aria-label': ariaLabel }: {
  title?: ReactNode; count?: number; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; id?: string; 'aria-label'?: string;
}) {
  return (
    <section id={id} aria-label={ariaLabel} className={clsx('card min-w-0', className)}>
      {(title || actions) && (
        <header className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-panel text-foreground">
            {title}{count !== undefined && <span className="tabular-nums ml-2 font-normal text-foreground-tertiary">{count}</span>}
          </h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

/** One concise sentence ("No open requests.") and at most one action. */
export function EmptyState({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx('flex flex-col items-center gap-3 px-4 py-8 text-center text-body text-foreground-secondary', className)}>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Joined strip of KPI cells with hairline dividers (gap-px over a border-coloured background). Cells grow to
 *  fill each row and wrap below ~176px each, so any count fits any width with no empty cells.
 *  Children are KpiTile / ActionCard (or a wrapper div around one). */
export function KpiStrip({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={clsx('kpi-row flex flex-wrap gap-px overflow-hidden rounded-card border border-border-kpi bg-border-kpi [&>*]:h-auto [&>*]:min-w-[148px] [&>*]:flex-1', className)}>
      {children}
    </section>
  );
}

// ---- Table ------------------------------------------------------------------------------------------------
/** Table classes. Wrap wide tables in `table.wrap` so they scroll inside, never the page. Rows are 44px min. */
export const table = {
  wrap: 'relative w-full overflow-x-auto', // relative: keeps sr-only text inside the scroll box
  table: 'w-full border-collapse text-table',
  th: 'h-10 whitespace-nowrap border-b border-border px-3 text-left text-meta font-medium text-foreground-secondary first:pl-4 last:pr-4',
  td: 'h-11 border-b border-border px-3 py-2 align-middle first:pl-4 last:pr-4',
  tr: 'hover:bg-surface-hover',
};

// ---- Tabs (Radix: arrow keys, roles and focus for free) ---------------------------------------------------
export const Tabs = RTabs.Root;
export const TabsContent = RTabs.Content;
export function TabsList({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return <RTabs.List aria-label={label} className={clsx('flex gap-1 overflow-x-auto border-b border-border', className)}>{children}</RTabs.List>;
}
/** Underlined tab. Also usable as plain classes for link tabs via `tabClass`. */
export const tabClass = (selected: boolean) =>
  clsx('-mb-px inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 text-body transition-colors',
    selected ? 'border-foreground font-medium text-foreground' : 'border-transparent text-foreground-secondary hover:text-foreground');
export function TabsTrigger({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  return (
    <RTabs.Trigger value={value} className={clsx(tabClass(false), 'data-[state=active]:border-foreground data-[state=active]:font-medium data-[state=active]:text-foreground', className)}>
      {children}
    </RTabs.Trigger>
  );
}

/** Segmented control: a small set of mutually exclusive filters (aria-pressed buttons). */
export function Segmented<T extends string>({ value, options, onChange, label, className }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={clsx('inline-flex h-8 items-center rounded-input border border-border bg-surface p-0.5', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={clsx('h-full whitespace-nowrap rounded px-2.5 text-table transition-colors', value === o.value ? 'bg-surface-active font-medium text-foreground' : 'text-foreground-secondary hover:text-foreground')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Dialog and Drawer (Radix: focus trap, Esc, focus return) ----------------------------------------------
const overlay = 'fixed inset-0 z-40 bg-[var(--overlay)]';

/** Centred dialog. Width adapts: full width minus 32px on phones, up to `size` on larger screens. */
export function Dialog({ open, onOpenChange, title, children, footer, size = 'md', description }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; children: ReactNode; footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg'; description?: ReactNode;
}) {
  const max = size === 'sm' ? 'max-w-[440px]' : size === 'lg' ? 'max-w-[760px]' : 'max-w-[600px]';
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className={overlay} />
        <RDialog.Content className={clsx('fixed left-1/2 top-[8vh] z-50 flex max-h-[84vh] w-[calc(100vw-32px)] -translate-x-1/2 flex-col rounded-xl border border-border bg-surface shadow-popover focus:outline-none', max)}>
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <RDialog.Title className="text-section text-foreground">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-1 text-table text-foreground-secondary">{description}</RDialog.Description>
                : <RDialog.Description className="sr-only">{typeof title === 'string' ? title : 'Dialog'}</RDialog.Description>}
            </div>
            <RDialog.Close asChild><IconButton label="Close" className="-mr-2 -mt-1"><X size={16} /></IconButton></RDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** Right-side drawer for detail views. Full width on phones, 560px max on larger screens.
 *  `modal={false}` keeps the page behind it usable (list + detail) and starts below the 56px app header,
 *  so search, demo date and notifications stay reachable. `meta` sits under the title; `actions` before Close.
 *  Clicks in the toast region (role="status", e.g. Undo) never count as outside clicks, so they do not close it. */
export function Drawer({ open, onOpenChange, title, meta, actions, children, footer, modal = true, className }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; meta?: ReactNode; actions?: ReactNode; children: ReactNode; footer?: ReactNode; modal?: boolean; className?: string;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      <RDialog.Portal>
        {modal && <RDialog.Overlay className={overlay} />}
        <RDialog.Content
          onInteractOutside={(e) => { if (!modal || (e.target instanceof Element && e.target.closest('[role="status"]'))) e.preventDefault(); }}
          className={clsx('fixed bottom-0 right-0 flex w-full max-w-[560px] flex-col border-l border-border bg-surface shadow-popover focus:outline-none', modal ? 'top-0 z-50' : 'top-14 z-10', className)}>
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div className="flex min-w-0 flex-col gap-2">
              <RDialog.Title className="min-w-0 text-section text-foreground">{title}</RDialog.Title>
              {meta}
            </div>
            <RDialog.Description className="sr-only">{typeof title === 'string' ? title : 'Details'}</RDialog.Description>
            <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1">
              {actions}
              <RDialog.Close asChild><IconButton label="Close"><X size={16} /></IconButton></RDialog.Close>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

// ---- SimulatedTag -----------------------------------------------------------------------------------------
/** Marks anything that fakes an integration (Teams, Outlook, transcripts, AQMS, Teamcenter). Required by CLAUDE.md. */
export function SimulatedTag({ label = 'Simulated', className, title }: { label?: string; className?: string; title?: string }) {
  return (
    <span
      className={clsx('inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded border border-dashed border-border-strong px-1.5 text-meta text-foreground-secondary', className)}
      title={title ?? 'No real service is called: this integration is simulated for the demo'}
    >
      {label}
    </span>
  );
}

// ---- ActionBanner (Phase 05.1) -----------------------------------------------------------------------------
type BannerTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
const BANNER: Record<BannerTone, { box: string; icon: string }> = {
  neutral: { box: 'border-border-kpi bg-surface', icon: 'text-foreground-secondary' },
  info: { box: 'border-info-border bg-info-soft', icon: 'text-info' },
  success: { box: 'border-success-border bg-success-soft', icon: 'text-success' },
  warning: { box: 'border-warning-border bg-warning-soft', icon: 'text-warning' },
  danger: { box: 'border-danger-border bg-danger-soft', icon: 'text-danger' },
};
export interface BannerAction { label: string; onClick?: () => void; href?: string }

/** The one contextual banner a page may show: what needs doing (a count from real state), one factual line, one
 *  primary action. Below the page title, above KPI strips. Never decorative, never shown without a reason. */
export function ActionBanner({ tone = 'neutral', title, detail, icon: Icon, action, secondary, className }: {
  tone?: BannerTone; title: ReactNode; detail?: ReactNode;
  icon?: ComponentType<{ size?: string | number; className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  action?: BannerAction; secondary?: BannerAction; className?: string;
}) {
  const t = BANNER[tone];
  const btn = (a: BannerAction, variant: 'primary' | 'secondary' | 'ghost') => a.href
    ? <a href={a.href} className={button(variant)}>{a.label}</a>
    : <button type="button" onClick={a.onClick} className={button(variant)}>{a.label}</button>;
  return (
    <section role="region" aria-label="Attention" className={clsx('flex flex-col gap-3 rounded-card border px-4 py-3 sm:flex-row sm:items-center', t.box, className)}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {Icon && <Icon size={18} aria-hidden className={clsx('mt-0.5 shrink-0', t.icon)} />}
        <div className="min-w-0">
          <p className="text-panel text-foreground">{title}</p>
          {detail && <p className="text-table text-foreground-secondary">{detail}</p>}
        </div>
      </div>
      {(action || secondary) && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {secondary && btn(secondary, 'ghost')}
          {action && btn(action, tone === 'neutral' ? 'secondary' : 'primary')}
        </div>
      )}
    </section>
  );
}
