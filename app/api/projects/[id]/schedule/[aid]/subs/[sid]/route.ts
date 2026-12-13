import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q } from '@/lib/db';
import { assertScope } from '@/lib/perm';
import { datesError } from '@/lib/schedule';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid(); const date = z.string().nullish();
const COLS = `id, schedule_id, discipline, to_char(planned_start,'YYYY-MM-DD') planned_start, to_char(planned_end,'YYYY-MM-DD') planned_end, to_char(actual_start,'YYYY-MM-DD') actual_start, to_char(actual_end,'YYYY-MM-DD') actual_end, note`;
type Ctx = { params: Promise<{ id: string; aid: string; sid: string }> };

/** Dates and note of one discipline (sub-activity) of an activity. */
export async function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const p = await ctx.params; const id = uuid.parse(p.id), aid = uuid.parse(p.aid), sid = uuid.parse(p.sid); await assertScope(me, id, 'coordinator');
    const b = z.object({ planned_start: date, planned_end: date, actual_start: date, actual_end: date, note: z.string().max(1000).nullish() }).parse(await json(req));
    const bad = datesError(b); if (bad) throw new ApiError(400, bad);
    const r = await one(`update project_schedule_sub set planned_start=$4, planned_end=$5, actual_start=$6, actual_end=$7, note=$8, updated_by=$9, updated_at=now() where id=$1 and schedule_id=$2 and project_id=$3 returning ${COLS}`, [sid, aid, id, b.planned_start || null, b.planned_end || null, b.actual_start || null, b.actual_end || null, b.note?.trim() || null, me.email]);
    if (!r) throw new ApiError(404, 'Discipline not found');
    await audit(null, me.email, 'update', 'project_schedule', sid, `Schedule: ${(r as any).discipline} dates changed`);
    return ok({ sub: r });
  });
}
export async function DELETE(_: Request, ctx: Ctx) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const p = await ctx.params; const id = uuid.parse(p.id), aid = uuid.parse(p.aid), sid = uuid.parse(p.sid); await assertScope(me, id, 'coordinator');
    const r = await q('delete from project_schedule_sub where id=$1 and schedule_id=$2 and project_id=$3 returning discipline', [sid, aid, id]); if (!r.length) throw new ApiError(404, 'Discipline not found');
    await audit(null, me.email, 'delete', 'project_schedule', sid, `Schedule: ${(r[0] as any).discipline} removed`);
    return ok();
  });
}
