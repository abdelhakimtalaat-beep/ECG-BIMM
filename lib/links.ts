// Links to the portal used in e-mails, and the safe "go here after sign-in" path. Pure apart from reading the environment.

/** The public address of the portal (APP_URL, else the Vercel production domain), without a trailing slash; null when not configured. */
export function portalBase(env: Record<string, string | undefined> = process.env): string | null {
  const u = env.APP_URL || env.NEXT_PUBLIC_APP_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  return u ? u.replace(/\/+$/, '') : null;
}
/** Full link to a tab (path like '/vacations', optional query like { t: id }); null when the portal address is not configured. */
export function portalLink(path = '/', query?: Record<string, string | undefined>, env: Record<string, string | undefined> = process.env): string | null {
  const b = portalBase(env); if (!b) return null;
  const qs = Object.entries(query ?? {}).filter(([, v]) => v).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v!)}`).join('&');
  return `${b}${path.startsWith('/') ? path : '/' + path}${qs ? '?' + qs : ''}`;
}
/** Lines to append to a plain-text e-mail: a blank line and "Label: link" (nothing when there is no link). */
export const linkLines = (label: string, url: string | null): string[] => (url ? ['', `${label}: ${url}`] : []);

/** Where to go after signing in: only a path inside the portal (never another site, the login page or an API address). */
export function safeNext(next: string | null | undefined): string {
  const n = (next ?? '').trim();
  if (!n.startsWith('/') || n.startsWith('//') || n.includes('\\') || /[\u0000-\u001f]/.test(n) || /^\/(api|login|setup)(\/|\?|$)/.test(n)) return '/';
  return n.length > 300 ? '/' : n;
}
