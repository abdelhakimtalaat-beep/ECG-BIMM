import { handle, ok } from '@/lib/api';
import { requireTab } from '@/lib/auth';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';
/** One line per project that has a schedule: activities, how many finished, how many are past their planned finish, and the planned span. */
export async function GET() {
  return handle(async () => {
    await requireTab('/projects/schedule');
    const rows = await q(`select project_id, count(*)::int activities, count(*) filter (where actual_end is not null)::int done,
        count(*) filter (where (actual_end is null and planned_end < current_date) or (actual_end > planned_end))::int late, count(distinct content_id)::int buildings,
        to_char(min(planned_start),'YYYY-MM-DD') first_start, to_char(max(planned_end),'YYYY-MM-DD') last_end from project_schedule group by project_id`);
    return ok({ projects: rows });
  });
}
