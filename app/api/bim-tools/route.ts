import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab, requireUser } from '@/lib/auth';
import { audit, q, tx } from '@/lib/db';
import { cleanTool } from '@/lib/bimTools';
import { canSeeDownloads } from '@/lib/toolDownloadsServer';

export const dynamic = 'force-dynamic';
/** Everyone who may see the BIM Tools tab reads the tools with their versions (the files themselves come from /api/files/<id>). */
export async function GET() {
  return handle(async () => {
    const me = await requireTab('/bim-tools');
    const cols = `id,name,icon_id,discipline,guide_id,guide_url,guide_name,guide_size,${me.is_guest ? 'null::text' : 'server_path'} as server_path,software,software_versions,brief,tutorial,tutorial_url,general_access,created_at,updated_at`; const where = me.is_guest ? 'where t.general_access' : '';
    const tools = await q<any>(`select ${cols.split(',').map((c) => (c.includes(' as ') || c.includes('::') ? c : 't.' + c)).join(',')}, (select round(avg(f.stars)::numeric, 1)::float from bim_tool_feedback f where f.tool_id=t.id and f.kind='review') as rating_avg, (select count(*)::int from bim_tool_feedback f where f.tool_id=t.id and f.kind='review') as rating_n, (select count(*)::int from bim_tool_downloads d where d.tool_id=t.id) as downloads_n from bim_tools t ${where} order by lower(t.name)`)
      .catch(() => q<any>(`select ${cols} from bim_tools ${me.is_guest ? 'where general_access' : ''} order by lower(name)`));   /* the old list when migration 085 (feedback) was not run yet */   /* general-access accounts see only the tools the Administrator ticked */
    const versions = (await q<any>('select id,tool_id,version,released::text as released,notes,file_id,file_name,file_size,file_url from bim_tool_versions order by tool_id,position')).filter((v) => tools.some((t) => t.id === v.tool_id));
    const seeDl = await canSeeDownloads(me);
    return ok({ downloads: seeDl, tools: tools.map((t) => ({ ...t, downloads_n: seeDl ? (t.downloads_n ?? 0) : undefined, versions: versions.filter((v) => v.tool_id === t.id).map(({ tool_id, ...v }) => v) })) });
  });
}
/** Administrator or BIM Manager adds a tool. Returns the ids of its versions (in the order sent) so the browser can upload the setup files. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireUser(['admin', 'bim_manager']);
    const r = cleanTool(await json(req)); if (!r.ok || !r.tool) throw new ApiError(400, r.error ?? 'Invalid tool'); const t = r.tool;
    return ok(await tx(async (c) => {
      const id = (await c.query(`insert into bim_tools(name,discipline,server_path,software,software_versions,brief,tutorial,tutorial_url,created_by,guide_url) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [t.name, t.discipline, t.server_path, t.software, t.software_versions, t.brief, t.tutorial, t.tutorial_url, me.email, t.guide_url])).rows[0].id as string;
      const versions: string[] = [];
      for (const [i, v] of t.versions.entries()) versions.push((await c.query(`insert into bim_tool_versions(tool_id,version,released,notes,file_url,position) values($1,$2,$3,$4,$5,$6) returning id`, [id, v.version, v.released, v.notes, v.file_url, i])).rows[0].id);
      await audit(c, me.email, 'create', 'bim_tool', id, `Added BIM tool "${t.name}" with ${t.versions.length} version(s)`);
      return { id, versions };
    }), 201);
  });
}
