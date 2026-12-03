import test from 'node:test';
import assert from 'node:assert/strict';
import { mailHint } from '../lib/mailHints.ts';
import { SOFTWARE, problemHint, isInvolved, TICKET_TYPES, isBimType, routeLabel, canAnswer, canAssign, canReopen, canResolve, canReturn, canView, canWatch, parseWatchers, validateWatchers, showDraft, ticketMessage, ticketNo, validateNew } from '../lib/tickets.ts';
const adm = { id: 'a', role: 'admin' }, eng = { id: 'e', role: 'bim_specialist' }, req = { id: 'r', role: 'viewer' }, other = { id: 'o', role: 'bim_manager' };
const t = (status: string) => ({ status, requester_id: 'r', assignee_id: 'e' });
test('who can see', () => { for (const u of [adm, eng, req]) assert.ok(canView(u, t('New'))); assert.ok(!canView(other, t('New'))); assert.ok(!canView(req, { status: 'New', requester_id: 'x', assignee_id: null })); });
test('workflow permissions', () => {
  assert.ok(canAssign(adm, t('New')) && !canAssign(eng, t('New')) && !canAssign(adm, t('Resolved')) && canAssign(eng, t('Assigned')) && !canAssign(req, t('Assigned')));   /* the engineer can hand it over */
  assert.ok(canAnswer(eng, t('Assigned')) && !canAnswer(eng, t('Answered')) && !canAnswer(eng, t('New')) && !canAnswer(req, t('Assigned')) && !canAnswer(other, t('Assigned')) && canAnswer(adm, t('New')));
  assert.ok(canReturn(adm, t('Answered')) && !canReturn(adm, t('Assigned')) && !canReturn(eng, t('Answered')) && !canReturn(adm, { ...t('Answered'), assignee_id: null }));
  assert.ok(canResolve(adm, t('Answered')) && canResolve(adm, t('New')) && !canResolve(adm, t('Resolved')) && !canResolve(eng, t('Answered')));
  assert.ok(canReopen(req, t('Resolved')) && canReopen(adm, t('Resolved')) && canReopen(eng, t('Resolved')) && !canReopen(req, t('Answered')));
  assert.ok(showDraft(adm, t('Answered')) && showDraft(eng, t('Answered')) && !showDraft(req, t('Answered')));
});
const ok = { project_id: 'p', ticket_type: 'Troubleshooting', software: 'Revit', title: 'Crash', problem: 'Revit crashes when I sync', priority: 'High', extension: '1234' };
test('validation: everything is mandatory except mobile and image', () => {
  assert.equal(validateNew(ok), null); assert.equal(validateNew({ ...ok, mobile: '0100 123 4567' }), null); assert.equal(validateNew({ ...ok, mobile: '' }), null);
  assert.match(validateNew({ ...ok, project_id: '' })!, /project/); assert.match(validateNew({ ...ok, software: 'Excel' })!, /software/); assert.match(validateNew({ ...ok, title: 'ab' })!, /title/);
  assert.match(validateNew({ ...ok, problem: 'short' })!, /description/); assert.match(validateNew({ ...ok, ticket_type: '' })!, /type/); assert.equal(validateNew({ ...ok, ticket_type: 'New Tool' }), null); assert.match(validateNew({ ...ok, priority: '' })!, /priority/); assert.match(validateNew({ ...ok, extension: '' })!, /extension/);
  assert.match(validateNew({ ...ok, extension: 'abc' })!, /extension/); assert.match(validateNew({ ...ok, mobile: 'abc' })!, /mobile/);
});
test('reviewers added by the Administrator', () => {
  const rev = { id: 'v', role: 'bim_coordinator', reviewer: true }; const x = { id: 'n', role: 'bim_coordinator' };
  assert.ok(canView(rev, t('New')) && !canView(x, t('New')) && showDraft(rev, t('Answered')) && canReturn(rev, t('Answered')) && canResolve(rev, t('Answered')) && canReopen(rev, t('Resolved')));
  assert.ok(!canResolve(rev, t('New')) && !canAssign(rev, t('New')) && !canAnswer(rev, t('Assigned')));   /* a reviewer confirms answers; only the Administrator transfers or answers directly */
});
test('reviewers added by the Administrator', () => {
  const rev = { id: 'v', role: 'bim_coordinator', reviewer: true }; const x = { id: 'n', role: 'bim_coordinator' };
  assert.ok(canView(rev, t('New')) && !canView(x, t('New')) && showDraft(rev, t('Answered')) && canReturn(rev, t('Answered')) && canResolve(rev, t('Answered')) && canReopen(rev, t('Resolved')));
  assert.ok(!canResolve(rev, t('New')) && !canAssign(rev, t('New')) && !canAnswer(rev, t('Assigned')));   /* a reviewer confirms answers; only the Administrator transfers or answers directly */
});
test('e-mails', () => {
  const tk = { ticket_no: 12, title: 'Crash', project_name: '3613 Spine', software: 'Revit', priority: 'High', problem: 'It crashes' }; assert.equal(ticketNo(12), 'TS-0012');
  const r = ticketMessage(tk, { kind: 'resolved', answer: 'Update the add-in', hasImage: true }, 'Sara', 'https://x/troubleshooting');
  assert.equal(r.subject, '[TS-0012] Solution of your ticket: Crash'); assert.ok(r.text.includes('Update the add-in') && r.text.includes('attached') && r.text.includes('Reopen') && r.text.startsWith('Hello Sara,'));
  assert.ok(ticketMessage(tk, { kind: 'new', by: 'Sara' }, 'Admin', null).text.includes('It crashes')); assert.ok(ticketMessage(tk, { kind: 'returned', by: 'Boss', note: 'add steps' }, 'E', null).text.includes('add steps'));
  assert.ok(!ticketMessage(tk, { kind: 'resolved', answer: 'x', hasImage: false }, 'S', null).text.includes('attached'));
});

