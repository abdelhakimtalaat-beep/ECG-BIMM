import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, recordFail, requireTab, throttle } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { later } from '@/lib/notify';
import { sendMail } from '@/lib/mailer';
import { portalLink } from '@/lib/links';
import { requireProfile } from '@/lib/profileServer';
import { FB_LABEL, canAnswerFb, canAssignFb, cleanFeedback, fbMail, fbNewRecipients, fbUpdateRecipients, firstStatus, isFbStaff, rating, statusesFor, type FbKind } from '@/lib/toolFeedback';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
const toolOf = async (me: { is_guest?: boolean }, id: string) => {
  const t = await one<{ id: string; name: string }>(`select id,name from bim_tools where id=$1 ${me.is_guest ? 'and general_access' : ''}`, [id]); if (!t) throw new ApiError(404, 'Tool not found'); return t;
};
/** Reviews and update requests are visible to everybody who sees the tool (update requests can be voted). Questions are private: the sender, the Administrator, the BIM Managers and the assigned engineer. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const id = uuid.parse((await ctx.params).id); await toolOf(me, id); const staff = isFbStaff(me.role);
    const reviews = await q<any>(`select id, stars, body, author_name, created_at, (author_id = $2) as mine from bim_tool_feedback where tool_id=$1 and kind='review' order by updated_at desc limit 200`, [id, me.id]);
    const rows = await q<any>(`select f.id, f.kind, f.body, f.status, f.author_name, f.author_email, f.reply, f.replied_by, f.replied_at, f.created_at, (f.author_id = $2) as mine, f.assignee_employee_id, f.assignee_name, (f.assignee_user_id = $2) as assigned_to_me,
        (select count(*)::int from bim_tool_votes v where v.feedback_id=f.id) as votes, exists(select 1 from bim_tool_votes v where v.feedback_id=f.id and v.user_id=$2) as voted
      from bim_tool_feedback f where f.tool_id=$1 and f.kind in ('help','proposal') and (f.kind='proposal' or $3 or f.author_id=$2 or f.assignee_user_id=$2) order by f.created_at desc limit 400`, [id, me.id, staff]);
    const messages = rows.map((r: any) => { const seeAll = staff || r.assigned_to_me; return { ...r, author_email: seeAll ? r.author_email : null, can_answer: seeAll, assigned_to_me: undefined }; });
    const admin = canAssignFb(me.role);
    const people = admin ? await q<any>(`select e.id, e.name, e.job_title, e.email, exists(select 1 from users u where u.employee_id=e.id or lower(u.email)=lower(e.email)) as has_account from employees e where e.active and e.email is not null and e.email <> '' order by e.name`) : [];
    return ok({ summary: rating(reviews.map((r: any) => r.stars)), reviews, messages, staff, admin, people });
  });
}
const staffEmails = () => q<{ email: string }>(`select email from users where role='admin' and active and not coalesce(is_guest,false) and email is not null`);
/** Send a review (one per person and tool: sending again replaces it), a question or an update request. A general-access user must have completed his profile first, like for a ticket. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const id = uuid.parse((await ctx.params).id); const tool = await toolOf(me, id);
    const r = cleanFeedback(await json(req)); if (!r.ok || !r.fb) throw new ApiError(400, r.error ?? 'Invalid'); const f = r.fb;
    await requireProfile(me); const key = `toolfb:${me.id}`; await throttle(key, 15); await recordFail(key);
    const name = me.full_name || me.email;
    if (f.kind === 'review') {
      await q(`insert into bim_tool_feedback(tool_id,kind,stars,body,author_id,author_name,author_email) values($1,'review',$2,$3,$4,$5,$6)
        on conflict (tool_id, author_id) where kind='review' do update set stars=excluded.stars, body=excluded.body, author_name=excluded.author_name, updated_at=now()`, [id, f.stars, f.body, me.id, name, me.email]);
      return ok({ saved: 'review' });
    }
    await q(`insert into bim_tool_feedback(tool_id,kind,body,status,author_id,author_name,author_email) values($1,$2,$3,$4,$5,$6,$7)`, [id, f.kind, f.body, firstStatus(f.kind), me.id, name, me.email]);
    const link = portalLink('/bim-tools'); const kind = f.kind as FbKind;
    const mail = later(async () => { for (const to of fbNewRecipients((await staffEmails()).map((a) => a.email))) await sendMail({ to, subject: `[BIM Tools] ${FB_LABEL[kind]}: ${tool.name}`, text: [`${name} (${me.email}) sent a ${FB_LABEL[kind].toLowerCase()} about the tool "${tool.name}":`, '', f.body!, '', 'Assign it to an engineer and answer it from the Feedback tab of the tool in the portal.', ...(link ? ['', link] : [])].join('\n') }); });
    return ok({ saved: kind, mail });
  });
}
/** The Administrator assigns an engineer from the org chart (he is e-mailed). The Administrator, a BIM Manager or the assigned engineer answers and sets the status (the sender is e-mailed with every answer and every status change). */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const tid = uuid.parse((await ctx.params).id);
    const b = z.object({ id: uuid, reply: z.string().max(3000).optional(), status: z.string().max(40).optional(), assignee_employee_id: uuid.nullable().optional() }).parse(await json(req));
    const row = await one<any>(`select f.*, t.name as tool_name from bim_tool_feedback f join bim_tools t on t.id=f.tool_id where f.id=$1 and f.tool_id=$2 and f.kind in ('help','proposal')`, [b.id, tid]); if (!row) throw new ApiError(404, 'Not found');
    const who = me.full_name || me.email; const link = portalLink('/bim-tools'); const out: Record<string, string> = {};
    if (b.assignee_employee_id !== undefined) {
      if (!canAssignFb(me.role)) throw new ApiError(403, 'Only the Administrator can assign');
      if (b.assignee_employee_id === null) await q('update bim_tool_feedback set assignee_employee_id=null,assignee_user_id=null,assignee_name=null,assignee_email=null,assigned_at=null,updated_at=now() where id=$1', [b.id]);
      else {
        const e = await one<any>(`select e.id, e.name, e.email, (select u.id from users u where (u.employee_id=e.id or lower(u.email)=lower(e.email)) and u.active and not coalesce(u.is_guest,false) limit 1) as user_id from employees e where e.id=$1 and e.active`, [b.assignee_employee_id]);
        if (!e) throw new ApiError(404, 'Engineer not found in the org chart'); if (!e.email) throw new ApiError(400, 'This person has no e-mail address in the org chart');
        await q('update bim_tool_feedback set assignee_employee_id=$2,assignee_user_id=$3,assignee_name=$4,assignee_email=$5,assigned_at=now(),updated_at=now() where id=$1', [b.id, e.id, e.user_id, e.name, e.email]);
        const m = fbMail({ to: 'assignee', kind: row.kind, tool: row.tool_name, name: e.name, original: row.body, by: who, from: `${row.author_name} (${row.author_email})`, link });
        out.mail = later(() => sendMail({ to: e.email, subject: m.subject, text: m.text })); if (!e.user_id) out.note = 'no-account';
      }
    }
    if (b.reply !== undefined || b.status !== undefined) {
      if (!canAnswerFb(me.role, me.id, row.assignee_user_id)) throw new ApiError(403, 'Only the Administrator, a BIM Manager or the assigned engineer can answer');
      const reply = b.reply?.trim() || null; const list = statusesFor(row.kind);
      if (b.status !== undefined && !list.includes(b.status)) throw new ApiError(400, 'This status is not available for this item');
      const status = b.status ?? (reply && row.kind === 'help' ? 'Answered' : row.status); const changed = status !== row.status;
      if (reply || changed) {
        await q(`update bim_tool_feedback set reply=coalesce($2,reply), replied_by=case when $2 is not null then $3 else replied_by end, replied_at=case when $2 is not null then now() else replied_at end, status=$4, updated_at=now() where id=$1`, [b.id, reply, who, status]);
        /* the answer / status change is announced to the Administrators and the assigned engineer only (not to the sender, not to the other BIM Managers) */
        const m = fbMail({ to: 'staff', kind: row.kind, tool: row.tool_name, name: '', original: row.body, by: who, reply, status, statusChanged: changed, link, from: `${row.author_name} (${row.author_email})` });
        out.mail = later(async () => { for (const to of fbUpdateRecipients((await staffEmails()).map((a) => a.email), row.assignee_email, me.email)) await sendMail({ to, subject: m.subject, text: m.text }); });
      }
      out.status = status;
    }
    return ok(out);
  });
}
/** Delete: a person deletes his own review, question or update request; the Administrator deletes any. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const tid = uuid.parse((await ctx.params).id); const fid = uuid.parse(new URL(req.url).searchParams.get('fid'));
    const row = await one<{ author_id: string | null }>('select author_id from bim_tool_feedback where id=$1 and tool_id=$2', [fid, tid]); if (!row) throw new ApiError(404, 'Not found');
    if (me.role !== 'admin' && row.author_id !== me.id) throw new ApiError(403, 'You can delete only your own');
    await q('delete from bim_tool_feedback where id=$1', [fid]); return ok();
  });
}
