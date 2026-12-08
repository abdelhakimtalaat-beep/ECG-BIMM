import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_NEEDED, aiMessage, aiNo, categoryOf, checkMove, cleanEval, cleanRelease, countBy, evalMissing, inRdBucket, inRequesterBucket, isOverdue, kindOf, matches, mgmtKpis, movesFor, noteKind, recurring, stageOf, timelineOf, validateAiNew, votable, workload, type AiRow } from '../lib/aiTickets.ts';
import { TAB_HREFS } from '../lib/tabs.ts';
import { guestApiAllowed } from '../lib/guest.ts';

const admin = { id: 'a', role: 'admin' }, rd = { id: 'r1', role: 'rd_engineer' }, rd2 = { id: 'r2', role: 'rd_engineer' }, req = { id: 'u1', role: 'viewer' }, other = { id: 'u2', role: 'viewer' };
const T = (o: Record<string, any> = {}) => ({ status: 'New Submission', requester_id: 'u1', assignee_id: null as string | null, ...o });
const to = (u: any, t: any) => movesFor(u, t).map((m) => m.to);
const good = { title: 'AI model audit for Revit', software: 'Autodesk Revit', request_type: 'New Idea', description: 'Audit every Revit model against our standards automatically.', current_workflow: 'We check manually, it takes hours.', proposed_workflow: 'An AI skill reads the model and lists the issues.', expected_outcome: 'A report in minutes.', expected_value: 'Saves 10 hours per project', priority: 'High' };

