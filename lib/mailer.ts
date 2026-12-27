// Tiny SMTP client (AUTH PLAIN on 465, AUTH LOGIN on 587) so no extra package is needed. Port 465 = implicit TLS (Gmail app password); port 587 = STARTTLS (Microsoft 365: SMTP_HOST=smtp.office365.com, SMTP_PORT=587).
// Configure with env vars SMTP_USER and SMTP_PASS (optional: SMTP_HOST, SMTP_PORT, SMTP_FROM_NAME, SMTP_FROM_EMAIL = the address shown to the reader; it must be allowed by the mail server). Without them mail is switched off.
import net from 'node:net';
import tls from 'node:tls';
import type { Duplex } from 'node:stream';

export interface Mail { to: string | string[]; cc?: string[]; subject: string; text: string; html?: string; inline?: { cid: string; filename: string; mime: string; data: Buffer }[]; ics?: { method: 'REQUEST' | 'CANCEL'; content: string }; attachments?: { filename: string; mime: string; data: Buffer }[] }
export interface MailOpts { connect?: () => Duplex; user?: string; pass?: string; fromName?: string; timeoutMs?: number }
export const mailEnabled = () => !!(process.env.SMTP_USER && process.env.SMTP_PASS);

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');
const wrap = (s: string) => s.replace(/(.{76})/g, '$1\r\n');
const hdr = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const clean = (s: string) => s.replace(/[\r\n]+/g, ' ');
/** "Name <a@b.com>" or "a@b.com" -> the bare address the server needs for RCPT TO. */
export const addrOf = (s: string) => { const m = /<([^<>\s]+)>/.exec(s); return clean(m ? m[1] : s).trim(); };
const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
export const recipientsOf = (m: Pick<Mail, 'to' | 'cc'>) => [...new Set([...list(m.to), ...list(m.cc)].map(addrOf).filter(Boolean))];

export function buildMessage(from: { email: string; name: string }, m: Mail): string {
  const bd = 'ecg-' + Math.random().toString(36).slice(2);
  const head = [`From: ${hdr(clean(from.name))} <${from.email}>`, `To: ${list(m.to).map(clean).join(', ')}`, ...(m.cc?.length ? [`Cc: ${m.cc.map(clean).join(', ')}`] : []), `Subject: ${hdr(clean(m.subject))}`, `Date: ${new Date().toUTCString()}`, 'MIME-Version: 1.0'];
  const text = `Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(b64(m.text))}`;
  if (m.html) {   /* readable text + a styled HTML version with the pictures shown inside it (cid) */
    const rb = 'ecgr-' + Math.random().toString(36).slice(2);
    const htmlPart = `Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(b64(m.html))}`;
    const pics = (m.inline ?? []).map((a) => `--${rb}\r\nContent-Type: ${a.mime.replace(/[\r\n;]/g, '')}; name="${hdr(clean(a.filename))}"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <${a.cid.replace(/[^\w.@-]/g, '')}>\r\nContent-Disposition: inline; filename="${hdr(clean(a.filename))}"\r\n\r\n${wrap(b64(a.data))}`);
    return [...head, `Content-Type: multipart/alternative; boundary="${bd}"`, '', `--${bd}`, text, `--${bd}`, `Content-Type: multipart/related; boundary="${rb}"`, '', `--${rb}`, htmlPart, ...pics, `--${rb}--`, `--${bd}--`, ''].join('\r\n');
  }
  if (m.attachments?.length) {   /* text + files (e.g. a screenshot with an answer) */
    const parts = m.attachments.map((a) => `--${bd}\r\nContent-Type: ${a.mime.replace(/[\r\n;]/g, '')}; name="${hdr(clean(a.filename))}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${hdr(clean(a.filename))}"\r\n\r\n${wrap(b64(a.data))}`);
    return [...head, `Content-Type: multipart/mixed; boundary="${bd}"`, '', `--${bd}`, text, ...parts, `--${bd}--`, ''].join('\r\n');
  }
  if (!m.ics) return head.join('\r\n') + '\r\n' + text + '\r\n';
  return [...head, `Content-Type: multipart/alternative; boundary="${bd}"`, '', `--${bd}`, text, `--${bd}`,
    `Content-Type: text/calendar; charset=UTF-8; method=${m.ics.method}`, 'Content-Transfer-Encoding: base64', '', wrap(b64(m.ics.content)), `--${bd}--`, ''].join('\r\n');
}

