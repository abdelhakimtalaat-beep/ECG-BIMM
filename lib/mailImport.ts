// Reads an Outlook export (Excel or CSV) of the mails received: only the sender address and the received date are used. Pure; unit tested. No imports on purpose.
export type Cell = string | number | boolean | Date | null | undefined;
export interface Entry { sender: string; local: string }   // local = wall-clock time as 'YYYY-MM-DD HH:MM:SS' (Cairo time, as Outlook shows it)
const pad = (n: number) => String(n).padStart(2, '0');
/** Minimal CSV reader (quotes, doubled quotes, commas/semicolons, new lines inside quotes). */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, ''); const first = t.split(/\r?\n/, 1)[0] ?? ''; const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; } else cur += c;
  }
  row.push(cur); if (row.some((x) => x !== '')) rows.push(row); return rows;
}
const addr = (v: Cell): string | null => { const s = String(v ?? '').trim(); const m = s.match(/[^\s<>"',;()]+@[^\s<>"',;()]+\.[A-Za-z]{2,}/); return m ? m[0].toLowerCase() : null; };
/** Day/month order of the text dates in a column: day first only when some first part is above 12 (otherwise month first, as Excel shows 12/1/2026). */
function dayFirst(vals: Cell[]): boolean { let a = false, b = false; for (const v of vals) { const m = typeof v === 'string' ? v.trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-]\d{2,4}/) : null; if (!m) continue; if (+m[1] > 12) a = true; if (+m[2] > 12) b = true; } return a && !b; }
function toLocal(v: Cell, dmy: boolean): string | null {
  if (v instanceof Date) return isNaN(+v) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`;   /* Excel dates arrive as the wall-clock time in UTC fields */
  if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; return toLocal(new Date(Math.round((v - 25569) * 86400) * 1000), dmy); }   /* Excel serial number */
  const s = String(v ?? '').trim(); if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/); if (m) return `${m[1]}-${m[2]}-${m[3]} ${pad(+m[4])}:${m[5]}:${m[6] ?? '00'}`;
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/); if (!m) return null;
  let mo = +m[1], d = +m[2]; if (dmy) [d, mo] = [mo, d];   /* month first unless the file proves day first */ if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
  let h = m[4] ? +m[4] : 0; if (m[7]) { const pm = /p/i.test(m[7]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
  return `${y}-${pad(mo)}-${pad(d)} ${pad(h)}:${m[5] ?? '00'}:${m[6] ?? '00'}`;
}
/** rows[0] is the header. Finds the received-date column and the sender-address column by name. */
export function parseMailRows(rows: Cell[][]): { entries: Entry[]; skipped: number; error?: string } {
  if (!rows.length) return { entries: [], skipped: 0, error: 'The file is empty' };
  const head = rows[0].map((h) => String(h ?? '').toLowerCase()); const find = (...keys: string[]) => { for (const k of keys) { const i = head.findIndex((h) => h.includes(k)); if (i >= 0) return i; } return -1; };
  const ci = find('received', 'datetimereceived', 'date'), si = find('address', 'sender', 'from');
  if (ci < 0) return { entries: [], skipped: 0, error: 'The file has no “DateTimeReceived” (or “Received”) column' };
  if (si < 0) return { entries: [], skipped: 0, error: 'The file has no sender address column (“Address”, “Sender” or “From: (Address)”)' };
  const body = rows.slice(1); const dmy = dayFirst(body.map((r) => r[ci])); const entries: Entry[] = []; let skipped = 0;
  for (const r of body) { const sender = addr(r[si]); const local = toLocal(r[ci], dmy); if (sender && local) entries.push({ sender, local }); else if (r.some((x) => x !== null && x !== '' && x !== undefined)) skipped++; }
  if (!entries.length) return { entries, skipped, error: si >= 0 && body.length && String(body[0][si]).trim() === 'Record' ? 'The sender column still shows “Record”. In Excel, expand it (the double-arrow icon) and keep only “Address”' : 'No rows with a sender address and a date were found' };
  return { entries, skipped };
}
/** Stable id of an exported mail: the same mail uploaded twice is counted once (a second mail of the same sender in the same second gets the next number). */
export function entryIds(entries: Entry[]): string[] { const seen = new Map<string, number>(); return entries.map((e) => { const k = `${e.sender}|${e.local}`; const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return `x:${k}|${n}`; }); }
