import { handle, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { mailEnabled, sendMail } from '@/lib/mailer';
import { mailHint } from '@/lib/mailHints';

export const dynamic = 'force-dynamic';
const config = () => ({
  configured: mailEnabled(), host: process.env.SMTP_HOST || 'smtp.gmail.com (default)', port: Number(process.env.SMTP_PORT) || 465,
  user: process.env.SMTP_USER ?? null, fromName: process.env.SMTP_FROM_NAME || 'ECG BIM Portal', fromEmail: process.env.SMTP_FROM_EMAIL?.trim() || process.env.SMTP_USER || null,
});   /* never the password */
/** Administrator: show the mail settings the site is really using, and send one test e-mail to the Administrator's own address, with the exact error if it fails. */
export async function GET() { return handle(async () => { await requireUser(['admin']); return ok(config()); }); }
export async function POST() {
  return handle(async () => {
    const me = await requireUser(['admin']);
    if (!mailEnabled()) return ok({ sent: false, error: 'Mail is not configured', hint: mailHint('Mail is not configured'), config: config() });
    try { await sendMail({ to: me.email, subject: 'ECG BIM Portal: e-mail test', text: 'This is a test message from the ECG BIM Portal. If you can read it, outgoing e-mail works.' }); return ok({ sent: true, to: me.email, config: config() }); }
    catch (e: any) { const error = String(e?.message ?? e); return ok({ sent: false, error, hint: mailHint(error), config: config() }); }
  });
}