/** Which step the server refused, for the error text (never the password). */
const stepName = (cmd: string | null, i: number) => (i === 0 || cmd === null ? 'connect' : cmd.startsWith('EHLO') ? 'EHLO' : cmd === 'STARTTLS' ? 'STARTTLS' : cmd.startsWith('MAIL FROM') || cmd.startsWith('RCPT TO') ? cmd.replace(/:<.*$/, '') : cmd === 'DATA' ? 'DATA' : cmd.startsWith('AUTH') || /^[A-Za-z0-9+/=]{6,}$/.test(cmd) ? 'sign-in' : 'sending the message');
export async function sendMail(m: Mail, o: MailOpts = {}): Promise<void> {
  const user = o.user ?? process.env.SMTP_USER, pass = o.pass ?? process.env.SMTP_PASS;
  if (!user || !pass) throw new Error('Mail is not configured');
  const from = { email: process.env.SMTP_FROM_EMAIL?.trim() || user, name: o.fromName ?? process.env.SMTP_FROM_NAME ?? 'ECG BIM Portal' };
  const raw = buildMessage(from, m).replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
  const host = process.env.SMTP_HOST || 'smtp.gmail.com', port = Number(process.env.SMTP_PORT) || 465;
  /* Port 465 (and the tests) = encrypted from the first byte. Any other port (587 Microsoft 365, 25 company servers) starts plain and switches to TLS with STARTTLS when the server offers it. */
  const implicit = !!o.connect || port === 465 || process.env.SMTP_SECURE === 'ssl';
  let sock: Duplex = o.connect ? o.connect() : implicit ? tls.connect({ host, port, servername: host }) : net.connect(port, host);
  await new Promise<void>((resolve, reject) => {
    const steps: [string | null, number][] = [[null, 220], ['EHLO ecg-bim-portal', 250]];
    let i = 0, buf = '', caps = '', stage = 0, secure = implicit;
    /* What to send next depends on what the server said in its EHLO reply (STARTTLS, AUTH LOGIN or PLAIN), so the plan is made as the replies arrive. */
    const rest = () => {
      const am = /(?:^|\n)AUTH[ =]([^\n]*)/i.exec(caps); const methods = am ? am[1].toUpperCase().split(/\s+/).filter(Boolean) : [];
      if (methods.length) {
        if (!secure) throw new Error('The server offers sign-in without encryption (no STARTTLS); refusing to send the password');
        if (methods.includes('LOGIN') && !(implicit && methods.includes('PLAIN'))) steps.push(['AUTH LOGIN', 334], [b64(user), 334], [b64(pass), 235]);   /* Microsoft 365 offers LOGIN, not PLAIN */
        else if (methods.includes('PLAIN')) steps.push([`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, 235]);
        else throw new Error(`The server offers no supported sign-in method (${methods.join(' ')})`);
      } else if (implicit) steps.push([`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, 235]);   /* nothing advertised: the usual Gmail-style sign-in */
      /* else: a relay that takes mail without sign-in (allowed by address) */
      steps.push([`MAIL FROM:<${from.email}>`, 250], ...recipientsOf(m).map((a): [string, number] => [`RCPT TO:<${a}>`, 250]), ['DATA', 354], [`${raw}\r\n.`, 250], ['QUIT', 221]);
    };
    const plan = () => {
      if (stage === 0 && !implicit && /(?:^|\n)STARTTLS/i.test(caps)) { steps.push(['STARTTLS', 220], ['EHLO ecg-bim-portal', 250]); stage = 1; caps = ''; }
      else { rest(); stage = 2; }
    };
    let connected = false; const up = () => { connected = true; }; sock.once('connect', up); sock.once('secureConnect', up);
    const timer = setTimeout(() => { sock.destroy(); reject(new Error(connected ? `SMTP timeout (connected to ${host}:${port}, but no reply at ${stepName(steps[i]?.[0] ?? null, i)})` : `SMTP timeout (no connection to ${host}:${port})`)); }, o.timeoutMs ?? (implicit ? 8000 : 15000));
    const done = (e?: Error) => { clearTimeout(timer); sock.destroy(); e ? reject(e) : resolve(); };
    const onData = (d: Buffer) => {
      buf += d.toString();
      let nl: number;
      while ((nl = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 2);
        if (steps[i][0]?.startsWith('EHLO')) caps += line.slice(4) + '\n';
        if (/^\d{3}-/.test(line)) continue;                       // multi-line reply, wait for the last line
        const code = Number(line.slice(0, 3));
        if (code !== steps[i][1]) return done(new Error(`SMTP ${line.slice(0, 160)} (at ${stepName(steps[i][0], i)})`));
        const was = steps[i][0]; i++;
        if (i >= steps.length && stage < 2) { try { plan(); } catch (e: any) { return done(e); } }
        if (i >= steps.length) return done();
        if (was === 'STARTTLS') {   /* the server agreed: switch the same connection to TLS, then say EHLO again */
          buf = ''; sock.removeAllListeners('data'); sock.removeAllListeners('error');
          const t = tls.connect({ socket: sock as net.Socket, servername: host }); sock = t; secure = true; t.on('error', done); t.on('data', onData); t.once('secureConnect', () => t.write(steps[i][0] + '\r\n')); return;
        }
        sock.write(steps[i][0] + '\r\n');
      }
    };
    sock.on('error', done);
    sock.on('data', onData);
  });
}
