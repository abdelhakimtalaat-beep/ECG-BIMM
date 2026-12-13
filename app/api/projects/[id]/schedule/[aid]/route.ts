import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q, tx } from '@/lib/db';
import { assertScope } from '@/lib/perm';
import { cleanDisciplines, cleanName, datesError } from '@/lib/schedule';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid(); const date = z.string().nullish();
const COLS = `id, content_id, stage, activity, is_custom, to_char(planned_start,'YYYY-MM-DD') planned_start, to_char(planned_end,'YYYY-MM-DD') planned_end, to_char(actual_start,'YYYY-MM-DD') actual_start, to_char(actual_end,'YYYY-MM-DD') actual_end, note`;

/** Dates and note of one activity (and its name when it is a custom one). */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string; aid: string }> }) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const p = await ctx.params; const id = uuid.parse(p.id), aid = uuid.parse(p.aid); await assertScope(me, id, 'coordinator');
    const b = z.object({ planned_start: date, planned_end: date, actual_start: date, actual_end: date, note: z.string().max(1000).nullish(), activity: z.string().max(120).optional(), disciplines: z.array(z.string().max(60)).max(20).optional() }).parse(await json(req));
    const bad = datesError(b); if (bad) throw new ApiError(400, bad);
    const cur = await one<any>('select activity, is_custom from project_schedule where id=$1 and project_id=$2', [aid, id]); if (!cur) throw new ApiError(404, 'Activity not found');
    let name = cur.activity; if (b.activity !== undefined && b.activity !== cur.activity) { if (!cur.is_custom) throw new ApiError(400, 'Only your own activities can be renamed'); name = cleanName(b.activity); if (!name) throw new ApiError(400, 'Write the activity name'); }
    try {
      const r = await one(`update project_schedule set activity=$3, planned_start=$4, planned_end=$5, actual_start=$6, actual_end=$7, note=$8, updated_by=$9, updated_at=now() where id=$1 and project_id=$2 returning ${COLS}`, [aid, id, name, b.planned_start || null, b.planned_end || null, b.actual_start || null, b.actual_end || null, b.note?.trim() || null, me.email]);
      if (b.disciplines) {   /* sub-activities follow the ticked disciplines: new ones are added, unticked ones are removed with their dates */
        const want = cleanDisciplines(b.disciplines); const have = await q<{ id: string; discipline: string }>('select id, discipline from project_schedule_sub where schedule_id=$1', [aid]); const wl = new Set(want.map((x) => x.toLowerCase())); const hl = new Set(have.map((x) => x.discipline.toLowerCase()));
        await tx(async (c) => { for (const h of have) if (!wl.has(h.discipline.toLowerCase())) await c.query('delete from project_schedule_sub where id=$1', [h.id]); for (const w of want) if (!hl.has(w.toLowerCase())) await c.query('insert into project_schedule_sub(project_id,schedule_id,discipline,updated_by) values($1,$2,$3,$4) on conflict do nothing', [id, aid, w, me.email]); });
      }
      await audit(null, me.email, 'update', 'project_schedule', aid, `Schedule: ${name} dates changed`);
      return ok({ activity: r });
    } catch (e: any) { if (e?.code === '23505') throw new ApiError(409, 'This building and stage already have an activity with that name'); throw e; }
  });
}
export async function DELETE(_: Request, ctx: { params: Promise<{ id: string; aid: string }> }) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const p = await ctx.params; const id = uuid.parse(p.id), aid = uuid.parse(p.aid); await assertScope(me, id, 'coordinator');
    const r = await q('delete from project_schedule where id=$1 and project_id=$2 returning activity', [aid, id]); if (!r.length) throw new ApiError(404, 'Activity not found');
    await audit(null, me.email, 'delete', 'project_schedule', aid, `Schedule: ${(r[0] as any).activity} removed`);
    return ok();
  });
}
