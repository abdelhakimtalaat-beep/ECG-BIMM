// Resigned employees. Pure (no imports, so the tests can load it); unit tested.
// A resigned employee leaves the org chart, but all his records stay in the portal; an administrator can reinstate him.

export const isResigned = (e: { resigned_at?: string | null }) => !!e.resigned_at;

/** The people shown on the org chart: everyone except resigned employees. Anyone who still reports to a resigned person
 *  (older data) is shown under the nearest manager above him who is still on the chart. */
export function onChart<T extends { id: string; reports_to: string | null; resigned_at?: string | null }>(all: T[]): T[] {
  const by = new Map(all.map((e) => [e.id, e]));
  const up = (id: string | null): string | null => { const seen = new Set<string>(); let cur = id; while (cur && !seen.has(cur)) { seen.add(cur); const m = by.get(cur); if (!m) return null; if (!isResigned(m)) return cur; cur = m.reports_to; } return null; };
  return all.filter((e) => !isResigned(e)).map((e) => { const r = up(e.reports_to); return r === e.reports_to ? e : { ...e, reports_to: r }; });
}

/** Checks the resignation date (YYYY-MM-DD): from 1990 up to one year ahead (a notice period). `today` is passed in so the tests do not depend on the clock. */
export function resignDateError(d: string | null | undefined, today: string): string | null {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) return 'Enter the resignation date';
  if (d < '1990-01-01') return 'The resignation date is too early';
  const max = new Date(Date.parse(`${today}T00:00:00Z`) + 365 * 86400000).toISOString().slice(0, 10);
  return d > max ? 'The resignation date can be at most one year ahead' : null;
}

/** Checks the last working day (YYYY-MM-DD): required, on or after the resignation date, and at most one year ahead of `today`. */
export function lastDayError(last: string | null | undefined, resignDate: string, today: string): string | null {
  if (!last || !/^\d{4}-\d{2}-\d{2}$/.test(last) || Number.isNaN(Date.parse(`${last}T00:00:00Z`))) return 'Enter the last working day';
  if (last < resignDate) return 'The last working day cannot be before the resignation date';
  const max = new Date(Date.parse(`${today}T00:00:00Z`) + 365 * 86400000).toISOString().slice(0, 10);
  return last > max ? 'The last working day can be at most one year ahead' : null;
}
