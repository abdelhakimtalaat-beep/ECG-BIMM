import { handle, json, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { fetchMail, graphConfig, graphConfigured } from '@/lib/graphMail';
import { pivot, periods, type Group } from '@/lib/mailStats';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const KEY = 'mail_stats_sync'; const FIRST_DAYS = 180;
const state = async () => (await one<{ value: any }>(`select value from app_settings where key=$1`, [KEY]))?.value ?? {};
const people = () => q<{ id: string; name: string; email: string; category: string }>(`select id, name, lower(email) as email, job_category as category from employees where active and email is not null and btrim(email) <> ''`);

/** Counts of the mails the mailbox received from people of the org chart, per person and per week or month. Administrator only. */
export async function GET(req: Request) {
  return handle(async () => {
    await requireUser(['admin']); const u = new URL(req.url); const g: Group = u.searchParams.get('group') === 'month' ? 'month' : 'week';
    const count = Math.max(1, Math.min(g === 'month' ? 24 : 52, Number(u.searchParams.get('count')) || (g === 'month' ? 6 : 12))); const cat = u.searchParams.get('category') || '';
    const st = await state(); const c = graphConfig(); const ps = periods(new Date(), g, count);
    const mailbox = c.mailbox?.toLowerCase() ?? ''; const all = (await people()).filter((p) => p.email !== mailbox && (!cat || p.category === cat));
    const counts = await q<{ sender: string; period: string; n: number }>(`select sender, to_char(date_trunc($1, received_at at time zone 'Africa/Cairo'), 'YYYY-MM-DD') as period, count(*)::int as n from engineer_mail where received_at >= $2::date - interval '1 day' group by 1,2`, [g, ps[0]]).catch(() => []);
    return ok({ configured: graphConfigured(), mailbox: c.mailbox ?? null, group: g, periods: ps, lastSync: st.last ?? null, ...pivot(all, counts, ps) });
  });
}
/** Reads the new mails of the mailbox (sender and time only) and stores the ones sent by org-chart people. Call again while `done` is false. */
export async function POST() {
  return handle(async () => {
    await requireUser(['admin']); if (!graphConfigured()) throw new ApiError(400, 'The Microsoft connection is not set up yet (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_MAILBOX).');
    const st = await state(); const since: string = st.since ?? new Date(Date.now() - FIRST_DAYS * 86400000).toISOString();
    const mine = graphConfig().mailbox!.toLowerCase(); const wanted = new Set((await people()).map((p) => p.email).filter((e) => e !== mine));
    let res; try { res = await fetchMail(since, 20_000); } catch (e: any) { throw new ApiError(502, e.message || 'Could not read the mailbox'); }
    const keep = res.msgs.filter((m) => wanted.has(m.sender));
    if (keep.length) await q(`insert into engineer_mail(msg_id,sender,received_at) select * from unnest($1::text[],$2::text[],$3::timestamptz[]) on conflict (msg_id) do nothing`, [keep.map((m) => m.id), keep.map((m) => m.sender), keep.map((m) => m.at)]);
    const lastSeen = res.msgs.length ? res.msgs[res.msgs.length - 1].at : since;
    await q(`insert into app_settings(key,value,updated_at) values($1,$2,now()) on conflict (key) do update set value=excluded.value, updated_at=now()`, [KEY, JSON.stringify({ since: lastSeen, last: res.done ? new Date().toISOString() : st.last ?? null })]);
    return ok({ read: res.msgs.length, stored: keep.length, done: res.done });
  });
}