test('routing: recipients may solve a ticket until one takes it', () => {
  const r = { id: 'm', role: 'bim_manager' }, r2 = { id: 'c', role: 'bim_coordinator' };
  const open = { status: 'Assigned', requester_id: 'r', assignee_id: null as string | null, recipient: true };
  assert.ok(canView(r, open) && canAnswer(r, open) && canAssign(r, open) && showDraft(r, open));
  assert.ok(!canAnswer(r, { ...open, recipient: false }) && !canView(r2, { ...open, recipient: false }));
  assert.ok(!canAnswer(r, { ...open, assignee_id: 'x' }) && canView(r, { ...open, assignee_id: 'x' }));   /* somebody else took it: the others only watch */
  assert.ok(canAnswer(r, { ...open, assignee_id: 'm' }) && !canAnswer(r, { ...open, status: 'Answered' }));
  assert.equal(routeLabel('New Tool'), 'BIM Managers'); assert.match(routeLabel('Troubleshooting'), /BIM Managers and BIM Coordinators/);
});
test('routing e-mails', () => {
  const tk = { ticket_no: 5, title: 'Add-in', project_name: '3613 Spine', software: 'Revit', priority: 'Low', problem: 'Need a tool', ticket_type: 'New Tool' };
  assert.match(ticketMessage(tk, { kind: 'incoming', by: 'Sara', others: ['Omar'] }, 'Ali', null).text, /Omar/);
  assert.match(ticketMessage(tk, { kind: 'new', by: 'Sara', routedTo: ['Ali', 'Omar'] }, 'Admin', null).text, /automatically to: Ali, Omar/);
  assert.match(ticketMessage(tk, { kind: 'new', by: 'Sara', routedTo: [], type: 'New Tool' }, 'Admin', null).text, /BIM Managers/);
});
test('resolved e-mail names the resolver and the reviewer', () => {
  const tk = { ticket_no: 3, title: 'x', project_name: 'P', software: 'Revit', priority: 'Low', problem: 'p' };
  const m = ticketMessage(tk, { kind: 'resolved', answer: 'Do this', hasImage: false, resolvedBy: 'Ali', reviewedBy: 'Abdelhakim' }, 'S', null).text;
  assert.ok(m.includes('Resolved by: Ali') && m.includes('Reviewed by: Abdelhakim') && m.indexOf('Reviewed by') < m.indexOf('Final solution:'));
});
test('mail hints name the likely cause', () => {
  assert.match(mailHint('SMTP timeout'), /smtp.office365.com/);
  assert.match(mailHint('SMTP 535 5.7.139 Authentication unsuccessful, SmtpClientAuthentication is disabled for the Tenant'), /Authenticated SMTP/);
  assert.match(mailHint('SMTP 535 5.7.3 Authentication unsuccessful'), /Authenticated SMTP|password/);
  assert.match(mailHint('SMTP 554 5.2.252 SendAsDenied'), /Send As/);
  assert.match(mailHint('Mail is not configured'), /redeployed/);
  assert.equal(mailHint(''), '');
});
test('mail hint for 5.2.1 tells sender from recipient', () => {
  assert.match(mailHint('SMTP 550 5.2.1 Mailbox cannot be accessed (at MAIL FROM)'), /licence/);
  assert.match(mailHint('SMTP 550 5.2.1 Mailbox cannot be accessed (at RCPT TO)'), /RECIPIENT/);
});
test('mail hint for a refused sign-in with 5.2.1', () => {
  assert.match(mailHint('SMTP 550 5.2.1 Mailbox cannot be accessed (at sign-in)'), /refused the sign-in itself/);
});
test('mail hints for relay servers', () => {
  assert.match(mailHint('The server offers sign-in without encryption (no STARTTLS); refusing to send the password'), /STARTTLS/);
  assert.match(mailHint('SMTP 550 5.7.1 Unable to relay (at RCPT TO)'), /accept mail from the portal/);
  assert.match(mailHint('unable to verify the first certificate'), /certificate/);
});
test('mail hints split no-connection from no-reply timeouts', () => {
  assert.match(mailHint('SMTP timeout (no connection to outlook.ecgsa.com:587)'), /could not open a connection/);
  assert.match(mailHint('SMTP timeout (connected to x:587, but no reply at EHLO)'), /never answered/);
});

