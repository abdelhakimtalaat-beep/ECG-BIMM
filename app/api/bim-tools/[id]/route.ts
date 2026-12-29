import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { cleanTool } from '@/lib/bimTools';

export const dynamic = 'force-dynamic';
/** Edit a tool and its list of versions. A version sent with its id keeps its setup file (unless keep_file is false); a version without an id is new; a version left out is deleted with its file. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const id = z.string().uuid().parse((await ctx.params).id);
    const r = cleanTool(await json(req)); if (!r.ok || !r.tool) throw new ApiError(400, r.error ?? 'Invalid tool'); const t = r.tool;
    return ok(await tx(async (c) => {
      const cur = (await c.query('select name from bim_tools where id=$1 for update', [id])).rows[0]; if (!cur) throw new ApiError(404, 'Tool not found');
      await c.query('update bim_tools set name=$2,software=$3,software_versions=$4,brief=$5,tutorial=$6,tutorial_url=$7,discipline=$8,server_path=$9,guide_url=$10,updated_at=now() where id=$1', [id, t.name, t.software, t.software_versions, t.brief, t.tutorial, t.tutorial_url, t.discipline, t.server_path, t.guide_url]);
      const old = (await c.query('select id,file_id from bim_tool_versions where tool_id=$1', [id])).rows as { id: string; file_id: string | null }[]; const oldBy = new Map(old.map((o) => [o.id, o]));
      const keep = new Set(t.versions.map((v) => v.id).filter((x): x is string => !!x && oldBy.has(x)));
      const files: string[] = old.filter((o) => !keep.has(o.id) && o.file_id).map((o) => o.file_id!);   /* files of the deleted versions */
      await c.query('delete from bim_tool_versions where tool_id=$1 and not (id = any($2::uuid[]))', [id, [...keep]]);
      const versions: string[] = [];
      for (const [i, v] of t.versions.entries()) {
        if (v.id && oldBy.has(v.id)) {
          const o = oldBy.get(v.id)!; const drop = !v.keep_file && !!o.file_id; if (drop) files.push(o.file_id!);
          await c.query(`update bim_tool_versions set version=$2,released=$3,notes=$4,file_url=$5,position=$6${drop ? ',file_id=null,file_name=null,file_size=null' : ''} where id=$1`, [v.id, v.version, v.released, v.notes, v.file_url, i]);
          versions.push(v.id);
        } else versions.push((await c.query(`insert into bim_tool_versions(tool_id,version,released,notes,file_url,position) values($1,$2,$3,$4,$5,$6) returning id`, [id, v.version, v.released, v.notes, v.file_url, i])).rows[0].id);
      }
      if (files.length) await c.query('delete from attachments where id = any($1::uuid[])', [files]);
      await audit(c, me.email, 'update', 'bim_tool', id, `Edited BIM tool "${t.name}" (${t.versions.length} version(s))`);
      return { id, versions };
    }));
  });
}
/** The Administrator ticks / unticks a tool for general access (guest) accounts. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin']); const id = z.string().uuid().parse((await ctx.params).id);
    const b = z.object({ general_access: z.boolean() }).parse(await json(req));
    await tx(async (c) => {
      const cur = (await c.query('select name from bim_tools where id=$1 for update', [id])).rows[0]; if (!cur) throw new ApiError(404, 'Tool not found');
      await c.query('update bim_tools set general_access=$2 where id=$1', [id, b.general_access]);
      await audit(c, me.email, 'update', 'bim_tool', id, `BIM tool "${cur.name}" ${b.general_access ? 'made available for general access' : 'removed from general access'}`);
    });
    return ok({ general_access: b.general_access });
  });
}
/** Delete a tool with its versions, icon and setup files. */
export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']); const id = z.string().uuid().parse((await ctx.params).id);
    await tx(async (c) => {
      const cur = (await c.query('select name,icon_id,guide_id from bim_tools where id=$1 for update', [id])).rows[0]; if (!cur) throw new ApiError(404, 'Tool not found');
      const ids: string[] = [...((await c.query('select file_id from bim_tool_versions where tool_id=$1 and file_id is not null', [id])).rows as { file_id: string }[]).map((r) => r.file_id), ...(cur.icon_id ? [cur.icon_id] : []), ...(cur.guide_id ? [cur.guide_id] : [])];
      await c.query('delete from bim_tools where id=$1', [id]);
      if (ids.length) await c.query('delete from attachments where id = any($1::uuid[])', [ids]);
      await audit(c, me.email, 'delete', 'bim_tool', id, `Deleted BIM tool "${cur.name}"`);
    });
    return ok();
  });
}
