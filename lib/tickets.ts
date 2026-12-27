// BIM Ticket (troubleshooting / new tool) workflow rules and e-mail texts (pure; unit tested). No imports on purpose.
//   New ticket -> routed automatically: Troubleshooting -> the BIM Managers and BIM Coordinators of the selected project; New Tool / New Skill -> the BIM Managers only (project BIM).   (Assigned)
//   The engineer solves it (final solution = text + image) or hands it to a colleague from the org chart -> Answered = waiting for review
//   -> (a reviewer edits and confirms) Resolved + e-mail to the requester.   A reviewer may return a solution to the engineer.
//   When nobody can be found automatically the ticket stays New and the Administrator transfers it.
export const SOFTWARE = ['Revit', 'Civil 3D', 'Navisworks', 'Autodesk Forma', 'AutoCAD', 'Plant 3D', 'InfraWorks', 'ArcGIS', 'N/A', 'Other'] as const;
/** What to write in the description box, by ticket type (shown as the hint inside the box). */
export const problemHint = (type: string): string => type === 'Troubleshooting' ? 'What happened, what you expected, any error message, and any trials you made to solve it'
  : type === 'Review Family' ? 'Which family or content to review, which standard or checklist to apply, and any specific concerns (naming, parameters, LOD, performance)'
  : 'Select the ticket type first: this box then tells you what to write';
export const TICKET_TYPES = ['Troubleshooting', 'Review Family'] as const;
/** New Tool and New Skill tickets always belong to project BIM and go to the BIM Managers only. */
export const isBimType = (_type: string) => false;   /* kept for callers; BIM Support tickets always carry a real project */
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export const TICKET_STATUSES = ['New', 'Assigned', 'Answered', 'Resolved'] as const;
export const STATUS_LABEL: Record<string, string> = { New: 'New', Assigned: 'Assigned', Answered: 'Awaiting review', Resolved: 'Resolved' };
export const ASSIGNEE_ROLES = ['bim_manager', 'bim_coordinator', 'bim_specialist'] as const;
/** Number prefix of each BIM Support type: TS-0014, FA-0015. The number itself is one counter for the whole BIM Support tab. Unknown or old types keep TS. */
export const TICKET_PREFIX: Record<string, string> = { Troubleshooting: 'TS', 'Review Family': 'FA' };
export const ticketNo = (n: number | string, type?: string | null) => `${TICKET_PREFIX[String(type ?? '').trim()] ?? 'TS'}-${String(n).padStart(4, '0')}`;
export const priorityRank = (p: string) => PRIORITIES.indexOf(p as any);

/** recipient = the person was one of the engineers the ticket was routed to (while nobody has taken it, any of them may solve it). */
export interface TicketLite { status: string; requester_id: string | null; assignee_id: string | null; recipient?: boolean; is_public?: boolean }
export const RD_LABEL = 'R&D BIM Engineer';
/** Who a new ticket goes to: Troubleshooting -> BIM Managers/Coordinators of the project; New Tool / New Skill -> the BIM Managers only (project BIM), who solve it or forward it to an engineer. */
export const routeLabel = (type: string) => (isBimType(type) ? 'BIM Managers' : 'BIM Managers and BIM Coordinators of the project');
export interface Actor { id: string; role: string; reviewer?: boolean }
export const isAdmin = (u: Actor) => u.role === 'admin';
/** Reviewers are chosen by the Administrator: they review, edit and confirm the answers (the Administrator always can). */
export const isReviewer = (u: Actor) => isAdmin(u) || u.reviewer === true;
/** The Administrator and the reviewers see every ticket; everybody else sees the ones he sent or that were transferred to him, plus the tickets marked public (see canRead). A ticket becomes public when it is resolved; the Administrator can untick it. */
export const canView = (u: Actor, t: TicketLite) => isReviewer(u) || (!!t.requester_id && t.requester_id === u.id) || (!!t.assignee_id && t.assignee_id === u.id) || t.recipient === true;
/** Whoever canView may read it; and every user (general access / guest accounts included) may read a ticket the Administrator marked public. Read-only: no draft answers, no contact details, no actions (canView / isInvolved and the action rules decide those). */
export const canRead = (u: Actor, t: TicketLite) => canView(u, t) || t.is_public === true;
/** Involved in the ticket (sent it, answers it, was routed it, reviews it): sees the requester's contact details. Others only read a resolved ticket. */
export const isInvolved = (u: Actor, t: TicketLite) => isReviewer(u) || (!!t.requester_id && t.requester_id === u.id) || (!!t.assignee_id && t.assignee_id === u.id) || t.recipient === true;
/** The engineer it was transferred to answers while it is Assigned; the Administrator may answer anything that is not resolved. */
export const canAnswer = (u: Actor, t: TicketLite) => (isAdmin(u) && t.status !== 'Resolved') || (t.status === 'Assigned' && ((!!t.assignee_id && t.assignee_id === u.id) || (!t.assignee_id && t.recipient === true)));
/** Whoever may solve it may also hand it over to another person from the org chart. */
export const canAssign = (u: Actor, t: TicketLite) => canAnswer(u, t);
export const canReturn = (u: Actor, t: TicketLite) => isReviewer(u) && t.status === 'Answered' && !!t.assignee_id;
/** The Administrator may confirm any open ticket; a reviewer confirms answers that are waiting for review. */
export const canResolve = (u: Actor, t: TicketLite) => (isAdmin(u) && t.status !== 'Resolved') || (isReviewer(u) && t.status === 'Answered');
/** A resolved ticket may be reopened by the requester, the engineer who received or solved it, a reviewer or the Administrator. */
export const canReopen = (u: Actor, t: TicketLite) => t.status === 'Resolved' && (isReviewer(u) || (!!t.requester_id && t.requester_id === u.id) || (!!t.assignee_id && t.assignee_id === u.id) || t.recipient === true);
/** The requester must never see an unconfirmed answer or the internal steps. */
export const showDraft = (u: Actor, t: TicketLite) => isReviewer(u) || (!!t.assignee_id && t.assignee_id === u.id) || t.recipient === true;

