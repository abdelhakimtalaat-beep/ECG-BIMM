import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, recordFail, throttle } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { hashCode, newCode, normalizeEmail, OTP_MINUTES } from '@/lib/guest';
import { mailEnabled, sendMail } from '@/lib/mailer';

/** Public: "Forgot your password" for a PORTAL account (an engineer from the org chart, a manager, the Administrator). E-mails a 6-digit code (10 minutes) to the address of the account; the code and the new password are sent to /api/auth/reset/confirm.
 *  Answers {staff:false} for an address that is not an active portal account, so the sign-in page can fall back to the general-access flow. Nothing is sent then. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = z.object({ email: z.string().max(200) }).parse(await json(req));
    const email = normalizeEmail(b.email); if (!email) throw new ApiError(400, 'Enter a valid e-mail address');
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'; await throttle('reset-ip:' + ip, 150); await recordFail('reset-ip:' + ip);
    const u = await one<{ id: string; full_name: string | null; active: boolean; is_guest: boolean }>('select id,full_name,active,is_guest from users where lower(email)=$1', [email]);
    if (!u || u.is_guest || !u.active) return ok({ staff: false });
    const tag = 'reset:' + email;   /* reset codes live in the same table as the general-access codes, under their own key */
    const recent = await q<{ created_at: string }>(`select created_at from otp_codes where email=$1 and created_at > now() - interval '1 hour' order by created_at desc`, [tag]);
    if (recent.length >= 5) throw new ApiError(429, 'Too many codes were requested for this e-mail. Try again in an hour.');
    if (recent[0] && Date.now() - Date.parse(recent[0].created_at) < 60_000) throw new ApiError(429, 'A code was just sent. Wait a minute before asking for another one.');
    if (!mailEnabled()) throw new ApiError(503, 'E-mail sending is not configured, so a code cannot be sent. Ask the BIM Department to reset your password.');
    const code = newCode(); const secret = process.env.SESSION_SECRET ?? '';
    await q(`update otp_codes set used=true where email=$1 and not used`, [tag]);
    await q(`insert into otp_codes(email,code_hash,expires_at,ip) values($1,$2,now() + interval '${OTP_MINUTES} minutes',$3)`, [tag, hashCode(secret, tag, code), ip]);
    try { await sendMail({ to: email, subject: `ECG BIM Portal password reset code: ${code}`, text: `Hello ${u.full_name ?? ''},\n\nYour ECG BIM Portal password reset code is ${code}\n\nIt is valid for ${OTP_MINUTES} minutes. Enter it on the sign-in page with your new password.\n\nIf you did not ask for this, ignore this e-mail: your password has not changed.` }); }
    catch { throw new ApiError(502, 'The code could not be e-mailed. Please try again later.'); }
    return ok({ staff: true, sent: true, minutes: OTP_MINUTES });
  });
}
