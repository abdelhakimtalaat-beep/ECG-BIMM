// E-mail statistics (pure; unit tested): weekly / monthly periods and the table of counts per person. No imports on purpose.
export type Group = 'week' | 'month';
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Monday of the week (UTC) or first day of the month that contains the date. */
export const periodStart = (d: Date, g: Group): string => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), g === 'month' ? 1 : d.getUTCDate())); if (g === 'week') x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return iso(x); };
/** The last `count` periods, oldest first, ending with the period of `end`. Each is the start date (YYYY-MM-DD). */
export function periods(end: Date, g: Group, count: number): string[] {
  const n = Math.max(1, Math.min(60, Math.floor(count))); const out: string[] = []; let cur = new Date(periodStart(end, g) + 'T00:00:00Z');
  for (let i = 0; i < n; i++) { out.unshift(iso(cur)); cur = g === 'month' ? new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() - 1, 1)) : new Date(cur.getTime() - 7 * 86400000); }
  return out;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const periodLabel = (start: string, g: Group) => { const [y, m, d] = start.split('-').map(Number); return g === 'month' ? `${MON[m - 1]} ${y}` : `${d} ${MON[m - 1]}`; };
export interface Person { id: string; name: string; email: string; category: string }
export interface Count { sender: string; period: string; n: number }
export interface StatRow { id: string; name: string; category: string; counts: number[]; total: number }
/** One row per person (people without mails included, so a silent engineer is visible), counts in the order of `ps`. Sorted by total, then name. */
export function pivot(people: Person[], counts: Count[], ps: string[]): { rows: StatRow[]; totals: number[]; total: number } {
  const idx = new Map(ps.map((p, i) => [p, i])); const by = new Map<string, number[]>();
  for (const c of counts) { const i = idx.get(c.period); if (i === undefined) continue; const k = c.sender.toLowerCase(); const a = by.get(k) ?? ps.map(() => 0); a[i] += Number(c.n); by.set(k, a); }
  const rows = people.map((p) => { const counts = by.get(p.email.toLowerCase()) ?? ps.map(() => 0); return { id: p.id, name: p.name, category: p.category, counts, total: counts.reduce((s, v) => s + v, 0) }; })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const totals = ps.map((_, i) => rows.reduce((s, r) => s + r.counts[i], 0));
  return { rows, totals, total: totals.reduce((s, v) => s + v, 0) };
}
/** E-mails per week over the whole period (a month counts as 52/12 weeks). */
export const weeklyRate = (total: number, g: Group, periodCount: number) => total / (g === 'month' ? (periodCount * 52) / 12 : Math.max(1, periodCount));
/** Green: 10 or more e-mails per week. Orange: from 5 up to 10. Red: below 5 (4 or fewer). */
export const rateLevel = (perWeek: number): 'green' | 'orange' | 'red' => (perWeek >= 10 ? 'green' : perWeek >= 5 ? 'orange' : 'red');
export const LEVEL_COLOR = { green: '#16A34A', orange: '#F97316', red: '#DC2626' } as const;
