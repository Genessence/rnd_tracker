// App shell: fixed left sidebar (role navigation, persona at the bottom), compact top header (breadcrumbs,
// search, demo date, notifications), full-width content. Spec: docs/DESIGN_SYSTEM.md §5 Layout.
// Desktop >= 1280: sidebar expanded (240px) unless collapsed. 1024-1279: 64px icon rail by default.
// < 1024: sidebar hidden, opened as a drawer from the header.
import * as RDialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import {
  Ban, Bell, Check, ChevronRight, ChevronsUpDown, ClipboardList, FolderKanban, LayoutDashboard,
  FlaskConical, Gauge, Monitor, Moon, Sun, BarChart3, Inbox, ListChecks, Menu, PanelLeftClose, PanelLeftOpen, Scale, Search, Send, ShieldCheck, Users, Video, X, type LucideIcon,
} from 'lucide-react';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, button, cx, IconButton, PageHeader } from '../design';
import { shortTeam } from '../store/selectors';
import { useStore } from '../store/store';
import { dismiss, useToast } from '../store/toast';
import amberLogo from './amber-logo.png';
import { CommandPalette, openPalette } from './CommandPalette';
import { WorkItemDrawer } from '../features/workitem/WorkItemDrawer';
import { PresenterGuide, PresenterMenu } from './Presenter';
import { useAppearance, type Appearance } from './theme';
import { ErrorBoundary } from './ErrorBoundary';
import { activeNavKey, navFor, type NavIcon, type NavItem } from './nav';
import { homeOf, PERSONAS } from './personas';

// Kept for existing imports; both now live in the design system.
export { Avatar, PageHeader };

const ICON: Record<NavIcon, LucideIcon> = {
  dashboard: BarChart3,
  labs: FlaskConical, tower: LayoutDashboard, portfolio: LayoutDashboard, projects: FolderKanban, approvals: ShieldCheck, requests: Send, incoming: Inbox,
  teams: Users, team: Users, tasks: ListChecks, workload: Gauge, ledger: Scale, meetings: Video, myday: ClipboardList,
};
const iconFor = (i: NavItem) => ICON[i.icon];

/** Sidebar collapse is a per-viewer convenience: remembered in localStorage, never in the demo data. */
const KEY = 'rd-sidebar-collapsed';
function useCollapsed(): [boolean, (v: boolean) => void] {
  const [collapsed, set] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved !== null) return saved === '1';
    } catch { /* storage unavailable */ }
    return typeof window !== 'undefined' && window.innerWidth < 1280;
  });
  const save = (v: boolean) => { set(v); try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* ignore */ } };
  return [collapsed, save];
}

export function Shell() {
  const [script, setScript] = useState(false);
  const [collapsed, setCollapsed] = useCollapsed();
  const [mobileNav, setMobileNav] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMobileNav(false), [pathname]);
  return (
    <div className="min-h-screen">
      <aside className={cx('fixed inset-y-0 left-0 z-30 hidden border-r border-border bg-background-secondary lg:flex', collapsed ? 'w-16' : 'w-60')}>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      </aside>
      <RDialog.Root open={mobileNav} onOpenChange={setMobileNav}>
        <RDialog.Portal>
          <RDialog.Overlay className="fixed inset-0 z-40 bg-[var(--overlay)] lg:hidden" />
          <RDialog.Content className="fixed inset-y-0 left-0 z-50 flex w-60 border-r border-border bg-background-secondary shadow-popover focus:outline-none lg:hidden">
            <RDialog.Title className="sr-only">Navigation</RDialog.Title>
            <RDialog.Description className="sr-only">Main navigation</RDialog.Description>
            <Sidebar collapsed={false} onClose={() => setMobileNav(false)} />
          </RDialog.Content>
        </RDialog.Portal>
      </RDialog.Root>
      <div className={cx('flex min-h-screen min-w-0 flex-col', collapsed ? 'lg:pl-16' : 'lg:pl-60')}>
        <Header guide={script} onGuide={setScript} onMenu={() => setMobileNav(true)} />
        {script && <PresenterGuide onClose={() => setScript(false)} />}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6">
          <ErrorBoundary key={pathname} home={homeOf(useStore.getState().currentPersonId)}>
            <Suspense fallback={<p className="sr-only" role="status">Loading</p>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <Toasts />
      <CommandPalette />
      <WorkItemDrawer />
    </div>
  );
}

