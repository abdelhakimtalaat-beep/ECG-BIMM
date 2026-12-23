import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q, tx } from '@/lib/db';
import { later } from '@/lib/notify';
import { parseWatchers, validateWatchers } from '@/lib/tickets';
import { requireProfile } from '@/lib/profileServer';
import { GUEST_SQL } from '@/lib/ticketAccess';
import { AI_PROJECT, SKILL_TYPES, aiNo, categoryOf, isRd, validateAiNew } from '@/lib/aiTickets';
import { LIST_COLS, VOTES_COL, aiEvent, mailAi, mailAll, mailAiWatchers, team } from '@/lib/aiTicketsServer';

export const dynamic = 'force-dynamic';
const opt = z.string().nullish();
const body = z.object({ title: z.string(), category: z.string().nullish(), software: z.string(), software_other: opt, request_type: z.string(), skill_kind: opt, description: z.string(), current_workflow: z.string(), proposed_workflow: z.string(), expected_outcome: z.string(), expected_value: z.string(), priority: z.string(),
  watchers: z.array(z.string()).max(30).nullish(), software_version: opt, existing_tools: opt, reference_standards: opt, api_requirements: opt, constraints_text: opt });

/** The R&D engineers and the Administrator get every ticket (with the engineers they can assign); everybody else gets every submitted ticket too, read-only (the detail hides internal notes, the evaluation and contact details). */
export async function GET() {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); const rd = isRd(me);
    const rows = await q(`select ${LIST_COLS}, ${VOTES_COL}, exists (select 1 from ai_ticket_votes v where v.ticket_id=t.id and v.user_id=$1) as voted from ai_tickets t where not ${GUEST_SQL} or t.requester_id=$1 or t.assignee_id=$1 order by t.created_at desc limit 2000`, [me.id]);
    return ok({ tickets: rows, rd, admin: me.role === 'admin', me: { id: me.id }, engineers: rd ? (await team()).map((p) => ({ id: p.id, name: p.name })) : [] });
  });
}
/** Any signed-in user sends a request. His details are copied from his profile; the project is always BIM – R&D. */
export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); const b = body.parse(await json(req));
    const prof = await requireProfile(me);   /* General access users must have completed their profile (428 with a clear message) */
    const bad = validateAiNew(b) ?? validateWatchers(b.watchers ?? []); if (bad) throw new ApiError(400, bad);
    const watchers = parseWatchers(b.watchers ?? []).emails.filter((e) => e !== me.email.toLowerCase());
    const category = categoryOf(b.request_type);
    const limit = me.is_guest ? 10 : 30;
    if (Number((await one<{ n: number }>(`select count(*)::int as n from ai_tickets where requester_id=$1 and created_at > now() - interval '1 day'`, [me.id]))?.n ?? 0) >= limit) throw new ApiError(429, `You can send up to ${limit} AI requests a day`);
    const t = (v: unknown) => String(v ?? '').replace(/\r\n/g, '\n').trim() || null;
    const who = (prof.complete && prof.full_name) || me.full_name || me.email;
    const row = await tx(async (c) => {
      const r = (await c.query(`insert into ai_tickets(title,project_name,category,software,software_other,request_type,skill_kind,description,current_workflow,proposed_workflow,expected_outcome,expected_value,priority,software_version,existing_tools,reference_standards,api_requirements,constraints_text,
          requester_id,requester_name,requester_email,requester_business_unit,requester_department,requester_ext,requester_mobile,requester_graduation_year,requester_position)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27) returning id, ticket_no`,
        [t(b.title), AI_PROJECT, category, t(b.software), t(b.software_other), t(b.request_type), SKILL_TYPES.includes(b.request_type.trim()) ? t(b.skill_kind) : null, t(b.description), t(b.current_workflow), t(b.proposed_workflow), t(b.expected_outcome), t(b.expected_value), t(b.priority),
         t(b.software_version), t(b.existing_tools), t(b.reference_standards), null, t(b.constraints_text),
         me.id, who, me.email, prof.complete ? prof.business_unit : null, prof.complete ? prof.department : null, prof.complete ? prof.ext : null, prof.complete ? prof.mobile : null, prof.complete ? prof.graduation_year : null, prof.complete ? prof.position : null])).rows[0] as { id: string; ticket_no: number };
      for (const e of watchers) await c.query('insert into ai_ticket_watchers(ticket_id,email,added_by) values($1,$2,$3) on conflict do nothing', [r.id, e, who]);
      await aiEvent(c, r.id, who, 'Submitted', { to: 'New Submission' });
      await audit(c, me.email, 'create', 'ai_ticket', r.id, `New Idea ${aiNo(r.ticket_no, b.request_type)}: ${String(b.title).trim()}`);
      return r;
    });
    const m = { id: row.id, ticket_no: row.ticket_no, title: String(b.title).trim(), category, request_type: b.request_type.trim(), software: b.software.trim(), priority: b.priority.trim() };
    later(async () => { await mailAi({ email: me.email, name: who }, m, { kind: 'received' }); await mailAll(await team(), m, { kind: 'new', by: who }, me.id); for (const e of watchers) await mailAi({ email: e, name: e.split('@')[0] }, m, { kind: 'watching', by: who }); });
    return ok({ id: row.id, ticket_no: row.ticket_no }, 201);
  });
}
