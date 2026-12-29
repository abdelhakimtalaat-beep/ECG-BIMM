import { z } from 'zod';
import { handle, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { TOOL_FILE_MAX, isPdf } from '@/lib/bimTools';

export const dynamic = 'force-dynamic';
/** The user guide (PDF, up to 4 MB) of a tool. Administrator or BIM Manager. The content is checked, not only the name: it must really be a PDF. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const id = z.string().uuid().parse((await ctx.params).id);
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) throw new ApiError(400, 'The file is empty'); if (!isPdf(buf)) throw new ApiError(400, 'The user guide must be a PDF file');
    if (buf.length > TOOL_FILE_MAX) throw new ApiError(400, 'The user guide must be 4 MB or smaller. For a bigger one, upload it to SharePoint or the server and paste its link in the tutorial steps.');
    const raw = decodeURIComponent(req.headers.get('x-filename') || 'User guide.pdf').replace(/[\\/]+/g, '_').slice(0, 150); const name = /\.pdf$/i.test(raw) ? raw : `${raw}.pdf`;
    await tx(async (c) => {
      const old = (await c.query('select name,guide_id from bim_tools where id=$1 for update', [id])).rows[0]; if (!old) throw new ApiError(404, 'Tool not found');
      const a = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) values('tool_guide',$1,'application/pdf',$2,$3,$4) returning id`, [name, buf.length, buf, me.email])).rows[0];
      await c.query('update bim_tools set guide_id=$1,guide_name=$2,guide_size=$3,updated_at=now() where id=$4', [a.id, name, buf.length, id]);
      if (old.guide_id) await c.query('delete from attachments where id=$1', [old.guide_id]);
      await audit(c, me.email, 'update', 'bim_tool', id, `User guide "${name}" uploaded for ${old.name}`);
    });
    return ok();
  });
}
export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const id = z.string().uuid().parse((await ctx.params).id);
    await tx(async (c) => {
      const old = (await c.query('select name,guide_id from bim_tools where id=$1 for update', [id])).rows[0];
      if (old?.guide_id) { await c.query('update bim_tools set guide_id=null,guide_name=null,guide_size=null,updated_at=now() where id=$1', [id]); await c.query('delete from attachments where id=$1', [old.guide_id]); await audit(c, me.email, 'update', 'bim_tool', id, `User guide removed from ${old.name}`); }
    });
    return ok();
  });
}
