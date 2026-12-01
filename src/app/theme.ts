// Appearance (Phase 05.1): Light / Dark / System. A per-browser UI preference in localStorage, never demo data, so it
// survives refresh, persona switches, Reset demo and scenario loading. The resolved theme is set on
// <html data-theme>; tokens.css does the rest. index.html applies the saved theme before first paint (no flash).
import { useSyncExternalStore } from 'react';

export type Appearance = 'light' | 'dark' | 'system';
export const APPEARANCE_KEY = 'rd-appearance';
const VALID: Appearance[] = ['light', 'dark', 'system'];

/** The saved preference; anything invalid or unreadable falls back to Light. */
export function readAppearance(): Appearance {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY);
    return VALID.includes(v as Appearance) ? (v as Appearance) : 'light';
  } catch { return 'light'; }
}

const systemDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
/** Light or dark after resolving System against the OS setting. */
export const resolveTheme = (a: Appearance, dark = systemDark()): 'light' | 'dark' => (a === 'system' ? (dark ? 'dark' : 'light') : a);

const listeners = new Set<() => void>();
let current: Appearance = typeof window === 'undefined' ? 'light' : readAppearance();

export function applyTheme(a: Appearance = current) {
  if (typeof document === 'undefined') return;
  const t = resolveTheme(a);
  document.documentElement.dataset.theme = t;
  document.documentElement.style.colorScheme = t;
}

export function setAppearance(a: Appearance) {
  current = VALID.includes(a) ? a : 'light';
  try { localStorage.setItem(APPEARANCE_KEY, current); } catch { /* storage blocked: applies for this session only */ }
  applyTheme(current);
  listeners.forEach((l) => l());
}

/** Call once at start-up: applies the saved theme and follows OS changes while System is selected. */
export function initTheme() {
  current = readAppearance();
  applyTheme(current);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (current === 'system') { applyTheme(current); listeners.forEach((l) => l()); } });
}

export function useAppearance(): [Appearance, (a: Appearance) => void] {
  const a = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => 'light' as Appearance);
  return [a, setAppearance];
}
