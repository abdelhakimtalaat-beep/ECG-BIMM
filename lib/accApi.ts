// Autodesk Platform Services (APS) client for the ACC Data Connector. The sign-in (3-legged OAuth) is done once by an administrator;
// the refresh token is kept encrypted in the database. Secrets only come from environment variables (APS_CLIENT_ID, APS_CLIENT_SECRET).
import crypto from 'node:crypto';
import { ApiError } from './auth';
import { one, q, tx } from './db';
import { summarizeZip } from './accStats';
import { dmRegion, hubLabel, hubOrder, isDeadToken, isNotFound, ofHub, pickHubs, type Hub } from './accHubs';

const BASE = 'https://developer.api.autodesk.com';
export const SCOPES = 'data:read data:write data:create account:read';
/** Scopes asked when connecting. viewables:read lets the portal open models in the 3D viewer (the stored token is only ever used with a smaller scope in the browser). */
export const AUTH_SCOPES = SCOPES + ' viewables:read';
const REQ_NAME = 'ECG BIM Portal daily extract';
export const apsConfigured = () => !!(process.env.APS_CLIENT_ID && process.env.APS_CLIENT_SECRET);
const need = () => { if (!apsConfigured()) throw new ApiError(400, 'APS_CLIENT_ID / APS_CLIENT_SECRET are not set in the server environment'); return { id: process.env.APS_CLIENT_ID!, secret: process.env.APS_CLIENT_SECRET! }; };

// ---- token vault
const key = () => crypto.createHash('sha256').update('acc-token:' + need().secret).digest();
export function seal(text: string): string { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key(), iv); const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]); return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.'); }
export function unseal(s: string): string { const [iv, tag, enc] = s.split('.').map((x) => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(enc), d.final()]).toString('utf8'); }

