import ExcelJS from 'exceljs';
import { handle, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { entryIds, parseCsv, parseMailRows, type Cell } from '@/lib/mailImport';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const MAX = 4 * 1024 * 1024;
const plain = (v: any): Cell => { if (v && typeof v === 'object' && !(v instanceof Date)) return v.result !== undefined ? plain(v.result) : v.text !== undefined ? String(v.text) : v.richText ? v.richText.map((t: any) => t.text).join('') : null; return v as Cell; };

/** Uploads the Outlook export (.xlsx or .csv): only the sender address and the received date are read and kept, for senders in the org chart. Administrator only. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireUser(['admin']); const name = decodeURIComponent(req.headers.get('x-filename') || '').toLowerCase(); const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) throw new ApiError(400, 'The file is empty'); if (buf.length > MAX) throw new ApiError(413, 'The file is larger than 4 MB. Export only the sender and the date (see the steps on this page)');
    let rows: Cell[][];
    if (name.endsWith('.csv') || name.endsWith('.txt')) rows = parseCsv(buf.toString('utf8'));
    else if (name.endsWith('.xlsx')) { try { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as any); const ws = wb.worksheets[0]; if (!ws) throw new Error('no sheet'); rows = []; ws.eachRow({ includeEmpty: false }, (r) => { const v = (r.values as any[]).slice(1); rows.push(v.map(plain)); }); } catch { throw new ApiError(400, 'The Excel file could not be read. Save it as .xlsx and try again'); } }
    else throw new ApiError(400, 'Upload an Excel (.xlsx) or CSV (.csv) file');
    const r = parseMailRows(rows); if (r.error) throw new ApiError(400, r.error);
    const emp = await q<{ email: string }>(`select lower(email) as email from employees where active and email is not null`); const wanted = new Set(emp.map((e) => e.email)); wanted.delete(me.email.toLowerCase());
    const ids = entryIds(r.entries); const keep = r.entries.map((e, i) => ({ ...e, id: ids[i] })).filter((e) => wanted.has(e.sender));
    let added = 0;
    for (let i = 0; i < keep.length; i += 2000) { const c = keep.slice(i, i + 2000); const ins = await q(`insert into engineer_mail(msg_id,sender,received_at) select t.i, t.s, t.l::timestamp at time zone 'Africa/Cairo' from unnest($1::text[],$2::text[],$3::text[]) as t(i,s,l) on conflict (msg_id) do nothing returning 1`, [c.map((x) => x.id), c.map((x) => x.sender), c.map((x) => x.local)]); added += ins.length; }
    const times = r.entries.map((e) => e.local).sort();
    return ok({ read: r.entries.length, matched: keep.length, added, ignored: r.entries.length - keep.length, skipped: r.skipped, from: times[0]?.slice(0, 10), to: times[times.length - 1]?.slice(0, 10) });
  });
}
