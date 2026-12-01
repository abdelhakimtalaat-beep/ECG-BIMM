// Reads the sender and received time of the mails of ONE mailbox through Microsoft Graph (app-only, Mail.Read). Never reads subjects or bodies.
// Needs (set in Vercel only): MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_MAILBOX.
export const graphConfig = () => { const e = process.env; return { tenant: e.MS_TENANT_ID?.trim(), id: e.MS_CLIENT_ID?.trim(), secret: e.MS_CLIENT_SECRET, mailbox: e.MS_MAILBOX?.trim() }; };
export const graphConfigured = () => { const c = graphConfig(); return !!(c.tenant && c.id && c.secret && c.mailbox); };
let cache: { token: string; exp: number } | null = null;
async function token(): Promise<string> {
  if (cache && cache.exp > Date.now() + 60_000) return cache.token; const c = graphConfig();
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(c.tenant!)}/oauth2/v2.0/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.id!, client_secret: c.secret!, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Microsoft sign-in failed: ${String(j.error_description || j.error || r.status).split('\r')[0].split('\n')[0].slice(0, 200)}`);
  cache = { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 }; return j.access_token;
}
export interface GMsg { id: string; sender: string; at: string }
/** Messages received since `since`, oldest first, until `budgetMs` is used. `done` = everything up to now was read. */
export async function fetchMail(since: string, budgetMs: number): Promise<{ msgs: GMsg[]; done: boolean }> {
  const c = graphConfig(); const t0 = Date.now(); const msgs: GMsg[] = []; const tk = await token();
  let url: string | null = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(c.mailbox!)}/messages?$filter=${encodeURIComponent(`receivedDateTime ge ${since}`)}&$orderby=receivedDateTime asc&$select=id,from,receivedDateTime&$top=500`;
  while (url) {
    const r: Response = await fetch(url, { headers: { Authorization: `Bearer ${tk}` } });
    if (r.status === 429 || r.status === 503) return { msgs, done: false };   /* throttled: continue next time */
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) { const code = j?.error?.code || r.status; throw new Error(r.status === 401 || r.status === 403 || code === 'ErrorAccessDenied' ? `Microsoft refused access to the mailbox (${code}). Ask IT to grant the app Mail.Read and to allow it to read ${c.mailbox}.` : r.status === 404 || code === 'MailboxNotFound' ? `Mailbox ${c.mailbox} was not found.` : `Microsoft Graph error: ${code}`); }
    for (const m of j.value ?? []) { const a = m?.from?.emailAddress?.address; if (a && m.receivedDateTime) msgs.push({ id: m.id, sender: String(a).toLowerCase(), at: m.receivedDateTime }); }
    url = j['@odata.nextLink'] ?? null;
    if (url && Date.now() - t0 > budgetMs) return { msgs, done: false };
  }
  return { msgs, done: true };
}