// ---- OAuth
const basic = () => { const c = need(); return 'Basic ' + Buffer.from(`${c.id}:${c.secret}`).toString('base64'); };
export const authorizeUrl = (redirect: string, state: string) => `${BASE}/authentication/v2/authorize?${new URLSearchParams({ response_type: 'code', client_id: need().id, redirect_uri: redirect, scope: AUTH_SCOPES, state })}`;
export async function tokenCall(body: Record<string, string>): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
  const r = await fetch(`${BASE}/authentication/v2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', Authorization: basic() }, body: new URLSearchParams(body), signal: AbortSignal.timeout(20000) });
  const t: any = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) throw new ApiError(502, `Autodesk sign-in failed: ${t.developerMessage || t.error_description || t.error || r.status}`);
  return t;
}
export const exchangeCode = (code: string, redirect: string) => tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirect });
const memo = new Map<string, { token: string; exp: number; conn: string }>();
/**
 * An access token for `scope` from the stored refresh token. Autodesk refresh tokens can be used only ONCE (each refresh returns a new one),
 * so two refreshes at the same moment (for example the 3D viewer and an import) used to break each other. Now the database row is locked
 * during the refresh, so every server copy refreshes one after the other with the newest refresh token. Each copy also reuses a token until 2 minutes before it expires.
 */
export async function scopedToken(scope: string): Promise<{ token: string; expires_in: number }> {
  const now = await one<{ on: boolean; conn: string | null }>('select refresh_token is not null as on, connected_at::text as conn from acc_connection where id=1');
  if (!now?.on) throw new ApiError(400, 'ACC is not connected yet');
  const m = memo.get(scope); if (m && m.conn === (now.conn ?? '') && m.exp - Date.now() > 120_000) return { token: m.token, expires_in: Math.floor((m.exp - Date.now()) / 1000) };   /* a reconnect (new connected_at) ends the reuse at once */
  const r = await tx(async (c) => {
    const row = (await c.query('select refresh_token, last_status, connected_at::text as conn from acc_connection where id=1 for update')).rows[0];   /* waits while another copy is refreshing */
    if (!row?.refresh_token) throw new ApiError(400, 'ACC is not connected yet');
    let t; try { t = await tokenCall({ grant_type: 'refresh_token', refresh_token: unseal(row.refresh_token), scope }); } catch (e: any) { return { error: String(e?.message ?? e) }; }
    if (t.refresh_token) await c.query('update acc_connection set refresh_token=$1 where id=1', [seal(t.refresh_token)]);
    if (row.last_status === 'reconnect') await c.query(`update acc_connection set last_status='connected', last_error=null where id=1`);   /* it works again: clear the "Sign in again" badge */
    const life = Number(t.expires_in) > 0 ? Number(t.expires_in) : 3600; memo.set(scope, { token: t.access_token, exp: Date.now() + life * 1000, conn: row.conn ?? '' });
    return { token: t.access_token, expires_in: life };
  });
  if ('error' in r) {
    if (isDeadToken(r.error)) { await q(`update acc_connection set last_status='reconnect', last_error=$1 where id=1`, [r.error.slice(0, 300)]); throw new ApiError(400, 'The ACC connection expired. An administrator must press "Reconnect ACC" (Administration > ACC). ' + r.error); }
    throw new ApiError(502, r.error);   /* Autodesk unreachable or busy: try again later, the sign-in is kept */
  }
  return r as { token: string; expires_in: number };
}
/** An access token for reading and writing ACC data. */
export const accessToken = async (): Promise<string> => (await scopedToken(SCOPES)).token;
export async function aps(token: string, path: string, init: RequestInit = {}): Promise<any> {
  const get = !init.method || init.method.toUpperCase() === 'GET';
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(path.startsWith('http') ? path : BASE + path, { ...init, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers as any) } });
    if (get && attempt < 2 && [502, 503, 504].includes(r.status)) { await new Promise((ok) => setTimeout(ok, 800 * (attempt + 1))); continue; }   /* Autodesk gateway timeouts are usually gone a second later (reading only; a request that creates something is never repeated) */
    const text = await r.text(); let j: any = null; try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!r.ok) throw new ApiError(502, `Autodesk ${r.status} on ${path.split('?')[0]}: ${String(j?.developerMessage || j?.message || j?.reason || text).slice(0, 300)}`);
    return j;
  }
}

/** A call for a hub outside the US, with its region header. If Autodesk refuses the header (HTTP 400), the call is made once more without it (Autodesk then routes it by itself). */
export async function apsHub(token: string, path: string, headers: Record<string, string>): Promise<any> {
  if (!Object.keys(headers).length) return aps(token, path);
  try { return await aps(token, path, { headers }); } catch (e: any) { if (!/ 400 /.test(String(e.message))) throw e; return aps(token, path); }
}
/** Raw answer of Autodesk (status + first 1500 characters), for the Diagnose button. */
export async function apsRaw(token: string, path: string): Promise<string> {
  const r = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } }); const t = await r.text(); return `HTTP ${r.status}\n${t.slice(0, 1500)}`;
}
/** Raw answer of a POST to Autodesk (status + first 1500 characters), for the Diagnose button. */
export async function apsRawPost(token: string, path: string, body: unknown): Promise<string> {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); return `HTTP ${r.status}\n${t.slice(0, 1500)}`;
}
export const oneTimeBody = (projectId: string) => dcBody({ description: `${REQ_NAME} one time extract ${projectId}`, scheduleInterval: 'ONE_TIME', projectId });
// ---- account, requests, extracts
/** Every ACC hub (US, EU, …) that this Autodesk sign-in can see; the first one is the main hub. */
export async function findHubs(token: string): Promise<Hub[]> {
  const raw = ((await aps(token, '/project/v1/hubs')).data ?? []) as any[]; const hubs = pickHubs(raw);
  if (!hubs.length) throw new ApiError(400, `Autodesk shows no ACC hub to this app${raw.length ? ` (it only sees: ${raw.map((x) => x.attributes?.name ?? x.id).join(', ')})` : ''}. An ACC Account Admin must add this app's Client ID in Account Admin > Custom Integrations, and your Autodesk account must be a member of the ACC account.`);
  return hubs;
}
/** Remembers the hubs seen now. A new hub (for example the EU hub, once its admin adds the Client ID) is switched on automatically. */
export async function saveHubs(hubs: Hub[]) {
  for (const h of hubs) await q(`insert into acc_hubs(account_id,name,region,seen_at) values($1,$2,$3,now()) on conflict (account_id) do update set name=excluded.name, region=excluded.region, seen_at=now()`, [h.account_id, h.name, h.region]);
}
/** The hubs the portal works with, main hub first. With a token, Autodesk is asked again first, so a newly added hub appears without reconnecting. */
export async function activeHubs(token?: string): Promise<Hub[]> {
  if (token) { try { await saveHubs(await findHubs(token)); } catch { /* keep the hubs saved before */ } }
  const rows = await q<Hub>(`select account_id,name,region from acc_hubs where enabled order by (account_id is distinct from (select account_id from acc_connection where id=1)), (region<>'US'), name`);
  if (rows.length) return rows;
  const c = await one<{ account_id: string | null; hub_name: string | null }>('select account_id,hub_name from acc_connection where id=1');
  return c?.account_id ? [{ account_id: c.account_id, name: c.hub_name ?? '', region: 'US' }] : [];
}
/** The region of a hub (US when unknown). */
export const regionOf = async (accountId: string) => (await one<{ region: string }>('select region from acc_hubs where account_id=$1', [accountId]))?.region ?? 'US';
/** Which hub each known ACC project belongs to. */
export const hubMap = async () => new Map((await q<{ acc_project_id: string; account_id: string }>('select acc_project_id,account_id from acc_project_hubs')).map((r) => [r.acc_project_id, r.account_id]));
const rememberHub = async (accountId: string, ids: string[]) => { if (ids.length) await q(`insert into acc_project_hubs(acc_project_id,account_id,updated_at) select unnest($1::text[]), $2, now() on conflict (acc_project_id) do update set account_id=excluded.account_id, updated_at=now()`, [ids, accountId]); };
/** The hub of one ACC project: from what the portal remembers, otherwise by listing the projects of every hub. Falls back to the main hub. */
export async function accountOf(token: string, accProjectId: string): Promise<string> {
  const id = accProjectId.replace(/^b\./, ''); const known = (await hubMap()).get(id); if (known) return known;
  const hubs = await activeHubs(); for (const h of hubs) { try { if ((await listHubProjects(token, h.account_id, h.region)).some((p) => p.id === id)) return h.account_id; } catch { /* try the next hub */ } }
  if (!hubs[0]) throw new ApiError(400, 'ACC is not connected yet'); return hubs[0].account_id;
}
const dcBody = (extra: Record<string, unknown>) => ({ isActive: true, effectiveFrom: new Date().toISOString(), serviceGroups: ['all'], sendEmail: false, ...extra });
export interface HubProject { id: string; name: string }
/** Projects of the ACC account that the signed-in person can see (ids without the "b." prefix). */
export async function listHubProjects(token: string, accountId: string, region?: string): Promise<HubProject[]> {
  const headers = dmRegion(region ?? await regionOf(accountId));   /* EU hub: x-ads-region EMEA */
  const out: HubProject[] = []; let url: string | null = `/project/v1/hubs/b.${accountId}/projects?page[limit]=200`;
  for (let i = 0; url && i < 10; i++) { const r: any = await apsHub(token, url, headers); for (const p of r?.data ?? []) out.push({ id: String(p.id).replace(/^b\./, ''), name: p.attributes?.name ?? '' }); url = r?.links?.next?.href ?? null; }
  await rememberHub(accountId, out.map((p) => p.id));
  return out;
}
/** A daily request for ONE project (Project Admins may only extract their own projects). */
async function ensureProjectRequest(token: string, accountId: string, p: HubProject): Promise<string> {
  const desc = `${REQ_NAME} ${p.id}`; const base = `/data-connector/v1/accounts/${accountId}/requests`;
  const body = dcBody({ description: desc, scheduleInterval: 'DAY', reoccuringInterval: 1, effectiveTo: new Date(Date.now() + 365 * 86400000).toISOString() });   /* Autodesk requires an end date for a recurring request */
  let made; try { made = await aps(token, base, { method: 'POST', body: JSON.stringify({ ...body, projectId: p.id }) }); }
  catch (e: any) { if (!/ 400 /.test(String(e.message))) throw e; made = await aps(token, base, { method: 'POST', body: JSON.stringify({ ...body, projectIdList: [p.id] }) }); }
  if (!made?.id) throw new ApiError(502, 'Autodesk did not return the id of the new extract request');
  return made.id;
}
/** Every extract request of the account that the signed-in person can see (scheduled in ACC or created by the portal). Only reads. Note: Autodesk ignores a projectId filter here, so the caller filters. */
export async function listAllRequests(token: string, accountId: string): Promise<any[]> {
  const out: any[] = [];
  for (let off = 0; off < 1000; off += 100) { const r = await aps(token, `/data-connector/v1/accounts/${accountId}/requests?limit=100&offset=${off}`); const page = ((r?.results ?? r?.data ?? []) as any[]); out.push(...page); if (page.length < 100) break; }
  return out;
}
export const requestsOfProject = (all: any[], projectId: string): any[] => all.filter((r) => (r?.projectId === projectId || (Array.isArray(r?.projectIdList) && r.projectIdList.includes(projectId))) && r.isActive !== false).sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
export interface SetupResult { created: number; skipped: { name: string; reason: string }[]; message: string }
/** Creates (once) a daily extract request for every ACC project whose name starts with a portal project number, or that is already known. */
export async function setupRequests(token: string): Promise<SetupResult> {
  const rows = await q<{ acc_project_id: string; project_name: string; request_id: string | null; fresh: boolean }>(`select acc_project_id, project_name, request_id, ((request_id is not null and updated_at > now() - interval '300 days') or (request_id is null and last_error like 'You are not a Project Admin%' and updated_at > now() - interval '7 days')) as fresh from acc_requests where tracked order by project_name`);
  if (!rows.length) return { created: 0, skipped: [], message: 'No project is chosen yet. Press "Request extract now" and tick the projects you want to track.' };
  const skipped: SetupResult['skipped'] = []; let created = 0; let left = 0; let quota = false; const started = Date.now(); const queue = rows.filter((r) => !r.fresh);
  const hubOf = await hubMap(); const main = (await activeHubs())[0]?.account_id; if (!main) return { created: 0, skipped: [], message: 'ACC is not connected yet' };
  const work = async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      if (quota || Date.now() - started > 42000) { left++; continue; }   /* stay inside the server time limit; press Set up projects again for the rest */
      try { const id = await ensureProjectRequest(token, hubOf.get(r.acc_project_id) ?? main, { id: r.acc_project_id, name: r.project_name }); if (!r.request_id) created++; await q(`update acc_requests set request_id=$2, last_status='ready', last_error=null, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, id]); }
      catch (e: any) { if (/ 429 /.test(String(e.message))) { quota = true; left++; continue; }   /* Autodesk's daily limit: keep what is saved, try again tomorrow */
        const reason = /403|access level|Forbidden/i.test(String(e.message)) ? 'You are not a Project Admin of this project' : String(e.message).slice(0, 200); skipped.push({ name: r.project_name, reason }); await q(`update acc_requests set last_status='error', last_error=$2, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, reason]); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  const ok = rows.length - skipped.length - left;
  return { created, skipped, message: `${ok} of ${rows.length} tracked project(s) are set up for the daily import${left ? `; ${left} not done yet${quota ? " because Autodesk's daily request limit for your user was reached - press Set up projects again tomorrow" : ' (press Set up projects again)'}` : ''}${skipped.length ? `; skipped: ${skipped.map((x) => `${x.name} (${x.reason})`).join('; ')}` : ''}.` };
}
/** What exists in ACC for a project: a daily schedule, or only one-time extracts (with the date of the newest). */
const accInfo = (reqs: any[]): { acc: 'daily' | 'once' | null; accDate: string | null } => {
  if (!reqs.length) return { acc: null, accDate: null };
  const daily = reqs.some((r) => r.scheduleInterval && r.scheduleInterval !== 'ONE_TIME'); const d = reqs.map((r) => String(r.lastQueuedAt ?? r.createdAt ?? '')).sort().pop() ?? '';
  return { acc: daily ? 'daily' : 'once', accDate: d ? d.slice(0, 10) : null };
};
/** Every ACC project the signed-in person can see, with what the portal knows about it (for the project picker). */
export async function pickerProjects(token: string) {
  const hubs = await activeHubs(token); const hub: (HubProject & { hub: string; account_id: string })[] = []; let allReq: any[] = [];
  for (const h of hubs) { try { hub.push(...(await listHubProjects(token, h.account_id, h.region)).map((p) => ({ ...p, hub: hubLabel(h), account_id: h.account_id }))); } catch { continue; } try { allReq.push(...ofHub(await listAllRequests(token, h.account_id), h.account_id)); } catch { /* listing not allowed */ } }
  const nos = (await q<{ project_no: string }>(`select distinct project_no from projects where project_no is not null and project_no<>''`)).map((r) => r.project_no.toLowerCase());
  const st = new Map((await q<any>('select acc_project_id,tracked,request_id,once_request_id,last_status,last_error from acc_requests')).map((r: any) => [r.acc_project_id, r]));
  return hub.map((p) => { const l = p.name.toLowerCase(); const r: any = st.get(p.id); return { id: p.id, name: p.name, hub: p.hub, account_id: p.account_id, matches: nos.some((n) => l === n || l.startsWith(n + '-') || l.startsWith(n + ' ')), tracked: !!r?.tracked, daily: !!r?.request_id, requested: !!r?.once_request_id, error: r?.last_status === 'error' ? (r.last_error ?? 'error') : null, ...accInfo(requestsOfProject(allReq, p.id)) }; }).sort((x, y) => x.name.localeCompare(y.name));
}
/** Asks Autodesk for a fresh one-time extract of every set-up project. */
export async function requestNow(token: string): Promise<{ n: number; error?: string }> {
  const rows = await q<{ acc_project_id: string; project_name: string }>(`select acc_project_id,project_name from acc_requests where tracked and (once_request_id is null or last_status='imported') order by (once_request_id is null) desc, project_name`); let n = 0; let error: string | undefined;
  const hubOf = await hubMap(); const main = (await activeHubs())[0]?.account_id; if (!main) return { n: 0, error: 'ACC is not connected yet' };
  for (const r of rows) {
    try {
      const made = await aps(token, `/data-connector/v1/accounts/${hubOf.get(r.acc_project_id) ?? main}/requests`, { method: 'POST', body: JSON.stringify(oneTimeBody(r.acc_project_id)) });
      if (made?.id) await q(`update acc_requests set once_request_id=$2, last_status='requested', last_error=null, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, made.id]); n++;
    } catch (e: any) { const quota = / 429 /.test(String(e.message)); error = error ?? `${r.project_name}: ${String(e.message).slice(0, 300)}`;
      await q(`update acc_requests set last_status='error', last_error=$2, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, quota ? "Autodesk's daily request limit for your user was reached - try again tomorrow" : String(e.message).slice(0, 200)]);
      if (quota) break; }
  }
  return { n, error };
}
async function download(token: string, url: string): Promise<Buffer> {
  let r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, redirect: 'manual' });
  for (let i = 0; i < 4 && r.status >= 300 && r.status < 400 && r.headers.get('location'); i++) r = await fetch(r.headers.get('location')!, { redirect: 'manual' });   // signed link: no Authorization header
  if (!r.ok) throw new ApiError(502, `Download of the extract failed (${r.status})`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.subarray(0, 2).toString() === 'PK') return buf;
  try { const j = JSON.parse(buf.toString('utf8')); const u = j.signedUrl ?? j.signedURL ?? j.url ?? j.data?.url; if (typeof u === 'string' && u.startsWith('http')) { const r2 = await fetch(u); if (!r2.ok) throw new ApiError(502, `Download of the extract failed (${r2.status})`); return Buffer.from(await r2.arrayBuffer()); } } catch (e) { if (e instanceof ApiError) throw e; }
  throw new ApiError(502, 'Autodesk returned something that is not a zip file');
}

