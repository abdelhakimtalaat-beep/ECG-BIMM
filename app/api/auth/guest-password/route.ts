import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, checkPassword, currentUser, hash } from '@/lib/auth';
import { audit, q } from '@/lib/db';

/** General access: a guest who has just signed in with a one-time code creates his own password here, so next time he signs in with e-mail + password.
 *  Only a signed-in guest can call it (he proved the e-mail address with the code); it never touches a staff account. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await currentUser(); if (!me) throw new ApiError(401, 'Not signed in'); if (!me.is_guest) throw new ApiError(403, 'Use Change password for a portal account');
    const b = z.object({ password: z.string().max(200) }).parse(await json(req)); checkPassword(b.password);
    await q('update users set password_hash=$1, guest_password_set=true where id=$2 and is_guest', [await hash(b.password), me.id]);
    await audit(null, me.email, 'password', 'guest', me.id, 'General access: password created');
    return ok();
  });
}
