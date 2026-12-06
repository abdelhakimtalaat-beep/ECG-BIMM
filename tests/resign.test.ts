import test from 'node:test';
import assert from 'node:assert/strict';
import { isResigned, lastDayError, onChart, resignDateError } from '../lib/resign.ts';

const e = (id: string, reports_to: string | null, resigned_at: string | null = null) => ({ id, reports_to, resigned_at });

test('resigned employees leave the chart; their reports move up to the next manager on the chart', () => {
  const all = [e('dm', null), e('m1', 'dm', '2026-11-30'), e('c1', 'm1'), e('m2', 'dm'), e('c2', 'm2'), e('x', 'm1', '2026-10-01'), e('c3', 'x')];
  const shown = onChart(all);
  assert.deepEqual(shown.map((p) => p.id), ['dm', 'c1', 'm2', 'c2', 'c3']);
  assert.equal(shown.find((p) => p.id === 'c1')!.reports_to, 'dm'); assert.equal(shown.find((p) => p.id === 'c3')!.reports_to, 'dm');   // two resigned levels up
  assert.equal(shown.find((p) => p.id === 'c2')!.reports_to, 'm2');
  assert.equal(all.find((p) => p.id === 'c1')!.reports_to, 'm1');   // the original data is not changed
});
test('a resigned person at the top or a loop does not break the chart', () => {
  assert.deepEqual(onChart([e('top', null, '2026-01-01'), e('a', 'top')]).map((p) => [p.id, p.reports_to]), [['a', null]]);
  assert.deepEqual(onChart([e('p', 'q', '2026-01-01'), e('q', 'p', '2026-01-01'), e('a', 'p')]).map((p) => [p.id, p.reports_to]), [['a', null]]);
  assert.equal(isResigned({ resigned_at: '2026-12-01' }), true); assert.equal(isResigned({ resigned_at: null }), false); assert.equal(isResigned({}), false);
});
test('resignation date', () => {
  assert.equal(resignDateError('2026-12-06', '2026-12-06'), null); assert.equal(resignDateError('2027-02-01', '2026-12-06'), null);
  assert.match(resignDateError('', '2026-12-06')!, /Enter/); assert.match(resignDateError('06/12/2026', '2026-12-06')!, /Enter/);
  assert.match(resignDateError('2028-01-01', '2026-12-06')!, /one year/); assert.match(resignDateError('1980-01-01', '2026-12-06')!, /early/);
});
test('last working day', () => {
  assert.equal(lastDayError('2026-12-31', '2026-12-06', '2026-12-06'), null); assert.equal(lastDayError('2026-12-06', '2026-12-06', '2026-12-06'), null);
  assert.match(lastDayError('', '2026-12-06', '2026-12-06')!, /Enter/); assert.match(lastDayError('31/12/2026', '2026-12-06', '2026-12-06')!, /Enter/);
  assert.match(lastDayError('2026-12-05', '2026-12-06', '2026-12-06')!, /before/); assert.match(lastDayError('2028-01-01', '2026-12-06', '2026-12-06')!, /one year/);
});
