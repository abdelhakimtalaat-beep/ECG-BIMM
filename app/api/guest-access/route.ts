import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { audit, q } from '@/lib/db';
import { getGuestCfg, saveGuestCfg } from '@/lib/guestServer';
import { parseDomains } from '@/lib/guest';
import { GUEST_TABS } from '@/lib/tabs';

export const dynamic = 'force-dynamic';
/* Who they are: the name and the Business unit / Department they entered in their profile (only these, never the phone or serial number). */
const guests = () => q(`select u.id,u.email,u.full_name,u.active,u.last_login_at,u.created_at,p.business_unit,p.department from users u left join user_profiles p on p.user_id=u.id where u.is_guest order by u.last_login_at desc nulls last, u.email limit 500`)
  .catch(() => q('select id,email,full_name,active,last_login_at,created_at from users where is_guest order by last_login_at desc nulls last, email limit 500'));
/** Administrator: general-access settings (on/off, e-mail domains, tabs) and the list of guests. */
export async function GET() { return handle(async () => { await requireUser(['admin']); return ok({ cfg: await getGuestCfg(), guests: await guests() }); }); }
const body = z.object({
  enabled: z.boolean().optional(), downloads: z.boolean().optional(), model: z.boolean().optional(), reset_trust: z.boolean().optional(), tabs: z.array(z.string()).max(40).optional(), domains: z.union([z.string().max(2000), z.array(z.string().max(100)).max(50)]).optional(),
  set_active: z.object({ id: z.string().uuid(), active: z.boolean() }).optional(),
});
export async function PUT(req: Request) {
  return handle(async () => {
    const me = await requireUser(['admin']); const b = body.parse(await json(req));
    if (b.set_active) { await q('update users set active=$2 where id=$1 and is_guest', [b.set_active.id, b.set_active.active]); await audit(null, me.email, 'update', 'guest', b.set_active.id, b.set_active.active ? 'Guest unblocked' : 'Guest blocked'); }
    else {
      const cur = await getGuestCfg();
      const next = { enabled: b.enabled ?? cur.enabled, tabs: b.tabs ? b.tabs.filter((t) => GUEST_TABS.some((x) => x.href === t)) : cur.tabs, domains: b.domains !== undefined ? parseDomains(b.domains) : cur.domains, downloads: b.downloads ?? cur.downloads, model: b.model ?? cur.model !== false, trustReset: b.reset_trust ? new Date().toISOString() : cur.trustReset ?? null };
      await saveGuestCfg(next); await audit(null, me.email, 'update', 'guest_access', null, `General access ${next.enabled ? 'ON' : 'OFF'}; ${next.tabs.length} tab(s); downloads ${next.downloads ? 'allowed' : 'blocked'}; 3D view ${next.model ? 'shown' : 'hidden'}${b.reset_trust ? '; remembered devices cancelled (a new code is required from everyone)' : ''}; domains: ${next.domains.join(', ') || 'any'}`);
    }
    return ok({ cfg: await getGuestCfg(), guests: await guests() });
  });
}
