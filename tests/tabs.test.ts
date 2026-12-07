import test from 'node:test';
import assert from 'node:assert/strict';
import { canSeeTab, firstAllowedTab, isTabRestricted, tabOfPath, TAB_LIST } from '../lib/tabs.ts';
test('tabs', () => {
  assert.equal(canSeeTab({ role: 'viewer', allowed_tabs: null }, '/org'), true);
  const v = { role: 'viewer', allowed_tabs: ['/projects', '/meetings'] };
  assert.ok(isTabRestricted(v)); assert.equal(canSeeTab(v, '/projects'), true); assert.equal(canSeeTab(v, '/contacts'), false);
  assert.equal(canSeeTab({ role: 'admin', allowed_tabs: ['/projects'] }, '/contacts'), true);
  assert.equal(firstAllowedTab(v), '/projects'); assert.equal(firstAllowedTab({ role: 'viewer', allowed_tabs: [] }), null);
  assert.equal(tabOfPath('/projects/abc'), '/projects'); assert.equal(tabOfPath('/process-map'), '/process-map'); assert.equal(tabOfPath('/'), '/'); assert.equal(tabOfPath('/admin'), null);
  assert.equal(TAB_LIST.length, 21);
});
import { GUEST_TABS, NAV_TREE, TAB_HREFS, isGroup } from '../lib/tabs.ts';
import { guestApiAllowed } from '../lib/guest.ts';
test('tab lists are built from the menu (a new menu tab appears everywhere), the admin-only tab is never offered', () => {
  const leaves = NAV_TREE.flatMap((n) => (isGroup(n) ? n.children : [n]));
  assert.deepEqual(TAB_LIST.map((t) => t.href), leaves.filter((l) => !l.admin).map((l) => l.href)); assert.ok(!TAB_HREFS.includes('/mail-stats') && leaves.some((l) => l.href === '/mail-stats' && l.admin));
  assert.ok(GUEST_TABS.some((t) => t.href === '/troubleshooting')); assert.ok(!GUEST_TABS.some((t) => t.href === '/admin' || t.href === '/mail-stats')); assert.equal(GUEST_TABS.length, TAB_LIST.length);
  assert.ok(new Set(leaves.map((l) => l.href)).size === leaves.length);   /* no tab twice */
  assert.equal(TAB_LIST.find((t) => t.href === '/')!.label, 'Executive Dashboard'); assert.equal(TAB_LIST.find((t) => t.href === '/reels')!.label, 'BIM Reels');
});
test('general access downloads: exports only when allowed and only for the enabled tabs', () => {
  const t = ['/projects', '/reels'];
  assert.equal(guestApiAllowed('POST', '/api/export/projects', t), false); assert.equal(guestApiAllowed('POST', '/api/export/projects', t, false), false);
  assert.equal(guestApiAllowed('POST', '/api/export/projects', t, true), true); assert.equal(guestApiAllowed('POST', '/api/export/reels', t, true), true);
  assert.equal(guestApiAllowed('POST', '/api/export/workload', ['/reels'], true), false); assert.equal(guestApiAllowed('POST', '/api/export/projects', [], true), false);
  assert.equal(guestApiAllowed('POST', '/api/export/other', t, true), false); assert.equal(guestApiAllowed('POST', '/api/tasks', t, true), false); assert.equal(guestApiAllowed('PUT', '/api/projects', t, true), false);
  assert.equal(guestApiAllowed('GET', '/api/projects', t, true), true);
});

test('general access BIM Ticket: a guest sends tickets and follows his own, nothing more', () => {
  const on = ['/troubleshooting'], id = '0b2f3c4d-1111-4222-8333-444455556666';
  assert.ok(guestApiAllowed('GET', '/api/tickets', on) && guestApiAllowed('POST', '/api/tickets', on) && guestApiAllowed('POST', '/api/tickets/image', on) && guestApiAllowed('GET', `/api/tickets/${id}`, on) && guestApiAllowed('PATCH', `/api/tickets/${id}`, on));
  assert.ok(!guestApiAllowed('DELETE', `/api/tickets/${id}`, on) && !guestApiAllowed('PUT', '/api/tickets', on) && !guestApiAllowed('PATCH', '/api/tickets', on) && !guestApiAllowed('POST', `/api/tickets/${id}`, on));
  assert.ok(!guestApiAllowed('GET', '/api/tickets', ['/projects']) && !guestApiAllowed('POST', '/api/tickets', []) && !guestApiAllowed('POST', '/api/tickets/image', ['/projects']));   /* tab not ticked */
  assert.ok(guestApiAllowed('GET', '/api/files/abc', on) && guestApiAllowed('GET', '/api/data', on) && !guestApiAllowed('GET', '/api/ticket-reviewers', on));
});

import { guestPasswordLoginOk } from '../lib/guest.ts';
test('general access password: a guest signs in with a password only after he created one, while access is on, and the domain is still allowed', () => {
  const cfg = { enabled: true, domains: ['ecgsa.com'] }, u = { email: 'Ali@ECGSA.com', active: true, guest_password_set: true };
  assert.equal(guestPasswordLoginOk(cfg, u), true);
  assert.equal(guestPasswordLoginOk(cfg, { ...u, guest_password_set: false }), false);   /* first sign-in is always by code */
  assert.equal(guestPasswordLoginOk({ ...cfg, enabled: false }, u), false); assert.equal(guestPasswordLoginOk(cfg, { ...u, active: false }), false);
  assert.equal(guestPasswordLoginOk({ ...cfg, domains: ['other.com'] }, u), false); assert.equal(guestPasswordLoginOk({ enabled: true, domains: [] }, u), true);
  assert.ok(guestApiAllowed('POST', '/api/auth/guest-password', []) && !guestApiAllowed('GET', '/api/auth/guest-password', []));
});

test('general access wish list: a guest reads, proposes and votes, nothing else', () => {
  const on = ['/wishes'], id = '0b2f3c4d-1111-4222-8333-444455556666';
  assert.ok(guestApiAllowed('GET', '/api/wishes', on) && guestApiAllowed('POST', '/api/wishes', on) && guestApiAllowed('POST', `/api/wishes/${id}/vote`, on));
  assert.ok(!guestApiAllowed('PATCH', `/api/wishes/${id}`, on) && !guestApiAllowed('DELETE', `/api/wishes/${id}`, on) && !guestApiAllowed('POST', '/api/wishes', ['/projects']) && !guestApiAllowed('POST', `/api/wishes/${id}/vote`, ['/projects']));
});

test('general access 3D view: the model is served to a guest only when the Administrator switched it on', () => {
  const t = ['/projects'];
  assert.equal(guestApiAllowed('GET', '/api/acc/model', t), true); assert.equal(guestApiAllowed('GET', '/api/acc/model', t, false, true), true);
  assert.equal(guestApiAllowed('GET', '/api/acc/model', t, false, false), false); assert.equal(guestApiAllowed('GET', '/api/acc/model', ['/'], true, false), false);
  assert.equal(guestApiAllowed('GET', '/api/acc/model/browse', t, false, true), false);   /* choosing a model is never for a guest */
  assert.equal(guestApiAllowed('GET', '/api/projects', t, false, false), true);   /* the rest of the projects tab is untouched */
});
