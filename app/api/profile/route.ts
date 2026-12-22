import { handle, json, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { getProfile, orgRecordOf } from '@/lib/profileServer';
import { cleanProfile, mergeProfile, missingFields, profileComplete, profileRequired, validateProfile } from '@/lib/profile';

export const dynamic = 'force-dynamic';

/** The signed-in person's own profile, whether it is complete, and whether he must complete it before sending tickets, ideas or messages. */
export async function GET() {
  return handle(async () => {
    const me = await requireUser(); const p = await getProfile(me.id); const complete = (p.saved || p.linked) && profileComplete(p);
    return ok({ profile: p, complete, required: profileRequired(me), missing: complete ? [] : missingFields(p), locked: p.locked, linked: p.linked });
  });
}
/** Saves the person's own profile (never somebody else's). Every field is mandatory except the mobile number. */
export async function PUT(req: Request) {
  return handle(async () => {
    const me = await requireUser(); const sent = cleanProfile(await json(req));
    const p = mergeProfile(sent, await orgRecordOf(me.id)).profile;   /* the fields that come from the org chart cannot be overwritten here: change them in the Org Chart tab */
    const bad = validateProfile(p); if (bad) throw new ApiError(400, bad);
    await tx(async (c) => {
      await c.query('update users set full_name=$2 where id=$1', [me.id, p.full_name]);
      await c.query(`insert into user_profiles(user_id,business_unit,branch,department,ext,mobile,serial_no,position,graduation_year,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,now())
        on conflict (user_id) do update set business_unit=excluded.business_unit, branch=excluded.branch, department=excluded.department, ext=excluded.ext, mobile=excluded.mobile, serial_no=excluded.serial_no, position=excluded.position, graduation_year=excluded.graduation_year, updated_at=now()`,
        [me.id, p.business_unit, p.branch, p.department, p.ext, p.mobile, p.serial_no, p.position, p.graduation_year]);
      await audit(c, me.email, 'update', 'profile', me.id, 'Profile saved');
    });
    return ok({ ok: true, complete: true });
  });
}
