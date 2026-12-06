// ACC hubs (for example a US hub and an EU hub). Pure (no imports, so the tests can load it); unit tested.
// One Autodesk sign-in sees every hub its user belongs to. Each ACC project belongs to exactly one hub.

export interface Hub { account_id: string; name: string; region: string }

/** The ACC hubs in Autodesk's GET /project/v1/hubs answer. ACC / BIM 360 hubs have ids that start with "b." ("a." hubs are Fusion hubs, which have no Data Connector).
 *  Account hubs come first, then by region (US before the others), then by name, so the first one is a stable "main" hub. */
export function pickHubs(data: any[] | null | undefined): Hub[] {
  const seen = new Set<string>(); const out: (Hub & { account: boolean })[] = [];
  for (const h of data ?? []) {
    const id = String(h?.id ?? ''); if (!id.startsWith('b.')) continue; const account_id = id.slice(2); if (!account_id || seen.has(account_id)) continue; seen.add(account_id);
    out.push({ account_id, name: String(h?.attributes?.name ?? '').trim() || account_id, region: normRegion(h?.attributes?.region), account: String(h?.attributes?.extension?.type ?? '').includes('Account') });
  }
  out.sort((a, b) => Number(b.account) - Number(a.account) || Number(b.region === 'US') - Number(a.region === 'US') || a.name.localeCompare(b.name));
  return out.map(({ account: _a, ...h }) => h);
}
/** Autodesk's region codes: US (default), EMEA, AUS, CAN, DEU, GBR, IND, JPN. Anything unknown counts as US. Older answers may say "EU" or "APAC". */
export function normRegion(r: unknown): string {
  const v = String(r ?? '').trim().toUpperCase();
  if (v === 'EU' || v === 'EUROPE') return 'EMEA'; if (v === 'APAC') return 'AUS';
  return ['US', 'EMEA', 'AUS', 'CAN', 'DEU', 'GBR', 'IND', 'JPN'].includes(v) ? v : 'US';
}
/** The region header for the Data Management API (hubs, projects, folders, files). Nothing for a US hub: requests without it go to the US. */
export const dmRegion = (region: string | null | undefined): Record<string, string> => { const r = normRegion(region); return r === 'US' ? {} : { 'x-ads-region': r }; };
/** The region header for the ACC Account Admin API (project addresses). */
export const adminRegion = (region: string | null | undefined): Record<string, string> => { const r = normRegion(region); return r === 'US' ? {} : { Region: r }; };
/** A short label for a hub in lists: its name, plus the region when it is not the US. */
export const hubLabel = (h: Pick<Hub, 'name' | 'region'>) => normRegion(h.region) === 'US' ? h.name : `${h.name} (${normRegion(h.region) === 'EMEA' ? 'EU' : normRegion(h.region)})`;


/** True when Autodesk says the stored refresh token itself is no longer valid (only then is "Sign in again" shown). Network errors and Autodesk outages are not. */
export const isDeadToken = (msg: string) => /invalid|expired|revoked|invalid_grant/i.test(msg) && !/timeout|aborted|fetch failed|ECONN|\b5\d\d\b/i.test(msg);

/** The requests that belong to this hub. Autodesk may also list requests of the user's other hubs; a request that names no account is kept. */
export const ofHub = (all: any[], accountId: string) => all.filter((r) => !r?.accountId || String(r.accountId).replace(/^b\./, '') === accountId);
/** The hubs to try for a project: its own hub first, then the others. */
export const hubOrder = (primary: string, all: string[]) => [primary, ...all.filter((a) => a !== primary)];
/** Autodesk answered "not found" (wrong hub for this project). */
export const isNotFound = (msg: string) => /\b404\b|not found|does not exist/i.test(msg);
