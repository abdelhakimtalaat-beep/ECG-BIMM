import { one, q } from './db';
import type { DlWhat } from './toolDownloads';

/** Who sees the download history: the Administrator, the BIM Managers and everybody on the org chart (an active employee linked to his account or with the same e-mail). Never general access. */
export async function canSeeDownloads(me: { id: string; email: string; role: string; is_guest?: boolean }): Promise<boolean> {
  if (me.is_guest) return false; if (me.role === 'admin' || me.role === 'bim_manager') return true;
  return !!(await one(`select 1 from employees e where e.active and (e.id = (select employee_id from users where id=$1) or lower(e.email)=lower($2)) limit 1`, [me.id, me.email]).catch(() => null));
}
/** Writes one line of the history. Never throws: a log problem must not stop the download. */
export async function logDownload(me: { id: string; email: string; full_name?: string | null; is_guest?: boolean }, o: { toolId: string; toolName: string; version?: string | null; what: DlWhat }) {
  try { await q(`insert into bim_tool_downloads(tool_id,tool_name,version,what,user_id,user_name,user_email,is_guest) values($1,$2,$3,$4,$5,$6,$7,$8)`, [o.toolId, o.toolName, o.version ?? null, o.what, me.id, me.full_name ?? null, me.email, !!me.is_guest]); } catch (e) { console.error('download log failed:', e); }
}
