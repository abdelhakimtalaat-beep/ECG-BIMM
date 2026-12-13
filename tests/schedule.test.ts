import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, barBox, buildNew, dateOk, datesError, delayDays, groupRows, monthTicks, percentDone, rangeOf, stagesFor, statusOf, type Act } from '../lib/schedule.ts';

const A = (o: Partial<Act> = {}): Act => ({ id: 'a', content_id: 'b1', stage: 'IFC', activity: 'BIM Review', is_custom: false, planned_start: null, planned_end: null, actual_start: null, actual_end: null, note: null, ...o });

test('dates', () => {
  assert.equal(dateOk('2026-02-28'), true); assert.equal(dateOk('2026-02-30'), false); assert.equal(dateOk('26-1-1'), false); assert.equal(dateOk('1999-01-01'), false);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(datesError({}), null); assert.match(datesError({ planned_start: '2026-05-10', planned_end: '2026-05-01' })!, /Planned finish/);
  assert.match(datesError({ actual_start: '2026-05-10', actual_end: '2026-05-01' })!, /Actual finish/); assert.match(datesError({ actual_end: '2026-05-01' })!, /actual start/i); assert.match(datesError({ planned_start: 'x' })!, /not a valid/);
  assert.equal(datesError({ planned_start: '2026-05-01', planned_end: '2026-05-01' }), null);
});
test('status and delay', () => {
  const t = '2026-06-10';
  assert.equal(statusOf(A({ planned_start: '2026-06-20' }), t), 'Not started'); assert.equal(statusOf(A({ planned_start: '2026-06-01' }), t), 'Starting late');
  assert.equal(statusOf(A({ planned_end: '2026-06-30', actual_start: '2026-06-02' }), t), 'In progress'); assert.equal(statusOf(A({ planned_end: '2026-06-05', actual_start: '2026-06-02' }), t), 'Delayed');
  assert.equal(statusOf(A({ planned_end: '2026-06-05', actual_start: '2026-06-02', actual_end: '2026-06-05' }), t), 'Completed'); assert.equal(statusOf(A({ planned_end: '2026-06-05', actual_start: '2026-06-02', actual_end: '2026-06-08' }), t), 'Completed late');
  assert.equal(delayDays({ planned_end: '2026-06-05', actual_end: '2026-06-08' }, t), 3); assert.equal(delayDays({ planned_end: '2026-06-05', actual_end: null }, t), 5); assert.equal(delayDays({ planned_end: '2026-06-30', actual_end: null }, t), 0); assert.equal(delayDays({ planned_end: null, actual_end: null }, t), 0);
});
test('range, bars and months', () => {
  assert.equal(rangeOf([A()]), null); assert.deepEqual(rangeOf([A({ planned_start: '2026-03-01', planned_end: '2026-04-10', actual_start: '2026-02-20' }), A({ actual_end: '2026-05-05' })]), { min: '2026-02-20', max: '2026-05-05' });
  assert.deepEqual(barBox('2026-03-01', '2026-03-10', '2026-03-01', 4), { left: 0, width: 40 }); assert.deepEqual(barBox('2026-03-05', null, '2026-03-01', 4), { left: 16, width: 4 }); assert.equal(barBox(null, null, '2026-03-01', 4), null);
  const m = monthTicks('2026-11-15', '2027-01-10', 2); assert.deepEqual(m.map((x) => x.label), ['Nov 2026', 'Dec 2026', 'Jan 2027']); assert.equal(m[0].left, 0); assert.equal(m[0].width, 16 * 2); assert.equal(m[1].left, 32); assert.equal(m[1].width, 62);
});
test('adding activities: every building x stage x activity, no duplicates, custom allowed', () => {
  const r = buildNew([{ content_id: 'b1', stage: 'IFC', activity: 'Squad check' }], { content_ids: ['b1', 'b2'], stages: ['IFC', 'Tender Documents'], activities: ['Squad check', 'BIM Review'], custom: ['Clash meeting', 'clash MEETING', ' '] });
  assert.equal(r.error, null); assert.equal(r.rows.length, 2 * 2 * 3 - 1); assert.equal(r.skipped, 1); assert.equal(r.rows.filter((x) => x.is_custom).length, 4); assert.ok(r.rows.every((x) => !(x.content_id === 'b1' && x.stage === 'IFC' && x.activity === 'Squad check')));
  assert.match(buildNew([], { content_ids: [], stages: ['IFC'], activities: ['BIM Review'], custom: [] }).error!, /building/); assert.match(buildNew([], { content_ids: ['b1'], stages: [], activities: ['BIM Review'], custom: [] }).error!, /stage/); assert.match(buildNew([], { content_ids: ['b1'], stages: ['IFC'], activities: [], custom: [] }).error!, /activity/);
  assert.match(buildNew([{ content_id: 'b1', stage: 'IFC', activity: 'bim review' }], { content_ids: ['b1'], stages: ['IFC'], activities: ['BIM Review'], custom: [] }).error!, /already exist/);
  assert.match(buildNew([], { content_ids: Array.from({ length: 30 }, (_, i) => 'b' + i), stages: ['A', 'B', 'C', 'D', 'E'], activities: ['BIM Review', 'DC Review', 'Squad check'], custom: [] }).error!, /at most/);
});
test('grouping and helpers', () => {
  const g = groupRows([A({ id: '1', content_id: 'b2', stage: 'IFC', activity: 'Client Submission' }), A({ id: '2', content_id: 'b2', stage: 'Concept Design', activity: 'Zeta check', is_custom: true }), A({ id: '3', content_id: 'b2', stage: 'IFC', activity: 'Squad check' }), A({ id: '4', content_id: 'b1' })], [{ id: 'b2', name: 'Block B', kind: 'Building' }, { id: 'b1', name: 'Block A', kind: 'Building' }, { id: 'b3', name: 'Empty', kind: 'Building' }]);
  assert.deepEqual(g.map((x) => x.content.name), ['Block A', 'Block B']); assert.deepEqual(g[1].stages.map((s) => s.stage), ['Concept Design', 'IFC']); assert.deepEqual(g[1].stages[1].acts.map((a) => a.activity), ['Squad check', 'Client Submission']);
  assert.equal(percentDone([A({ actual_end: 'x' }), A()]), 50); assert.equal(percentDone([]), 0);
  assert.deepEqual(stagesFor(['IFC', 'Concept Design']), { stages: ['Concept Design', 'IFC'], fromScope: true }); assert.equal(stagesFor(null).fromScope, false); assert.ok(stagesFor([]).stages.length > 3);
});

