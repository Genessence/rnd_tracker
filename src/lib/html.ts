// Escape text before it is placed inside simulated email HTML (rendered in the Outbox). Use for every value that
// came from a person or the seed: titles, notes, names, uploaded MOM text.
const MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => MAP[c]);
