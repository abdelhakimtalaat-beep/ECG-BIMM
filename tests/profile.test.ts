import test from 'node:test';
import assert from 'node:assert/strict';
import { BRANCHES, BUSINESS_UNIT_LIST, PROFILE_REQUIRED_FOR, cleanProfile, departmentsOf, missingFields, profileComplete, profileRequired, validateProfile } from '../lib/profile.ts';
import { guestApiAllowed } from '../lib/guest.ts';

const good = { full_name: '  Ahmed   Hassan ', business_unit: 'Engineering Business Unit', branch: 'Smart Village', department: 'HVAC', ext: '1234', mobile: '', serial_no: 'E-0457', position: 'Senior HVAC Engineer', graduation_year: '2012' };

test('lists from ECG_Departments.xlsx and the branch list', () => {
  assert.equal(BUSINESS_UNIT_LIST.length, 7); assert.ok(BUSINESS_UNIT_LIST.includes('Projects Control'));
  assert.deepEqual(departmentsOf('Construction Services Business Unit'), ['Projects Management', 'Projects Support', 'Technical Office']);
  assert.ok(departmentsOf('Projects Control').includes('BIM Management')); assert.deepEqual(departmentsOf('Nope'), []);
  for (const bu of BUSINESS_UNIT_LIST) for (const d of departmentsOf(bu)) assert.equal(d, d.trim(), `${bu}: "${d}" has extra spaces`);
  assert.deepEqual([...BRANCHES], ['Nasr City', 'Smart Village', 'Alexandria', 'Assiut', 'KSA', 'Qatar', 'UAE', 'Kuwait']);
});
test('a full profile is valid; the mobile number is the only optional field', () => {
  const p = cleanProfile(good); assert.equal(p.full_name, 'Ahmed Hassan'); assert.equal(p.mobile, null); assert.equal(p.graduation_year, 2012);
  assert.equal(validateProfile(p, 2026), null); assert.equal(profileComplete(p, 2026), true); assert.deepEqual(missingFields(p, 2026), []);
  assert.equal(validateProfile(cleanProfile({ ...good, mobile: '+20 100 000 0000' }), 2026), null);
  for (const k of ['full_name', 'business_unit', 'branch', 'department', 'ext', 'serial_no', 'position', 'graduation_year'] as const) {
    const p2 = cleanProfile({ ...good, [k]: '' }); assert.notEqual(validateProfile(p2, 2026), null, k); assert.equal(profileComplete(p2, 2026), false, k);
  }
  assert.deepEqual(missingFields({}, 2026), ['Name', 'Business Unit', 'Branch', 'Department', 'Ext. Number', 'Serial No.', 'Position', 'Graduation year']);
});
test('the department must belong to the chosen business unit; lists are respected', () => {
  assert.equal(validateProfile(cleanProfile({ ...good, department: 'Architecture' }), 2026), 'Select your Department');   // Architecture belongs to another unit
  assert.equal(validateProfile(cleanProfile({ ...good, branch: 'Cairo' }), 2026), 'Select your Branch');
  assert.equal(validateProfile(cleanProfile({ ...good, business_unit: 'Something' }), 2026), 'Select your Business Unit');
  assert.equal(validateProfile(cleanProfile({ ...good, business_unit: 'Projects Control', department: 'BIM Management' }), 2026), null);
});
test('number fields', () => {
  assert.match(validateProfile(cleanProfile({ ...good, ext: 'abc' }), 2026)!, /digits/); assert.match(validateProfile(cleanProfile({ ...good, mobile: 'call me' }), 2026)!, /mobile/);
  assert.match(validateProfile(cleanProfile({ ...good, graduation_year: '12' }), 2026)!, /4 digits/); assert.match(validateProfile(cleanProfile({ ...good, graduation_year: '2031' }), 2026)!, /between 1950 and 2026/);
  assert.match(validateProfile(cleanProfile({ ...good, graduation_year: '1900' }), 2026)!, /between/);
});
test('who must complete the profile', () => {
  assert.equal(PROFILE_REQUIRED_FOR, 'guests'); assert.equal(profileRequired({ is_guest: true }), true); assert.equal(profileRequired({ is_guest: false }), false); assert.equal(profileRequired({}), false);
});
test('every guest may read and save his own profile, whatever tabs are enabled', () => {
  assert.equal(guestApiAllowed('GET', '/api/profile', []), true); assert.equal(guestApiAllowed('PUT', '/api/profile', []), true);
  assert.equal(guestApiAllowed('DELETE', '/api/profile', ['/troubleshooting']), false); assert.equal(guestApiAllowed('POST', '/api/profile', []), false);
  assert.equal(guestApiAllowed('GET', '/api/profile/abc', []), false);
});