/** Watchers follow a ticket by e-mail until it is closed. The requester (and the reviewers) manage the list while the ticket is open. */
export const MAX_WATCHERS = 10;
/** Only ECG e-mail addresses may watch a ticket (internal ticket details are never sent outside the company). */
export const WATCHER_DOMAIN = 'ecgsa.com';
export const isEcgEmail = (e: string) => e.toLowerCase().endsWith('@' + WATCHER_DOMAIN);
export const canWatch = (u: Actor, t: TicketLite) => t.status !== 'Resolved' && (isReviewer(u) || (!!t.requester_id && t.requester_id === u.id));
/** Splits what was typed (commas, semicolons, spaces or new lines) into valid, lower-case, unique e-mail addresses. `bad` holds what is not an e-mail address. */
export function parseWatchers(input: unknown): { emails: string[]; bad: string[] } {
  const parts = (Array.isArray(input) ? input.map(String) : String(input ?? '').split(/[\s,;]+/)).map((x) => x.trim().replace(/^<|>$/g, '').toLowerCase()).filter(Boolean);
  const emails: string[] = [], bad: string[] = [];
  for (const x of parts) { if (/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/.test(x) && x.length <= 120) { if (!emails.includes(x)) emails.push(x); } else bad.push(x); }
  return { emails, bad };
}
/** The first problem with a list of watchers, or null. */
export function validateWatchers(input: unknown): string | null {
  const { emails, bad } = parseWatchers(input); if (bad.length) return `Not a valid e-mail address: ${bad[0]}`; const out = emails.find((e) => !isEcgEmail(e)); if (out) return `Only ECG e-mail addresses (@${WATCHER_DOMAIN}) can be added: ${out}`; if (emails.length > MAX_WATCHERS) return `You can add up to ${MAX_WATCHERS} watchers`; return null;
}

