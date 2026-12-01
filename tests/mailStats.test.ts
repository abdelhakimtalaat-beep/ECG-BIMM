import test from 'node:test';
import assert from 'node:assert/strict';
import { pivot, periodLabel, periodStart, periods } from '../lib/mailStats.ts';
test('periods: Monday weeks and calendar months', () => {
  assert.equal(periodStart(new Date('2026-12-01T08:00:00Z'), 'week'), '2026-11-30'); assert.equal(periodStart(new Date('2026-11-29T23:00:00Z'), 'week'), '2026-11-23'); assert.equal(periodStart(new Date('2026-12-01T08:00:00Z'), 'month'), '2026-12-01');
  assert.deepEqual(periods(new Date('2026-12-01T08:00:00Z'), 'week', 3), ['2026-11-16', '2026-11-23', '2026-11-30']);
  assert.deepEqual(periods(new Date('2026-01-15T00:00:00Z'), 'month', 3), ['2025-11-01', '2025-12-01', '2026-01-01']);
  assert.equal(periods(new Date('2026-12-01T00:00:00Z'), 'week', 999).length, 60); assert.equal(periodLabel('2026-11-30', 'week'), '30 Nov'); assert.equal(periodLabel('2026-03-01', 'month'), 'Mar 2026');
});
test('pivot: counts per person and period, silent people included, sorted by total, then name', () => {
  const people = [{ id: '1', name: 'Zed', email: 'zed@ecgsa.com', category: 'bim_specialist' }, { id: '2', name: 'Ali', email: 'Ali@ecgsa.com', category: 'rd_engineer' }, { id: '3', name: 'Mona', email: 'mona@ecgsa.com', category: 'bim_coordinator' }];
  const r = pivot(people, [{ sender: 'ali@ecgsa.com', period: '2026-11-23', n: 3 }, { sender: 'ali@ecgsa.com', period: '2026-11-30', n: 2 }, { sender: 'zed@ecgsa.com', period: '2026-11-30', n: 5 }, { sender: 'zed@ecgsa.com', period: '2020-01-06', n: 9 }, { sender: 'x@other.com', period: '2026-11-30', n: 7 }], ['2026-11-23', '2026-11-30']);
  assert.deepEqual(r.rows.map((x) => [x.name, x.counts, x.total]), [['Ali', [3, 2], 5], ['Zed', [0, 5], 5], ['Mona', [0, 0], 0]]); assert.deepEqual(r.totals, [3, 7]); assert.equal(r.total, 10);
});
import { entryIds, parseCsv, parseMailRows } from '../lib/mailImport.ts';
test('import: Excel rows (dates, text dates), CSV, columns and errors', () => {
  const r = parseMailRows([['DateTimeReceived', 'Address'], [new Date(Date.UTC(2026, 11, 1, 8, 28, 4)), 'Ali@ecgsa.com'], ['12/1/2026 5:07:33 PM', '"Mona" <mona@ecgsa.com>'], [46000.5, 'zed@ecgsa.com'], ['bad', 'x@y.com'], [null, null]]);
  assert.deepEqual(r.entries.map((e) => [e.sender, e.local]), [['ali@ecgsa.com', '2026-12-01 08:28:04'], ['mona@ecgsa.com', '2026-12-01 17:07:33'], ['zed@ecgsa.com', '2025-12-09 12:00:00']]); assert.equal(r.skipped, 1);
  assert.equal(parseMailRows([['Received', 'From: (Address)'], ['25/11/2026 9:05 AM', 'a@ecgsa.com'], ['01/12/2026 12:10 AM', 'b@ecgsa.com']]).entries[1].local, '2026-12-01 00:10:00');   /* a day above 12 => day first */
  assert.match(parseMailRows([['DateTimeReceived', 'Sender'], ['12/1/2026 8:00 AM', 'Record']]).error!, /expand/); assert.match(parseMailRows([['Subject', 'Address'], ['x', 'a@b.com']]).error!, /DateTimeReceived/); assert.match(parseMailRows([['DateTimeReceived', 'Subject'], ['12/1/2026', 'x']]).error!, /sender/);
  assert.deepEqual(parseCsv('From: (Address),Received\r\n"a@ecgsa.com","12/1/2026, 8:00 AM"\r\n'), [['From: (Address)', 'Received'], ['a@ecgsa.com', '12/1/2026, 8:00 AM']]);
  assert.deepEqual(entryIds([{ sender: 'a@b.com', local: '2026-01-01 00:00:00' }, { sender: 'a@b.com', local: '2026-01-01 00:00:00' }, { sender: 'c@b.com', local: '2026-01-01 00:00:00' }]), ['x:a@b.com|2026-01-01 00:00:00|1', 'x:a@b.com|2026-01-01 00:00:00|2', 'x:c@b.com|2026-01-01 00:00:00|1']);
});
import { rateLevel, weeklyRate } from '../lib/mailStats.ts';
test('colour code: green >= 10 per week, orange 5 to under 10, red 4 or fewer', () => {
  assert.deepEqual([12, 10, 9.9, 5, 4.9, 4, 0].map(rateLevel), ['green', 'green', 'orange', 'orange', 'red', 'red', 'red']);
  assert.equal(weeklyRate(120, 'week', 12), 10); assert.equal(weeklyRate(5, 'week', 0), 5); assert.ok(Math.abs(weeklyRate(52, 'month', 3) - 52 / 13) < 1e-9);
});