test('watchers: parsing, permissions and e-mails', () => {
  assert.deepEqual(parseWatchers('A@ecgsa.com; b@ecgsa.com,  a@ecgsa.com\n<c@ecgsa.com>'), { emails: ['a@ecgsa.com', 'b@ecgsa.com', 'c@ecgsa.com'], bad: [] });
  assert.deepEqual(parseWatchers('nobody, ok@ecgsa.com').bad, ['nobody']); assert.match(validateWatchers('x@')!, /valid/); assert.equal(validateWatchers(''), null); assert.match(validateWatchers('a@gmail.com')!, /Only ECG/); assert.match(validateWatchers('a@ecgsa.com.evil.com')!, /Only ECG/); assert.equal(validateWatchers('Sara@ECGSA.com'), null); assert.equal(validateWatchers(undefined), null);
  assert.match(validateWatchers(Array.from({ length: 11 }, (_, i) => `u${i}@ecgsa.com`))!, /up to 10/);
  const req = { id: 'r', role: 'user' }, other = { id: 'o', role: 'user' }, rev = { id: 'v', role: 'user', reviewer: true };
  const t = { status: 'Assigned', requester_id: 'r', assignee_id: 'e' };
  assert.ok(canWatch(req, t) && canWatch(rev, t) && !canWatch(other, t) && !canWatch(req, { ...t, status: 'Resolved' }));
  const tk = { ticket_no: 7, title: 'Crash', project_name: 'P', software: 'Revit', priority: 'Low', problem: 'p' };
  const w = ticketMessage(tk, { kind: 'watching', by: 'Sara' }, 'omar', null); assert.match(w.subject, /following/); assert.match(w.text, /Sara added you as a watcher/);
  const c = ticketMessage(tk, { kind: 'resolved', answer: 'Do this', hasImage: false, resolvedBy: 'Ali', reviewedBy: 'Boss', watcherOf: 'Sara' }, 'omar', 'https://x/t');
  assert.match(c.subject, /Ticket closed/); assert.match(c.text, /ticket of Sara/); assert.ok(c.text.includes('Do this') && !c.text.includes('Reopen') && !c.text.includes('https://x/t'));
});