// ---- Sidebar ----------------------------------------------------------------------------------------------
function Sidebar({ collapsed, onToggle, onClose }: { collapsed: boolean; onToggle?: () => void; onClose?: () => void }) {
  const people = useStore((s) => s.people);
  const teams = useStore((s) => s.teams);
  const personId = useStore((s) => s.currentPersonId);
  const items = useMemo(() => navFor({ people, teams }, personId), [people, teams, personId]);
  const home = homeOf(personId);
  const { pathname, search } = useLocation();
  const activeKey = activeNavKey(items, pathname, search);
  return (
    <div className="flex h-full w-full flex-col">
      <div className={cx('flex h-14 shrink-0 items-center gap-3 border-b border-border', collapsed ? 'justify-center px-2' : 'px-4')}>
        <Link to={home} className="flex min-w-0 items-center gap-2 rounded-input" aria-label="R&D Control Tower home">
          {/* The logo is a light-background asset: in dark mode it sits on a neutral plate (--logo-plate), never inverted. */}
          {collapsed
            ? <span className="block h-7 w-7 overflow-hidden rounded bg-[var(--logo-plate)] p-0.5"><img src={amberLogo} alt="Amber" className="h-6 max-w-none" /></span>
            : <span className="shrink-0 rounded bg-[var(--logo-plate)] px-1 py-0.5"><img src={amberLogo} alt="Amber" className="h-6 w-auto" /></span>}
          {!collapsed && <span className="truncate text-table font-semibold text-foreground">R&amp;D Control Tower</span>}
        </Link>
        {onClose && <IconButton label="Close navigation" className="ml-auto" onClick={onClose}><X size={16} /></IconButton>}
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
        {items.map((i) => {
          const Icon = iconFor(i);
          const active = i.to === activeKey;
          return (
            <NavLink key={i.to} to={i.to} aria-current={active ? 'page' : false} title={collapsed ? i.label : undefined}
              className={cx('flex h-9 items-center gap-2.5 rounded-input text-table transition-colors',
                collapsed ? 'justify-center px-0' : 'px-2.5',
                active ? 'bg-surface-active font-medium text-foreground' : 'text-foreground-secondary hover:bg-surface-hover hover:text-foreground')}>
              <Icon size={16} aria-hidden className="shrink-0" />
              {collapsed ? <span className="sr-only">{i.label}</span> : <span className="truncate">{i.label}</span>}
            </NavLink>
          );
        })}
      </nav>
      <div className="flex shrink-0 flex-col gap-1 border-t border-border p-2">
        {onToggle && (
          <button type="button" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cx('flex h-9 items-center gap-2.5 rounded-input text-table text-foreground-secondary hover:bg-surface-hover hover:text-foreground', collapsed ? 'justify-center' : 'px-2.5')}>
            {collapsed ? <PanelLeftOpen size={16} aria-hidden /> : <><PanelLeftClose size={16} aria-hidden /><span>Collapse</span></>}
          </button>
        )}
        <AppearanceMenu collapsed={collapsed} />
        <PersonaMenu collapsed={collapsed} />
      </div>
    </div>
  );
}

const APPEARANCE: { value: Appearance; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor },
];

