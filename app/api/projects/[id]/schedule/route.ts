import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q, tx } from '@/lib/db';
import { projectScope, assertScope } from '@/lib/perm';
import { buildNew, cleanDisciplines, stagesFor } from '@/lib/schedule';

export const dynamic = 'force-dynamic';
const COLS = `id, content_id, stage, activity, is_custom, to_char(planned_start,'YYYY-MM-DD') planned_start, to_char(planned_end,'YYYY-MM-DD') planned_end, to_char(actual_start,'YYYY-MM-DD') actual_start, to_char(actual_end,'YYYY-MM-DD') actual_end, note`;
const uuid = z.string().uuid();

/** Everybody with the tab reads the schedule of any project; only the Administrator and the project's BIM Manager / BIM Coordinator change it. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const id = uuid.parse((await ctx.params).id);
    const p = await one<any>('select id, name, project_no, stages from projects where id=$1', [id]); if (!p) throw new ApiError(404, 'Project not found');
    const [contents, acts0, scope, spans, subs] = await Promise.all([q('select id,name,kind from project_contents where project_id=$1 order by lower(name)', [id]), q(`select ${COLS} from project_schedule where project_id=$1`, [id]), projectScope(me, id), q("select content_id, stage, to_char(planned_start,'YYYY-MM-DD') planned_start, to_char(planned_end,'YYYY-MM-DD') planned_end from project_schedule_span where project_id=$1", [id]), q(`select id, schedule_id, discipline, to_char(planned_start,'YYYY-MM-DD') planned_start, to_char(planned_end,'YYYY-MM-DD') planned_end, to_char(actual_start,'YYYY-MM-DD') actual_start, to_char(actual_end,'YYYY-MM-DD') actual_end, note from project_schedule_sub where project_id=$1 order by lower(discipline)`, [id])]);
    const by = new Map<string, any[]>(); for (const x of subs as any[]) { if (!by.has(x.schedule_id)) by.set(x.schedule_id, []); by.get(x.schedule_id)!.push(x); }
    const acts = (acts0 as any[]).map((a) => ({ ...a, subs: by.get(a.id) ?? [] }));
    const st = stagesFor(p.stages);
    return ok({ project: { id: p.id, name: p.name, project_no: p.project_no }, stages: st.stages, stages_from_scope: st.fromScope, contents, activities: acts, spans, can_edit: scope !== 'none' });
  });
}

/** Add activities: every selected building x selected stage x selected activity (the five usual ones plus any custom ones). Existing ones are skipped. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const id = uuid.parse((await ctx.params).id); await assertScope(me, id, 'coordinator');
    const b = z.object({ content_ids: z.array(uuid).min(1).max(60), stages: z.array(z.string().trim().min(1).max(60)).min(1).max(12), activities: z.array(z.string().max(120)).max(20), custom: z.array(z.string().max(120)).max(20), disciplines: z.array(z.string().max(60)).max(20).optional() }).parse(await json(req));
    const p = await one<any>('select name, stages from projects where id=$1', [id]); if (!p) throw new ApiError(404, 'Project not found');
    const allowed = new Set(stagesFor(p.stages).stages); if (b.stages.some((s) => !allowed.has(s))) throw new ApiError(400, 'A stage is not part of this project');
    const own = new Set((await q<{ id: string }>('select id from project_contents where project_id=$1', [id])).map((r) => r.id)); if (b.content_ids.some((c) => !own.has(c))) throw new ApiError(400, 'A building does not belong to this project');
    const existing = await q<{ content_id: string; stage: string; activity: string }>('select content_id, stage, activity from project_schedule where project_id=$1', [id]);
    const plan = buildNew(existing, { content_ids: b.content_ids, stages: b.stages, activities: b.activities, custom: b.custom, disciplines: b.disciplines }); if (plan.error) throw new ApiError(400, plan.error);
    await tx(async (c) => {
      for (const r of plan.rows) {
        const ins = await c.query('insert into project_schedule(project_id,content_id,stage,activity,is_custom,created_by,updated_by) values($1,$2,$3,$4,$5,$6,$6) on conflict do nothing returning id', [id, r.content_id, r.stage, r.activity, r.is_custom, me.email]);
        const aid = ins.rows[0]?.id; if (aid) for (const dsc of r.disciplines) await c.query('insert into project_schedule_sub(project_id,schedule_id,discipline,updated_by) values($1,$2,$3,$4) on conflict do nothing', [id, aid, dsc, me.email]);
      }
      await audit(c, me.email, 'create', 'project_schedule', id, `${p.name}: ${plan.rows.length} schedule activities added`);
    });
    return ok({ added: plan.rows.length, skipped: plan.skipped }, 201);
  });
}

/** Remove a whole group: ?content_id=<building>[&stage=<stage>] */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/projects/schedule'); const id = uuid.parse((await ctx.params).id); await assertScope(me, id, 'coordinator');
    const u = new URL(req.url); const cid = uuid.parse(u.searchParams.get('content_id')); const stage = u.searchParams.get('stage');
    const sp = await q(stage ? 'delete from project_schedule_span where project_id=$1 and content_id=$2 and stage=$3' : 'delete from project_schedule_span where project_id=$1 and content_id=$2', stage ? [id, cid, stage] : [id, cid]);   /* the group's own duration goes with it */
    const r = await q<{ id: string }>(stage ? 'delete from project_schedule where project_id=$1 and content_id=$2 and stage=$3 returning id' : 'delete from project_schedule where project_id=$1 and content_id=$2 returning id', stage ? [id, cid, stage] : [id, cid]);
    await audit(null, me.email, 'delete', 'project_schedule', id, `${r.length} schedule activities removed${stage ? ` (${stage})` : ''}`);
    return ok({ removed: r.length });
  });
}
