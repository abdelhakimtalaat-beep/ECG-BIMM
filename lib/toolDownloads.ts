// BIM Tools download history: labels, grouping, filters and the CSV export (pure, unit tested).
export const DL_WHAT = ['setup', 'guide', 'setup_link', 'guide_link'] as const;
export type DlWhat = (typeof DL_WHAT)[number];
export const DL_LABEL: Record<DlWhat, string> = { setup: 'Setup file', guide: 'User guide (PDF)', setup_link: 'Download link opened', guide_link: 'User guide link opened' };
/** The two things that are counted separately: the tool itself (setup file or its link) and the user guide (PDF or its link). */
export const dlGroup = (w: DlWhat): 'tool' | 'guide' => (w === 'guide' || w === 'guide_link' ? 'guide' : 'tool');
export const GROUP_LABEL = { tool: 'Tool download', guide: 'User guide' } as const;
export interface DlRow { at: string; user_name: string | null; user_email: string; is_guest: boolean; version: string | null; what: DlWhat; business_unit?: string | null; branch?: string | null; department?: string | null }
export interface DlFilter { group?: '' | 'tool' | 'guide'; business_unit?: string; branch?: string; department?: string; version?: string; q?: string; from?: string; to?: string }
/** Rows that match every filter that is set. `from` / `to` are dates (yyyy-mm-dd, the whole day counts, UTC). */
export function filterDl(rows: DlRow[], f: DlFilter): DlRow[] {
  const q = (f.q ?? '').trim().toLowerCase(); const from = f.from ? Date.parse(f.from + 'T00:00:00Z') : NaN; const to = f.to ? Date.parse(f.to + 'T23:59:59.999Z') : NaN;
  return rows.filter((r) => {
    if (f.group && dlGroup(r.what) !== f.group) return false;
    if (f.business_unit && (r.business_unit ?? '') !== f.business_unit) return false; if (f.branch && (r.branch ?? '') !== f.branch) return false; if (f.department && (r.department ?? '') !== f.department) return false;
    if (f.version && (r.version ?? '') !== f.version) return false;
    if (q && !`${r.user_name ?? ''} ${r.user_email}`.toLowerCase().includes(q)) return false;
    const t = Date.parse(r.at); if (!Number.isNaN(from) && t < from) return false; if (!Number.isNaN(to) && t > to) return false;
    return true;
  });
}
/** Counts per group: downloads and different people. */
export function summarizeDl(rows: DlRow[]) {
  const o = { tool: { n: 0, people: 0 }, guide: { n: 0, people: 0 } }; const seen = { tool: new Set<string>(), guide: new Set<string>() };
  for (const r of rows) { const g = dlGroup(r.what); o[g].n++; seen[g].add(r.user_email.toLowerCase()); }
  o.tool.people = seen.tool.size; o.guide.people = seen.guide.size; return o;
}
/** The distinct non-empty values of a column, sorted (for the filter lists). */
export const distinctDl = (rows: DlRow[], k: 'business_unit' | 'branch' | 'department' | 'version') => [...new Set(rows.map((r) => String(r[k] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
/** A cell that starts with = + - @ would be run as a formula by Excel: a leading apostrophe makes it plain text. */
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function downloadsCsv(toolName: string, rows: DlRow[]): string {
  const head = ['Tool', 'Version', 'Type', 'What', 'Name', 'E-mail', 'Business unit', 'Branch', 'Department', 'General access', 'Date and time (UTC)'];
  return '\uFEFF' + [head, ...rows.map((r) => [toolName, r.version ?? '', GROUP_LABEL[dlGroup(r.what)], DL_LABEL[r.what] ?? r.what, r.user_name ?? '', r.user_email, r.business_unit ?? '', r.branch ?? '', r.department ?? '', r.is_guest ? 'Yes' : 'No', new Date(r.at).toISOString().replace('T', ' ').slice(0, 19)])].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}
