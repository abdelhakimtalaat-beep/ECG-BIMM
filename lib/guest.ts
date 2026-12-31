// General access (one-time password sign-in, read only). Pure helpers; unit tested. No imports on purpose.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

export interface GuestCfg { enabled: boolean; tabs: string[]; domains: string[]; downloads: boolean; model?: boolean; trustReset?: string | null }   /* trustReset: remembered devices older than this are cancelled. downloads: may a guest download files / export? Off by default */
export const OTP_MINUTES = 10, OTP_MAX_ATTEMPTS = 5;

export const normalizeEmail = (e: unknown): string | null => { const s = String(e ?? '').trim().toLowerCase(); return s.length <= 200 && /^[^\s@,;<>()"']+@[^\s@,;<>()"']+\.[^\s@,;<>()"']{2,}$/.test(s) ? s : null; };
export const parseDomains = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map((d) => String(d).trim().toLowerCase().replace(/^@/, '')).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)))].slice(0, 50);
/** An empty domain list lets every e-mail address ask for a code. */
export const emailAllowed = (email: string, domains: string[]) => !domains.length || domains.some((d) => email.endsWith('@' + d));
/** A general-access guest may sign in with e-mail + password only when: general access is on, the e-mail domain is still allowed, the account is not blocked and he has created his own password (the first sign-in is always by one-time code). */
export const guestPasswordLoginOk = (cfg: { enabled: boolean; domains: string[] }, u: { email: string; active: boolean; guest_password_set: boolean }) => cfg.enabled && u.active && u.guest_password_set && emailAllowed(u.email.toLowerCase(), cfg.domains);
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const hashCode = (secret: string, email: string, code: string) => createHash('sha256').update(`${secret}|${email}|${code}`).digest('hex');
export const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Which API calls a guest may make. Anything not listed is refused (fail closed), so a guest can never reach administration,
 * HR files, imports, exports or any change. `tabs` = the tabs the Administrator enabled.
 */
const PREFIX_TABS: [string, string[]][] = [
  ['projects', ['/projects', '/', '/teams', '/acc-stats']], ['teams', ['/teams', '/tasks']], ['tasks', ['/tasks']], ['task-areas', ['/tasks']], ['reels', ['/reels', '/']], ['courses', ['/courses']], ['bim-tools', ['/bim-tools']],
  ['contacts', ['/contacts']], ['meetings', ['/meetings']], ['vacations', ['/vacations']], ['evaluations', ['/evaluation']], ['proposals', ['/proposals']], ['process', ['/process-map']],
  ['email-templates', ['/email-templates']], ['wishes', ['/wishes']], ['birthdays', ['/', '/org', '/contacts']], ['issues', ['/']], ['assignments', ['/projects', '/teams']],
  ['employees', ['/org', '/contacts', '/teams']], ['acc/assignees', ['/acc-stats']],
];
/** The exports a guest may use when downloads are allowed (they only read, and only for the tabs that are enabled). */
const EXPORT_TABS: Record<string, string[]> = { projects: ['/projects', '/teams'], reels: ['/reels'], workload: ['/teams', '/projects'] };
// A tab added to the menu (lib/navTree.ts) appears in the general-access list by itself. If that tab has its own API route, add the route here too, otherwise a guest sees the tab but its data is refused.
export function guestApiAllowed(method: string | null, path: string | null, tabs: string[], downloads = false, model = true): boolean {   /* model: may a guest open the 3D view of a project? (the Administrator switches it) */
  if (!method || !path) return false; const p = path.replace(/^\/api\//, '').replace(/\/+$/, '');
  if (p === 'auth/logout' || p === 'auth/guest-password') return method === 'POST';
  if (p === 'profile/photo') return method === 'GET' || method === 'POST' || method === 'DELETE';   /* his OWN optional photo */
  if (p === 'profile') return method === 'GET' || method === 'PUT';   /* every guest reads and saves his OWN profile (needed before he sends a ticket, an idea or a message) */
  if (downloads && method === 'POST') { const m = p.match(/^export\/(projects|reels|workload)$/); return !!m && EXPORT_TABS[m[1]].some((t) => tabs.includes(t)); }
  if (tabs.includes('/troubleshooting')) {   /* BIM Ticket: a guest sends tickets and follows his own (what he may do with a ticket is decided by the ticket rules, he can only reopen and add watchers) */
    if (p === 'tickets') return method === 'GET' || method === 'POST';
    if (p === 'tickets/image') return method === 'POST';
    if (/^tickets\/[0-9a-f-]{36}$/i.test(p)) return method === 'GET' || method === 'PATCH';
  }
  if (tabs.includes('/ai-tickets')) {   /* AI Tickets: a guest sends AI requests and follows his own (the ticket rules decide what he may do with each one) */
    if (p === 'ai-tickets' || p === 'ai-tickets/repository') return method === 'GET' || (p === 'ai-tickets' && method === 'POST');
    if (/^ai-tickets\/[0-9a-f-]{36}$/i.test(p)) return method === 'GET' || method === 'PATCH';
    if (/^ai-tickets\/[0-9a-f-]{36}\/files$/i.test(p)) return method === 'POST';
  }
  if (tabs.includes('/bim-tools')) {   /* BIM Tools: a guest reviews a tool, asks how to use it and proposes an update (the route checks who may do what) */
    if (/^bim-tools\/[0-9a-f-]{36}\/feedback$/i.test(p)) return method === 'GET' || method === 'POST' || method === 'DELETE';
    if (/^bim-tools\/[0-9a-f-]{36}\/feedback\/vote$/i.test(p)) return method === 'POST';
    if (p === 'bim-tools/dashboard') return method === 'GET';   /* download counts, no names; only the tools ticked for general access */
    if (/^bim-tools\/[0-9a-f-]{36}\/go$/i.test(p)) return method === 'GET';   /* opens a tool's download / guide link through the portal (profile check + history) */
  }
  if (tabs.includes('/wishes')) {   /* Wish list: a guest proposes ideas and votes on the ideas of other guests (the server shows him only guest ideas) */
    if (p === 'wishes') return method === 'GET' || method === 'POST';
    if (/^wishes\/[0-9a-f-]{36}\/vote$/i.test(p)) return method === 'POST';
  }
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (p === 'auth/me' || p === 'logo' || p === 'data') return true;
  if (!tabs.length) return false;
  if (p === 'acc/model') return model && (tabs.includes('/projects') || tabs.includes('/projects/map') || tabs.includes('/'));   /* the 3D model viewer of a project (not the model picker, which is acc/model/browse) */
  if (p === 'acc/locations') return tabs.includes('/projects/map');   /* map pins (GET only: the refresh is a POST and is refused above) */
  if (/^(projects|employees)\/[^/]+\/photo$/.test(p)) return true;
  if (p.startsWith('files/')) return tabs.some((t) => ['/projects', '/projects/map', '/projects/clients', '/', '/org', '/teams', '/contacts', '/troubleshooting', '/bim-tools', '/ai-tickets'].includes(t));
  if (p.startsWith('employees/')) return false;   /* HR data, CV and documents of an employee */
  const hit = PREFIX_TABS.find(([k]) => p === k || p.startsWith(k + '/'));
  return !!hit && hit[1].some((t) => tabs.includes(t));
}
