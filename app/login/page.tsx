'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client';
import { safeNext } from '@/lib/links';

export default function Login() {
  const r = useRouter(); const dest = () => safeNext(new URLSearchParams(window.location.search).get('next')); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [guestOn, setGuestOn] = useState(false); const [mode, setMode] = useState<'password' | 'otp' | 'create' | 'reset'>('password'); const [notice, setNotice] = useState(''); const [forgot, setForgot] = useState(false); const [np, setNp] = useState(''); const [np2, setNp2] = useState(''); const [sent, setSent] = useState(false); const [code, setCode] = useState('');
  useEffect(() => { api('/api/auth/guest-config').then((g) => setGuestOn(!!g.enabled)).catch(() => {}); }, []);
  useEffect(() => { api('/api/auth/setup').then((s) => s.needsSetup && r.replace('/setup')).catch(() => {}); }, [r]);
  const sendCode = async () => { setBusy(true); setErr(''); try { const res: any = await api('/api/auth/otp/request', { body: { email, reset: forgot } }); if (res?.signedIn) { if (res.needsPassword) { setMode('create'); return; } r.push(dest()); return; } setSent(true); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  const verifyCode = async () => { setBusy(true); setErr(''); try { const res: any = await api('/api/auth/otp/verify', { body: { email, code, reset: forgot } }); if (res?.needsPassword) { setMode('create'); return; } r.push(dest()); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  /* "Forgot your password" for a portal account: e-mail a code, then code + new password. An address that is not a portal account falls back to the general-access flow. */
  const resetSend = async () => {
    setBusy(true); setErr('');
    try {
      const res: any = await api('/api/auth/reset/request', { body: { email } });
      if (res?.staff) { setSent(true); return; }
      if (guestOn) { setMode('otp'); setForgot(true); const g: any = await api('/api/auth/otp/request', { body: { email, reset: true } }); if (g?.signedIn) { if (g.needsPassword) { setMode('create'); return; } r.push(dest()); return; } setSent(true); return; }
      setErr('No portal account was found for this e-mail. Check the address or ask the BIM Department.');
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const resetConfirm = async () => {
    if (np !== np2) { setErr('The two passwords are not the same'); return; }
    setBusy(true); setErr('');
    try { await api('/api/auth/reset/confirm', { body: { email, code, password: np } }); setNotice('Your password was changed. Sign in with your new password.'); setMode('password'); setForgot(false); setSent(false); setCode(''); setNp(''); setNp2(''); setPw(''); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const savePassword = async () => { if (np !== np2) { setErr('The two passwords are not the same'); return; } setBusy(true); setErr(''); try { await api('/api/auth/guest-password', { body: { password: np } }); r.push(dest()); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  if (mode === 'create') return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-4">
      <form className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl" onSubmit={(e) => { e.preventDefault(); savePassword(); }}>
        <img src="/api/logo" alt="ECG – Engineering Consultants Group, A Dorsch Global Company" className="mx-auto mb-6 h-16 object-contain" />
        <h1 className="text-center text-lg font-semibold text-brand-900">Create your password</h1>
        <p className="mb-6 mt-1 text-center text-sm text-slate-500">Your e-mail is verified. Choose a password (at least 10 characters). Next time, sign in with your e-mail and this password, no code needed.</p>
        <label className="label" htmlFor="np">New password</label><input id="np" type="password" required minLength={10} autoFocus autoComplete="new-password" className="input mb-4" value={np} onChange={(e) => setNp(e.target.value)} />
        <label className="label" htmlFor="np2">Repeat the password</label><input id="np2" type="password" required minLength={10} autoComplete="new-password" className="input mb-4" value={np2} onChange={(e) => setNp2(e.target.value)} />
        {err && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : 'Save password and continue'}</button>
        <button type="button" className="mt-3 w-full text-center text-sm text-slate-500 underline" disabled={busy} onClick={() => r.push(dest())}>Skip for now</button>
      </form>
    </div>);
  if (mode === 'reset') return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-4">
      <form className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl" onSubmit={(e) => { e.preventDefault(); sent ? resetConfirm() : resetSend(); }}>
        <img src="/api/logo" alt="ECG – Engineering Consultants Group, A Dorsch Global Company" className="mx-auto mb-6 h-16 object-contain" />
        <h1 className="text-center text-lg font-semibold text-brand-900">Reset your password</h1>
        <p className="mb-6 mt-1 text-center text-sm text-slate-500">{sent ? 'We e-mailed you a 6-digit code. Enter it and choose a new password (at least 10 characters).' : 'Enter your portal e-mail. We will e-mail you a code, then you can choose a new password.'}</p>
        <label className="label" htmlFor="remail">Email</label><input id="remail" type="email" required autoComplete="username" className="input mb-4" value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} />
        {sent && <>
          <label className="label" htmlFor="rcode">Code from the e-mail</label><input id="rcode" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus autoComplete="one-time-code" className="input mb-4 text-center text-xl tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value)} />
          <label className="label" htmlFor="rnp">New password</label><input id="rnp" type="password" required minLength={10} autoComplete="new-password" className="input mb-4" value={np} onChange={(e) => setNp(e.target.value)} />
          <label className="label" htmlFor="rnp2">Repeat the password</label><input id="rnp2" type="password" required minLength={10} autoComplete="new-password" className="input mb-4" value={np2} onChange={(e) => setNp2(e.target.value)} /></>}
        {err && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Save new password' : 'Send me a code'}</button>
        {sent && <button type="button" className="btn-ghost mt-2 w-full text-sm" disabled={busy} onClick={() => { setSent(false); setCode(''); setErr(''); }}>Use another e-mail / send a new code</button>}
        <button type="button" className="mt-3 w-full text-center text-sm text-brand-700 underline" onClick={() => { setMode('password'); setForgot(false); setSent(false); setCode(''); setErr(''); }}>Back to password sign-in</button>
      </form>
    </div>);
  if (mode === 'otp') return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-4">
      <form className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl" onSubmit={(e) => { e.preventDefault(); sent ? verifyCode() : sendCode(); }}>
        <img src="/api/logo" alt="ECG – Engineering Consultants Group, A Dorsch Global Company" className="mx-auto mb-6 h-16 object-contain" />
        <h1 className="text-center text-lg font-semibold text-brand-900">BIM Department Management Portal</h1>
        <p className="mb-6 mt-1 text-center text-sm text-slate-500">{sent ? 'Enter the 6-digit code we e-mailed you' : forgot ? 'Forgot your password? We will e-mail you a code, then you can choose a new password.' : 'View-only access with your ECG e-mail. The first time, we e-mail you a one-time code, then you create a password for next time.'}</p>
        <label className="label" htmlFor="gemail">Email</label><input id="gemail" type="email" required autoComplete="email" className="input mb-4" value={email} disabled={sent} onChange={(e) => setEmail(e.target.value)} />
        {sent && <><label className="label" htmlFor="gcode">One-time password</label><input id="gcode" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus autoComplete="one-time-code" className="input mb-4 text-center text-xl tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value)} /></>}
        {err && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Verify and continue' : 'Send me a code'}</button>
        {sent && <button type="button" className="btn-ghost mt-2 w-full text-sm" disabled={busy} onClick={() => { setSent(false); setCode(''); setErr(''); }}>Use another e-mail / send a new code</button>}
        <button type="button" className="mt-3 w-full text-center text-sm text-brand-700 underline" onClick={() => { setMode('password'); setForgot(false); setSent(false); setCode(''); setErr(''); }}>Back to password sign-in</button>
      </form>
    </div>);
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-4">
      <form className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/api/auth/login', { body: { email, password: pw } }); r.push(dest()); } catch (x: any) { setErr(x.message); setBusy(false); } }}>
        <img src="/api/logo" alt="ECG – Engineering Consultants Group, A Dorsch Global Company" className="mx-auto mb-6 h-16 object-contain" />
        <h1 className="text-center text-lg font-semibold text-brand-900">BIM Department Management Portal</h1>
        <p className="mb-6 mt-1 text-center text-sm text-slate-500">Sign in to continue</p>
        <label className="label" htmlFor="email">Email</label><input id="email" type="email" required autoComplete="username" className="input mb-4" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="pw">Password</label><input id="pw" type="password" required autoComplete="current-password" className="input mb-4" value={pw} onChange={(e) => setPw(e.target.value)} />
        {notice && !err && <p role="status" className="mb-3 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
        {err && <p role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" className="mt-3 w-full text-center text-sm text-slate-500 underline" onClick={() => { setForgot(true); setMode('reset'); setErr(''); setNotice(''); setSent(false); setCode(''); }}>Forgot your password?</button>
        {guestOn && <><button type="button" className="mt-3 w-full text-center text-sm text-brand-700 underline" onClick={() => { setForgot(false); setMode('otp'); setErr(''); }}>First time? Sign in with your ECG e-mail</button>
</>}
      </form>
    </div>
  );
}
