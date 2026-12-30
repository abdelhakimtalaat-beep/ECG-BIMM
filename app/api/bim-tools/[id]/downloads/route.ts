import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { canSeeDownloads, logDownload } from '@/lib/toolDownloadsServer';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
/** The download history of a tool: Administrator, BIM Managers and everybody on the org chart. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); if (!(await canSeeDownloads(me))) throw new ApiError(403, 'You do not have permission to see the download history');
    const id = uuid.parse((await ctx.params).id);
    /* Business unit / Branch / Department: the values saved with the download, or (older rows) the person's profile today. */
    const rows = await q<any>(`select d.at, d.user_name, d.user_email, d.is_guest, d.version, d.what, coalesce(d.business_unit, p.business_unit) as business_unit, coalesce(d.branch, p.branch) as branch, coalesce(d.department, p.department) as department from bim_tool_downloads d left join user_profiles p on p.user_id=d.user_id where d.tool_id=$1 order by d.at desc limit 2000`, [id])
      .catch(() => q<any>(`select d.at, d.user_name, d.user_email, d.is_guest, d.version, d.what, p.business_unit, p.branch, p.department from bim_tool_downloads d left join user_profiles p on p.user_id=d.user_id where d.tool_id=$1 order by d.at desc limit 2000`, [id]));   /* before migration 088 */
    const sum = await one<any>(`select count(*)::int as total from bim_tool_downloads where tool_id=$1`, [id]);
    return ok({ total: sum?.total ?? 0, rows });
  });
}
/** The browser reports a click on a download link or a guide link (those files are not stored in the portal, so the portal cannot see the download itself). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const id = uuid.parse((await ctx.params).id); const b = z.object({ what: z.enum(['setup_link', 'guide_link']), version_id: uuid.optional() }).parse(await json(req));
    const t = await one<{ id: string; name: string }>(`select id,name from bim_tools where id=$1 ${me.is_guest ? 'and general_access' : ''}`, [id]); if (!t) throw new ApiError(404, 'Tool not found');
    let version: string | null = null; if (b.what === 'setup_link') { const v = await one<{ version: string }>('select version from bim_tool_versions where id=$1 and tool_id=$2', [b.version_id ?? '00000000-0000-0000-0000-000000000000', id]); if (!v) throw new ApiError(404, 'Version not found'); version = v.version; }
    await logDownload(me, { toolId: t.id, toolName: t.name, version, what: b.what }); return ok();
  });
}