export interface SyncResult { status: 'imported' | 'up_to_date' | 'waiting'; message: string; projects?: number; more?: boolean }
/** Imports the newest finished extract of every set-up project (new ones only) and refreshes the statistics. Stops before the server time limit; the next run continues. */
/** Projects that have extraction data in ACC (a request of that project that has produced at least one job), newest extract first. Pure. */
export function extractedProjects(all: any[], names: Map<string, string>) {
  const by = new Map<string, { id: string; name: string; daily: boolean; date: string; requests: number }>();
  for (const r of all) {
    if (r?.isActive === false || !r?.lastQueuedAt) continue; const ids: string[] = [r.projectId, ...(Array.isArray(r.projectIdList) ? r.projectIdList : [])].filter(Boolean);
    for (const id of new Set(ids)) { const e = by.get(id) ?? by.set(id, { id, name: names.get(id) ?? id, daily: false, date: '', requests: 0 }).get(id)!; e.requests++; if (r.scheduleInterval && r.scheduleInterval !== 'ONE_TIME') e.daily = true; const d = String(r.lastQueuedAt).slice(0, 10); if (d > e.date) e.date = d; }
  }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}
/** Reads the account's requests and the hub's project names (read only) and lists the projects with extraction data. */
export async function detectExtracted(token: string, accountId: string, all?: any[]) {
  const reqs = all ?? await listAllRequests(token, accountId); let names = new Map<string, string>();
  try { names = new Map((await listHubProjects(token, accountId)).map((p) => [p.id, p.name])); } catch { /* names are optional */ }
  return extractedProjects(reqs, names);
}
/** The projects with extraction data in EVERY hub, each with its hub. A hub that cannot be read is reported in `problems`; the others still work. */
export async function detectAllHubs(token: string) {
  const projects: (ReturnType<typeof extractedProjects>[number] & { hub: string; account_id: string })[] = []; const problems: string[] = [];
  for (const h of await activeHubs(token)) {
    try { const all = ofHub(await listAllRequests(token, h.account_id), h.account_id);   /* only this hub's requests; the hub of each project comes from the hub's own project list */
      projects.push(...(await detectExtracted(token, h.account_id, all)).map((p) => ({ ...p, hub: hubLabel(h), account_id: h.account_id }))); }
    catch (e: any) { problems.push(`${hubLabel(h)}: ${String(e.message).slice(0, 200)}`); }
  }
  return { projects: projects.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)), problems };
}
/** Adds every project with extraction data to the tracked projects, so the daily import picks them up automatically. */
async function trackExtracted(token: string, accountId: string, all: any[]) {
  const found = await detectExtracted(token, accountId, all);
  for (const p of found) await q(`insert into acc_requests(acc_project_id,project_name,last_status,tracked,updated_at) values($1,$2,'selected',true,now()) on conflict (acc_project_id) do update set tracked=true, project_name=case when acc_requests.project_name is null or acc_requests.project_name = '' then excluded.project_name else acc_requests.project_name end`, [p.id, p.name]);
}
type ImportResult = { kind: 'waiting'; why: string; noRequests: boolean } | { kind: 'up' } | { kind: 'imported'; note: string | null };
/** Imports the newest finished extract of ONE tracked project from ONE hub. Throws when Autodesk refuses (a 404 means this hub does not have the project). */
async function importFrom(token: string, r: any, accountId: string, reqsOf: Map<string, any[]>, today: string): Promise<ImportResult> {
  let jobs: any[] = []; const seen: string[] = []; const reqs = requestsOfProject(reqsOf.get(accountId) ?? [], r.acc_project_id);
  const ids = [...new Set([...reqs.map((x) => x.id), r.once_request_id, r.request_id].filter(Boolean))].slice(0, 8);
  for (const rid of ids) {
    const jl = await aps(token, `/data-connector/v1/accounts/${accountId}/requests/${rid}/jobs?limit=5&sort=desc`); const all = (jl?.results ?? jl?.data ?? []) as any[];
    for (const j of all) seen.push(String(j.status ?? '?'));
    jobs.push(...all.filter((j) => /complete|success/i.test(String(j.status))));
  }
  jobs.sort((a, b) => String(b.completedAt ?? b.createdAt ?? '').localeCompare(String(a.completedAt ?? a.createdAt ?? '')));
  if (!jobs.length) return { kind: 'waiting', noRequests: !ids.length, why: !ids.length ? `${r.project_name}: no extract is scheduled in ACC for this project (a Project Admin must schedule one)` : seen.length ? `${r.project_name}: Autodesk job status ${[...new Set(seen)].join('/')}` : `${r.project_name}: scheduled in ACC, but no extract has finished yet` };
  if (jobs[0].id === r.last_job_id) return { kind: 'up' };
  /* Newest finished extract first. When its file can no longer be downloaded (Autodesk 404: the data has expired), the next older one is tried. */
  let zip: Buffer | null = null; let job: any = null; let doneAt = ''; let lastErr: any = null;
  for (const cand of jobs.slice(0, 4)) {
    if (cand.id === r.last_job_id) return { kind: 'up' };   /* nothing newer than what is already imported can be fetched */
    try {
      const listing = await aps(token, `/data-connector/v1/accounts/${accountId}/jobs/${cand.id}/data-listing`); const files = (listing?.results ?? listing?.data ?? listing ?? []) as any[]; const f = files.find((x) => /\.zip$/i.test(String(x.name ?? x))) ?? files[0];
      if (!f) throw new ApiError(502, 'The finished extract has no files');
      const direct = [f.signedUrl, f.signedURL, f.downloadUrl, f.url].find((u) => typeof u === 'string' && u.startsWith('http'));   /* some listings carry the download link themselves */
      zip = direct ? await download('', direct) : await download(token, `${BASE}/data-connector/v1/accounts/${accountId}/jobs/${cand.id}/data/${encodeURIComponent(f.name ?? f)}`);
      job = cand; doneAt = String(cand.completedAt ?? cand.createdAt ?? ''); break;
    } catch (e: any) { lastErr = e; if (!isNotFound(String(e?.message))) throw e; }
  }
  if (!zip || !job) { const when = String(jobs[0].completedAt ?? jobs[0].createdAt ?? '').slice(0, 10); throw new ApiError(502, `The finished extract${when ? ` of ${when}` : ''} can no longer be downloaded from ACC (${String(lastErr?.message ?? '404').slice(0, 80)}). Its data has probably expired: a Project Admin must run or schedule a new extract in ACC`); }
  const old = doneAt && Date.now() - Date.parse(doneAt) > 3 * 86400000;
  for (const s of summarizeZip(zip, today)) await q(`insert into acc_project_stats(acc_project_id,name,stats,synced_at) values($1,$2,$3,now()) on conflict (acc_project_id) do update set name=excluded.name, stats=excluded.stats, synced_at=now()`, [s.project_id, s.name, JSON.stringify(s)]);
  const note = old ? `Imported an OLD extract (${doneAt.slice(0, 10)}); schedule a daily extract in ACC to keep it current` : null;
  await q(`update acc_requests set last_job_id=$2, last_status='imported', last_error=$3, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, job.id, note]);
  return { kind: 'imported', note };
}
export async function syncNow(opts: { detect?: boolean; projects?: { id: string; name: string; account_id?: string }[] } = {}): Promise<SyncResult> {
  const started = Date.now(); const token = await accessToken();
  const hubs = await activeHubs(opts.detect ? token : undefined); const main = hubs[0]?.account_id; if (!main) throw new ApiError(400, 'ACC is not connected yet');   /* the daily run and "Import now" also look for new hubs */
  const reqsOf = new Map<string, any[]>(); const hubNotes: string[] = [];
  for (const h of hubs) {
    let all: any[] = []; try { all = ofHub(await listAllRequests(token, h.account_id), h.account_id); } catch (e: any) { if (hubs.length > 1) hubNotes.push(`${hubLabel(h)}: the extract requests could not be read (${String(e.message).slice(0, 120)})`); /* listing not allowed: the portal's own requests are still read */ }
    reqsOf.set(h.account_id, all); if (opts.detect) await trackExtracted(token, h.account_id, all);
  }
  for (const x of opts.projects ?? []) { await q(`insert into acc_requests(acc_project_id,project_name,last_status,tracked,updated_at) values($1,$2,'selected',true,now()) on conflict (acc_project_id) do update set tracked=true, project_name=excluded.project_name`, [x.id, x.name]); if (x.account_id && hubs.some((h) => h.account_id === x.account_id)) await rememberHub(x.account_id, [x.id]); }
  const hubOf = await hubMap();
  const ids = (opts.projects ?? []).map((x) => x.id);
  const rows = await q<any>(ids.length ? `select * from acc_requests where tracked and acc_project_id = any($1::text[]) order by project_name` : `select * from acc_requests where tracked order by (last_status='imported'), updated_at, project_name`, ids.length ? [ids] : []);
  if (!rows.length) { const m = 'No project with extraction data was found. In ACC, a Project Admin must schedule (or run) a Data Connector extract for the project.'; await q(`update acc_connection set last_status='waiting', last_error=$1, last_sync_at=now() where id=1`, [m]); return { status: 'waiting', message: m }; }
  let imported = 0, upToDate = 0, waiting = 0; const problems: string[] = [...hubNotes]; const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const queue = [...rows]; let more = false;
  const work = async () => {
  for (let r = queue.shift(); r; r = queue.shift()) {
    if (Date.now() - started > 45000) { more = true; break; }
    try {
      /* Try the project's hub first; when that hub does not know the project (404, or no extract request there), try the other hubs and remember the right one. */
      const primary = hubOf.get(r.acc_project_id) ?? main; let res: ImportResult | null = null; let err: any = null;
      for (const accountId of hubOrder(primary, hubs.map((h) => h.account_id))) {
        try { const x = await importFrom(token, r, accountId, reqsOf, today); if (x.kind === 'waiting' && x.noRequests && !res) { res = x; continue; } if (x.kind === 'waiting' && x.noRequests) continue; res = x; err = null; if (accountId !== primary) await rememberHub(accountId, [r.acc_project_id]); break; }
        catch (e: any) { if (!err) err = e; if (!isNotFound(String(e?.message))) break; }
      }
      if (!res || (res.kind === 'waiting' && res.noRequests && err)) throw err ?? new ApiError(502, 'No hub returned this project');
      if (res.kind === 'waiting') { waiting++; problems.push(res.why); await q(`update acc_requests set last_status='waiting', last_error=$2, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, res.why.slice(0, 300)]); continue; }
      if (res.kind === 'up') { upToDate++; continue; }
      if (res.note) problems.push(`${r.project_name}: ${res.note}`); imported++;
    } catch (e: any) { problems.push(`${r.project_name}: ${String(e.message).slice(0, 160)}`); await q(`update acc_requests set last_status='error', last_error=$2, updated_at=now() where acc_project_id=$1`, [r.acc_project_id, String(e.message).slice(0, 300)]); }
  }
  };
  await Promise.all([work(), work(), work(), work(), work()]);
  await q(`update projects p set acc_project_id=s.acc_project_id from acc_project_stats s where p.acc_project_id is null and p.project_no is not null and p.project_no<>'' and (lower(s.name)=lower(p.project_no) or lower(s.name) like lower(p.project_no)||'-%' or lower(s.name) like lower(p.project_no)||' %')`);
  const status = imported ? 'imported' : waiting && !upToDate ? 'waiting' : 'up_to_date';
  const message = `${imported} project(s) imported, ${upToDate} already up to date, ${waiting} with no finished extract yet${problems.length ? `. Problems: ${problems.join(' | ')}` : ''}${more ? '. More projects remain - press Import now again' : ''}.`;
  await q(`update acc_connection set last_status=$1, last_error=$2, last_sync_at=now() where id=1`, [status, problems.length ? problems.join(' | ').slice(0, 500) : null]);
  return { status, message, projects: imported, more };
}