import { flatRows } from '../lib/schedule.ts';
test('export rows: level, building and stage choice, summaries', () => {
  const acts: Act[] = [A({ id: '1', content_id: 'b1', stage: 'IFC', activity: 'Squad check', planned_start: '2026-03-01', planned_end: '2026-03-10', actual_start: '2026-03-02', actual_end: '2026-03-09' }), A({ id: '2', content_id: 'b1', stage: 'IFC', activity: 'BIM Review', planned_start: '2026-03-11', planned_end: '2026-03-20' }), A({ id: '3', content_id: 'b1', stage: 'Concept Design', activity: 'DC Review', planned_start: '2026-01-05', planned_end: '2026-01-15' }), A({ id: '4', content_id: 'b2', stage: 'IFC', activity: 'Squad check' })];
  const g = groupRows(acts, [{ id: 'b1', name: 'Block A', kind: 'Building' }, { id: 'b2', name: 'Block B', kind: 'Building' }]); const today = '2026-03-15';
  const b = flatRows(g, { level: 'buildings', today }); assert.deepEqual(b.map((r) => r.kind + ':' + r.label), ['building:Block A', 'building:Block B']); assert.equal(b[0].planned_start, '2026-01-05'); assert.equal(b[0].planned_end, '2026-03-20'); assert.equal(b[0].pct, 33); assert.equal(b[0].actual_end, null);
  const s = flatRows(g, { level: 'stages', today }); assert.deepEqual(s.map((r) => r.label), ['Block A', 'Concept Design', 'IFC', 'Block B', 'IFC']); assert.equal(s[2].planned_end, '2026-03-20');
  const a = flatRows(g, { level: 'activities', today });
  assert.equal(a.length, 9); assert.equal(a.filter((r) => r.kind === 'activity').length, 4);
  const one = flatRows(g, { level: 'activities', content_ids: ['b1'], stages: ['IFC'], today }); assert.deepEqual(one.map((r) => r.label), ['Block A', 'IFC', 'Squad check', 'BIM Review']); assert.equal(one[0].pct, 50);
  assert.equal(one[3].status, 'Starting late'); assert.equal(flatRows(g, { level: 'buildings', content_ids: [], today }).length, 0);
});

