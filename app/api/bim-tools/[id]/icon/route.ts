import { z } from 'zod';
import { handle, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { sniffImage } from '@/lib/files';
import { TOOL_ICON_MAX } from '@/lib/bimTools';

export const dynamic = 'force-dynamic';
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const id = z.string().uuid().parse((await ctx.params).id);
    const buf = Buffer.from(await req.arrayBuffer()); const mime = sniffImage(buf); if (!mime) throw new ApiError(400, 'The icon must be a PNG, JPEG or WebP image');
    if (buf.length > TOOL_ICON_MAX) throw new ApiError(400, 'The icon must be 2 MB or smaller');
    const name = decodeURIComponent(req.headers.get('x-filename') || 'icon').slice(0, 120);
    await tx(async (c) => {
      const old = (await c.query('select name,icon_id from bim_tools where id=$1 for update', [id])).rows[0]; if (!old) throw new ApiError(404, 'Tool not found');
      const a = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) values('tool_icon',$1,$2,$3,$4,$5) returning id`, [name, mime, buf.length, buf, me.email])).rows[0];
      await c.query('update bim_tools set icon_id=$1, updated_at=now() where id=$2', [a.id, id]);
      if (old.icon_id) await c.query('delete from attachments where id=$1', [old.icon_id]);
      await audit(c, me.email, 'update', 'bim_tool', id, `Icon uploaded for ${old.name}`);
    });
    return ok();
  });
}
export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const id = z.string().uuid().parse((await ctx.params).id);
    await tx(async (c) => { const old = (await c.query('select name,icon_id from bim_tools where id=$1 for update', [id])).rows[0]; if (old?.icon_id) { await c.query('update bim_tools set icon_id=null where id=$1', [id]); await c.query('delete from attachments where id=$1', [old.icon_id]); await audit(c, me.email, 'update', 'bim_tool', id, `Icon removed for ${old.name}`); } });
    return ok();
  });
}
