// Platform tabs an Administrator can enable per read-only user. Pure (no imports, so the tests can load it); unit tested.
// The portal menu lives HERE, in ONE place: the sidebar, the tabs of read-only users and the General access list are all built from NAV_TREE,
// so a tab added to NAV_TREE appears everywhere automatically.
export interface NavDef { href: string; label: string; short: string; tabLabel?: string; admin?: boolean }
export interface NavGroupDef { id: string; label: string; short: string; children: NavDef[] }
export const NAV_TREE: (NavDef | NavGroupDef)[] = [
  { href: '/', label: 'Executive Dashboard', short: 'Dashboard', tabLabel: 'Executive Dashboard' },
  { href: '/org', label: 'Department Organization Chart', short: 'Org Chart' },
  { id: 'projects', label: 'Projects', short: 'Projects', children: [
    { href: '/projects', label: 'Projects Portfolio', short: 'Portfolio' },
    { href: '/projects/clients', label: 'Clients', short: 'Clients' },
    { href: '/projects/map', label: 'Google Map', short: 'Google Map' },
    { href: '/projects/schedule', label: 'Time Schedule', short: 'Time Schedule' },
    { href: '/process-map', label: 'BIM Process Map', short: 'Process Map', tabLabel: 'BIM Process Map' },
    { href: '/acc-stats', label: 'ACC Statistics', short: 'ACC Statistics' },
    { href: '/teams', label: 'Projects Workload', short: 'Projects Workload' },
    { href: '/proposals', label: 'Proposals', short: 'Proposals' },
  ] },
  { id: 'bimmers', label: 'BIMMers', short: 'BIMMers', children: [
    { href: '/tasks', label: 'BIM Manager Tasks', short: 'Tasks' },
    { href: '/vacations', label: 'Vacations', short: 'Vacations' },
    { href: '/meetings', label: 'Meetings', short: 'Meetings' },
    { href: '/evaluation', label: 'Evaluation', short: 'Evaluation' },
  ] },
  { id: 'training', label: 'Training', short: 'Training', children: [
    { href: '/reels', label: 'Weekly BIM Reels Plan', short: 'BIM Reels', tabLabel: 'BIM Reels' },
    { href: '/courses', label: 'Internal Courses', short: 'Internal Courses' },
  ] },
  { href: '/bim-tools', label: 'BIM Tools', short: 'BIM Tools' },
  { href: '/contacts', label: 'Other Departments Contacts', short: 'Contacts' },
  { id: 'emails', label: 'Emails', short: 'Emails', children: [
    { href: '/mail-stats', label: 'E-mail Statistics', short: 'E-mail Stats', admin: true },   /* the Administrator only: never a tab to give to anybody else */
    { href: '/email-templates', label: 'Emails Template', short: 'Emails Template' },
  ] },
  { href: '/wishes', label: 'Wish List', short: 'Wish List' },
  { id: 'bim-tickets', label: 'BIM Tickets', short: 'BIM Tickets', children: [
    { href: '/troubleshooting', label: 'BIM Support', short: 'BIM Support', tabLabel: 'BIM Support' },
    { href: '/ai-tickets', label: 'New Idea', short: 'New Idea', tabLabel: 'New Idea' },
  ] },
];
export const isGroup = (n: NavDef | NavGroupDef): n is NavGroupDef => 'children' in n;
/** Every page of the menu, in menu order. */
export const navLeaves = (): NavDef[] => NAV_TREE.flatMap((n) => (isGroup(n) ? n.children : [n]));
// Built from the portal menu (lib/navTree.ts): a new tab added to the menu is available here, for restricted users and for General access, with no other change.
export const TAB_LIST: readonly { href: string; label: string }[] = navLeaves().filter((n) => !n.admin).map((n) => ({ href: n.href, label: n.tabLabel ?? n.short }));
/** Tabs that general access (one-time password sign-in) can never show. */
export const GUEST_EXCLUDED: readonly string[] = ['/admin'];
export const GUEST_TABS = TAB_LIST.filter((t) => !GUEST_EXCLUDED.includes(t.href));
export const TAB_HREFS: string[] = TAB_LIST.map((t) => t.href);
type U = { role: string; allowed_tabs?: string[] | null };
/** Only read-only (viewer) users can be limited to chosen tabs; everyone else sees every tab. `null` = all tabs. */
export const isTabRestricted = (u: U) => u.role === 'viewer' && Array.isArray(u.allowed_tabs);
export const canSeeTab = (u: U, href: string) => !isTabRestricted(u) || u.allowed_tabs!.includes(href);
export const tabOfPath = (path: string): string | null => { const t = [...TAB_HREFS].filter((h) => h !== '/').sort((a, b) => b.length - a.length).find((h) => path === h || path.startsWith(h + '/')); return t ?? (path === '/' ? '/' : null); };
export const firstAllowedTab = (u: U): string | null => TAB_LIST.find((t) => canSeeTab(u, t.href))?.href ?? null;