export interface NewTicket { project_id: string; ticket_type: string; software: string; title: string; problem: string; priority: string; extension: string; mobile?: string | null }
/** Returns the first problem with a new ticket, or null. Everything is mandatory except the mobile number and the image. */
export function validateNew(b: Partial<NewTicket>): string | null {
  const t = (v: unknown) => String(v ?? '').trim();
  if (!t(b.project_id)) return 'Select the project'; if (!(TICKET_TYPES as readonly string[]).includes(t(b.ticket_type))) return 'Select the ticket type'; if (!(SOFTWARE as readonly string[]).includes(t(b.software))) return 'Select the software';
  if (t(b.title).length < 3) return 'Enter a title (at least 3 characters)'; if (t(b.problem).length < 10) return 'Enter the description (at least 10 characters)';
  if (!(PRIORITIES as readonly string[]).includes(t(b.priority))) return 'Select the priority'; if (!t(b.extension)) return 'Enter your extension';
  if (t(b.extension).length > 20 || !/^[\d\s+\-()#.]+$/.test(t(b.extension))) return 'The extension can only contain digits'; if (t(b.mobile) && !/^[\d\s+\-()]{6,25}$/.test(t(b.mobile))) return 'The mobile number is not valid';
  return null;
}

const sig = ['', 'ECG BIM Department'];
const head = (name: string) => [`Hello ${name},`, ''];
const brief = (t: { ticket_no: number | string; title: string; project_name: string; software: string; priority: string; ticket_type?: string }) => [`Ticket: ${ticketNo(t.ticket_no, t.ticket_type)} - ${t.title}`, `Type: ${t.ticket_type ?? 'Troubleshooting'}`, `Project: ${t.project_name}`, `Software: ${t.software}`, `Priority: ${t.priority}`];
type T = { ticket_no: number | string; title: string; project_name: string; software: string; priority: string; problem?: string; ticket_type?: string; requester?: string[] };
/** Who sent the ticket, as the lines of the engineer's e-mail (only what is filled in). */
export function requesterLines(r: { name?: string | null; email?: string | null; branch?: string | null; department?: string | null; position?: string | null; graduation_year?: number | string | null; extension?: string | null; mobile?: string | null }): string[] {
  const who = [r.name, r.email ? `<${r.email}>` : ''].filter(Boolean).join(' '), where = [r.branch, r.department, r.position].filter(Boolean).join(' · ');
  return [who && `Name: ${who}`, where && `Branch / Department / Position: ${where}`, r.graduation_year ? `Graduation year: ${r.graduation_year}` : '', r.extension ? `Extension: ${r.extension}` : '', r.mobile ? `Mobile: ${r.mobile}` : ''].filter(Boolean) as string[];
}
const asker = (t: T) => (t.requester?.length ? ['', 'Requester:', ...t.requester] : []);
export type TicketMail =
  | { kind: 'received' } | { kind: 'watching'; by: string } | { kind: 'new'; by: string; routedTo?: string[]; type?: string } | { kind: 'incoming'; by: string; others: string[] } | { kind: 'assigned'; by: string } | { kind: 'review'; by: string }
  | { kind: 'returned'; by: string; note: string } | { kind: 'resolved'; answer: string; hasImage: boolean; resolvedBy?: string; reviewedBy?: string; watcherOf?: string } | { kind: 'reopened'; by: string; note: string };
/** Subject and text of each e-mail of the workflow. */
export function ticketMessage(t: T, m: TicketMail, name: string, link: string | null): { subject: string; text: string } {
  const no = ticketNo(t.ticket_no, t.ticket_type), open = link ? ['', `Open it in the portal: ${link}`] : [];
  const problem = t.problem ? ['', 'Description:', t.problem] : [];
  switch (m.kind) {
    case 'received': return { subject: `[${no}] We received your ticket: ${t.title}`, text: [...head(name), 'We received your BIM ticket. It was sent to the right engineer; the solution is reviewed and then sent to you by e-mail.', '', ...brief(t), ...open, ...sig].join('\n') };
    case 'watching': return { subject: `[${no}] You are following a BIM ticket: ${t.title}`, text: [...head(name), `${m.by} added you as a watcher of this BIM ticket. You will get an e-mail when the solution is sent and if the ticket is reopened, until it is closed.`, '', ...brief(t), ...sig].join('\n') };
    case 'new': return { subject: `[${no}] New BIM ticket (${t.priority}): ${t.title}`, text: [...head(name), m.routedTo?.length ? `${m.by} sent a new ticket. It was sent automatically to: ${m.routedTo.join(', ')}.` : `${m.by} sent a new ticket, but no engineer could be found automatically (${routeLabel(m.type ?? t.ticket_type ?? '')}). Please transfer it to an engineer.`, '', ...brief(t), ...asker(t), ...problem, ...open].join('\n') };
    case 'incoming': return { subject: `[${no}] New BIM ticket for you (${t.priority}): ${t.title}`, text: [...head(name), `${m.by} sent a ${(t.ticket_type ?? 'Troubleshooting').toLowerCase()} ticket. It was sent to you automatically${m.others.length ? `, together with ${m.others.join(', ')}` : ' (you are the only receiver, so it is assigned to you)'}. Whoever opens it first can choose "I will solve it" and write the final solution, or hand it over to an engineer from the org chart. The solution is reviewed before it is sent to the requester.`, '', ...brief(t), ...asker(t), ...problem, ...open].join('\n') };
    case 'assigned': return { subject: `[${no}] Ticket transferred to you (${t.priority}): ${t.title}`, text: [...head(name), `${m.by} transferred this ticket to you. Please write the final solution in the portal; it is reviewed before it is sent to the requester.`, '', ...brief(t), ...asker(t), ...problem, ...open].join('\n') };
    case 'review': return { subject: `[${no}] Solution waiting for your review: ${t.title}`, text: [...head(name), `${m.by} wrote the final solution of this ticket. Please review it, edit it if needed and confirm to send it to the requester.`, '', ...brief(t), ...open].join('\n') };
    case 'returned': return { subject: `[${no}] Your answer was returned for changes: ${t.title}`, text: [...head(name), `${m.by} returned your answer with this note:`, m.note, '', ...brief(t), ...open].join('\n') };
    case 'resolved': return { subject: m.watcherOf ? `[${no}] Ticket closed: ${t.title}` : `[${no}] Solution of your ticket: ${t.title}`, text: [...head(name), m.watcherOf ? `The BIM Department solved the ticket of ${m.watcherOf}, which you were following. The ticket is now closed.` : 'The BIM Department solved your ticket.', '', ...brief(t), ...(m.resolvedBy ? [`Resolved by: ${m.resolvedBy}`] : []), ...(m.reviewedBy ? [`Reviewed by: ${m.reviewedBy}`] : []), '', 'Final solution:', m.answer, ...(m.hasImage ? ['', '(The image is attached to this e-mail.)'] : []), ...(m.watcherOf ? [] : [...open, '', 'If this did not solve the problem, open the ticket in the portal and press Reopen.']), ...sig].join('\n') };
    case 'reopened': return { subject: `[${no}] Ticket reopened: ${t.title}`, text: [...head(name), `${m.by} reopened this ticket:`, m.note, '', ...brief(t), ...open].join('\n') };
  }
}