import { SCHEDULE_DISCIPLINES, cleanDisciplines, durationDays, finishFrom, spanError, overrunDays, dayTicks } from '../lib/schedule.ts';
test('durations: inclusive days, finish from start and days, span rules', () => {
  assert.equal(durationDays('2026-03-01', '2026-03-10'), 10); assert.equal(durationDays('2026-03-01', '2026-03-01'), 1); assert.equal(durationDays(null, '2026-03-01'), null);
  assert.equal(finishFrom('2026-03-01', 10), '2026-03-10'); assert.equal(finishFrom('2026-02-27', 3), '2026-03-01'); assert.equal(finishFrom('2026-03-01', 0), '2026-03-01');
  assert.equal(spanError({ planned_start: '2026-03-01', planned_end: '2026-03-10', content_id: 'b', stage: 'IFC' }), null);
  assert.match(spanError({ planned_start: '2026-03-10', planned_end: '2026-03-01' })!, /before/); assert.match(spanError({ planned_start: null, planned_end: null })!, /start/); assert.match(spanError({ planned_start: '2026-03-01', planned_end: '2026-03-02', stage: 'IFC' })!, /building/);
  assert.equal(overrunDays({ planned_end: '2026-03-10' }, [{ planned_end: '2026-03-15' }, { planned_end: null }]), 5); assert.equal(overrunDays({ planned_end: '2026-03-20' }, [{ planned_end: '2026-03-15' }]), 0); assert.equal(overrunDays(undefined, [{ planned_end: '2026-03-15' }]), 0);
});
test('disciplines: cleaned, de-duplicated, usual names keep their spelling; new activities carry them', () => {
  assert.deepEqual(cleanDisciplines(['architecture', ' Structure ', 'STRUCTURE', 'Fire  Safety', '', 5 as any]), ['Architecture', 'Structure', 'Fire Safety', '5']); assert.deepEqual(cleanDisciplines(null), []);
  assert.equal(cleanDisciplines(Array.from({ length: 30 }, (_, i) => 'D' + i)).length, 12);
  const r = buildNew([], { content_ids: ['b1'], stages: ['IFC'], activities: ['Squad check'], custom: [], disciplines: ['hvac', 'Electrical'] }); assert.deepEqual(r.rows[0].disciplines, ['HVAC', 'Electrical']);
  assert.deepEqual(buildNew([], { content_ids: ['b1'], stages: ['IFC'], activities: ['Squad check'], custom: [] }).rows[0].disciplines, []);
});
test('day ticks: one per day, Friday and Saturday flagged', () => {
  const t = dayTicks('2026-03-05', '2026-03-09', 20); assert.equal(t.length, 5); assert.deepEqual(t.map((x) => x.label), ['5', '6', '7', '8', '9']); assert.deepEqual(t.map((x) => x.weekend), [false, true, true, false, false]); assert.equal(t[2].left, 40);
});
test('export rows: project row and set durations replace summed dates', () => {
  const acts: Act[] = [A({ id: '1', content_id: 'b1', stage: 'IFC', activity: 'Squad check', planned_start: '2026-03-01', planned_end: '2026-03-10', subs: [{ id: 's1', schedule_id: '1', discipline: 'Architecture', planned_start: '2026-03-01', planned_end: '2026-03-05', actual_start: null, actual_end: null, note: null }, { id: 's2', schedule_id: '1', discipline: 'Structure', planned_start: '2026-03-06', planned_end: '2026-03-10', actual_start: '2026-03-06', actual_end: '2026-03-09', note: null }] }), A({ id: '2', content_id: 'b1', stage: 'IFC', activity: 'BIM Review', planned_start: '2026-03-11', planned_end: '2026-03-20' })];
  const g = groupRows(acts, [{ id: 'b1', name: 'Block A', kind: 'Building' }]);
  const spans = [{ content_id: null, stage: null, planned_start: '2026-02-01', planned_end: '2026-04-30' }, { content_id: 'b1', stage: 'IFC', planned_start: '2026-03-01', planned_end: '2026-03-31' }];
  const r = flatRows(g, { level: 'activities', today: '2026-03-15', spans, project: 'Tower' }); assert.deepEqual(r.map((x) => x.kind), ['project', 'building', 'stage', 'activity', 'sub', 'sub', 'activity']);
  assert.equal(r[0].planned_start, '2026-02-01'); assert.match(r[0].status, /89 d/); assert.equal(r[1].planned_end, '2026-03-20'); assert.equal(r[2].planned_end, '2026-03-31'); assert.match(r[2].status, /31 d/); assert.equal(r[3].label, 'Squad check'); assert.equal(r[4].label, 'Architecture'); assert.equal(r[4].status, 'Starting late'); assert.equal(r[5].status, 'Completed');
  assert.equal(flatRows(g, { level: 'stages', today: '2026-03-15' }).some((x) => x.kind === 'sub'), false);
  assert.equal(flatRows(g, { level: 'buildings', today: '2026-03-15', content_ids: [], project: 'Tower' }).length, 0);
});

test('discipline list: HVAC, Telecommunication after Electrical, Interior Design after Architecture', () => {
  assert.deepEqual([...SCHEDULE_DISCIPLINES].slice(0, 6), ['Architecture', 'Interior Design', 'Structure', 'HVAC', 'Electrical', 'Telecommunication']);
});
