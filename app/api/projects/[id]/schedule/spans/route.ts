import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q } from '@/lib/db';
import { assertScope } from '@/lib/perm';
import { spanError } from '@/lib/schedule';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();

/** Set (or clear) the planned duration of the whole project (no building), a building (no stage) or one stage of a building. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const id = uuid.parse((await ctx.params).id); await assertScope(me, id, 'coordinator');
    const b = z.object({ content_id: uuid.nullish(), stage: z.string().trim().min(1).max(60).nullish(), planned_start: z.string().nullish(), planned_end: z.string().nullish(), clear: z.boolean().optional() }).parse(await json(req));
    const cid = b.content_id ?? null, stage = b.stage ?? null; if (stage && !cid) throw new ApiError(400, 'A stage duration belongs to a building');
    if (cid && !(await one('select 1 from project_contents where id=$1 and project_id=$2', [cid, id]))) throw new ApiError(400, 'The building does not belong to this project');
    const where = 'project_id=$1 and content_id is not distinct from $2::uuid and stage is not distinct from $3::text';
    if (b.clear) { await q(`delete from project_schedule_span where ${where}`, [id, cid, stage]); await audit(null, me.email, 'delete', 'project_schedule', id, `Schedule duration cleared${stage ? ` (${stage})` : ''}`); return ok(); }
    const bad = spanError({ planned_start: b.planned_start, planned_end: b.planned_end, content_id: cid, stage }); if (bad) throw new ApiError(400, bad);
    const upd = await q(`update project_schedule_span set planned_start=$4, planned_end=$5, updated_by=$6, updated_at=now() where ${where} returning id`, [id, cid, stage, b.planned_start, b.planned_end, me.email]);
    if (!upd.length) await q('insert into project_schedule_span(project_id,content_id,stage,planned_start,planned_end,updated_by) values($1,$2,$3,$4,$5,$6)', [id, cid, stage, b.planned_start, b.planned_end, me.email]);
    await audit(null, me.email, 'update', 'project_schedule', id, `Schedule duration set ${b.planned_start} to ${b.planned_end}${stage ? ` (${stage})` : cid ? ' (building)' : ' (project)'}`);
    return ok();
  });
}
