import { z } from 'zod';
import { handle, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { TOOL_FILE_EXTS, TOOL_FILE_MAX, toolFileExt, toolFileOk } from '@/lib/bimTools';

export const dynamic = 'force-dynamic';
/** The setup file of one version (installer, add-in package ...). The file name decides if it is accepted; it is always handed out as a download, never opened in the browser. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string; vid: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const p = await ctx.params; const id = z.string().uuid().parse(p.id), vid = z.string().uuid().parse(p.vid);
    const name = decodeURIComponent(req.headers.get('x-filename') || 'setup').replace(/[\\/]+/g, '_').slice(0, 160);
    if (!toolFileOk(name)) throw new ApiError(400, `This file type is not accepted (${toolFileExt(name) || 'no extension'}). Accepted: ${TOOL_FILE_EXTS.join(', ')}. Zip the file, or give a download link.`);
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length) throw new ApiError(400, 'The file is empty'); if (buf.length > TOOL_FILE_MAX) throw new ApiError(400, 'The setup file must be 4 MB or smaller. For a bigger file, upload it to SharePoint or the server and paste its link instead.');
    await tx(async (c) => {
      const v = (await c.query('select v.version,v.file_id,t.name from bim_tool_versions v join bim_tools t on t.id=v.tool_id where v.id=$1 and v.tool_id=$2 for update of v', [vid, id])).rows[0]; if (!v) throw new ApiError(404, 'Version not found');
      const a = (await c.query(`insert into attachments(kind,filename,mime,size_bytes,data,created_by) values('tool_file',$1,$2,$3,$4,$5) returning id`, [name, 'application/octet-stream', buf.length, buf, me.email])).rows[0];
      await c.query('update bim_tool_versions set file_id=$1,file_name=$2,file_size=$3 where id=$4', [a.id, name, buf.length, vid]);
      await c.query('update bim_tools set updated_at=now() where id=$1', [id]);
      if (v.file_id) await c.query('delete from attachments where id=$1', [v.file_id]);
      await audit(c, me.email, 'update', 'bim_tool', id, `Setup file "${name}" uploaded for ${v.name} ${v.version}`);
    });
    return ok();
  });
}
