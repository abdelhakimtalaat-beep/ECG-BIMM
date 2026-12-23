// AI Tickets: database helpers and e-mails (the rules themselves are in lib/aiTickets.ts). Mail never blocks or fails the request.
import { one, q } from './db';
import { portalLink } from './links';
import { sendMail } from './mailer';
import { safe, type MailResult } from './notify';
import { aiMessage, uniquePeople, type AiMail } from './aiTickets';

export interface Person { id: string; email: string; name: string }
/** The R&D BIM Engineers (portal role rd_engineer): they run the tickets and can be assigned. */
export const engineers = () => q<Person>(`select u.id, u.email, coalesce(e.name, u.full_name, u.email) as name from users u left join employees e on lower(e.email)=lower(u.email) where (u.role='rd_engineer' or coalesce(u.ai_assignable,false)) and u.active and not coalesce(u.is_guest,false) order by 3`);
/** Administrators (BIM Management): they approve, reject, defer and release. */
export const adminPeople = () => q<Person>(`select u.id, u.email, coalesce(u.full_name, u.email) as name from users u where u.role='admin' and u.active and not coalesce(u.is_guest,false) order by 3`);
/** Everybody who may be assigned a ticket: the R&D engineers and the Administrators. */
export const team = async () => {
  const admins = await adminPeople(); const adminIds = new Set(admins.map((a) => a.id)); const m = new Map<string, Person>();
  for (const p of [...(await engineers()), ...admins]) m.set(p.id, p);
  return uniquePeople([...m.values()], (p) => adminIds.has(p.id));
};
export const aiLink = (id?: string) => portalLink('/ai-tickets', { t: id });
type MailRow = { id?: string; ticket_no: number | string; title: string; category: string; software: string; priority: string; request_type?: string | null };
/** One e-mail to one person. */
export const mailAi = (to: { email: string; name: string } | null, t: MailRow, m: AiMail): Promise<MailResult> => safe(async () => {
  if (!to?.email) return false; const x = aiMessage(t, m, to.name, aiLink(t.id)); await sendMail({ to: to.email, subject: x.subject, text: x.text }); return true;
});
/** The same e-mail to several people, except the one who did the action. */
export const mailAll = (people: Person[], t: MailRow, m: AiMail, exceptId?: string) => Promise.all(people.filter((p) => p.id !== exceptId).map((p) => mailAi(p, t, m)));
/** The e-mail addresses that follow a request (never fails: before migration 074 the list is empty). */
export const aiWatchersOf = (ticketId: string): Promise<string[]> => q<{ email: string }>('select email from ai_ticket_watchers where ticket_id=$1 order by created_at, email', [ticketId]).then((r) => r.map((x) => x.email)).catch(() => []);
/** The same e-mail to every watcher except the given addresses (the people who already get their own e-mail). */
export const mailAiWatchers = async (ticketId: string, t: MailRow, m: AiMail, except: string[] = []) => { const skip = new Set(except.map((x) => String(x ?? '').toLowerCase())); for (const e of (await aiWatchersOf(ticketId)).filter((x) => !skip.has(x))) await mailAi({ email: e, name: e.split('@')[0] }, t, m); };
export const loadAi = async (id: string) => one<any>('select t.*, (select count(*)::int from ai_ticket_votes v where v.ticket_id=t.id) as votes from ai_tickets t where t.id=$1', [id]);
export const aiEvent = (c: { query: (s: string, p: unknown[]) => Promise<unknown> }, ticketId: string, by: string, action: string, o: { from?: string | null; to?: string | null; note?: string | null; internal?: boolean } = {}) =>
  c.query('insert into ai_ticket_events(ticket_id,by_name,action,from_status,to_status,note,internal) values($1,$2,$3,$4,$5,$6,$7)', [ticketId, by, action, o.from ?? null, o.to ?? null, o.note ?? null, o.internal ?? false]);
/** The columns the lists need (no long texts). */
export const LIST_COLS = `t.id, t.ticket_no, t.title, t.category, t.software, t.request_type, t.priority, t.status, t.status_at, t.requester_id, t.requester_name, t.requester_business_unit, t.requester_department, t.assignee_id, t.assignee_name, t.progress, t.resume_status,
  t.eval_decision, t.eval_method, t.eval_delivery_date::text as eval_delivery_date, t.eval_users, t.eval_standard, t.released_at, t.closed_at, t.deprecated_at, t.reviewed_at, t.decided_at, t.dev_started_at, t.dev_done_at, t.created_at, t.updated_at, t.is_sample`;
export const VOTES_COL = `(select count(*)::int from ai_ticket_votes v where v.ticket_id=t.id) as votes`;
