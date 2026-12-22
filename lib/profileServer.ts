// Reads the user profile from the database and refuses actions while a required profile is incomplete. The rules are in lib/profile.ts.
import { one } from './db';
import { ApiError } from './auth';
import { INCOMPLETE_MESSAGE, mergeProfile, profileComplete, profileRequired, type OrgLocked, type OrgSource, type Profile } from './profile';

/** The person's profile (the name comes from users.full_name). Empty fields when nothing was saved yet. */
/** The org-chart record linked to this portal user (users.employee_id), or null. Never fails: the profile still works without it. */
export const orgRecordOf = (userId: string): Promise<OrgSource | null> => one<any>(`select e.name, e.job_title, e.employee_code, e.ext, e.mobile, e.year_value, e.team_location, e.education from users u join employees e on e.id=u.employee_id where u.id=$1`, [userId]).then((r) => r ?? null).catch(() => null);
export type FullProfile = Profile & { saved: boolean; photo_id: string | null; linked: boolean; locked: OrgLocked };
/** The person's profile: what he saved, with the fields of his org-chart record (if he is on the org chart) filled in automatically. */
export async function getProfile(userId: string): Promise<FullProfile> {
  const [mine, org] = await Promise.all([getSavedProfile(userId), orgRecordOf(userId)]); const m = mergeProfile(mine, org);
  return { ...m.profile, saved: mine.saved, photo_id: mine.photo_id, linked: !!org, locked: m.locked };
}
async function getSavedProfile(userId: string): Promise<Profile & { saved: boolean; photo_id: string | null }> {
  const r = await one<any>(`select u.full_name, u.photo_id, p.user_id is not null as saved, p.business_unit, p.branch, p.department, p.ext, p.mobile, p.serial_no, p.position, p.graduation_year
    from users u left join user_profiles p on p.user_id=u.id where u.id=$1`, [userId]);
  return { photo_id: r?.photo_id ?? null, saved: !!r?.saved, full_name: r?.full_name ?? '', business_unit: r?.business_unit ?? '', branch: r?.branch ?? '', department: r?.department ?? '', ext: r?.ext ?? '', mobile: r?.mobile ?? null, serial_no: r?.serial_no ?? '', position: r?.position ?? '', graduation_year: r?.graduation_year ?? null };
}
/** Throws (HTTP 428, with a clear message) when this person must complete the profile and has not. Returns the profile otherwise. */
export async function requireProfile(me: { id: string; is_guest?: boolean }): Promise<FullProfile & { complete: boolean }> {
  const p = await getProfile(me.id); const complete = (p.saved || p.linked) && profileComplete(p);   /* an org-chart engineer's details are already on file */
  if (!complete && profileRequired(me)) throw new ApiError(428, INCOMPLETE_MESSAGE);
  return { ...p, complete };
}
