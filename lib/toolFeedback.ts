// BIM Tools feedback: reviews (stars), questions / troubleshooting and update proposals. Pure rules, unit tested.
export const FB_KINDS = ['review', 'help', 'proposal'] as const;
export type FbKind = (typeof FB_KINDS)[number];
export const FB_STATUS = ['Open', 'Answered', 'Closed'] as const;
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
