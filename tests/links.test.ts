import test from 'node:test';
import assert from 'node:assert/strict';
import { linkLines, portalBase, portalLink, safeNext } from '../lib/links.ts';

test('portal links: APP_URL first, then Vercel domain, none when unset', () => {
  assert.equal(portalBase({ APP_URL: 'https://ecgbim.com/' }), 'https://ecgbim.com'); assert.equal(portalBase({ VERCEL_PROJECT_PRODUCTION_URL: 'x.vercel.app' }), 'https://x.vercel.app'); assert.equal(portalBase({}), null);
  assert.equal(portalLink('/vacations', undefined, { APP_URL: 'https://ecgbim.com' }), 'https://ecgbim.com/vacations'); assert.equal(portalLink('tasks', { t: 'a b', x: undefined }, { APP_URL: 'https://ecgbim.com' }), 'https://ecgbim.com/tasks?t=a%20b'); assert.equal(portalLink('/tasks', undefined, {}), null);
  assert.deepEqual(linkLines('Open Tasks', 'https://e.com/tasks'), ['', 'Open Tasks: https://e.com/tasks']); assert.deepEqual(linkLines('Open', null), []);
});
test('sign-in return path: only portal pages', () => {
  assert.equal(safeNext('/vacations'), '/vacations'); assert.equal(safeNext('/ai-tickets?t=abc'), '/ai-tickets?t=abc');
  for (const bad of [null, '', 'https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '/api/users', '/login', '/setup?x=1', 'vacations', '/a\nb']) assert.equal(safeNext(bad), '/', String(bad));
});
