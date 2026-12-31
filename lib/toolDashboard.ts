// BIM Tools dashboard: counts of downloads per tool, discipline, branch, business unit, department and over time (pure, unit tested).
// The rows carry no names or e-mails: the dashboard is also shown to general access.
import { dlGroup, type DlWhat } from './toolDownloads.ts';

export interface DashRow { at: string; tool_id: string | null; tool: string; discipline: string | null; what: DlWhat; business_unit?: string | null; branch?: string | null; department?: string | null }
export interface DashFilter { group?: '' | 'tool' | 'guide'; discipline?: string; business_unit?: string; branch?: string; department?: string; tool?: string; from?: string; to?: string }
export type DashKey = 'tool' | 'discipline' | 'branch' | 'business_unit' | 'department';
export const NOT_SET = '(not set)';
const pad = (n: number) => String(n).padStart(2, '0');
/** yyyy-mm-dd in the viewer's own time zone. */
export const localDay = (at: string | Date) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const val = (r: DashRow, k: DashKey) => { const v = String(r[k] ?? '').trim(); return v || (k === 'discipline' ? 'General' : NOT_SET); };

export function filterDash(rows: DashRow[], f: DashFilter): DashRow[] {
  return rows.filter((r) => {
    if (f.group && dlGroup(r.what) !== f.group) return false;
    for (const k of ['discipline', 'business_unit', 'branch', 'department', 'tool'] as const) if (f[k] && val(r, k) !== f[k]) return false;
    const day = localDay(r.at); if (f.from && day < f.from) return false; if (f.to && day > f.to) return false; return true;
  });
}
export const distinctDash = (rows: DashRow[], k: DashKey) => [...new Set(rows.map((r) => val(r, k)).filter((v) => v !== NOT_SET))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
/** Downloads per value of a column, biggest first (name = label, key = value). */
export function countBy(rows: DashRow[], k: DashKey, top = 0) {
  const m = new Map<string, number>(); for (const r of rows) m.set(val(r, k), (m.get(val(r, k)) ?? 0) + 1);
  const list = [...m].map(([name, value]) => ({ key: name, name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  return top > 0 ? list.slice(0, top) : list;
}
export function totals(rows: DashRow[], now = new Date()) {
  let tool = 0, guide = 0, last30 = 0; const since = localDay(new Date(now.getTime() - 29 * 864e5)); const tools = new Set<string>();
  for (const r of rows) { if (dlGroup(r.what) === 'tool') tool++; else guide++; if (localDay(r.at) >= since) last30++; tools.add(r.tool_id ?? r.tool); }
  return { total: rows.length, tool, guide, last30, tools: tools.size };
}
/** Downloads over time, tool and user guide apart: by day when the period is up to 62 days, otherwise by month; empty days / months are filled in. */
export function timeSeries(rows: DashRow[], f: { from?: string; to?: string } = {}) {
  if (!rows.length) return { mode: 'day' as const, points: [] as { key: string; name: string; tool: number; guide: number }[] };
  const days = rows.map((r) => localDay(r.at)).sort(); const from = f.from || days[0]; const to = f.to || days[days.length - 1];
  const span = Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 864e5);
  const mode = span <= 62 ? 'day' as const : 'month' as const; const keyOf = (d: string) => (mode === 'day' ? d : d.slice(0, 7));
  const pts = new Map<string, { key: string; name: string; tool: number; guide: number }>();
  const put = (key: string) => { if (!pts.has(key)) pts.set(key, { key, name: key, tool: 0, guide: 0 }); return pts.get(key)!; };
  if (mode === 'day') { for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 864e5) put(new Date(t).toISOString().slice(0, 10)); }
  else { let [y, m] = from.slice(0, 7).split('-').map(Number); const end = to.slice(0, 7); for (let g = 0; g < 600; g++) { const k = `${y}-${pad(m)}`; if (k > end) break; put(k); if (++m > 12) { m = 1; y++; } } }
  for (const r of rows) { const d = localDay(r.at); if (d < from || d > to) continue; put(keyOf(d))[dlGroup(r.what)]++; }
  return { mode, points: [...pts.values()].sort((a, b) => a.key.localeCompare(b.key)) };
}
/** One line per tool: tool downloads, user guide downloads and the date of the last download. */
export function toolTable(rows: DashRow[]) {
  const m = new Map<string, { tool: string; discipline: string; downloads: number; guides: number; last: string }>();
  for (const r of rows) { const k = r.tool_id ?? r.tool; const x = m.get(k) ?? { tool: r.tool, discipline: val(r, 'discipline'), downloads: 0, guides: 0, last: '' }; if (dlGroup(r.what) === 'tool') x.downloads++; else x.guides++; if (r.at > x.last) x.last = r.at; m.set(k, x); }
  return [...m.values()].sort((a, b) => b.downloads + b.guides - (a.downloads + a.guides) || a.tool.localeCompare(b.tool));
}