/** Light / Dark / System (src/app/theme.ts). A per-browser preference, kept across reset, scenarios and personas. */
function AppearanceMenu({ collapsed }: { collapsed: boolean }) {
  const [appearance, setAppearance] = useAppearance();
  const cur = APPEARANCE.find((a) => a.value === appearance) ?? APPEARANCE[0];
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label={`Appearance: ${cur.label}`} title={collapsed ? `Appearance: ${cur.label}` : undefined}
        className={cx('flex h-9 w-full items-center gap-2.5 rounded-input text-table text-foreground-secondary hover:bg-surface-hover hover:text-foreground', collapsed ? 'justify-center' : 'px-2.5')}>
        <cur.icon size={16} aria-hidden />
        {!collapsed && <><span>Appearance</span><span className="ml-auto text-meta text-foreground-tertiary">{cur.label}</span></>}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className="z-[60] w-44 rounded-card border border-border bg-surface p-1 shadow-popover">
          <DropdownMenu.Label className="px-2 py-1.5 text-meta font-medium text-foreground-secondary">Appearance</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={appearance} onValueChange={(v) => setAppearance(v as Appearance)}>
            {APPEARANCE.map((a) => (
              <DropdownMenu.RadioItem key={a.value} value={a.value}
                className="flex cursor-pointer items-center gap-2.5 rounded-input px-2 py-1.5 text-table text-foreground outline-none data-[highlighted]:bg-surface-hover">
                <a.icon size={14} aria-hidden /><span className="flex-1">{a.label}</span>
                <DropdownMenu.ItemIndicator><Check size={14} aria-hidden /></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function PersonaMenu({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate();
  const people = useStore((s) => s.people);
  const currentId = useStore((s) => s.currentPersonId);
  const setPersona = useStore((s) => s.setPersona);
  const me = people.find((p) => p.id === currentId);
  const label = PERSONAS.find((p) => p.id === currentId)?.label ?? me?.title;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label="Switch persona" title={collapsed ? `${me?.name} · ${label}` : undefined}
        className={cx('flex h-11 w-full items-center gap-2.5 rounded-input text-left hover:bg-surface-hover', collapsed ? 'justify-center' : 'px-2')}>
        <Avatar name={me?.name ?? '?'} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-table font-medium text-foreground">{me?.name}</span>
              <span className="block truncate text-meta text-foreground-secondary">{label}</span>
            </span>
            <ChevronsUpDown size={14} className="shrink-0 text-foreground-tertiary" aria-hidden />
          </>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className="z-[60] w-[min(288px,calc(100vw-32px))] rounded-card border border-border bg-surface p-1 shadow-popover">
          <DropdownMenu.Label className="px-2 py-1.5 text-meta font-medium text-foreground-secondary">View as</DropdownMenu.Label>
          {PERSONAS.map((p) => {
            const person = people.find((x) => x.id === p.id);
            return (
              <DropdownMenu.Item key={p.id} onSelect={() => { setPersona(p.id); navigate(p.home); }}
                className="flex cursor-pointer items-center gap-2.5 rounded-input px-2 py-1.5 outline-none data-[highlighted]:bg-surface-hover">
                <Avatar name={person?.name ?? p.label} />
                <span className="flex-1 leading-tight">
                  <span className="block text-table font-medium text-foreground">{person?.name}</span>
                  <span className="block text-meta text-foreground-secondary">{p.label}</span>
                </span>
                {p.id === currentId && <Check size={14} className="text-foreground" aria-hidden />}
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// ---- Header -----------------------------------------------------------------------------------------------
function Header({ guide, onGuide, onMenu }: { guide: boolean; onGuide: (open: boolean) => void; onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4 sm:px-6">
      <IconButton label="Open navigation" variant="secondary" className="lg:hidden" onClick={onMenu}><Menu size={16} /></IconButton>
      <Breadcrumbs />
      <div className="ml-auto flex items-center gap-2">
        <SearchButton />
        <PresenterMenu guide={guide} onGuide={onGuide} />
        <Notifications />
      </div>
    </header>
  );
}

/** Breadcrumbs on detail routes only ("Projects › MHI 2028"); top-level pages show their title in the page header. */
function Breadcrumbs() {
  const { pathname } = useLocation();
  const projects = useStore((s) => s.projects);
  const meetings = useStore((s) => s.meetings);
  const teams = useStore((s) => s.teams);
  const programmes = useStore((s) => s.programmes);
  const [, section, id] = pathname.split('/');
  const crumbs: { label: string; to?: string }[] =
    section === 'projects' && id ? [{ label: 'Projects', to: '/projects' }, { label: projects.find((p) => p.id === id)?.name ?? id }]
      : section === 'meetings' && id ? [{ label: 'Meetings', to: '/meetings' }, { label: meetings.find((m) => m.id === id)?.title ?? id }]
      : section === 'team' && id ? [{ label: 'Teams' }, { label: shortTeam(teams.find((t) => t.id === id)?.name ?? id) }]
      : section === 'programmes' && id ? [{ label: 'Projects', to: '/projects' }, { label: programmes.find((g) => g.id === id)?.name ?? id }]
      : [];
  if (!crumbs.length) return null;
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 sm:block">
      <ol className="flex min-w-0 items-center gap-1.5 text-table">
        {crumbs.map((c, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <ChevronRight size={14} className="shrink-0 text-foreground-tertiary" aria-hidden />}
            {c.to ? <Link to={c.to} className="text-foreground-secondary hover:text-foreground">{c.label}</Link>
              : <span className={cx('truncate', i === crumbs.length - 1 ? 'text-foreground' : 'text-foreground-secondary')} aria-current={i === crumbs.length - 1 ? 'page' : undefined}>{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function SearchButton() {
  return (
    <>
      <button type="button" onClick={openPalette} aria-label="Search (Ctrl+K)"
        className={button('secondary', 'hidden w-56 justify-between text-foreground-secondary md:inline-flex')}>
        <span className="flex items-center gap-2"><Search size={14} aria-hidden />Search</span>
        <kbd className="rounded border border-border px-1 font-mono text-meta">Ctrl K</kbd>
      </button>
      <IconButton label="Search (Ctrl+K)" variant="secondary" className="md:hidden" onClick={openPalette}><Search size={16} /></IconButton>
    </>
  );
}

function Notifications() {
  const navigate = useNavigate();
  const currentId = useStore((s) => s.currentPersonId);
  const all = useStore((s) => s.notifications);
  const markRead = useStore((s) => s.markNotificationsRead);
  const mine = all.filter((n) => n.toId === currentId).reverse();
  const unread = mine.filter((n) => !n.read).length;
  return (
    <Popover.Root onOpenChange={(open) => !open && unread && markRead(currentId)}>
      <Popover.Trigger className={button('secondary', 'relative', 'sm', true)} aria-label={`Notifications (${unread} unread)`}>
        <Bell size={16} aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-danger px-1 text-center text-meta leading-[18px] text-primary-foreground tabular-nums">{unread}</span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className="z-50 w-[min(360px,calc(100vw-32px))] rounded-card border border-border bg-surface shadow-popover">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-panel text-foreground">Notifications</span>
            <span className="text-meta text-foreground-tertiary tabular-nums">{mine.length}</span>
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {mine.length === 0 && <li className="px-3 py-8 text-center text-table text-foreground-secondary">No notifications.</li>}
            {mine.slice(0, 30).map((n) => (
              <li key={n.id} className="border-b border-border last:border-0">
                <Popover.Close asChild>
                  <button type="button" onClick={() => n.link && navigate(n.link)} className="flex w-full gap-2 px-3 py-2 text-left hover:bg-surface-hover">
                    <span aria-hidden className={cx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-info')} />
                    <span className="flex-1">
                      <span className="block text-table text-foreground">{n.text}</span>
                      <span className="text-meta text-foreground-tertiary">{n.at}</span>
                    </span>
                  </button>
                </Popover.Close>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Action feedback: bottom-right, auto-dismissed, optional Undo. */
function Toasts() {
  const toasts = useToast((s) => s.toasts);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 left-4 right-4 z-[60] flex flex-col items-end gap-2 sm:left-auto sm:w-96">
      {toasts.map((t) => (
        <div key={t.id} className="ui-toast pointer-events-auto flex w-full items-start gap-2 rounded-card bg-primary px-3 py-2 text-table text-primary-foreground shadow-popover">
          {t.tone === 'warn' ? <Ban size={16} className="mt-0.5 shrink-0 text-danger-border" aria-hidden /> : <Check size={16} className="mt-0.5 shrink-0 text-success-border" aria-hidden />}
          <span className="flex-1">{t.text}</span>
          {t.undo && <button type="button" className="font-medium underline underline-offset-2" onClick={() => { t.undo!(); dismiss(t.id); }}>Undo</button>}
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="opacity-70 hover:opacity-100"><X size={16} /></button>
        </div>
      ))}
    </div>
  );
}
