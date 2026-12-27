import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q, tx } from '@/lib/db';
import { adminsOf, loadImage, mailAdmins, mailTicket } from '@/lib/ticketMail';
import { later } from '@/lib/notify';
import { bimProjectId } from '@/lib/ticketTasks';
import { routeRecipients } from '@/lib/ticketRouting';
import { actorOf } from '@/lib/ticketAccess';
import { requireProfile } from '@/lib/profileServer';
import { isAdmin, isBimType, isReviewer, parseWatchers, requesterLines, ticketNo, validateNew, validateWatchers } from '@/lib/tickets';

export const dynamic = 'force-dynamic';
const body = z.object({ project_id: z.string().uuid(), ticket_type: z.string(), software: z.string(), title: z.string(), problem: z.string(), priority: z.string(), extension: z.string(), mobile: z.string().nullish(), image_id: z.string().uuid().nullish(), watchers: z.array(z.string()).max(30).nullish() });

/** The Administrator and the reviewers see all; everybody else the ones he sent or that were transferred to him, and the ones marked public (resolved tickets are public by default; the Administrator can untick them) (read-only). */
export async function GET() {
  return handle(async () => {
    const me0 = await requireTab('/troubleshooting'); const me = await actorOf(me0);
    const rows = await q(`select t.id, t.ticket_no, t.ticket_type, t.project_id, t.project_name, t.software, t.title, t.priority, t.status, t.requester_id, t.requester_name, t.assignee_id, t.assignee_name, t.is_public, t.created_at, t.updated_at, t.resolved_at, exists (select 1 from ticket_recipients r where r.ticket_id=t.id and r.user_id=$1) as recipient
      from tickets t ${isReviewer(me) ? '' : "where t.requester_id=$1 or t.assignee_id=$1 or exists (select 1 from ticket_recipients r where r.ticket_id=t.id and r.user_id=$1) or t.is_public"} order by (t.status='Resolved'), t.created_at desc`, [me.id]);
    return ok({ tickets: rows, reviewer: isReviewer(me), admin: isAdmin(me) });
  });
}
/** Any signed-in user sends a query. Everything is mandatory except the mobile number and the image. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireTab('/troubleshooting'); const b = body.parse(await json(req));
    /* The requester's details come from his profile (the form shows them filled in and dimmed): a required profile must be complete first. */
    const prof = await requireProfile(me); if (prof.complete) { b.extension = prof.ext; b.mobile = prof.mobile; }
    const bad = validateNew(b) ?? validateWatchers(b.watchers ?? []); if (bad) throw new ApiError(400, bad);
    if (me.is_guest && Number((await one<{ n: number }>(`select count(*)::int as n from tickets where requester_id=$1 and created_at > now() - interval '1 day'`, [me.id]))?.n ?? 0) >= 10) throw new ApiError(429, 'You can send up to 10 tickets a day with general access');
    if (isBimType(b.ticket_type.trim())) { const bim = await bimProjectId(); if (bim) b.project_id = bim; }   /* New Tool and New Skill tickets always belong to project BIM */
    const p = await one<{ name: string; project_no: string | null }>('select name, project_no from projects where id=$1', [b.project_id]); if (!p) throw new ApiError(404, 'Project not found');
    if (b.image_id && !(await one(`select 1 x from attachments where id=$1 and kind='ticket_image' and created_by=$2`, [b.image_id, me.email]))) throw new ApiError(400, 'The image was not found. Attach it again');
    const watchers = parseWatchers(b.watchers ?? []).emails.filter((e) => e !== me.email.toLowerCase());
    const who = (prof.complete && prof.full_name) || me.full_name || me.email; const projectName = `${p.project_no ? p.project_no + ' · ' : ''}${p.name}`;
    /* Automatic routing: Troubleshooting -> BIM Managers/Coordinators of the project; New Tool / New Skill -> BIM Managers only (project BIM). Nobody found -> stays New for the Administrator. */
    const to = await routeRecipients(b.ticket_type.trim(), b.project_id, me.id); const single = to.length === 1 ? to[0] : null;
    const t = await tx(async (c) => {
      const r = (await c.query(`insert into tickets(project_id,project_name,ticket_type,software,title,problem,priority,extension,mobile,image_id,requester_id,requester_name,requester_email,status,assignee_id,assignee_name,assigned_at,requester_branch,requester_department,requester_position,requester_graduation_year) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) returning id,ticket_no`,
        [b.project_id, projectName, b.ticket_type.trim(), b.software.trim(), b.title.trim(), b.problem.trim(), b.priority.trim(), b.extension.trim(), b.mobile?.trim() || null, b.image_id ?? null, me.id, who, me.email, to.length ? 'Assigned' : 'New', single?.id ?? null, single?.name ?? null, to.length ? new Date() : null, prof.branch || null, prof.department || null, prof.position || null, prof.graduation_year ?? null])).rows[0];
      await c.query(`insert into ticket_events(ticket_id,by_name,action,note) values($1,$2,'Submitted',null)`, [r.id, who]);
      for (const x of to) await c.query(`insert into ticket_recipients(ticket_id,user_id) values($1,$2) on conflict do nothing`, [r.id, x.id]);
      if (to.length) await c.query(`insert into ticket_events(ticket_id,by_name,action,note) values($1,'System',$2,null)`, [r.id, `Sent automatically to ${to.map((x) => x.name).join(', ')}`]);
      for (const e of watchers) await c.query(`insert into ticket_watchers(ticket_id,email,added_by) values($1,$2,$3) on conflict do nothing`, [r.id, e, who]);
      await audit(c, me.email, 'create', 'ticket', r.id, `BIM Support ${ticketNo(r.ticket_no, b.ticket_type)}: ${b.title.trim()}`);
      return r as { id: string; ticket_no: number };
    });
    const row = { ticket_no: t.ticket_no, ticket_type: b.ticket_type.trim(), title: b.title.trim(), project_name: projectName, software: b.software.trim(), priority: b.priority.trim(), problem: b.problem.trim(), requester: requesterLines({ name: who, email: me.email, branch: prof.branch, department: prof.department, position: prof.position, graduation_year: prof.graduation_year, extension: b.extension.trim(), mobile: b.mobile?.trim() }) };
    const image = b.image_id ? await loadImage(b.image_id).catch(() => null) : null;   /* the requester's screenshot travels with the e-mail to the engineers and the Administrators */
    const adminIds = new Set((await adminsOf()).map((a) => a.id));
    later(() => Promise.all(to.filter((x) => !adminIds.has(x.id)).map((x) => mailTicket(x, row, { kind: 'incoming', by: who, others: to.filter((y) => y.id !== x.id).map((y) => y.name) }, image))));
    const admins = later(() => mailAdmins(row, { kind: 'new', by: who, routedTo: to.map((x) => x.name), type: b.ticket_type.trim() }, me.id, image));   /* the engineers and the Administrators are told; the sender gets a receipt */
    const receipt = later(() => mailTicket({ email: me.email, name: who }, row, { kind: 'received' }));
    later(() => Promise.all(watchers.map((e) => mailTicket({ email: e, name: e.split('@')[0] }, row, { kind: 'watching', by: who }))));
    return ok({ id: t.id, ticket_no: t.ticket_no, watchers: watchers.length, routed: to.map((x) => x.name), mail: { admins, receipt } }, 201);
  });
}
