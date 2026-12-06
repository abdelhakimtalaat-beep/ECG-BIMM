import test from 'node:test';
import assert from 'node:assert/strict';
import { adminRegion, dmRegion, hubLabel, normRegion, pickHubs } from '../lib/accHubs.ts';

const hub = (id: string, name: string, region?: string, type = 'hubs:autodesk.bim360:Account') => ({ id, attributes: { name, region, extension: { type } } });

test('pickHubs keeps every ACC hub (US and EU), main hub first', () => {
  const h = pickHubs([hub('a.fusion1', 'Fusion team', 'US', 'hubs:autodesk.core:Hub'), hub('b.eu-1', 'ECG Europe', 'EMEA'), hub('b.us-1', 'ECG', 'US')]);
  assert.deepEqual(h, [{ account_id: 'us-1', name: 'ECG', region: 'US' }, { account_id: 'eu-1', name: 'ECG Europe', region: 'EMEA' }]);
});
test('pickHubs: account hubs before others, no duplicates, missing name or region', () => {
  const h = pickHubs([hub('b.x', 'Other', 'US', 'hubs:something'), hub('b.y', '', undefined), hub('b.y', 'dup', 'US')]);
  assert.deepEqual(h.map((x) => x.account_id), ['y', 'x']); assert.equal(h[0].name, 'y'); assert.equal(h[0].region, 'US');
  assert.deepEqual(pickHubs(null), []); assert.deepEqual(pickHubs([hub('a.only', 'Fusion')]), []);
});
test('regions', () => {
  assert.equal(normRegion('emea'), 'EMEA'); assert.equal(normRegion('EU'), 'EMEA'); assert.equal(normRegion('APAC'), 'AUS'); assert.equal(normRegion(undefined), 'US'); assert.equal(normRegion('mars'), 'US');
  assert.deepEqual(dmRegion('US'), {}); assert.deepEqual(dmRegion(null), {}); assert.deepEqual(dmRegion('EMEA'), { 'x-ads-region': 'EMEA' });
  assert.deepEqual(adminRegion('US'), {}); assert.deepEqual(adminRegion('emea'), { Region: 'EMEA' });
  assert.equal(hubLabel({ name: 'ECG', region: 'US' }), 'ECG'); assert.equal(hubLabel({ name: 'ECG Europe', region: 'EMEA' }), 'ECG Europe (EU)'); assert.equal(hubLabel({ name: 'ECG AU', region: 'AUS' }), 'ECG AU (AUS)');
});
test('isDeadToken: only a refused refresh token asks the admin to sign in again', async () => {
  const { isDeadToken } = await import('../lib/accHubs.ts');
  assert.equal(isDeadToken('Autodesk sign-in failed: The refresh token is invalid or expired.'), true);
  assert.equal(isDeadToken('Autodesk sign-in failed: invalid_grant'), true);
  assert.equal(isDeadToken('The operation was aborted due to timeout'), false); assert.equal(isDeadToken('fetch failed'), false);
  assert.equal(isDeadToken('Autodesk sign-in failed: 503'), false); assert.equal(isDeadToken('Autodesk sign-in failed: 500 invalid response'), false);
});
