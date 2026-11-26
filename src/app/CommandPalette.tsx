// Ctrl/Cmd+K: jump to any page, project or request, switch persona or style, export. Keyboard first.
import * as Dialog from '@radix-ui/react-dialog';
import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cx } from '../design';
import { canSeeLedger, canSeeProject } from '../domain/access';
import { stageLabel } from '../domain/gate';
import { isRequestLive, shortTeam } from '../store/selectors';
import { useStore } from '../store/store';
import { toast } from '../store/toast';
import { PERSONAS } from './personas';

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
    const me = s.people.find((p) => p.id === s.currentPersonId);
    const myTeam = s.teams.some((t) => t.id === me?.teamId && t.kind === 'model') ? me!.teamId : 'rac';
    const exportAs = (kind: 'xlsx' | 'pptx') => async () => {
      const m = await import('../features/export/weeklyExport');
      if (kind === 'xlsx') m.exportExcel(useStore.getState()); else await m.exportPowerPoint(useStore.getState());
      toast(kind === 'xlsx' ? 'Excel file downloaded' : 'PowerPoint downloaded');
    };
    return [
      ...[['Control Tower', '/tower'], ['Team', `/team/${myTeam}`], ['My Day', '/my-day'], ['Projects', '/projects'], ['Requests', '/requests'],
        ['Meetings', '/meetings'], ...(canSeeLedger(s, s.currentPersonId) ? [['Delay ledger', '/ledger']] : []), ['Outbox', '/outbox']]
        .map(([label, to]) => ({ group: 'Go to', label, run: go(to) })),
      ...s.projects.filter((p) => canSeeProject(s, s.currentPersonId, p))
        .map((p) => ({ group: 'Projects', label: p.name, sub: `${team(p.teamId)} · ${stageLabel(p)}`, run: go(`/projects/${p.id}`) })),
      ...s.requests.filter(isRequestLive)
        .map((r) => ({ group: 'Requests', label: r.title, sub: `${r.id} · ${team(r.toId)}`, run: go(`/requests?id=${r.id}`) })),
      ...PERSONAS.map((p) => ({ group: 'View as', label: s.people.find((x) => x.id === p.id)?.name ?? p.label, sub: p.label,
        run: () => { s.setPersona(p.id); navigate(p.home); toast(`Viewing as ${p.label}`); } })),
      { group: 'Actions', label: `Switch to ${s.uiMode === 'calm' ? 'Classic' : 'Calm'} style`, run: () => s.setUiMode(s.uiMode === 'calm' ? 'classic' : 'calm') },
      { group: 'Actions', label: 'Export weekly review · Excel', run: exportAs('xlsx') },
      { group: 'Actions', label: 'Export weekly review · PowerPoint', run: exportAs('pptx') },
    ];
  }, [open, s, navigate]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = items.filter((it) => words.every((w) => `${it.label} ${it.sub ?? ''} ${it.group}`.toLowerCase().includes(w))).slice(0, 40);
  const pick = (it?: Item) => { if (!it) return; setOpen(false); it.run(); };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgba(23,33,51,0.3)]" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[12vh] z-50 w-[600px] max-w-[calc(100vw-32px)] -translate-x-1/2 overflow-hidden rounded-card border border-line bg-surface shadow-popover">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search size={16} className="text-ink-2" aria-hidden />
            <input autoFocus value={q} placeholder="Search projects, requests, pages…" aria-label="Search"
              onChange={(e) => { setQ(e.target.value); setI(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
                if (e.key === 'Enter') { e.preventDefault(); pick(hits[i]); }
              }}
              className="h-12 flex-1 bg-transparent text-[14px] outline-none" />
            <kbd className="rounded border border-line px-1.5 font-mono text-[11px] text-ink-2">Esc</kbd>
          </div>
          <ul role="listbox" aria-label="Results" className="max-h-[60vh] overflow-y-auto py-1">
            {hits.length === 0 && <li className="px-4 py-6 text-center text-table text-ink-2">No results</li>}
            {hits.map((it, n) => (
              <li key={`${it.group}:${it.label}:${n}`}>
                {(n === 0 || hits[n - 1].group !== it.group) && <div className="px-4 pb-1 pt-2 text-[11px] font-semibold text-ink-2">{it.group}</div>}
                <button type="button" role="option" aria-selected={n === i} onMouseMove={() => setI(n)} onClick={() => pick(it)}
                  className={cx('flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-[13px]', n === i && 'bg-accent-soft text-accent')}>
                  <span className="truncate">{it.label}</span>
                  {it.sub && <span className="shrink-0 text-[11px] text-ink-2">{it.sub}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
