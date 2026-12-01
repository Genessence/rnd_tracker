// Ctrl/Cmd+K: jump to any page, project or request, switch persona or style, export. Keyboard first.
import * as Dialog from '@radix-ui/react-dialog';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cx } from '../design';
import { canSeeProject } from '../domain/access';
import { stageLabel } from '../domain/gate';
import { isRequestLive, shortTeam } from '../store/selectors';
import { useStore } from '../store/store';
import { toast } from '../store/toast';
import { PERSONAS } from './personas';
import { navFor } from './nav';

interface Item { group: string; label: string; sub?: string; run: () => void }

export const openPalette = () => window.dispatchEvent(new Event('open-palette'));

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const navigate = useNavigate();
  const s = useStore();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((v) => !v); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('open-palette', onOpen); };
  }, []);
  useEffect(() => { if (!open) { setQ(''); setI(0); } }, [open]);

  const items = useMemo<Item[]>(() => {
    if (!open) return [];
    const go = (to: string) => () => navigate(to);
    const team = (id: string) => shortTeam(s.teams.find((t) => t.id === id)?.name ?? id);
    const exportAs = (kind: 'xlsx' | 'pptx') => async () => {
      const m = await import('../features/export/weeklyExport');
      if (kind === 'xlsx') m.exportExcel(useStore.getState()); else await m.exportPowerPoint(useStore.getState());
      toast(kind === 'xlsx' ? 'CSV file downloaded' : 'PowerPoint downloaded');
    };
    return [
      // Go to: the persona's own navigation (src/app/nav.ts) plus the simulated outbox.
      ...[...navFor(s, s.currentPersonId).map((n) => [n.label, n.to]), ['Outbox', '/outbox']]
        .map(([label, to]) => ({ group: 'Go to', label, run: go(to) })),
      ...s.projects.filter((p) => canSeeProject(s, s.currentPersonId, p))
        .map((p) => ({ group: 'Projects', label: p.name, sub: `${team(p.teamId)} · ${stageLabel(p)}`, run: go(`/projects/${p.id}`) })),
      ...s.requests.filter(isRequestLive)
        .map((r) => ({ group: 'Requests', label: r.title, sub: `${r.id} · ${team(r.toId)}`, run: go(`/requests?id=${r.id}`) })),
      ...PERSONAS.map((p) => ({ group: 'View as', label: s.people.find((x) => x.id === p.id)?.name ?? p.label, sub: p.label,
        run: () => { s.setPersona(p.id); navigate(p.home); toast(`Viewing as ${p.label}`); } })),
      { group: 'Actions', label: 'Export weekly review · CSV', run: exportAs('xlsx') },
      { group: 'Actions', label: 'Export weekly review · PowerPoint', run: exportAs('pptx') },
    ];
  }, [open, s, navigate]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = items.filter((it) => words.every((w) => `${it.label} ${it.sub ?? ''} ${it.group}`.toLowerCase().includes(w))).slice(0, 40);
  const pick = (it?: Item) => { if (!it) return; setOpen(false); it.run(); };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)]" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-32px)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-popover focus:outline-none">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <div className="flex items-center gap-2 border-b border-border px-4">
            <Search size={16} className="shrink-0 text-foreground-secondary" aria-hidden />
            <input autoFocus value={q} placeholder="Search projects, requests, pages…" aria-label="Search"
              onChange={(e) => { setQ(e.target.value); setI(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
                if (e.key === 'Enter') { e.preventDefault(); pick(hits[i]); }
              }}
              className="h-12 min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-foreground-tertiary" />
            <kbd className="rounded border border-border px-1.5 font-mono text-meta text-foreground-secondary">Esc</kbd>
          </div>
          <ul role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto p-1">
            {hits.length === 0 && <li className="px-4 py-8 text-center text-table text-foreground-secondary">No results.</li>}
            {hits.map((it, n) => (
              <li key={`${it.group}:${it.label}:${n}`}>
                {(n === 0 || hits[n - 1].group !== it.group) && <div className="px-3 pb-1 pt-2 text-meta font-medium text-foreground-secondary">{it.group}</div>}
                <button type="button" role="option" aria-selected={n === i} onMouseMove={() => setI(n)} onClick={() => pick(it)}
                  className={cx('flex h-9 w-full items-center justify-between gap-3 rounded-input px-3 text-left text-table text-foreground', n === i && 'bg-surface-active')}>
                  <span className="min-w-0 truncate">{it.label}</span>
                  {it.sub && <span className="max-w-[50%] shrink-0 truncate text-meta text-foreground-secondary">{it.sub}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
