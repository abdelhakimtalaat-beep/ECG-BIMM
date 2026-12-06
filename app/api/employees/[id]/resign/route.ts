import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, tx } from '@/lib/db';
import { loadDataset } from '@/lib/dataset';
import { lastDayError, resignDateError } from '@/lib/resign';

/**
 * Administrator: the employee resigned. He leaves the org chart, but EVERYTHING is kept (profile, CV, photo, documents, certificates,
 * evaluations, project history, tasks). His direct reports move up to his manager, and his portal sign-in is switched off.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin']); const { id } = await ctx.params; z.string().uuid().parse(id);
    const b = z.object({ date: z.string().trim(), last_day: z.string().trim(), note: z.string().trim().max(1000).optional().nullable() }).parse(await json(req));
    const today = new Date().toISOString().slice(0, 10); const bad = resignDateError(b.date, today); if (bad) throw new ApiError(400, bad);
    const badLast = lastDayError(b.last_day, b.date, today); if (badLast) throw new ApiError(400, badLast);
    const ds = await loadDataset(); const cur = ds.employees.find((e) => e.id === id);
    if (!cur) throw new ApiError(404, 'Employee not found'); if (cur.resigned_at) throw new ApiError(400, `${cur.name} is already marked as resigned`);
    if (me.employee_id === id) throw new ApiError(400, 'You cannot mark yourself as resigned');
    const moved = ds.employees.filter((e) => e.reports_to === id && !e.resigned_at);
    await tx(async (c) => {
      const users = (await c.query<{ id: string; role: string }>('select id,role from users where employee_id=$1 and active', [id])).rows;
      for (const u of users) if (u.role === 'admin' && ((await c.query(`select count(*)::int n from users where role='admin' and active and id<>$1`, [u.id])).rows[0]?.n ?? 0) === 0) throw new ApiError(400, 'This person is the last active administrator. Give another person the Administrator role first.');
      for (const r of moved) {   /* direct reports move up to the resigned person's manager (or to the top) */
        await c.query('update reporting_relationships set valid_to=current_date where employee_id=$1 and valid_to is null', [r.id]);
        if (cur.reports_to) await c.query('insert into reporting_relationships(employee_id,manager_id) values($1,$2)', [r.id, cur.reports_to]);
      }
      await c.query('update employees set active=false, resigned_at=$2, last_working_day=$4, resign_note=$3, updated_at=now() where id=$1', [id, b.date, b.note || null, b.last_day]);
      await c.query('update users set active=false where employee_id=$1', [id]);   /* no more sign-in; the link to the employee stays for the history */
      await audit(c, me.email, 'resign', 'employee', id, `${cur.name} resigned on ${b.date}, last working day ${b.last_day} (removed from the org chart, records kept${moved.length ? `, ${moved.length} direct report(s) moved up` : ''})`, { active: cur.active, reports: moved.map((m) => m.id) }, { resigned_at: b.date, last_working_day: b.last_day });
    });
    return ok({ moved: moved.length });
  });
}

/** Administrator: reinstate a resigned employee. He comes back on the org chart under his former manager, and his portal sign-in is switched on again.
 *  Direct reports that moved up when he resigned stay where they are (use Edit / transfer to move them back). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin']); const { id } = await ctx.params; z.string().uuid().parse(id);
    const ds = await loadDataset(); const cur = ds.employees.find((e) => e.id === id);
    if (!cur) throw new ApiError(404, 'Employee not found'); if (!cur.resigned_at) throw new ApiError(400, `${cur.name} is not marked as resigned`);
    await tx(async (c) => {
      const mgr = cur.reports_to ? ds.employees.find((e) => e.id === cur.reports_to) : null;
      if (mgr?.resigned_at) {   /* his former manager left too: he comes back under the next manager still on the chart */
        let up: typeof mgr | undefined = mgr; const seen = new Set<string>();
        while (up && up.resigned_at && !seen.has(up.id)) { seen.add(up.id); const next: string | null = up.reports_to; up = next ? ds.employees.find((e) => e.id === next) : undefined; }
        await c.query('update reporting_relationships set valid_to=current_date where employee_id=$1 and valid_to is null', [id]);
        if (up && !up.resigned_at) await c.query('insert into reporting_relationships(employee_id,manager_id) values($1,$2)', [id, up.id]);
      }
      await c.query('update employees set active=true, resigned_at=null, last_working_day=null, resign_note=null, updated_at=now() where id=$1', [id]);
      await c.query('update users set active=true where employee_id=$1', [id]);
      await audit(c, me.email, 'reinstate', 'employee', id, `${cur.name} reinstated on the org chart (had resigned on ${cur.resigned_at})`, { resigned_at: cur.resigned_at, last_working_day: cur.last_working_day ?? null, resign_note: cur.resign_note ?? null }, { resigned_at: null });
    });
    return ok();
  });
}