test('a new ticket is validated', () => {
  assert.equal(validateAiNew(good), null);
  const bad = (p: object) => validateAiNew({ ...good, ...p });
  assert.match(bad({ title: 'abc' })!, /title/); assert.equal(bad({ category: 'x' }), null); assert.match(bad({ software: 'Word' })!, /software/);
  assert.match(bad({ software: 'Others' })!, /name of the software/); assert.equal(bad({ software: 'Others', software_other: 'Tekla' }), null);
  assert.match(bad({ request_type: 'x' })!, /request type/); assert.match(bad({ request_type: 'New Skill' })!, /kind of Skill/); assert.match(bad({ request_type: 'Existing Skill Improvement' })!, /kind of Skill/); assert.equal(bad({ request_type: 'New Skill', skill_kind: 'A new Skill' }), null); assert.equal(bad({ request_type: 'Automation or Integration' }), null);
  assert.match(bad({ description: 'short' })!, /Describe/); assert.match(bad({ priority: 'Now' })!, /priority/); assert.match(bad({ constraints_text: 'x'.repeat(1001) })!, /too long/);
});
test('status moves follow the lifecycle and the roles', () => {
  assert.deepEqual(to(rd, T()), ['Initial Review', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope', 'Pending External Dependency', 'On Hold']);   /* an engineer who is not yet assigned may start a new ticket, or classify it at once */
  assert.deepEqual(to(rd, T({ status: 'Initial Review', assignee_id: 'r1' })), ['Technical Evaluation', 'Information Required', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope', 'Pending External Dependency', 'On Hold']);
  assert.deepEqual(to(req, T()), []); assert.deepEqual(to(other, T()), []);
  const ev = T({ status: 'Technical Evaluation', assignee_id: 'r1' });
  assert.ok(!to(rd, ev).includes('Accepted for R&D')); assert.ok(to(admin, ev).includes('Accepted for R&D') && to(admin, ev).includes('Rejected') && to(admin, ev).includes('Deferred'));
  assert.deepEqual(to(rd2, ev), []);   /* another engineer cannot change a ticket assigned to a colleague */
  assert.ok(to(rd, T({ status: 'Accepted for R&D', assignee_id: 'r1' })).includes('Development'));
  assert.ok(to(rd, T({ status: 'Internal Testing', assignee_id: 'r1' })).includes('Requester Testing'));
  assert.deepEqual(to(req, T({ status: 'Requester Testing' })), ['Final Approval', 'Modification Required']);
  assert.deepEqual(to(other, T({ status: 'Requester Testing' })), []);
  assert.deepEqual(to(req, T({ status: 'Released' })), ['Closed']);
  assert.deepEqual(to(req, T({ status: 'Information Required', resume_status: 'Technical Evaluation' })), ['Technical Evaluation']);
  assert.deepEqual(to(req, T({ status: 'Information Required' })), ['Initial Review']);
  assert.ok(to(admin, T({ status: 'Final Approval' })).includes('Released')); assert.ok(!to(rd, T({ status: 'Final Approval', assignee_id: 'r1' })).includes('Released'));
  assert.deepEqual(to(rd, T({ status: 'On Hold', assignee_id: 'r1', resume_status: 'Development' })), ['Development']);
  assert.ok(to(admin, T({ status: 'Closed' })).includes('Modification Required') && to(admin, T({ status: 'Rejected' })).includes('Initial Review'));
  assert.deepEqual(to(rd, T({ status: 'Closed', assignee_id: 'r1' })), []);
});
test('moves need their notes, the evaluation record and the release notes', () => {
  const ev = T({ status: 'Technical Evaluation', assignee_id: 'r1' });
  assert.match(checkMove(admin, ev, 'Rejected', '')!, /Write/); assert.equal(checkMove(admin, ev, 'Rejected', 'Out of scope'), null);
  assert.match(checkMove(admin, ev, 'Accepted for R&D', '')!, /Missing: Technical Assessment, Proposed Solution, Implementation method, Estimated Effort, Expected Delivery Date/);
  const full = { ...ev, eval_assessment: 'ok', eval_solution: 'Skill', eval_method: 'AI Skill', eval_effort_days: 5, eval_delivery_date: '2027-01-31' };
  assert.deepEqual(evalMissing(full), []); assert.equal(checkMove(admin, full, 'Accepted for R&D', ''), null);
  assert.match(checkMove(rd, T({ status: 'Internal Testing', assignee_id: 'r1' }), 'Requester Testing', '')!, /Testing instructions/);
  assert.match(checkMove(rd, T({ status: 'Technical Evaluation' }), 'Released', '')!, /not allowed/);
  const fa = T({ status: 'Final Approval' }); assert.match(checkMove(admin, fa, 'Released', '')!, /release notes/);
  assert.match(checkMove(admin, { ...fa, release_notes: 'First release of the skill' }, 'Released', '')!, /release version/); assert.equal(checkMove(admin, { ...fa, release_notes: 'First release of the skill', release_version: '1.0' }, 'Released', ''), null);
  assert.equal(noteKind('Information Required'), 'clarification'); assert.equal(noteKind('Rejected'), 'comment');
});
test('evaluation and release fields are cleaned', () => {
  assert.equal(cleanEval({ eval_method: 'Magic' }).ok, false); assert.equal(cleanEval({ eval_effort_days: '-2' }).ok, false); assert.equal(cleanEval({ eval_delivery_date: '31/12/2026' }).ok, false); assert.equal(cleanEval({ eval_users: '1.5' }).ok, false);
  const r = cleanEval({ eval_method: 'AI Skill', eval_effort_days: '2.25', eval_users: '40', eval_delivery_date: '2027-02-01', eval_standard: true, eval_assessment: ' good ' }); assert.ok(r.ok); assert.equal(r.v!.eval_effort_days, 2.3); assert.equal(r.v!.eval_assessment, 'good'); assert.equal(r.v!.eval_users, 40);
  assert.equal(cleanRelease({ release_notes: 'x'.repeat(6001) }).ok, false); assert.equal(cleanRelease({ release_version: ' 1.0 ' }).v!.release_version, '1.0');
});
test('repository stages and voting', () => {
  const st = (o: any) => stageOf(T(o));
  assert.equal(st({}), 'Proposed Ideas'); assert.equal(st({ status: 'Technical Evaluation' }), 'Proposed Ideas'); assert.equal(st({ status: 'Accepted for R&D' }), 'Approved R&D Initiatives'); assert.equal(st({ status: 'Development' }), 'Solutions Under Development');
  assert.equal(st({ status: 'Released', released_at: '2027-01-01' }), 'Released Company Solutions'); assert.equal(st({ status: 'Closed', released_at: '2027-01-01' }), 'Released Company Solutions'); assert.equal(st({ status: 'Closed' }), null);
  assert.equal(st({ status: 'Rejected' }), null); assert.equal(st({ status: 'Released', released_at: '2027-01-01', deprecated_at: '2027-06-01' }), 'Deprecated Solutions'); assert.equal(st({ status: 'On Hold', eval_decision: 'Approved' }), 'Approved R&D Initiatives');
  for (const x of ['New Submission', 'Initial Review', 'Technical Evaluation', 'Information Required']) assert.equal(votable(T({ status: x })), true, x); for (const x of ['Accepted for R&D', 'Development', 'Released', 'Closed', 'Deferred']) assert.equal(votable(T({ status: x })), false, x); assert.equal(votable(T({ status: 'New Submission', deprecated_at: 'y' })), false); assert.equal(votable(T({ status: 'Rejected', eval_decision: 'Rejected' })), false);
  assert.equal(votable(T({ status: 'Released', released_at: 'x', eval_decision: 'Approved', deprecated_at: 'y' })), false);
  assert.equal(kindOf({ ...T(), category: 'MCP Skills Development' }), 'skill'); assert.equal(kindOf({ ...T({ eval_method: 'Revit Add-in' }), category: 'MCP Skills Development' }), 'solution'); assert.equal(kindOf({ ...T({ eval_method: 'MCP Tool' }), category: 'BIM Workflow Automation' }), 'skill');
});
const row = (o: Partial<AiRow> = {}): AiRow => ({ id: Math.random().toString(), ticket_no: 1, title: 't', category: 'BIM Workflow Automation', software: 'Autodesk Revit', priority: 'Medium', created_at: '2026-12-01T00:00:00Z', status: 'New Submission', requester_id: 'u1', assignee_id: null, ...o });
test('dashboard buckets, KPIs, recurring requests and workload', () => {
  assert.equal(inRequesterBucket('awaiting', row({ status: 'Information Required' })), true); assert.equal(inRequesterBucket('awaiting', row({ status: 'Development' })), false); assert.equal(inRequesterBucket('testing', row({ status: 'Internal Testing' })), true); assert.equal(inRequesterBucket('closed', row({ status: 'Closed' })), true);
  const today = '2026-12-10';
  assert.equal(isOverdue(row({ status: 'Development', eval_delivery_date: '2026-12-09' }), today), true); assert.equal(isOverdue(row({ status: 'Released', eval_delivery_date: '2026-12-09' }), today), false); assert.equal(isOverdue(row({ status: 'Development', eval_delivery_date: '2026-12-10' }), today), false);
  assert.equal(inRdBucket('unassigned', row(), rd, today), true); assert.equal(inRdBucket('unassigned', row({ assignee_id: 'r1' }), rd, today), false); assert.equal(inRdBucket('mine', row({ assignee_id: 'r1' }), rd, today), true);
  assert.equal(inRdBucket('high', row({ status: 'Development', priority: 'Urgent' }), rd, today), true); assert.equal(inRdBucket('high', row({ status: 'Released', priority: 'Urgent' }), rd, today), false); assert.equal(inRdBucket('release', row({ status: 'Final Approval' }), rd, today), true);
  const list = [row({ status: 'Released', released_at: 'x', category: 'MCP Skills Development', created_at: '2026-12-01T00:00:00Z', decided_at: '2026-12-03T00:00:00Z', dev_started_at: '2026-12-04T00:00:00Z', dev_done_at: '2026-12-08T00:00:00Z', assignee_id: 'r1', progress: 100 }),
    row({ status: 'Development', category: 'MCP Skills Development', assignee_id: 'r1', progress: 40, eval_delivery_date: '2026-12-01' }), row({ status: 'Rejected' }), row({ status: 'Deferred' })];
  const k = mgmtKpis(list, today); assert.equal(k.total, 4); assert.equal(k.completed, 1); assert.equal(k.rejectedDeferred, 2); assert.equal(k.skillsDeveloped, 1); assert.equal(k.skillsUnderDev, 1); assert.equal(k.avgEvalDays, 2); assert.equal(k.avgDevDays, 4); assert.equal(k.overdue, 1);
  assert.deepEqual(countBy(list, (t) => t.category).map((x) => x.value), [2, 2]);
  const rec = recurring([row({ votes: 3 }), row({ votes: 2 }), row({ software: 'Etabs' }), row({ status: 'Rejected' })]); assert.equal(rec.length, 1); assert.equal(rec[0].count, 2); assert.equal(rec[0].votes, 5);
  const w = workload(list, [{ id: 'r1', name: 'Ali' }, { id: 'r2', name: 'Sara' }], today); assert.deepEqual([w[0].active, w[0].dev, w[0].overdue, w[0].progress, w[0].completed], [1, 1, 1, 40, 1]); assert.equal(w[1].active, 0);
});
test('search, numbers and e-mails', () => {
  assert.equal(aiNo(7), 'AI-0007'); assert.equal(matches({ ticket_no: 12, title: 'Navisworks clash skill', category: 'MCP Skills Development', software: 'Autodesk Navisworks' }, 'clash 12'), true); assert.equal(matches({ ticket_no: 12, title: 'x', category: 'c', software: 's' }, 'nothing'), false);
  const t = { ticket_no: 12, title: 'Model audit', category: 'MCP Skills Development', software: 'Autodesk Revit', priority: 'High' };
  const m = aiMessage(t, { kind: 'status', to: 'Requester Testing', by: 'Ali', note: 'Version 0.9 is on the share' }, 'Sara', 'https://x/ai-tickets'); assert.match(m.subject, /^\[AI-0012\] Action required - Requester Testing/); assert.match(m.text, /Version 0\.9/); assert.match(m.text, /test the solution/);
  assert.doesNotMatch(aiMessage(t, { kind: 'status', to: 'Development', by: 'Ali' }, 'Sara', null).subject, /Action required/); assert.ok(ACTION_NEEDED['Information Required']);
  assert.match(aiMessage(t, { kind: 'reply', by: 'Sara', body: 'Here is the file', toRequester: false }, 'Ali', null).subject, /requester replied/);
});
test('AI Tickets is a tab and general access reaches it only when it is enabled', () => {
  assert.ok(TAB_HREFS.includes('/ai-tickets'));
  const ok = (m: string, p: string, tabs = ['/ai-tickets']) => guestApiAllowed(m, p, tabs); const id = '8b3f5d4e-0f6c-4c53-9d2a-6a1f2a9b7c11';
  assert.equal(ok('GET', '/api/ai-tickets'), true); assert.equal(ok('POST', '/api/ai-tickets'), true); assert.equal(ok('GET', `/api/ai-tickets/${id}`), true); assert.equal(ok('PATCH', `/api/ai-tickets/${id}`), true); assert.equal(ok('POST', `/api/ai-tickets/${id}/files`), true);
  assert.equal(ok('GET', '/api/ai-tickets', ['/courses']), false); assert.equal(ok('DELETE', `/api/ai-tickets/${id}`), false); assert.equal(ok('GET', '/api/ai-tickets/repository'), true);
});

test('the category follows the request type', () => {
  assert.equal(categoryOf('New Skill'), 'MCP Skills Development'); assert.equal(categoryOf('Existing Skill Improvement'), 'MCP Skills Development'); assert.equal(categoryOf('Automation or Integration'), 'BIM Workflow Automation'); assert.equal(categoryOf('New Idea'), 'AI Research and Innovation');
  assert.equal(kindOf({ ...T(), category: categoryOf('New Skill') }), 'skill');
});
test('the progress timeline: colours, current step and the rejected track', () => {
  const at = (status: string, o: any = {}) => timelineOf({ status, ...o });
  const a = at('New Submission'); assert.equal(a.stage, 'Requested'); assert.deepEqual(a.steps.map((x) => x.done), [true, false, false, false, false, false]);
  assert.equal(at('Technical Evaluation').stage, 'Under study'); assert.equal(at('Information Required').stage, 'Under study'); assert.equal(at('Accepted for R&D').stage, 'Approved');
  assert.equal(at('Development').stage, 'In Progress'); assert.equal(at('Modification Required').stage, 'In Progress'); for (const x of ['Internal Testing', 'Requester Testing', 'Final Approval']) assert.equal(at(x).stage, 'Testing');
  const p = at('Released', { released_at: 'x' }); assert.equal(p.stage, 'Published'); assert.ok(p.steps.every((x) => x.done)); assert.equal(at('Closed', { released_at: 'x' }).stage, 'Published');
  const j = at('Rejected'); assert.equal(j.rejected, true); assert.deepEqual(j.steps.map((x) => x.label), ['Requested', 'Under study', 'Rejected']); assert.equal(j.steps[2].color, '#FF0000'); assert.equal(at('Duplicate Request').rejected, true); assert.equal(at('Closed').rejected, true);
  assert.equal(at('On Hold', { resume_status: 'Development' }).stage, 'In Progress'); assert.equal(at('On Hold').stage, 'Under study'); assert.equal(at('Deferred').stage, 'Under study');
  assert.equal(a.steps.filter((x) => x.current).length, 1); assert.deepEqual(timelineOf({ status: 'Released', released_at: 'x' }).steps.map((x) => x.color), ['#8C8C8C', '#F8CBAD', '#FFC000', '#9DDCF9', '#0E7AA3', '#92D86B']);
});
