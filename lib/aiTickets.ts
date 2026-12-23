// AI Tickets: lists, validation, workflow (allowed status moves), buckets, repository stages, statistics and e-mail texts. Pure (no imports, so the tests can load it); unit tested.
// Roles: every employee is a requester. R&D BIM Engineers (portal role rd_engineer) and the Administrator (BIM Management) run the tickets.
export const AI_PROJECT = 'BIM – R&D';
export const AI_CATEGORIES = ['AI Integration into BIM Software', 'MCP Skills Development', 'BIM Workflow Automation', 'AI Research and Innovation', 'Existing AI Solution Issue / Improvement'] as const;
export const AI_SOFTWARE = ['Autodesk Revit', 'Autodesk Navisworks', 'Autodesk Civil 3D', 'Autodesk AutoCAD', 'Autodesk Forma (ACC)', 'Autodesk Robot Structural Analysis', 'Autodesk InfraWorks', 'Autodesk Plant 3D', 'Etabs', 'ArcGIS', 'N/A', 'Others'] as const;
export const AI_REQUEST_TYPES = ['New Tool', 'AI Solution', 'Update BIM Standard', 'General Idea'] as const;
export const AI_SKILL_KINDS = ['A new Skill', 'An enhancement to an existing Skill', 'A correction to an existing Skill', 'An integration between multiple Skills', 'A request to connect a Skill with a new MCP Tool or software API'] as const;
export const AI_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export const AI_METHODS = ['AI Skill', 'MCP Tool', 'Revit Add-in', 'API integration', 'Script', 'Standalone application', 'Other'] as const;
export const AI_FEASIBILITY = ['High', 'Medium', 'Low'] as const;
export const SKILL_CATEGORY = 'MCP Skills Development';
/** The ticket form has no category field any more: the type decides, and the category column (reports, skill or solution) is derived from it. */
export const SKILL_TYPES: readonly string[] = ['AI Solution'];
export const categoryOf = (requestType: unknown): string => { const x = String(requestType ?? ''); return x === 'AI Solution' ? SKILL_CATEGORY : x === 'New Tool' ? 'BIM Workflow Automation' : 'AI Research and Innovation'; };
export const MAIN_STATUSES = ['New Submission', 'Initial Review', 'Information Required', 'Technical Evaluation', 'Accepted for R&D', 'Rejected', 'Deferred', 'Development', 'Internal Testing', 'Requester Testing', 'Modification Required', 'Final Approval', 'Released', 'Closed'] as const;
export const SPECIAL_STATUSES = ['Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope', 'Pending External Dependency', 'On Hold'] as const;
export const AI_STATUSES: readonly string[] = [...MAIN_STATUSES, ...SPECIAL_STATUSES];
/** Number prefix of each New Idea type: NT-0028, AI-0029, BM-0030, GI-0031. One counter for the whole New Idea tab; unknown or old types keep AI. */
export const AI_PREFIX: Record<string, string> = { 'New Tool': 'NT', 'AI Solution': 'AI', 'Update BIM Standard': 'BM', 'General Idea': 'GI' };
export const aiNo = (n: number | string, type?: string | null) => `${AI_PREFIX[String(type ?? '').trim()] ?? 'AI'}-${String(n).padStart(4, '0')}`;
/** The same person can have two portal accounts (e.g. an Administrator and an engineer account). The assignment lists show him once: by name, the Administrator account wins. */
export function uniquePeople<T extends { id: string; name: string }>(list: T[], preferred: (p: T) => boolean = () => false): T[] {
  const by = new Map<string, T>();
  for (const p of list) { const k = String(p.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ') || p.id; const cur = by.get(k); if (!cur || (!preferred(cur) && preferred(p))) by.set(k, p); }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export const priorityRank = (p: string) => (AI_PRIORITIES as readonly string[]).indexOf(p);

export const AI_FILE_MAX = 4 * 1024 * 1024;   /* keeps the upload under the hosting body limit; bigger files (videos, models) are added as a link */
export const AI_FILE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'md', 'json', 'xml', 'zip', '7z', 'mp4', 'mov', 'webm', 'rvt', 'rfa', 'ifc', 'nwd', 'nwc', 'nwf', 'dwg', 'dxf', 'dyn', 'dyf', 'py', 'cs'] as const;
export const AI_FILE_KINDS = ['attachment', 'sample', 'reference', 'video', 'result', 'document'] as const;
export const aiFileExt = (name: string) => (String(name ?? '').match(/\.([A-Za-z0-9]{1,8})$/)?.[1] ?? '').toLowerCase();
export const aiFileOk = (name: string) => (AI_FILE_EXTS as readonly string[]).includes(aiFileExt(name));
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];

export interface Actor { id: string; role: string }
export const isAdminA = (u: Actor) => u.role === 'admin';
/** R&D BIM Engineers and the Administrator. */
export const isRd = (u: Actor) => u.role === 'admin' || u.role === 'rd_engineer';

export interface AiLite {
  status: string; requester_id: string | null; assignee_id: string | null; resume_status?: string | null;
  eval_assessment?: string | null; eval_solution?: string | null; eval_method?: string | null; eval_effort_days?: number | string | null; eval_delivery_date?: string | null; eval_decision?: string | null;
  release_notes?: string | null; release_version?: string | null; released_at?: string | null; deprecated_at?: string | null;
}
const TERMINAL = ['Rejected', 'Closed', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope'];
const PIPELINE = ['New Submission', 'Initial Review', 'Information Required', 'Technical Evaluation', 'Accepted for R&D', 'Development', 'Internal Testing', 'Requester Testing', 'Modification Required', 'Final Approval'];
const DELIVERY = ['Accepted for R&D', 'Development', 'Internal Testing', 'Requester Testing', 'Modification Required', 'Final Approval'];
/** Still being worked on by the team (not delivered, closed, declined or parked). */
export const inPipeline = (s: string) => PIPELINE.includes(s);
export const isFinished = (s: string) => TERMINAL.includes(s) || s === 'Released';
export const statusTone = (s: string): 'gray' | 'blue' | 'amber' | 'red' | 'green' =>
  ['Released', 'Accepted for R&D'].includes(s) ? 'green' : ['New Submission', 'Development', 'Final Approval'].includes(s) ? 'blue'
  : ['Initial Review', 'Technical Evaluation', 'Information Required', 'Internal Testing', 'Requester Testing', 'Modification Required', 'Pending External Dependency', 'On Hold'].includes(s) ? 'amber'
  : ['Rejected', 'Not Technically Feasible'].includes(s) ? 'red' : 'gray';
/** What the requester has to do for a status (shown in the ticket and in the e-mail). */
export const ACTION_NEEDED: Record<string, string> = {
  'Information Required': 'The R&D engineer needs more information from you. Please answer in the ticket.',
  'Requester Testing': 'Please test the solution and confirm that it meets your requirements, or report what must change.',
  Released: 'The solution is released. Please confirm that it meets your requirements so the ticket can be closed.',
};

export interface Move { to: string; label: string; note: 'required' | 'optional' | 'none'; by: 'requester' | 'rd' | 'admin'; hint?: string }
/** Everything the person may do with the ticket's status now. The server uses the same list, so a button that is not here can never work. */
export function movesFor(u: Actor, t: AiLite): Move[] {
  const out: Move[] = []; const s = t.status; const admin = isAdminA(u); const manage = canManage(u, t);
  const mine = !!t.requester_id && t.requester_id === u.id; const add = (m: Move) => { if (!out.some((x) => x.to === m.to)) out.push(m); };
  const back = t.resume_status && t.resume_status !== s ? t.resume_status : 'Initial Review';
  if (manage) {
    if (s === 'New Submission') add({ to: 'Initial Review', label: 'Start review', note: 'none', by: 'rd' });
    if (s === 'Initial Review') { add({ to: 'Technical Evaluation', label: 'Move to technical evaluation', note: 'none', by: 'rd' }); add({ to: 'Information Required', label: 'Ask the requester for information', note: 'required', by: 'rd', hint: 'What do you need to know?' }); }
    if (s === 'Information Required') { add({ to: 'Initial Review', label: 'Back to initial review', note: 'optional', by: 'rd' }); add({ to: 'Technical Evaluation', label: 'Move to technical evaluation', note: 'optional', by: 'rd' }); }
    if (s === 'Technical Evaluation') add({ to: 'Information Required', label: 'Ask the requester for information', note: 'required', by: 'rd', hint: 'What do you need to know?' });
    if (s === 'Accepted for R&D') add({ to: 'Development', label: 'Start development', note: 'optional', by: 'rd' });
    if (s === 'Development') add({ to: 'Internal Testing', label: 'Move to internal testing', note: 'optional', by: 'rd' });
    if (s === 'Internal Testing') { add({ to: 'Requester Testing', label: 'Ask the requester to test', note: 'required', by: 'rd', hint: 'Testing instructions: where to get the version and what to check' }); add({ to: 'Development', label: 'Back to development', note: 'optional', by: 'rd' }); }
    if (s === 'Requester Testing') { add({ to: 'Modification Required', label: 'Modification required', note: 'required', by: 'rd', hint: 'What must change?' }); add({ to: 'Final Approval', label: 'Final approval without the requester', note: 'required', by: 'rd', hint: 'Why can the requester\'s confirmation be skipped?' }); }
    if (s === 'Modification Required') add({ to: 'Development', label: 'Back to development', note: 'optional', by: 'rd' });
    if (s === 'Final Approval') add({ to: 'Modification Required', label: 'Modification required', note: 'required', by: 'rd', hint: 'What must change?' });
    if (s === 'Released') add({ to: 'Closed', label: 'Close the ticket', note: 'required', by: 'rd', hint: 'Closure reason (for example: closed under the closure policy, no reply from the requester)' });
    if (s === 'Pending External Dependency' || s === 'On Hold') add({ to: back, label: `Resume (back to ${back})`, note: 'optional', by: 'rd' });
    if (!isFinished(s) && !['Rejected', 'Deferred', 'Pending External Dependency', 'On Hold'].includes(s)) for (const x of SPECIAL_STATUSES) if (x !== s) add({ to: x, label: x === 'On Hold' ? 'Put on hold' : x === 'Pending External Dependency' ? 'Pending external dependency' : `Mark as: ${x}`, note: 'required', by: 'rd', hint: x === 'Duplicate Request' ? 'Which ticket is it a duplicate of, and why?' : 'Reason' });
  }
  if (admin) {
    if (s === 'Technical Evaluation') { add({ to: 'Accepted for R&D', label: 'Approve for R&D', note: 'optional', by: 'admin' }); add({ to: 'Deferred', label: 'Defer', note: 'required', by: 'admin', hint: 'Reason for the deferral' }); add({ to: 'Rejected', label: 'Reject', note: 'required', by: 'admin', hint: 'Reason for the rejection' }); }
    if (s === 'Accepted for R&D') { add({ to: 'Deferred', label: 'Defer', note: 'required', by: 'admin', hint: 'Reason for the deferral' }); add({ to: 'Rejected', label: 'Reject', note: 'required', by: 'admin', hint: 'Reason for the rejection' }); }
    if (s === 'Final Approval') add({ to: 'Released', label: 'Approve deployment and release', note: 'optional', by: 'admin' });
    if (s === 'Deferred') add({ to: 'Technical Evaluation', label: 'Reopen the evaluation', note: 'required', by: 'admin', hint: 'Why is it reopened?' });
    if (['Rejected', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope'].includes(s)) add({ to: 'Initial Review', label: 'Reopen the ticket', note: 'required', by: 'admin', hint: 'Why is it reopened?' });
    if (s === 'Closed') add({ to: 'Modification Required', label: 'Reopen the ticket', note: 'required', by: 'admin', hint: 'Why is it reopened?' });
  }
  if (mine) {
    if (s === 'Information Required') add({ to: back === 'Information Required' ? 'Initial Review' : back, label: 'Send my answer', note: 'required', by: 'requester', hint: 'Your answer to the engineer\'s question' });
    if (s === 'Requester Testing') { add({ to: 'Final Approval', label: 'The solution meets my requirements', note: 'optional', by: 'requester' }); add({ to: 'Modification Required', label: 'Request modifications / report an issue', note: 'required', by: 'requester', hint: 'What did you find, or what must change?' }); }
    if (s === 'Released') add({ to: 'Closed', label: 'Confirm and close the ticket', note: 'optional', by: 'requester' });
  }
  return out;
}
/** What is missing before a ticket can be approved for R&D (the evaluation record). */
export function evalMissing(t: AiLite): string[] {
  const m: string[] = []; if (!String(t.eval_assessment ?? '').trim()) m.push('Technical Assessment'); if (!String(t.eval_solution ?? '').trim()) m.push('Proposed Solution'); if (!t.eval_method) m.push('Implementation method');
  if (t.eval_effort_days == null || t.eval_effort_days === '' || Number(t.eval_effort_days) <= 0) m.push('Estimated Effort'); if (!t.eval_delivery_date) m.push('Expected Delivery Date'); if (!t.assignee_id) m.push('Assigned R&D Engineer'); return m;
}
/** The first reason a move is refused, or null. */
export function checkMove(u: Actor, t: AiLite, to: string, note: string): string | null {
  const m = movesFor(u, t).find((x) => x.to === to); if (!m) return 'This status change is not allowed now';
  if (m.note === 'required' && String(note ?? '').trim().length < 3) return m.hint ? `Write: ${m.hint}` : 'Write the note first';
  if (to === 'Accepted for R&D') { const miss = evalMissing(t); if (miss.length) return `Complete the evaluation first. Missing: ${miss.join(', ')}`; }
  if (to === 'Released') { if (String(t.release_notes ?? '').trim().length < 10) return 'Write the release notes first (Testing and release section)'; if (!String(t.release_version ?? '').trim()) return 'Enter the release version first (Testing and release section)'; }
  return null;
}
/** The comment kind a status note is filed under in the conversation. */
export const noteKind = (to: string) => ({ 'Information Required': 'clarification', 'Requester Testing': 'testing', 'Modification Required': 'feedback', Released: 'release', Closed: 'closure' } as Record<string, string>)[to] ?? 'comment';
/** What the engineer's decision means for the evaluation record. */
export const decisionOf = (to: string): 'Approved' | 'Rejected' | 'Deferred' | null => (to === 'Accepted for R&D' ? 'Approved' : to === 'Rejected' ? 'Rejected' : to === 'Deferred' ? 'Deferred' : null);

/* ------------------------------------------------------------ permissions */
/** Everything about a ticket: the requester and the R&D team. Other people only see the repository card. */
/** The engineer a ticket is assigned to (whatever his portal role) works that ticket like the R&D team: sees it in full, writes internal notes, moves its status. */
export const isAssignee = (u: Actor, t: { assignee_id?: string | null }) => !!t.assignee_id && t.assignee_id === u.id;
export const canSeeFull = (u: Actor, t: Pick<AiLite, 'requester_id'> & { assignee_id?: string | null }) => isRd(u) || isAssignee(u, t) || (!!t.requester_id && t.requester_id === u.id);
export const canManage = (u: Actor, t: Pick<AiLite, 'assignee_id'>) => isAdminA(u) || isAssignee(u, t) || (u.role === 'rd_engineer' && !t.assignee_id);
export const canComment = (u: Actor, t: AiLite) => canSeeFull(u, t) && t.status !== 'Closed' || isAdminA(u);
export const canUpload = canComment;

/* ------------------------------------------------------------ repository */
export const STAGES = ['Proposed Ideas', 'Approved R&D Initiatives', 'Solutions Under Development', 'Released Company Solutions', 'Deprecated Solutions'] as const;
/** Where a ticket stands in the repository, or null when it is not part of it (rejected, duplicate, closed without a release ...). */
export function stageOf(t: AiLite): (typeof STAGES)[number] | null {
  if (t.deprecated_at) return 'Deprecated Solutions';
  if (t.released_at && ['Released', 'Closed'].includes(t.status)) return 'Released Company Solutions';
  if (['Development', 'Internal Testing', 'Requester Testing', 'Modification Required', 'Final Approval'].includes(t.status)) return 'Solutions Under Development';
  if (t.status === 'Accepted for R&D' || (t.eval_decision === 'Approved' && !isFinished(t.status))) return 'Approved R&D Initiatives';
  if (['Rejected', 'Closed', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope'].includes(t.status)) return null;
  return 'Proposed Ideas';
}
/** Voting is open only while a ticket is Submitted or Under study (so the team can see what people want before deciding). */
export const VOTE_STATUSES = ['New Submission', 'Initial Review', 'Technical Evaluation', 'Information Required'];
export const votable = (t: AiLite) => VOTE_STATUSES.includes(t.status) && !t.deprecated_at;
/** Skills and MCP tools go to the "AI Skills & MCP" repository; every other solution to the "AI Solutions" repository. */
export const kindOf = (t: AiLite & { category?: string }): 'skill' | 'solution' => (t.eval_method ? (['AI Skill', 'MCP Tool'].includes(t.eval_method) ? 'skill' : 'solution') : t.category === SKILL_CATEGORY ? 'skill' : 'solution');

/* ------------------------------------------------------------ validation */
const s = (v: unknown) => String(v ?? '').replace(/\r\n/g, '\n').trim();
export interface NewAi { title: string; category?: string; software: string; software_other?: string | null; request_type: string; skill_kind?: string | null; description: string; current_workflow: string; proposed_workflow: string; expected_outcome: string; expected_value: string; priority: string;
  software_version?: string | null; existing_tools?: string | null; reference_standards?: string | null; api_requirements?: string | null; constraints_text?: string | null }
const LIMITS: Record<string, number> = { title: 150, software_other: 80, description: 4000, current_workflow: 4000, proposed_workflow: 4000, expected_outcome: 3000, expected_value: 3000, software_version: 80, existing_tools: 1000, reference_standards: 1000, api_requirements: 1000, constraints_text: 1000 };
/** The first problem with a new ticket, or null. Everything is mandatory except the optional technical fields. */
export function validateAiNew(b: Partial<NewAi>): string | null {
  const one = (list: readonly string[], v: unknown) => list.includes(s(v));
  if (s(b.title).length < 5) return 'Enter a ticket title (at least 5 characters)';
  if (!one(AI_SOFTWARE, b.software)) return 'Select the related software / platform';
  if (s(b.software) === 'Others' && s(b.software_other).length < 2) return 'Write the name of the software';
  if (!one(AI_REQUEST_TYPES, b.request_type)) return 'Select the request type';
  if (SKILL_TYPES.includes(s(b.request_type)) && !one(AI_SKILL_KINDS, b.skill_kind)) return 'Select what kind of Skill request this is';
  if (s(b.description).length < 20) return 'Describe the request (at least 20 characters)';
  if (s(b.request_type) !== 'General Idea') {   /* General Idea entries can be short; the other types need the full picture */
    const std = s(b.request_type) === 'Update BIM Standard', tool = s(b.request_type) === 'New Tool';   /* wording follows the form labels of each type (lib/aiTypeGuide.ts) */
    if (s(b.current_workflow).length < 10) return std ? 'Describe the current rule and the issue' : 'Describe the current workflow or the existing problem';
    if (s(b.proposed_workflow).length < 10) return std ? 'Describe the proposed change' : tool ? 'Describe how the proposed tool should behave' : 'Describe the AI-assisted workflow you propose';
    if (s(b.expected_outcome).length < 10) return std ? 'List the documents and templates affected' : tool ? 'Describe the expected output' : 'Describe the expected outcome';
    if (s(b.expected_value).length < 5) return std ? 'Give the reason and the benefit of the change' : tool ? 'Describe the expected value or time saved' : 'Describe the expected value or quality improvement';
  }
  if (!one(AI_PRIORITIES, b.priority)) return 'Select the priority';
  for (const [k, max] of Object.entries(LIMITS)) if (s((b as any)[k]).length > max) return `"${k.replace(/_/g, ' ')}" is too long (at most ${max} characters)`;
  return null;
}
/** The fields of a new request that are missing or too short, to highlight them in the form (same rules as validateAiNew, in form order). */
export function missingKeys(b: Partial<NewAi>): string[] {
  const out: string[] = []; const len = (k: string, n: number) => { if (s((b as any)[k]).length < n) out.push(k); };
  len('title', 5); if (!AI_REQUEST_TYPES.includes(s(b.request_type) as any)) out.push('request_type'); if (!AI_SOFTWARE.includes(s(b.software) as any)) out.push('software');
  else if (s(b.software) === 'Others') len('software_other', 2);
  if (SKILL_TYPES.includes(s(b.request_type)) && !AI_SKILL_KINDS.includes(s(b.skill_kind) as any)) out.push('skill_kind');
  len('description', 20);
  if (s(b.request_type) !== 'General Idea') { len('current_workflow', 10); len('proposed_workflow', 10); len('expected_outcome', 10); len('expected_value', 5); }
  if (!AI_PRIORITIES.includes(s(b.priority) as any)) out.push('priority');
  return out;
}
/** Evaluation record fields the R&D engineer may save. Returns the clean values, or the message to show. */
export function cleanEval(b: any): { ok: boolean; v?: Record<string, any>; error?: string } {
  const txt = (k: string, max = 4000) => { const x = s(b?.[k]); return x.length > max ? null : x || null; };
  const v: Record<string, any> = {}; for (const k of ['eval_assessment', 'eval_impact', 'eval_compat_bim', 'eval_compat_mcp', 'eval_security', 'eval_existing', 'eval_solution', 'eval_approach', 'eval_dependencies', 'eval_reason']) { const x = txt(k); if (x === null && s(b?.[k])) return { ok: false, error: 'A text is too long (4000 characters at most)' }; v[k] = x; }
  const f = s(b?.eval_feasibility); if (f && !(AI_FEASIBILITY as readonly string[]).includes(f)) return { ok: false, error: 'Choose the technical feasibility from the list' }; v.eval_feasibility = f || null;
  const m = s(b?.eval_method); if (m && !(AI_METHODS as readonly string[]).includes(m)) return { ok: false, error: 'Choose the implementation method from the list' }; v.eval_method = m || null;
  const eff = s(b?.eval_effort_days); if (eff && !(Number.isFinite(Number(eff)) && Number(eff) > 0 && Number(eff) <= 3650)) return { ok: false, error: 'The estimated effort must be a number of days (more than 0)' }; v.eval_effort_days = eff ? Math.round(Number(eff) * 10) / 10 : null;
  const us = s(b?.eval_users); if (us && !(/^\d+$/.test(us) && Number(us) <= 1_000_000)) return { ok: false, error: 'The number of users must be a whole number' }; v.eval_users = us ? Number(us) : null;
  const d = s(b?.eval_delivery_date); if (d && !(/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)))) return { ok: false, error: 'The delivery date is not valid' }; v.eval_delivery_date = d || null;
  v.eval_standard = b?.eval_standard === true ? true : b?.eval_standard === false ? false : null;
  return { ok: true, v };
}
export const RELEASE_FIELDS = ['release_version', 'release_notes', 'documentation', 'user_guide', 'lessons_learned', 'testing_notes'] as const;
export function cleanRelease(b: any): { ok: boolean; v?: Record<string, string | null>; error?: string } {
  const v: Record<string, string | null> = {}; for (const k of RELEASE_FIELDS) { const x = s(b?.[k]); if (x.length > (k === 'release_version' ? 40 : 6000)) return { ok: false, error: `"${k.replace(/_/g, ' ')}" is too long` }; v[k] = x || null; } return { ok: true, v };
}
export const safeUrl = (u: unknown): string | null => { const x = s(u); if (!x || x.length > 1000 || !/^https?:\/\//i.test(x)) return null; try { new URL(x); return x; } catch { return null; } };

/* ------------------------------------------------------------ dashboards */
export interface AiRow extends AiLite { id: string; ticket_no: number; title: string; category: string; software: string; priority: string; created_at: string; status_at?: string; requester_name?: string; requester_department?: string | null; requester_business_unit?: string | null; assignee_name?: string | null; progress?: number; votes?: number;
  reviewed_at?: string | null; decided_at?: string | null; dev_started_at?: string | null; dev_done_at?: string | null; closed_at?: string | null; eval_users?: number | null; eval_standard?: boolean | null }
export const REQUESTER_BUCKETS = [['mine', 'My Tickets'], ['new', 'New Tickets'], ['review', 'Under Review'], ['dev', 'Under Development'], ['awaiting', 'Awaiting My Response'], ['testing', 'Under Testing'], ['completed', 'Completed Tickets'], ['closed', 'Closed Tickets']] as const;
export function inRequesterBucket(key: string, t: AiLite): boolean {
  const x = t.status;
  switch (key) {
    case 'mine': return true; case 'new': return x === 'New Submission'; case 'review': return ['Initial Review', 'Technical Evaluation'].includes(x);
    case 'dev': return ['Accepted for R&D', 'Development', 'Modification Required', 'Final Approval'].includes(x); case 'awaiting': return ['Information Required', 'Requester Testing', 'Released'].includes(x);
    case 'testing': return ['Internal Testing', 'Requester Testing'].includes(x); case 'completed': return x === 'Released'; case 'closed': return x === 'Closed'; default: return false;
  }
}
export const RD_BUCKETS = [['all', 'All Tickets'], ['unassigned', 'Unassigned'], ['new', 'New Submissions'], ['eval', 'Awaiting Evaluation'], ['info', 'Awaiting Requester Information'], ['dev', 'Under Development'], ['testing', 'Under Testing'], ['overdue', 'Overdue'], ['high', 'High Priority'], ['release', 'Awaiting Release'], ['mine', 'My Assigned Tickets']] as const;
export const isOverdue = (t: AiLite & { eval_delivery_date?: string | null }, today: string) => !!t.eval_delivery_date && t.eval_delivery_date.slice(0, 10) < today && DELIVERY.includes(t.status);
export function inRdBucket(key: string, t: AiLite & { priority?: string }, u: Actor, today: string): boolean {
  const x = t.status;
  switch (key) {
    case 'all': return true; case 'unassigned': return !t.assignee_id && !isFinished(x) && x !== 'Deferred'; case 'new': return x === 'New Submission'; case 'eval': return ['Initial Review', 'Technical Evaluation'].includes(x);
    case 'info': return x === 'Information Required'; case 'dev': return ['Accepted for R&D', 'Development', 'Modification Required'].includes(x); case 'testing': return ['Internal Testing', 'Requester Testing'].includes(x);
    case 'overdue': return isOverdue(t, today); case 'high': return inPipeline(x) && ['High', 'Urgent'].includes(String(t.priority)); case 'release': return x === 'Final Approval'; case 'mine': return t.assignee_id === u.id; default: return false;
  }
}
export function countBy<T>(list: T[], key: (t: T) => string | null | undefined): { name: string; value: number }[] {
  const m = new Map<string, number>(); for (const t of list) { const k = String(key(t) ?? '').trim() || '(none)'; m.set(k, (m.get(k) ?? 0) + 1); } return [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}
const days = (a?: string | null, b?: string | null) => (a && b ? (Date.parse(b) - Date.parse(a)) / 86400000 : null);
const mean = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null && Number.isFinite(x) && x >= 0); return v.length ? Math.round((v.reduce((p, c) => p + c, 0) / v.length) * 10) / 10 : null; };
export function mgmtKpis(list: AiRow[], today: string) {
  const skill = (t: AiRow) => kindOf(t) === 'skill';
  return {
    total: list.length, open: list.filter((t) => inPipeline(t.status)).length,
    completed: list.filter((t) => t.status === 'Released' || (t.status === 'Closed' && !!t.released_at)).length,
    rejectedDeferred: list.filter((t) => ['Rejected', 'Deferred'].includes(t.status)).length,
    skillsDeveloped: list.filter((t) => skill(t) && !!t.released_at && !t.deprecated_at).length,
    skillsUnderDev: list.filter((t) => skill(t) && stageOf(t) === 'Solutions Under Development').length,
    overdue: list.filter((t) => isOverdue(t, today)).length,
    avgEvalDays: mean(list.map((t) => days(t.created_at, t.decided_at))), avgDevDays: mean(list.map((t) => days(t.dev_started_at, t.dev_done_at))), avgFirstResponseDays: mean(list.map((t) => days(t.created_at, t.reviewed_at))),
  };
}
/** Requests that keep coming back (same category and software, two or more tickets): the best candidates for one shared company-wide automation. */
export function recurring(list: AiRow[]): { category: string; software: string; count: number; votes: number; open: number }[] {
  const m = new Map<string, { category: string; software: string; count: number; votes: number; open: number }>();
  for (const t of list) { if (['Rejected', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope'].includes(t.status)) continue; const ty = (t as any).request_type || t.category; const k = `${ty}|${t.software}`; const e = m.get(k) ?? m.set(k, { category: ty, software: t.software, count: 0, votes: 0, open: 0 }).get(k)!; e.count++; e.votes += t.votes ?? 0; if (!isFinished(t.status)) e.open++; }
  return [...m.values()].filter((e) => e.count >= 2).sort((a, b) => b.count - a.count || b.votes - a.votes);
}
export function workload(list: AiRow[], engineers: { id: string; name: string }[], today: string) {
  return engineers.map((e) => { const mine = list.filter((t) => t.assignee_id === e.id); const active = mine.filter((t) => inPipeline(t.status));
    return { id: e.id, name: e.name, active: active.length, dev: active.filter((t) => ['Development', 'Modification Required', 'Accepted for R&D'].includes(t.status)).length, testing: active.filter((t) => ['Internal Testing', 'Requester Testing'].includes(t.status)).length, overdue: active.filter((t) => isOverdue(t, today)).length,
      progress: active.length ? Math.round(active.reduce((p, t) => p + (t.progress ?? 0), 0) / active.length) : 0, completed: mine.filter((t) => t.status === 'Released' || t.status === 'Closed').length }; });
}
/** Search words (any order, accents ignored) against the title, category, software and number. */
export const matches = (t: { ticket_no: number; title: string; category: string; software: string; request_type?: string | null }, term: string) => {
  const n = (x: string) => x.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase(); const hay = n(`${aiNo(t.ticket_no, t.request_type)} ${t.ticket_no} ${t.title} ${t.category} ${t.software}`); return n(term).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};

/* ------------------------------------------------------------ timeline */
/** The progress line of a ticket: Requested, Under study, Approved, In Progress, Testing, Published; declined tickets end in Rejected. */
export const TIMELINE_MAIN: [string, string][] = [['Requested', '#8C8C8C'], ['Under study', '#F8CBAD'], ['Approved', '#FFC000'], ['In Progress', '#9DDCF9'], ['Testing', '#0E7AA3'], ['Published', '#92D86B']];
export const TIMELINE_REJECT: [string, string][] = [['Requested', '#8C8C8C'], ['Under study', '#F8CBAD'], ['Rejected', '#FF0000']];
const STAGE_OF_STATUS: Record<string, number> = { 'New Submission': 0, 'Initial Review': 1, 'Information Required': 1, 'Technical Evaluation': 1, Deferred: 1, 'Accepted for R&D': 2, Development: 3, 'Modification Required': 3, 'Internal Testing': 4, 'Requester Testing': 4, 'Final Approval': 4, Released: 5 };
const DECLINED = ['Rejected', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope'];
export interface TimelineStep { label: string; color: string; done: boolean; current: boolean }
export function timelineOf(t: { status: string; resume_status?: string | null; released_at?: string | null }): { steps: TimelineStep[]; rejected: boolean; stage: string } {
  const st = (t.status === 'On Hold' || t.status === 'Pending External Dependency') ? (t.resume_status || 'Technical Evaluation') : t.status;
  const rejected = DECLINED.includes(st) || (st === 'Closed' && !t.released_at);
  const track = rejected ? TIMELINE_REJECT : TIMELINE_MAIN; const idx = rejected ? 2 : st === 'Closed' ? 5 : (STAGE_OF_STATUS[st] ?? 0);
  return { steps: track.map(([label, color], i) => ({ label, color, done: i <= idx, current: i === idx })), rejected, stage: track[idx][0] };
}

/* ------------------------------------------------------------ e-mail texts */
type MailT = { ticket_no: number | string; title: string; category: string; software: string; priority: string; request_type?: string | null };
export type AiMail =
  | { kind: 'received' } | { kind: 'new'; by: string } | { kind: 'assigned'; by: string } | { kind: 'watching'; by: string } | { kind: 'watch'; to: string; by: string }
  | { kind: 'status'; to: string; by: string; note?: string | null } | { kind: 'reply'; by: string; body: string; toRequester: boolean };
const brief = (t: MailT) => [`Ticket: ${aiNo(t.ticket_no, t.request_type)} - ${t.title}`, `Type: ${t.request_type || t.category}`, `Software: ${t.software}`, `Priority: ${t.priority}`];
/** Subject and text of each e-mail of the AI ticket workflow. Internal R&D notes are never put in any e-mail. */
export function aiMessage(t: MailT, m: AiMail, name: string, link: string | null): { subject: string; text: string } {
  const no = aiNo(t.ticket_no, t.request_type); const open = link ? ['', `Open it in the portal: ${link}`] : []; const hi = [`Hello ${name},`, '']; const sig = ['', 'ECG BIM Department - New Idea'];
  switch (m.kind) {
    case 'received': return { subject: `[${no}] We received your New Idea Request: ${t.title}`, text: [...hi, 'We received your New Idea Request. A BIM R&D engineer will review it and you will get an e-mail whenever the status changes or we need something from you.', '', ...brief(t), ...open, ...sig].join('\n') };
    case 'new': return { subject: `[${no}] New Idea Request (${t.priority}): ${t.title}`, text: [...hi, `${m.by} submitted a new idea request. It is waiting for review and an engineer.`, '', ...brief(t), ...open, ...sig].join('\n') };
    case 'assigned': return { subject: `[${no}] New Idea Request assigned to you (${t.priority}): ${t.title}`, text: [...hi, `${m.by} assigned this New Idea Request to you.`, '', ...brief(t), ...open, ...sig].join('\n') };
    case 'watching': return { subject: `[${no}] You are following a New Idea Request: ${t.title}`, text: [...hi, `${m.by} added you as a watcher of this New Idea Request. You will get an e-mail whenever its status changes.`, '', ...brief(t), ...open, ...sig].join('\n') };
    case 'watch': return { subject: `[${no}] ${m.to}: ${t.title}`, text: [...hi, `The status of the New Idea Request you are following changed to: ${m.to} (by ${m.by}).`, '', ...brief(t), ...open, ...sig].join('\n') };
    case 'status': { const need = ACTION_NEEDED[m.to]; return { subject: `[${no}] ${need ? 'Action required - ' : ''}${m.to}: ${t.title}`, text: [...hi, `The status of your New Idea Request changed to: ${m.to} (by ${m.by}).`, ...(m.note ? ['', m.note] : []), ...(need ? ['', need] : []), '', ...brief(t), ...open, ...sig].join('\n') }; }
    case 'reply': return { subject: `[${no}] ${m.toRequester ? 'New message from the BIM R&D team' : 'The requester replied'}: ${t.title}`, text: [...hi, `${m.by} wrote:`, '', m.body, '', ...brief(t), ...open, ...sig].join('\n') };
  }
}
