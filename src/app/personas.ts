// Demo personas (plan section 9), the screen each one lands on and the rail items they see.
// Screens left out of a rail stay reachable by URL and from the demo script.
export type NavKey = 'tower' | 'team' | 'myday' | 'projects' | 'meetings' | 'ledger';
const LEAD_NAV: NavKey[] = ['myday'];
export const PERSONAS: readonly { id: string; label: string; home: string; nav: NavKey[] }[] = [
  { id: 'p-mahender', label: 'R&D head', home: '/tower', nav: ['tower', 'projects', 'meetings', 'ledger'] },
  { id: 'p-satbir-singh', label: 'RAC team leader', home: '/team/rac', nav: ['team', 'myday', 'projects', 'meetings'] },
  { id: 'p-jatin-sharma', label: 'RAC engineer', home: '/my-day', nav: ['myday'] },
  { id: 'p-dhiraj-gupta', label: 'Electronics software lead', home: '/my-day', nav: LEAD_NAV },
  { id: 'p-dqa-lead', label: 'DQA', home: '/my-day', nav: LEAD_NAV },
  { id: 'p-sourcing-lead', label: 'Sourcing', home: '/my-day', nav: LEAD_NAV },
];

/** Personas not in the demo list (e.g. picked on the debug page) see every screen. */
export const navOf = (personId: string): NavKey[] =>
  PERSONAS.find((p) => p.id === personId)?.nav ?? ['tower', 'team', 'myday', 'projects', 'meetings', 'ledger'];

export const homeOf = (personId: string) => PERSONAS.find((p) => p.id === personId)?.home ?? '/tower';

export const initials = (name: string) =>
  name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
