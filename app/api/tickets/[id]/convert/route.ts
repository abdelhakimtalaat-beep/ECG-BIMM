import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q, tx } from '@/lib/db';
import { actorOf } from '@/lib/ticketAccess';
import { aiEvent } from '@/lib/aiTicketsServer';
import { aiNo, AI_REQUEST_TYPES } from '@/lib/aiTickets';
import { isAdmin, ticketNo } from '@/lib/tickets';
import { supportToIdea } from '@/lib/convert';
import { mailConverted } from '@/lib/convertServer';

export const dynamic = 'force-dynamic';
/** Administrator only: moves a BIM Support ticket into New Idea as the chosen idea type. The BIM Support ticket is removed (nothing is left twice); the requester is told the new number. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireTab('/troubleshooting'); const me = await actorOf(user); if (!isAdmin(me)) throw new ApiError(403, 'Only the Administrator can convert a ticket');
    const id = z.string().uuid().parse((await ctx.params).id); const b = z.object({ request_type: z.enum(AI_REQUEST_TYPES) }).parse(await json(req));
    const t = await one<any>('select * from tickets where id=$1', [id]); if (!t) throw new ApiError(404, 'Ticket not found');
    const who = user.full_name || user.email; const f = supportToIdea(t, b.request_type, who);
    const events = await q<{ image_id: string }>('select image_id from ticket_events where ticket_id=$1 and image_id is not null', [id]);
    const out = await tx(async (c) => {
      const r = (await c.query(`insert into ai_tickets(title,project_name,category,software,software_other,request_type,description,current_workflow,proposed_workflow,expected_outcome,expected_value,priority,requester_id,requester_name,requester_email,requester_business_unit,requester_department,requester_ext,requester_mobile,requester_graduation_year,requester_position,created_at)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) returning id, ticket_no`,
        [f.title, f.project_name, f.category, f.software, f.software_other, f.request_type, f.description, f.current_workflow, f.proposed_workflow, f.expected_outcome, f.expected_value, f.priority, f.requester_id, f.requester_name, f.requester_email, f.requester_business_unit, f.requester_department, f.requester_ext, f.requester_mobile, f.requester_graduation_year, f.requester_position, t.created_at])).rows[0] as { id: string; ticket_no: number };
      await aiEvent(c, r.id, t.requester_name, 'Submitted (BIM Support)', { to: 'New Submission' });
      await aiEvent(c, r.id, who, `Converted from ${f.from} to ${aiNo(r.ticket_no, b.request_type)}`, { to: 'New Submission' });
      if (t.image_id) {   /* the screenshot travels with the idea (a copy, because the BIM Support rows are deleted below) */
        const a = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) select 'ai_file', filename, mime, size_bytes, data, created_by from attachments where id=$1 returning id, filename, size_bytes`, [t.image_id])).rows[0];
        if (a) await c.query(`insert into ai_ticket_files(ticket_id,attachment_id,filename,size_bytes,kind,by_name,by_id) values($1,$2,$3,$4,'attachment',$5,$6)`, [r.id, a.id, a.filename, a.size_bytes, t.requester_name, t.requester_id]);
      }
      if (t.final_answer) await c.query(`insert into ai_ticket_comments(ticket_id,author_id,author_name,author_side,kind,body) values($1,null,$2,'rd','comment',$3)`, [r.id, t.resolved_by || 'BIM Support', `Answer given in BIM Support before the conversion:\n${t.final_answer}`]);
      await c.query(`insert into ai_ticket_watchers(ticket_id,email,added_by) select $1, email, added_by from ticket_watchers where ticket_id=$2 on conflict do nothing`, [r.id, id]);
      await c.query('delete from tickets where id=$1', [id]);
      const imgs = [t.image_id, t.draft_image_id, t.final_image_id, ...events.map((e) => e.image_id)].filter(Boolean); if (imgs.length) await c.query('delete from attachments where id = any($1::uuid[])', [imgs]);
      await audit(c, user.email, 'update', 'ticket', id, `BIM Support ${ticketNo(t.ticket_no, t.ticket_type)} converted to New Idea ${aiNo(r.ticket_no, b.request_type)} (${b.request_type}): ${t.title}`);
      return r;
    });
    const newNo = aiNo(out.ticket_no, b.request_type);
    mailConverted({ email: t.requester_email, name: t.requester_name }, { fromNo: ticketNo(t.ticket_no, t.ticket_type), toNo: newNo, toLabel: 'New Idea', title: t.title, path: '/ai-tickets', by: who });
    return ok({ id: out.id, ticket_no: out.ticket_no, number: newNo });
  });
}
