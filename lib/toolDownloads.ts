// BIM Tools download history: labels and the CSV export (pure, unit tested).
export const DL_WHAT = ['setup', 'guide', 'setup_link', 'guide_link'] as const;
export type DlWhat = (typeof DL_WHAT)[number];
export const DL_LABEL: Record<DlWhat, string> = { setup: 'Setup file', guide: 'User guide (PDF)', setup_link: 'Download link opened', guide_link: 'User guide link opened' };
export interface DlRow { at: string; user_name: string | null; user_email: string; is_guest: boolean; version: string | null; what: DlWhat }
/** A cell that starts with = + - @ would be run as a formula by Excel: a leading apostrophe makes it plain text. */
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function downloadsCsv(toolName: string, rows: DlRow[]): string {
  const head = ['Tool', 'Version', 'What', 'Name', 'E-mail', 'General access', 'Date and time (UTC)'];
  return '\uFEFF' + [head, ...rows.map((r) => [toolName, r.version ?? '', DL_LABEL[r.what] ?? r.what, r.user_name ?? '', r.user_email, r.is_guest ? 'Yes' : 'No', new Date(r.at).toISOString().replace('T', ' ').slice(0, 19)])].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}
