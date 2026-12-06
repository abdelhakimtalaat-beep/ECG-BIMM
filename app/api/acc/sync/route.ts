import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { accessToken, requestNow, syncNow } from '@/lib/accApi';
import { audit } from '@/lib/db';

export const maxDuration = 60;
/** Administrator: import the newest extract now; with request_now Autodesk is also asked to prepare a fresh extract. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireUser(['admin']); let reqNote = ''; const b = z.object({ request_now: z.boolean().optional(), projects: z.array(z.object({ id: z.string().min(1).max(100), name: z.string().max(300), account_id: z.string().max(100).optional() })).max(500).optional() }).parse(await json(req).catch(() => ({})));
    if (b.request_now) { { const rn = await requestNow(await accessToken()); reqNote = rn.error ? `Autodesk refused the fresh extract (${rn.n} accepted): ${rn.error}. ` : `${rn.n} fresh extract(s) requested. `; } }   // one-time extracts of the set-up projects
    const r = await syncNow(b.projects?.length ? { projects: b.projects as { id: string; name: string; account_id?: string }[] } : { detect: true }); await audit(null, me.email, 'update', 'acc', null, `ACC sync: ${r.status}`);
    return ok(b.request_now && r.status !== 'imported' ? { ...r, message: reqNote + 'It usually takes some minutes; press "Import now" again later. ' + r.message } : r);
  });
}
