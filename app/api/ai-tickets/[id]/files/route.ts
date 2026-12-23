import { z } from 'zod';
import { handle, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { one, tx } from '@/lib/db';
import { sniffImage } from '@/lib/files';
import { AI_FILE_EXTS, AI_FILE_KINDS, AI_FILE_MAX, IMAGE_EXTS, aiFileExt, aiFileOk, canComment, canSeeFull, isAssignee, isRd } from '@/lib/aiTickets';
import { aiEvent, loadAi } from '@/lib/aiTicketsServer';

export const dynamic = 'force-dynamic';
/** A file on a ticket (screenshot, sample file, reference, result ...), sent as the raw body with its name in x-filename. Role rules: the requester adds public files to his own ticket; the R&D team may mark a file internal (R&D only) or as documentation of a released solution (public). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); const id = z.string().uuid().parse((await ctx.params).id); const t = await loadAi(id); if (!t) throw new ApiError(404, 'Ticket not found');
    if (!canSeeFull(me, t) || !canComment(me, t)) throw new ApiError(403, 'You cannot add files to this ticket');
    const rd = isRd(me) || isAssignee(me, t); const name = decodeURIComponent(req.headers.get('x-filename') || 'file').replace(/[\\/]+/g, '_').slice(0, 160);
    const kind = String(req.headers.get('x-kind') || 'attachment'); if (!(AI_FILE_KINDS as readonly string[]).includes(kind)) throw new ApiError(400, 'Unknown file kind');
    const internal = rd && req.headers.get('x-internal') === '1'; const publicDoc = rd && !internal && req.headers.get('x-public') === '1';
    if (!aiFileOk(name)) throw new ApiError(400, `This file type is not accepted (${aiFileExt(name) || 'no extension'}). Accepted: ${AI_FILE_EXTS.join(', ')}. Zip it, or add a link instead.`);
    const buf = Buffer.from(await req.arrayBuffer()); if (!buf.length) throw new ApiError(400, 'The file is empty');
    if (buf.length > AI_FILE_MAX) throw new ApiError(400, 'A file must be 4 MB or smaller. Upload a bigger file (video, model) to SharePoint or the server and add its link instead.');
    if (Number((await one<{ n: number }>('select count(*)::int as n from ai_ticket_files where ticket_id=$1', [id]))?.n ?? 0) >= 40) throw new ApiError(400, 'A ticket can hold up to 40 files and links');
    const ext = aiFileExt(name); const img = IMAGE_EXTS.includes(ext) ? sniffImage(buf) : null; if (IMAGE_EXTS.includes(ext) && !img) throw new ApiError(400, 'This picture file is damaged or is not a real image');
    const who = me.full_name || me.email;
    await tx(async (c) => {
      const a = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) values('ai_file',$1,$2,$3,$4,$5) returning id`, [name, img ?? 'application/octet-stream', buf.length, buf, me.email])).rows[0];
      await c.query('insert into ai_ticket_files(ticket_id,attachment_id,filename,size_bytes,kind,internal,public_doc,by_name,by_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, a.id, name, buf.length, kind, internal, publicDoc, who, me.id]);
      await aiEvent(c, id, who, 'File added', { note: name, internal }); await c.query('update ai_tickets set updated_at=now() where id=$1', [id]);
    });
    return ok({}, 201);
  });
}
