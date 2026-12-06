import { handle, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { accessToken, apsRaw, findHubs, hubMap, saveHubs } from '@/lib/accApi';
import { hubLabel } from '@/lib/accHubs';
import { q } from '@/lib/db';

export const maxDuration = 60;
/** Administrator: shows which hubs (US, EU, …) the sign-in can see and what Autodesk answers for the first tracked project (no secrets, no personal data). Read only. */
export async function POST() {
  return handle(async () => {
    await requireUser(['admin']); const t = await accessToken(); const out: string[] = [];
    try { const hubs = await findHubs(t); await saveHubs(hubs); out.push(`== Hubs this sign-in can see (${hubs.length})\n${hubs.map((h, i) => `${i ? '  ' : '* '}${hubLabel(h)}  region ${h.region}  id ${h.account_id}${i ? '' : '  (main hub)'}`).join('\n')}`); }
    catch (e: any) { out.push(`== Hubs this sign-in can see\nNone: ${String(e.message).slice(0, 400)}`); }
    const rows = await q<any>(`select acc_project_id, project_name from acc_requests where tracked order by (once_request_id is null), (request_id is null), project_name limit 1`); const r = rows[0];
    if (!r) { out.push('\nNo project is tracked yet'); return ok({ text: out.join('\n') }); }
    const acct = (await hubMap()).get(r.acc_project_id) ?? (await q<{ account_id: string }>('select account_id from acc_connection where id=1'))[0]?.account_id;
    if (!acct) return ok({ text: out.join('\n') + '\nACC is not connected' });
    const base = `/data-connector/v1/accounts/${acct}`; out.push(`\nProject: ${r.project_name} (hub id ${acct})`);
    out.push(`\n== Extract requests listed for this project (read only)\n${await apsRaw(t, `${base}/requests?projectId=${r.acc_project_id}&limit=10`)}`);
    out.push(`\n== Requests of this hub that you can see (first page)\n${await apsRaw(t, `${base}/requests?limit=5`)}`);
    return ok({ text: out.join('\n') });
  });
}
