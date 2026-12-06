import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTool, compareVersions, fileSizeText, latestOf, newestFirst, toolFileOk } from '../lib/bimTools.ts';
import { TAB_HREFS } from '../lib/tabs.ts';
import { guestApiAllowed } from '../lib/guest.ts';

const good = { name: ' Sheet Maker ', software: ['Revit', 'Revit', 'Nope'], software_versions: '2023 to 2026', brief: 'Makes sheets', tutorial: '', tutorial_url: 'https://youtu.be/abcdefghijk', versions: [{ version: '1.0', released: '2026-01-05', notes: '', file_url: '' }, { id: '8b3f5d4e-0f6c-4c53-9d2a-6a1f2a9b7c11', version: '1.1', keep_file: false }] };
test('a tool is checked and tidied', () => {
  const r = cleanTool(good); assert.ok(r.ok && r.tool); const tool = r.tool!;
  assert.equal(tool.name, 'Sheet Maker'); assert.deepEqual(tool.software, ['Revit']); assert.equal(tool.tutorial, null); assert.equal(tool.versions[0].file_url, null); assert.equal(tool.versions[0].keep_file, true); assert.equal(tool.versions[1].keep_file, false);
});
test('a tool needs a name, software and valid links, dates and versions', () => {
  const bad = (p: object) => { const r = cleanTool({ ...good, ...p }); return r.ok ? null : r.error; };
  assert.match(bad({ name: ' ' })!, /name/); assert.match(bad({ software: [] })!, /software/); assert.match(bad({ software: ['Nope'] })!, /software/);
  assert.match(bad({ tutorial_url: 'ftp://x' })!, /tutorial link/); assert.match(bad({ versions: [{ version: '' }] })!, /version number/);
  assert.match(bad({ versions: [{ version: '1.0' }, { version: '1.0' }] })!, /twice/); assert.match(bad({ versions: [{ version: '1', released: '31/12/2026' }] })!, /date/);
  assert.match(bad({ versions: [{ version: '1', file_url: 'javascript:alert(1)' }] })!, /download link/); assert.match(bad({ versions: [{ id: 'x', version: '1' }] })!, /Invalid/);
  assert.match(bad({ brief: 'x'.repeat(2001) })!, /brief/);
  assert.equal(bad({ versions: [] }), null);
});
test('setup file types', () => {
  for (const n of ['Setup.EXE', 'tool.msi', 'a.zip', 'x.addin', 'p.bundle']) assert.equal(toolFileOk(n), true, n);
  for (const n of ['a.html', 'b.svg', 'c.js', 'd.bat', 'noext', 'e.php', 'f.exe.html']) assert.equal(toolFileOk(n), false, n);
});
test('versions sort naturally and the newest is the latest', () => {
  assert.equal(compareVersions('1.10', '1.9'), 1); assert.equal(compareVersions('v2.0', '2.0.0'), -1); assert.equal(compareVersions('2.0', '2.0'), 0); assert.equal(compareVersions('1.0.0', '1.0.0-beta') > 0 || compareVersions('1.0.0', '1.0.0-beta') < 0, true);
  const v = [{ version: '1.9' }, { version: '1.10' }, { version: '1.2' }]; assert.deepEqual(newestFirst(v).map((x) => x.version), ['1.10', '1.9', '1.2']); assert.equal(latestOf(v)!.version, '1.10'); assert.equal(latestOf([]), null);
  assert.equal(fileSizeText(2048), '2 KB'); assert.equal(fileSizeText(3 * 1024 * 1024), '3.0 MB'); assert.equal(fileSizeText(null), '');
});
test('BIM Tools is a tab and general access can reach it only when the tab is enabled', () => {
  assert.ok(TAB_HREFS.includes('/bim-tools'));
  assert.equal(guestApiAllowed('GET', '/api/bim-tools', ['/bim-tools']), true); assert.equal(guestApiAllowed('GET', '/api/bim-tools', ['/courses']), false);
  assert.equal(guestApiAllowed('POST', '/api/bim-tools', ['/bim-tools']), false); assert.equal(guestApiAllowed('PUT', '/api/bim-tools/8b3f5d4e-0f6c-4c53-9d2a-6a1f2a9b7c11', ['/bim-tools']), false);
  assert.equal(guestApiAllowed('GET', '/api/files/8b3f5d4e-0f6c-4c53-9d2a-6a1f2a9b7c11', ['/bim-tools']), true);
});
