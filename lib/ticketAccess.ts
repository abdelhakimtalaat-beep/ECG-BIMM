// Who may review BIM tickets: the Administrators plus the reviewers the Administrator added (stored in app_settings).
import { one, q } from './db';
import type { Actor } from './tickets';

export async function getReviewerIds(): Promise<string[]> {
  const r = await one<{ value: any }>(`select value from app_settings where key='ticket_reviewers'`); const v = r?.value?.ids; return Array.isArray(v) ? v.filter((x: unknown) => typeof x === 'string') : [];
}
export async function saveReviewerIds(ids: string[]) {
  await q(`insert into app_settings(key,value,updated_at) values('ticket_reviewers',$1,now()) on conflict (key) do update set value=excluded.value, updated_at=now()`, [JSON.stringify({ ids })]);
}
/** The user with the reviewer flag the permission rules need. */
export const actorOf = async (me: { id: string; role: string }): Promise<Actor> => ({ id: me.id, role: me.role, reviewer: me.role === 'admin' ? true : (await getReviewerIds()).includes(me.id) });
/** Guests are people outside the company: they never get the "everybody sees every ticket" visibility. */
export const isGuestUser = async (id: string) => !!(await one<{ g: boolean }>('select coalesce(is_guest,false) as g from users where id=$1', [id]))?.g;
export const GUEST_SQL = "coalesce((select is_guest from users where id=$1), false)";
