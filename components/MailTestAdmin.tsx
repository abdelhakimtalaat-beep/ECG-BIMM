'use client';
import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { api } from '@/lib/client';
import { Spinner, useToast } from './ui';

interface Cfg { configured: boolean; host: string; port: number; user: string | null; fromName: string; fromEmail: string | null }
interface Res { sent: boolean; to?: string; error?: string; hint?: string; config: Cfg }
/** Administration > E-mail test: the mail settings in use and one test message with the exact error when it fails. */
export function MailTestAdmin() {
  const toast = useToast(); const [cfg, setCfg] = useState<Cfg | null>(null); const [res, setRes] = useState<Res | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api<Cfg>('/api/mail/test').then(setCfg).catch((e) => toast(e.message, 'err')); }, [toast]);
  const test = async () => { setBusy(true); try { setRes(await api<Res>('/api/mail/test', { method: 'POST' })); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  if (!cfg) return <Spinner />;
  const row = (k: string, v: string | number | null) => <tr key={k}><td className="py-1 pr-6 text-slate-500">{k}</td><td className="py-1 font-medium">{v ?? <span className="text-red-600">not set</span>}</td></tr>;
  return <div className="card max-w-2xl p-5">
    <h3 className="mb-1 flex items-center gap-2 font-semibold"><Mail size={18} /> E-mail test</h3>
    <p className="mb-3 text-sm text-slate-600">These are the mail settings the site is using right now (the password is never shown). The test sends one message to your own address and shows the exact error if it fails.</p>
    <table className="mb-4 text-sm"><tbody>{row('Server (SMTP_HOST)', cfg.host)}{row('Port (SMTP_PORT)', cfg.port)}{row('Sign-in (SMTP_USER)', cfg.user)}{row('Shown as sender', `${cfg.fromName} <${cfg.fromEmail ?? '—'}>`)}{row('Password set', cfg.configured ? 'yes' : 'no')}</tbody></table>
    <button className="btn-primary" disabled={busy} onClick={test}>{busy ? 'Sending…' : 'Send a test e-mail to me'}</button>
    {res && <div className={`mt-4 rounded-lg border p-3 text-sm ${res.sent ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50'}`}>
      {res.sent ? <p>Sent to <b>{res.to}</b>. Check the inbox (and Junk). If it arrived, the BIM Ticket e-mails work too.</p> : <>
        <p className="font-semibold text-red-800">The e-mail was not sent</p><p className="mt-1 break-words font-mono text-xs">{res.error}</p>{res.hint && <p className="mt-2">{res.hint}</p>}</>}
    </div>}
  </div>;
}
