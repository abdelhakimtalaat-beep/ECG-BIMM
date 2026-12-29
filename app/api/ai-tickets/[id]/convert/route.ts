import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { actorOf } from '@/lib/ticketAccess';
import { aiNo, isAdminA } from '@/lib/aiTickets';
import { loadAi } from '@/lib/aiTicketsServer';
import { TICKET_TYPES, ticketNo } from '@/lib/tickets';
import { ideaToSupport } from '@/lib/convert';
import { mailConverted } from '@/lib/convertServer';

export const dynamic = 'force-dynamic';
/** Administrator only: moves a New Idea into BIM Support as the chosen ticket type (status New; the Administrator assigns it). The idea is removed with its votes, evaluation and extra files, which BIM Support has no place for. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireTab('/ai-tickets'); const me = await actorOf(user); if (!isAdminA(me)) throw new ApiError(403, 'Only the Administrator can convert a request');
    const id = z.string().uuid().parse((await ctx.params).id); const b = z.object({ ticket_type: z.enum(TICKET_TYPES) }).parse(await json(req));
    const t = await loadAi(id); if (!t) throw new ApiError(404, 'Ticket not found');
    const who = user.full_name || user.email; const f = ideaToSupport(t as any, b.ticket_type, who);
    const out = await tx(async (c) => {
      let imageId: string | null = null;
      const img = (await c.query(`select a.id from ai_ticket_files f join attachments a on a.id=f.attachment_id where f.ticket_id=$1 and a.mime like 'image/%' order by f.created_at limit 1`, [id])).rows[0];
      if (img) imageId = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) select 'ticket_image', filename, mime, size_bytes, data, $2 from attachments where id=$1 returning id`, [img.id, f.requester_email])).rows[0]?.id ?? null;
      const r = (await c.query(`insert into tickets(project_id,project_name,ticket_type,software,title,problem,priority,extension,mobile,image_id,requester_id,requester_name,requester_email,status,requester_branch,requester_department,requester_position,requester_graduation_year,created_at)
        values(null,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'New',$13,$14,$15,$16,$17) returning id, ticket_no`,
        [f.project_name, f.ticket_type, f.software, f.title, f.problem, f.priority, f.extension, f.mobile, imageId, f.requester_id, f.requester_name, f.requester_email, f.requester_branch, f.requester_department, f.requester_position, f.requester_graduation_year, (t as any).created_at])).rows[0] as { id: string; ticket_no: number };
      await c.query(`insert into ticket_events(ticket_id,at,by_name,action,note) values($1,$2,$3,'Submitted (New Idea)',null)`, [r.id, (t as any).created_at, f.requester_name]);
      await c.query(`insert into ticket_events(ticket_id,by_name,action,note) values($1,$2,'Converted',$3)`, [r.id, who, `Converted from ${f.from} to ${ticketNo(r.ticket_no, b.ticket_type)}`]);
      await c.query(`insert into ticket_events(ticket_id,at,by_name,action,body) select $1, created_at, author_name, 'Comment (from New Idea)', body from ai_ticket_comments where ticket_id=$2 and not internal order by created_at`, [r.id, id]);
      await c.query(`insert into ticket_watchers(ticket_id,email,added_by) select $1, email, added_by from ai_ticket_watchers where ticket_id=$2 on conflict do nothing`, [r.id, id]);
      const att = (await c.query('select attachment_id from ai_ticket_files where ticket_id=$1 and attachment_id is not null', [id])).rows.map((x: any) => x.attachment_id);
      await c.query('delete from ai_tickets where id=$1', [id]); if (att.length) await c.query('delete from attachments where id = any($1::uuid[])', [att]);
      await audit(c, user.email, 'update', 'ai_ticket', id, `New Idea ${aiNo(t.ticket_no, t.request_type)} converted to BIM Support ${ticketNo(r.ticket_no, b.ticket_type)} (${b.ticket_type}): ${t.title}`);
      return r;
    });
    const newNo = ticketNo(out.ticket_no, b.ticket_type);
    mailConverted({ email: t.requester_email, name: t.requester_name }, { fromNo: aiNo(t.ticket_no, t.request_type), toNo: newNo, toLabel: 'BIM Support', title: t.title, path: '/troubleshooting', by: who });
    return ok({ id: out.id, ticket_no: out.ticket_no, number: newNo });
  });
}
