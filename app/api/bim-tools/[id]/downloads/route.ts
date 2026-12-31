import { z } from 'zod';
import { handle, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { canSeeDownloads } from '@/lib/toolDownloadsServer';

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
