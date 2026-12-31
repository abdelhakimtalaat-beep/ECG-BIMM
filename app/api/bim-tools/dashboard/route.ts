import { handle, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { canSeeDashboard } from '@/lib/toolDownloadsServer';

export const dynamic = 'force-dynamic';
const LIMIT = 20000;
/** Download counts for the dashboard: Administrator, BIM Managers, everybody on the org chart and general access. No names or e-mails; general access only sees the tools ticked for general access. */
export async function GET() {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); if (!(await canSeeDashboard(me))) throw new ApiError(403, 'You do not have permission to see the dashboard');
    const where = me.is_guest ? 'where t.general_access' : '';
    const rows = await q<any>(`select d.at, d.tool_id, coalesce(t.name, d.tool_name) as tool, coalesce(t.discipline,'General') as discipline, d.what, coalesce(d.business_unit, p.business_unit) as business_unit, coalesce(d.branch, p.branch) as branch, coalesce(d.department, p.department) as department
      from bim_tool_downloads d left join bim_tools t on t.id=d.tool_id left join user_profiles p on p.user_id=d.user_id ${where} order by d.at desc limit ${LIMIT}`)
      .catch(() => q<any>(`select d.at, d.tool_id, coalesce(t.name, d.tool_name) as tool, coalesce(t.discipline,'General') as discipline, d.what, p.business_unit, p.branch, p.department   /* before migration 088 */
      from bim_tool_downloads d left join bim_tools t on t.id=d.tool_id left join user_profiles p on p.user_id=d.user_id ${where} order by d.at desc limit ${LIMIT}`));
    const c = await one<any>(`select count(*)::int as n from bim_tool_downloads d left join bim_tools t on t.id=d.tool_id ${where}`);
    return ok({ total: c?.n ?? rows.length, rows });
  });
}
