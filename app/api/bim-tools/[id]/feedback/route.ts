import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, recordFail, requireTab, throttle } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { later } from '@/lib/notify';
import { sendMail } from '@/lib/mailer';
import { portalLink } from '@/lib/links';
import { requireProfile } from '@/lib/profileServer';
import { FB_LABEL, FB_STATUS, cleanFeedback, isFbStaff, rating, type FbKind } from '@/lib/toolFeedback';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
const toolOf = async (me: { is_guest?: boolean }, id: string) => {
  const t = await one<{ id: string; name: string }>(`select id,name from bim_tools where id=$1 ${me.is_guest ? 'and general_access' : ''}`, [id]); if (!t) throw new ApiError(404, 'Tool not found'); return t;
};
/** Reviews of a tool (visible to everybody who sees the tool) and the questions / proposals: his own, or all of them for the Administrator and the BIM Managers. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const id = uuid.parse((await ctx.params).id); await toolOf(me, id); const staff = isFbStaff(me.role);
    const reviews = await q<any>(`select id, stars, body, author_name, created_at, (author_id = $2) as mine from bim_tool_feedback where tool_id=$1 and kind='review' order by updated_at desc limit 200`, [id, me.id]);
    const messages = await q<any>(`select id, kind, body, status, author_name, ${staff ? 'author_email' : 'null::text as author_email'}, reply, replied_by, replied_at, created_at, (author_id = $2) as mine from bim_tool_feedback where tool_id=$1 and kind in ('help','proposal') ${staff ? '' : 'and author_id=$2'} order by created_at desc limit 300`, [id, me.id]);
    return ok({ summary: rating(reviews.map((r: any) => r.stars)), reviews, messages, staff });
  });
}
const staffEmails = () => q<{ email: string }>(`select email from users where role in ('admin','bim_manager') and active and not coalesce(is_guest,false) and email is not null`);
/** Send a review (one per person and tool: sending again replaces it), a question or a proposal. A general-access user must have completed his profile first, like for a ticket. */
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
    await q(`insert into bim_tool_feedback(tool_id,kind,body,author_id,author_name,author_email) values($1,$2,$3,$4,$5,$6)`, [id, f.kind, f.body, me.id, name, me.email]);
    const link = portalLink('/bim-tools'); const kind = f.kind as FbKind;
    const mail = later(async () => { for (const a of await staffEmails()) await sendMail({ to: a.email, subject: `[BIM Tools] ${FB_LABEL[kind]}: ${tool.name}`, text: [`${name} (${me.email}) sent a ${FB_LABEL[kind].toLowerCase()} about the tool "${tool.name}":`, '', f.body!, '', 'Answer it from the Help / Feedback tab of the tool in the portal.', ...(link ? ['', link] : [])].join('\n') }); });
    return ok({ saved: kind, mail });
  });
}
/** The Administrator or a BIM Manager answers a question / proposal and sets its status. The sender gets the answer by e-mail. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); if (!isFbStaff(me.role)) throw new ApiError(403, 'Only the Administrator or a BIM Manager can answer');
    const tid = uuid.parse((await ctx.params).id); const b = z.object({ id: uuid, reply: z.string().max(3000).optional(), status: z.enum(FB_STATUS).optional() }).parse(await json(req));
    const row = await one<any>(`select f.*, t.name as tool_name from bim_tool_feedback f join bim_tools t on t.id=f.tool_id where f.id=$1 and f.tool_id=$2 and f.kind in ('help','proposal')`, [b.id, tid]); if (!row) throw new ApiError(404, 'Not found');
    const reply = b.reply?.trim() || null; const status = b.status ?? (reply ? 'Answered' : row.status);
    await q(`update bim_tool_feedback set reply=coalesce($2,reply), replied_by=case when $2 is not null then $3 else replied_by end, replied_at=case when $2 is not null then now() else replied_at end, status=$4, updated_at=now() where id=$1`, [b.id, reply, me.full_name || me.email, status]);
    let mail: string = 'none';
    if (reply) { const link = portalLink('/bim-tools'); mail = later(() => sendMail({ to: row.author_email, subject: `[BIM Tools] Answer about ${row.tool_name}`, text: [`Dear ${row.author_name},`, '', `Your ${FB_LABEL[row.kind as FbKind].toLowerCase()} about the tool "${row.tool_name}":`, row.body, '', `Answer from ${me.full_name || me.email}:`, reply, ...(link ? ['', `Open the tool in the portal: ${link}`] : []), '', 'ECG BIM Management Department'].join('\n') })); }
    return ok({ status, mail });
  });
}
/** Delete: a person deletes his own review, question or proposal; the Administrator deletes any. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const tid = uuid.parse((await ctx.params).id); const fid = uuid.parse(new URL(req.url).searchParams.get('fid'));
    const row = await one<{ author_id: string | null }>('select author_id from bim_tool_feedback where id=$1 and tool_id=$2', [fid, tid]); if (!row) throw new ApiError(404, 'Not found');
    if (me.role !== 'admin' && row.author_id !== me.id) throw new ApiError(403, 'You can delete only your own');
    await q('delete from bim_tool_feedback where id=$1', [fid]); return ok();
  });
}
