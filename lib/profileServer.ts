// Reads the user profile from the database and refuses actions while a required profile is incomplete. The rules are in lib/profile.ts.
import { one } from './db';
import { ApiError } from './auth';
import { INCOMPLETE_MESSAGE, profileComplete, profileRequired, type Profile } from './profile';

/** The person's profile (the name comes from users.full_name). Empty fields when nothing was saved yet. */
export async function getProfile(userId: string): Promise<Profile & { saved: boolean; photo_id: string | null }> {
  const r = await one<any>(`select u.full_name, u.photo_id, p.user_id is not null as saved, p.business_unit, p.branch, p.department, p.ext, p.mobile, p.serial_no, p.position, p.graduation_year
    from users u left join user_profiles p on p.user_id=u.id where u.id=$1`, [userId]);
  return { photo_id: r?.photo_id ?? null, saved: !!r?.saved, full_name: r?.full_name ?? '', business_unit: r?.business_unit ?? '', branch: r?.branch ?? '', department: r?.department ?? '', ext: r?.ext ?? '', mobile: r?.mobile ?? null, serial_no: r?.serial_no ?? '', position: r?.position ?? '', graduation_year: r?.graduation_year ?? null };
}
/** Throws (HTTP 428, with a clear message) when this person must complete the profile and has not. Returns the profile otherwise. */
export async function requireProfile(me: { id: string; is_guest?: boolean }): Promise<Profile & { saved: boolean; complete: boolean }> {
  const p = await getProfile(me.id); const complete = p.saved && profileComplete(p);
  if (!complete && profileRequired(me)) throw new ApiError(428, INCOMPLETE_MESSAGE);
  return { ...p, complete };
}