test('reopen: requester, receiver, reviewer and admin', () => {
  const t = { status: 'Resolved', requester_id: 'r', assignee_id: 'e' }, rev = { id: 'v', role: 'user', reviewer: true };
  assert.ok(canReopen({ id: 'r', role: 'user' }, t) && canReopen({ id: 'e', role: 'user' }, t) && canReopen({ id: 'x', role: 'user' }, { ...t, recipient: true }) && canReopen(rev, t) && canReopen({ id: 'a', role: 'admin' }, t));
  assert.ok(!canReopen({ id: 'z', role: 'user' }, t) && !canReopen({ id: 'r', role: 'user' }, { ...t, status: 'Assigned' }));
});

test('New Skill: a ticket type that works like New Tool (project BIM, BIM Managers only)', () => {
  assert.ok((TICKET_TYPES as readonly string[]).includes('New Skill')); assert.ok(isBimType('New Tool') && isBimType('New Skill') && !isBimType('Troubleshooting') && !isBimType(''));
  assert.equal(routeLabel('New Skill'), 'BIM Managers'); assert.equal(validateNew({ project_id: 'p', ticket_type: 'New Skill', software: 'Revit', title: 'Teach Dynamo', problem: 'We need a Dynamo skill course', priority: 'Low', extension: '123' }), null);
});

test('resolved tickets are visible to everybody, open ones are not; contact details stay private', () => {
  const other = { id: 'z', role: 'user' }, rev = { id: 'v', role: 'user', reviewer: true }, mk = (status: string) => ({ status, requester_id: 'r', assignee_id: 'e' });
  assert.ok(canView(other, mk('Resolved')) && !canView(other, mk('Answered')) && !canView(other, mk('Assigned')) && !canView(other, mk('New')));
  assert.ok(!isInvolved(other, mk('Resolved')) && isInvolved({ id: 'r', role: 'user' }, mk('Resolved')) && isInvolved({ id: 'e', role: 'user' }, mk('Resolved')) && isInvolved(rev, mk('Resolved')) && isInvolved(other, { ...mk('Resolved'), recipient: true }));
  assert.ok(!canReopen(other, mk('Resolved')));   /* seeing it does not allow reopening it */
});
test('software list and the description hint by ticket type', () => {
  for (const s of ['Plant 3D', 'InfraWorks', 'ArcGIS', 'Revit', 'Other']) assert.ok((SOFTWARE as readonly string[]).includes(s)); assert.equal(SOFTWARE[SOFTWARE.length - 1], 'Other');
  assert.equal(validateNew({ project_id: 'p', ticket_type: 'Troubleshooting', software: 'ArcGIS', title: 'Layer will not load', problem: 'The layer fails to load in ArcGIS', priority: 'Low', extension: '12' }), null);
  assert.match(problemHint('Troubleshooting'), /what happened.*error message.*trials/i); assert.match(problemHint('New Tool'), /what the tool should do.*why it is needed/i);
  assert.match(problemHint('New Skill'), /step-by-step process.*execution order.*mandatory requirements.*exceptions.*which tools.*inputs.*deliverables/i); assert.match(problemHint(''), /Select the ticket type/);
});
