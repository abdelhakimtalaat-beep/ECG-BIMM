import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { audit, one, q, tx } from '@/lib/db';
import { later } from '@/lib/notify';
import { isGuestUser } from '@/lib/ticketAccess';
import { requireProfile } from '@/lib/profileServer';
import { AI_FILE_KINDS, AI_PRIORITIES, aiNo, canComment, canManage, canSeeFull, checkMove, cleanEval, cleanRelease, decisionOf, isAdminA, isAssignee, isRd, movesFor, noteKind, safeUrl, stageOf, votable } from '@/lib/aiTickets';
import { aiEvent, aiWatchersOf, loadAi, mailAi, mailAiWatchers, mailAll, team } from '@/lib/aiTicketsServer';

export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
const act = z.discriminatedUnion('action', [
  z.object({ action: z.literal('comment'), body: z.string().trim().min(2, 'Write your message').max(5000), kind: z.enum(['comment', 'clarification', 'progress', 'testing', 'feedback', 'release']).default('comment'), internal: z.boolean().default(false) }),
  z.object({ action: z.literal('status'), to: z.string(), note: z.string().max(3000).nullish(), duplicate_no: z.number().int().positive().nullish() }),
  z.object({ action: z.literal('assign'), assignee_id: uuid.nullable() }),
  z.object({ action: z.literal('evaluate'), fields: z.record(z.string(), z.any()) }),
  z.object({ action: z.literal('priority'), priority: z.string() }),
  z.object({ action: z.literal('progress'), progress: z.number().int().min(0).max(100), note: z.string().max(2000).nullish() }),
  z.object({ action: z.literal('release_info'), fields: z.record(z.string(), z.any()) }),
  z.object({ action: z.literal('vote'), on: z.boolean() }),
  z.object({ action: z.literal('deprecate'), reason: z.string().max(1000).nullish(), undo: z.boolean().default(false) }),
  z.object({ action: z.literal('add_link'), url: z.string(), kind: z.enum(AI_FILE_KINDS).default('reference'), internal: z.boolean().default(false), public_doc: z.boolean().default(false) }),
  z.object({ action: z.literal('remove_file'), file_id: uuid }),
]);
const HIDDEN_FROM_REQUESTER = ['eval_assessment', 'eval_impact', 'eval_users', 'eval_compat_bim', 'eval_compat_mcp', 'eval_security', 'eval_existing', 'eval_approach', 'eval_effort_days', 'eval_dependencies', 'eval_standard', 'eval_feasibility', 'eval_by', 'eval_at', 'deploy_approved_by', 'deploy_approved_at', 'is_sample'];
const mailRow = (t: any) => ({ id: t.id, ticket_no: t.ticket_no, title: t.title, category: t.category, request_type: t.request_type, software: t.software, priority: t.priority });
const userOf = (id: string | null) => (id ? one<{ id: string; email: string; name: string }>(`select u.id,u.email,coalesce(e.name,u.full_name,u.email) as name from users u left join employees e on lower(e.email)=lower(u.email) where u.id=$1 and u.active`, [id]) : Promise.resolve(null));

