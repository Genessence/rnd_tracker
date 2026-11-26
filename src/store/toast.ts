// Transient feedback ("Saved", "View only"): UI state, not persisted, not part of the demo data.
import { create } from 'zustand';

export interface Toast { id: number; text: string; tone: 'ok' | 'warn'; undo?: () => void }
export const useToast = create<{ toasts: Toast[] }>()(() => ({ toasts: [] }));
let n = 0;

export function toast(text: string, opts: { tone?: Toast['tone']; undo?: () => void } = {}) {
  const t: Toast = { id: ++n, text, tone: opts.tone ?? 'ok', undo: opts.undo };
  useToast.setState((s) => ({ toasts: [...s.toasts.slice(-2), t] }));
  setTimeout(() => dismiss(t.id), opts.undo ? 6000 : 3500);
}
export const dismiss = (id: number) => useToast.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
