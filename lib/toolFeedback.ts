// BIM Tools feedback: reviews (stars), questions / troubleshooting and update proposals. Pure rules, unit tested.
export const FB_KINDS = ['review', 'help', 'proposal'] as const;
export type FbKind = (typeof FB_KINDS)[number];
export const FB_STATUS = ['Open', 'Answered', 'Closed'] as const;
/** Progress of an update request ("New" is the first one, set when it is sent). Questions keep Open / Answered / Closed. */
export const PROPOSAL_STATUS = ['New', 'Under Study', 'Approved', 'In progress', 'Under Test', 'Completed'] as const;
export const statusesFor = (kind: string): readonly string[] => (kind === 'proposal' ? PROPOSAL_STATUS : FB_STATUS);
export const firstStatus = (kind: string) => (kind === 'proposal' ? 'New' : 'Open');
export const FB_LABEL: Record<FbKind, string> = { review: 'Review', help: 'Question / troubleshooting', proposal: 'Update proposal' };
export const FB_BODY_MAX = 3000;
export interface FbIn { kind: FbKind; stars: number | null; body: string | null }
/** Checks what a person sent. A review needs 1 to 5 stars (the comment is optional); a question or a proposal needs a text of at least 5 characters. */
export function cleanFeedback(b: any): { ok: boolean; error?: string; fb?: FbIn } {
  const kind = String(b?.kind ?? ''); if (!(FB_KINDS as readonly string[]).includes(kind)) return { ok: false, error: 'Choose what you want to send' };
  const body = String(b?.body ?? '').replace(/\r\n/g, '\n').trim(); if (body.length > FB_BODY_MAX) return { ok: false, error: `The text is too long (${FB_BODY_MAX} characters at most)` };
  if (kind === 'review') { const n = Number(b?.stars); if (!Number.isInteger(n) || n < 1 || n > 5) return { ok: false, error: 'Give 1 to 5 stars' }; return { ok: true, fb: { kind: 'review', stars: n, body: body || null } }; }
  if (body.length < 5) return { ok: false, error: kind === 'help' ? 'Write your question or the problem you see (at least 5 characters)' : 'Write the update you propose (at least 5 characters)' };
  return { ok: true, fb: { kind: kind as FbKind, stars: null, body } };
}
/** Average (one decimal) and count of a list of star values. */
export const rating = (stars: ArrayLike<number>) => { const n = stars.length; let s = 0; for (let i = 0; i < n; i++) s += stars[i]; return { n, avg: n ? Math.round((s / n) * 10) / 10 : 0 }; };
/** Who answers questions and proposals: the Administrator and the BIM Managers. */
export const isFbStaff = (role: string | null | undefined) => role === 'admin' || role === 'bim_manager';
/** Who may answer one question / proposal: the Administrator, the BIM Managers and the engineer it is assigned to. Only the Administrator assigns. */
export const canAnswerFb = (role: string | null | undefined, userId: string | null, assigneeUserId: string | null) => isFbStaff(role) || (!!userId && userId === assigneeUserId);
export const canAssignFb = (role: string | null | undefined) => role === 'admin';
/** Who is e-mailed about a new request (the Administrators only) and about an answer / status change (the Administrators and the assigned engineer, never the person who made the change; no duplicates). */
export const fbNewRecipients = (admins: string[]) => [...new Set(admins.map((e) => e.trim().toLowerCase()).filter(Boolean))];
export const fbUpdateRecipients = (admins: string[], assignee: string | null | undefined, actor: string | null | undefined) => fbNewRecipients([...admins, assignee ?? '']).filter((e) => e !== (actor ?? '').trim().toLowerCase());
/** E-mail texts (plain text). `kind`: what was sent; `by`: who answered / assigned. */
export function fbMail(o: { to: 'requester' | 'assignee' | 'staff'; kind: 'help' | 'proposal'; tool: string; name: string; original: string; by: string; reply?: string | null; status?: string | null; statusChanged?: boolean; link?: string | null; from?: string }) {
  const what = o.kind === 'help' ? 'question / troubleshooting request' : 'update request';
  const tail = o.link ? ['', `Open the tool in the portal: ${o.link}`] : [];
  if (o.to === 'assignee') return { subject: `[BIM Tools] Assigned to you: ${o.tool}`, text: [`Dear ${o.name},`, '', `${o.by} assigned you ${o.kind === 'proposal' ? 'an' : 'a'} ${what} about the tool "${o.tool}", sent by ${o.from ?? 'a colleague'}:`, '', o.original, '', 'Please open the tool in the portal (Feedback tab) and answer it there. The sender is notified by e-mail.', ...tail, '', 'ECG BIM Management Department'].join('\n') };
  if (o.to === 'staff') return { subject: o.statusChanged && o.status ? `[BIM Tools] ${o.tool}: ${o.status}` : `[BIM Tools] Answer about ${o.tool}`, text: [`${o.by} ${o.reply ? 'answered' : 'updated'} the ${what} about the tool "${o.tool}", sent by ${o.from ?? 'a colleague'}.`, ...(o.status ? ['', `Status: ${o.status}`] : []), '', 'Request:', o.original, ...(o.reply ? ['', 'Answer:', o.reply] : []), ...tail, '', 'ECG BIM Management Department'].join('\n') };
  const head = o.statusChanged && o.status ? (o.reply ? `The status of your ${what} is now "${o.status}", with an answer from ${o.by}.` : `The status of your ${what} is now "${o.status}" (updated by ${o.by}).`) : `${o.by} answered your ${what}.`;
  return { subject: o.statusChanged && o.status ? `[BIM Tools] ${o.tool}: ${o.status}` : `[BIM Tools] Answer about ${o.tool}`, text: [`Dear ${o.name},`, '', head, '', `Your ${what} about "${o.tool}":`, o.original, ...(o.reply ? ['', 'Answer:', o.reply] : []), ...tail, '', 'ECG BIM Management Department'].join('\n') };
}