/** One ticket with its conversation, files and history. The requester never receives internal notes, internal files, internal history or the technical evaluation. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); const id = uuid.parse((await ctx.params).id); const t = await loadAi(id); if (!t) throw new ApiError(404, 'Ticket not found');
    if (!canSeeFull(me, t) && await isGuestUser(me.id)) throw new ApiError(403, 'You can only open your own tickets');   /* guests (outside the company) keep seeing their own only */
    const rd = isRd(me) || isAssignee(me, t); const hide = rd ? '' : 'and not internal';
    const [comments, events, files, voted] = await Promise.all([
      q(`select id, author_name, author_side, kind, body, internal, created_at from ai_ticket_comments where ticket_id=$1 ${hide} order by created_at`, [id]),
      q(`select at, by_name, action, from_status, to_status, note, internal from ai_ticket_events where ticket_id=$1 ${hide} order by at`, [id]),
      q(`select id, attachment_id, filename, size_bytes, url, kind, internal, public_doc, by_name, by_id, created_at from ai_ticket_files where ticket_id=$1 ${hide} order by created_at`, [id]),
      one(`select 1 x from ai_ticket_votes where ticket_id=$1 and user_id=$2`, [id, me.id]),
    ]);
    const ticket: any = { ...t }; if (!rd) for (const k of HIDDEN_FROM_REQUESTER) delete ticket[k];
    if (!rd && t.requester_id !== me.id) delete ticket.requester_email;   /* everybody may read the ticket; only the requester and the team see the e-mail */
    ticket.watchers = rd || t.requester_id === me.id ? await aiWatchersOf(id) : [];
    const manage = canManage(me, t); const admin = isAdminA(me); const mine = t.requester_id === me.id;
    return ok({ ticket, comments, events, files, voted: !!voted, stage: stageOf(t), moves: movesFor(me, t),
      can: { manage, rd, admin, internal: rd, comment: canComment(me, t), assign: admin || (me.role === 'rd_engineer' && (!t.assignee_id || t.assignee_id === me.id)), priority: rd, evaluate: manage, release_info: manage && t.status !== 'Closed', deprecate: admin && ['Released Company Solutions'].includes(stageOf(t) ?? ''), own: mine } });
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); const id = uuid.parse((await ctx.params).id); const b = act.parse(await json(req)); const who = me.full_name || me.email;
    const t0 = await loadAi(id); if (!t0) throw new ApiError(404, 'Ticket not found');
    if (b.action === 'vote') {   /* every user may vote while a ticket is Submitted or Under study; he does not need to see the ticket itself */
      if (!votable(t0)) throw new ApiError(400, 'Voting is open only while a ticket is submitted or under study');
      if (b.on) await q('insert into ai_ticket_votes(ticket_id,user_id) values($1,$2) on conflict do nothing', [id, me.id]); else await q('delete from ai_ticket_votes where ticket_id=$1 and user_id=$2', [id, me.id]);
      return ok({ votes: Number((await one<{ n: number }>('select count(*)::int as n from ai_ticket_votes where ticket_id=$1', [id]))?.n ?? 0), voted: b.on });
    }
    if (!canSeeFull(me, t0)) throw new ApiError(403, 'You can only change your own tickets');
    const rd = isRd(me) || isAssignee(me, t0); const mine = t0.requester_id === me.id; const mr = mailRow(t0);
    const guard = (cond: boolean, msg: string) => { if (!cond) throw new ApiError(403, msg); };
    switch (b.action) {
      case 'comment': {
        guard(canComment(me, t0), 'This ticket is closed'); const internal = rd && b.internal; const side = rd ? 'rd' : 'requester'; if (!rd && (b.internal || b.kind !== 'comment')) throw new ApiError(403, 'Not allowed');
        if (side === 'requester') await requireProfile(me);   /* sending a message: a required profile must be complete */
        await tx(async (c) => { await c.query('insert into ai_ticket_comments(ticket_id,author_id,author_name,author_side,kind,body,internal) values($1,$2,$3,$4,$5,$6,$7)', [id, me.id, who, side, b.kind, b.body, internal]); await c.query('update ai_tickets set updated_at=now() where id=$1', [id]); });
        if (!internal) later(async () => {
          if (side === 'rd') await mailAi({ email: t0.requester_email, name: t0.requester_name }, mr, { kind: 'reply', by: who, body: b.body, toRequester: true });
          else { const a = await userOf(t0.assignee_id); await (a ? mailAi(a, mr, { kind: 'reply', by: who, body: b.body, toRequester: false }) : mailAll(await team(), mr, { kind: 'reply', by: who, body: b.body, toRequester: false })); }
        });
        return ok();
      }
      case 'status': {
        const err = checkMove(me, t0, b.to, b.note ?? ''); if (err) throw new ApiError(400, err);
        const move = movesFor(me, t0).find((m) => m.to === b.to)!; if (move.by === 'requester') await requireProfile(me);
        const note = (b.note ?? '').trim() || null; const parked = ['Information Required', 'Pending External Dependency', 'On Hold'];
        await tx(async (c) => {
          const o = (await c.query('select * from ai_tickets where id=$1 for update', [id])).rows[0]; const again = checkMove(me, o, b.to, b.note ?? ''); if (again) throw new ApiError(409, 'The ticket was changed by someone else. Reload it');
          const sets: string[] = ['status=$2', 'status_at=now()', 'updated_at=now()']; const p: unknown[] = [id, b.to]; const set = (col: string, v: unknown) => { p.push(v); sets.push(`${col}=$${p.length}`); };
          set('resume_status', parked.includes(b.to) ? (parked.includes(o.status) ? o.resume_status : o.status) : null);
          if (o.status === 'New Submission') sets.push('reviewed_at=coalesce(reviewed_at,now())');
          const d = decisionOf(b.to); if (d) { set('eval_decision', d); sets.push('decided_at=now()'); set('eval_reason', d === 'Approved' ? null : note); } else if (['Rejected', 'Deferred'].includes(o.status)) set('eval_decision', null);
          if (b.to === 'Development') sets.push('dev_started_at=coalesce(dev_started_at,now())');
          if (['Internal Testing', 'Requester Testing', 'Final Approval', 'Released'].includes(b.to)) sets.push('dev_done_at=coalesce(dev_done_at,now())');
          if (b.to === 'Released') { sets.push('released_at=coalesce(released_at,now())'); set('deploy_approved_by', who); sets.push('deploy_approved_at=now()', 'progress=100'); }
          if (b.to === 'Closed') sets.push('closed_at=now()'); else if (o.status === 'Closed') sets.push('closed_at=null');
          if (b.to === 'Duplicate Request' && b.duplicate_no) set('duplicate_of', b.duplicate_no);
          if (o.status === 'New Submission' && b.to === 'Initial Review' && !o.assignee_id && me.role === 'rd_engineer') { set('assignee_id', me.id); set('assignee_name', who); }   /* an engineer who starts a review takes the ticket */
          await c.query(`update ai_tickets set ${sets.join(', ')} where id=$1`, p);
          await aiEvent(c, id, who, 'Status changed', { from: o.status, to: b.to });
          if (note) await c.query('insert into ai_ticket_comments(ticket_id,author_id,author_name,author_side,kind,body) values($1,$2,$3,$4,$5,$6)', [id, me.id, who, move.by === 'requester' ? 'requester' : 'rd', noteKind(b.to), note]);
          await audit(c, me.email, 'update', 'ai_ticket', id, `${aiNo(o.ticket_no, o.request_type)}: ${o.status} -> ${b.to}`);
        });
        later(async () => {
          const m = { kind: 'status' as const, to: b.to, by: who, note };
          const w = { kind: 'watch' as const, to: b.to, by: who }; const known = [me.email, t0.requester_email];   /* the watchers follow every status change (never the people who get their own e-mail) */
          if (move.by === 'requester') { const a = await userOf(t0.assignee_id); await (a ? mailAi(a, mr, m) : mailAll(await team(), mr, m)); await mailAiWatchers(id, mr, w, known); return; }
          if (!mine) await mailAi({ email: t0.requester_email, name: t0.requester_name }, mr, m);
          const a = await userOf(t0.assignee_id); if (a && a.id !== me.id) await mailAi(a, mr, m);   /* an Administrator's decision also reaches the engineer */
          await mailAiWatchers(id, mr, w, known);
        });
        return ok();
      }
      case 'assign': {
        guard(rd, 'Only the R&D team assigns tickets'); guard(isAdminA(me) || me.role === 'rd_engineer' && (!t0.assignee_id || t0.assignee_id === me.id), 'This ticket is assigned to a colleague. Ask the Administrator to reassign it');
        const person = b.assignee_id ? (await team()).find((x) => x.id === b.assignee_id) : null; if (b.assignee_id && !person) throw new ApiError(400, 'Choose an R&D engineer or an Administrator');
        await tx(async (c) => { await c.query('update ai_tickets set assignee_id=$2, assignee_name=$3, updated_at=now() where id=$1', [id, person?.id ?? null, person?.name ?? null]); await aiEvent(c, id, who, person ? `Assigned to ${person.name}` : 'Unassigned', { internal: false }); });
        if (person && person.id !== me.id) later(() => mailAi(person, mr, { kind: 'assigned', by: who }));
        return ok();
      }
      case 'evaluate': {
        guard(canManage(me, t0), 'Only the assigned engineer or the Administrator can edit the evaluation'); const r = cleanEval(b.fields); if (!r.ok || !r.v) throw new ApiError(400, r.error ?? 'Invalid evaluation');
        const cols = Object.keys(r.v); const sql = cols.map((k, i) => `${k}=$${i + 2}`).join(', ');
        await tx(async (c) => { await c.query(`update ai_tickets set ${sql}, eval_by=$${cols.length + 2}, eval_at=now(), updated_at=now() where id=$1`, [id, ...cols.map((k) => (r.v as any)[k]), who]); await aiEvent(c, id, who, 'Evaluation record updated', { internal: true }); });
        return ok();
      }
      case 'priority': {
        guard(rd, 'Only the R&D team changes the priority'); if (!(AI_PRIORITIES as readonly string[]).includes(b.priority)) throw new ApiError(400, 'Choose the priority from the list');
        if (b.priority !== t0.priority) await tx(async (c) => { await c.query('update ai_tickets set priority=$2, updated_at=now() where id=$1', [id, b.priority]); await aiEvent(c, id, who, `Priority changed: ${t0.priority} -> ${b.priority}`); });
        return ok();
      }
      case 'progress': {
        guard(canManage(me, t0), 'Only the assigned engineer or the Administrator updates the progress'); const note = (b.note ?? '').trim();
        await tx(async (c) => { await c.query('update ai_tickets set progress=$2, updated_at=now() where id=$1', [id, b.progress]); await aiEvent(c, id, who, `Development progress: ${b.progress}%`);
          if (note) await c.query(`insert into ai_ticket_comments(ticket_id,author_id,author_name,author_side,kind,body) values($1,$2,$3,'rd','progress',$4)`, [id, me.id, who, note]); });
        return ok();
      }
      case 'release_info': {
        guard(canManage(me, t0) && t0.status !== 'Closed', 'Only the assigned engineer or the Administrator edits the release information'); const r = cleanRelease(b.fields); if (!r.ok || !r.v) throw new ApiError(400, r.error ?? 'Invalid');
        const cols = Object.keys(r.v); await tx(async (c) => { await c.query(`update ai_tickets set ${cols.map((k, i) => `${k}=$${i + 2}`).join(', ')}, updated_at=now() where id=$1`, [id, ...cols.map((k) => r.v![k])]); await aiEvent(c, id, who, 'Testing and release information updated', { internal: true }); });
        return ok();
      }
      case 'deprecate': {
        guard(isAdminA(me), 'Only the Administrator deprecates a solution');
        if (b.undo) { await tx(async (c) => { await c.query('update ai_tickets set deprecated_at=null, deprecated_reason=null, updated_at=now() where id=$1', [id]); await aiEvent(c, id, who, 'Solution restored'); }); return ok(); }
        if (!t0.released_at) throw new ApiError(400, 'Only a released solution can be deprecated'); if (String(b.reason ?? '').trim().length < 3) throw new ApiError(400, 'Write the reason');
        await tx(async (c) => { await c.query('update ai_tickets set deprecated_at=now(), deprecated_reason=$2, updated_at=now() where id=$1', [id, String(b.reason).trim()]); await aiEvent(c, id, who, 'Solution deprecated', { note: String(b.reason).trim() }); });
        return ok();
      }
      case 'add_link': {
        guard(canComment(me, t0), 'This ticket is closed'); const url = safeUrl(b.url); if (!url) throw new ApiError(400, 'The link must start with http:// or https://');
        if (!rd && (b.internal || b.public_doc)) throw new ApiError(403, 'Not allowed');
        await tx(async (c) => { await c.query('insert into ai_ticket_files(ticket_id,url,kind,internal,public_doc,by_name,by_id) values($1,$2,$3,$4,$5,$6,$7)', [id, url, b.kind, rd && b.internal, rd && b.public_doc && !b.internal, who, me.id]); await aiEvent(c, id, who, 'Link added', { note: url, internal: rd && b.internal }); await c.query('update ai_tickets set updated_at=now() where id=$1', [id]); });
        return ok();
      }
      case 'remove_file': {
        const f = await one<any>('select * from ai_ticket_files where id=$1 and ticket_id=$2', [b.file_id, id]); if (!f) throw new ApiError(404, 'File not found'); guard(rd || (f.by_id === me.id && !f.internal && t0.status !== 'Closed'), 'You can only remove your own files');
        await tx(async (c) => { await c.query('delete from ai_ticket_files where id=$1', [f.id]); if (f.attachment_id) await c.query('delete from attachments where id=$1', [f.attachment_id]); await aiEvent(c, id, who, 'File removed', { note: f.filename ?? f.url, internal: f.internal }); });
        return ok();
      }
    }
  });
}

/** Only the Administrator deletes a New Idea request, with its comments, history, votes, watchers and files. */
export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); if (!isAdminA(me)) throw new ApiError(403, 'Only the Administrator can delete a request');
    const id = uuid.parse((await ctx.params).id); const t = await loadAi(id); if (!t) throw new ApiError(404, 'Ticket not found');
    const att = (await q<any>('select attachment_id from ai_ticket_files where ticket_id=$1 and attachment_id is not null', [id])).map((r) => r.attachment_id);
    await tx(async (c) => { await c.query('delete from ai_tickets where id=$1', [id]); if (att.length) await c.query('delete from attachments where id = any($1::uuid[])', [att]); await audit(c, me.email, 'delete', 'ai_ticket', id, `New Idea ${aiNo(t.ticket_no, t.request_type)} deleted: ${t.title}`); });
    return ok();
  });
}
