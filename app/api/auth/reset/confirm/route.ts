import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, checkPassword, clearFails, hash, recordFail, throttle } from '@/lib/auth';
import { audit, one, q } from '@/lib/db';
import { hashCode, normalizeEmail, OTP_MAX_ATTEMPTS, sameHash } from '@/lib/guest';

/** Public: checks the e-mailed code and sets the new password of a PORTAL account. It does not sign him in: he then signs in with the new password.
 *  Every other session of the account is refused from now on. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = z.object({ email: z.string().max(200), code: z.string().max(12), password: z.string().max(200) }).parse(await json(req));
    const email = normalizeEmail(b.email); const code = b.code.replace(/\s/g, ''); if (!email || !/^\d{6}$/.test(code)) throw new ApiError(400, 'Enter the 6-digit code');
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'; const key = 'reset-verify:' + ip; await throttle(key, 60);
    const tag = 'reset:' + email;
    const u = await one<{ id: string; active: boolean; is_guest: boolean }>('select id,active,is_guest from users where lower(email)=$1', [email]);
    const bad = async () => { await recordFail(key); return new ApiError(400, 'The code is wrong or has expired. Ask for a new code.'); };
    const row = await one<{ id: string; code_hash: string }>(`select id,code_hash from otp_codes where email=$1 and not used and expires_at > now() order by created_at desc limit 1`, [tag]);
    if (!row || !u || u.is_guest || !u.active) throw await bad();
    if (!sameHash(row.code_hash, hashCode(process.env.SESSION_SECRET ?? '', tag, code))) {
      await q(`update otp_codes set attempts=attempts+1, used=(attempts+1 >= $2) where id=$1`, [row.id, OTP_MAX_ATTEMPTS]); throw await bad();
    }
    checkPassword(b.password, email);   /* a weak password is refused and the code stays valid */
    await q(`update otp_codes set used=true where id=$1`, [row.id]);
    await q(`update users set password_hash=$1, must_change_password=false, sessions_valid_after=date_trunc('second', now()) where id=$2`, [await hash(b.password), u.id]);
    await clearFails('login-email:' + email); await clearFails(email + '|' + (req.headers.get('x-forwarded-for') || 'local'));   /* a locked sign-in (too many wrong passwords) is released */
    await audit(null, email, 'password', 'user', u.id, 'Password reset with an e-mailed code');
    return ok();
  });
}
