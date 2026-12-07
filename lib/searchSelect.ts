// Type-ahead lists (project fields and others). Pure (no imports, so the tests can load it); unit tested.
export interface SearchOption { value: string; label: string }
/** Lower case, accents and punctuation removed, so "elevee" finds "ÉLÉVÉE" and "2&3" is found by "2 3". */
export const norm = (s: unknown): string => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Every typed word must appear somewhere in the option (any order): "3295 pipe" finds "3295 · Pipe Line To Gayal". Nothing typed = the whole list. */
export function filterOptions<T extends SearchOption>(options: T[], term: string, limit = 60): T[] {
  const words = norm(term).split(' ').filter(Boolean);
  const hit = words.length ? options.filter((o) => { const l = norm(o.label); return words.every((w) => l.includes(w)); }) : options;
  /* the ones that START with what was typed come first (a project number typed in full shows that project at the top) */
  const first = norm(term); const sorted = first ? [...hit.filter((o) => norm(o.label).startsWith(first)), ...hit.filter((o) => !norm(o.label).startsWith(first))] : hit;
  return sorted.slice(0, limit);
}
