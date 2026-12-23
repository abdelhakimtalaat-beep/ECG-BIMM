import { handle, ok } from '@/lib/api';
import { requireTab } from '@/lib/auth';
import { q } from '@/lib/db';
import { NOT_SAMPLE_FOR_GUEST } from '@/lib/ticketAccess';
import { isRd, kindOf, stageOf, votable } from '@/lib/aiTickets';
import { VOTES_COL } from '@/lib/aiTicketsServer';

export const dynamic = 'force-dynamic';
/**
 * The searchable repository, open to every signed-in user: ideas, approved R&D initiatives, solutions under development, released company solutions and deprecated ones.
 * Everybody sees title, category, software, stage and votes (this is how people find out if a request already exists).
 * The description and the proposed solution are shown only once a ticket is approved; release notes, guides and documents only for released solutions.
 * Never: requester contact details, evaluation notes, internal notes or internal files.
 */
export async function GET() {
  return handle(async () => {
    const me = await requireTab('/ai-tickets'); const rd = isRd(me);
    const rows = await q<any>(`select t.id, t.ticket_no, t.title, t.category, t.request_type, t.software, t.status, t.priority, t.requester_id, t.assignee_name, t.progress, t.description, t.eval_decision, t.eval_method, t.eval_solution, t.eval_delivery_date::text as eval_delivery_date,
        t.release_version, t.release_notes, t.documentation, t.user_guide, t.lessons_learned, t.released_at, t.deprecated_at, t.deprecated_reason, t.created_at, ${VOTES_COL},
        exists (select 1 from ai_ticket_votes v where v.ticket_id=t.id and v.user_id=$1) as voted from ai_tickets t where ${NOT_SAMPLE_FOR_GUEST} order by t.created_at desc limit 3000`, [me.id]);
    const docs = await q<any>(`select f.id, f.ticket_id, f.attachment_id, f.filename, f.url, f.kind from ai_ticket_files f join ai_tickets t on t.id=f.ticket_id where f.public_doc and not f.internal and t.released_at is not null`);
    const items = rows.flatMap((t) => {
      const stage = stageOf(t); if (!stage) return []; const approved = t.eval_decision === 'Approved'; const released = stage === 'Released Company Solutions' || stage === 'Deprecated Solutions'; const own = t.requester_id === me.id;
      return [{ id: t.id, ticket_no: t.ticket_no, title: t.title, category: t.category, software: t.software, stage, status: t.status, kind: kindOf({ ...t }), votes: t.votes, voted: t.voted, votable: votable(t), own,
        description: approved || own || rd ? t.description : null, solution: approved || rd ? t.eval_solution : null, method: approved || released ? t.eval_method : null, progress: approved ? t.progress : null, delivery: approved ? t.eval_delivery_date : null, engineer: approved ? t.assignee_name : null,
        release_version: released ? t.release_version : null, release_notes: released ? t.release_notes : null, documentation: released ? t.documentation : null, user_guide: released ? t.user_guide : null, lessons_learned: released ? t.lessons_learned : null, released_at: released ? t.released_at : null, deprecated_reason: stage === 'Deprecated Solutions' ? t.deprecated_reason : null,
        docs: released ? docs.filter((d) => d.ticket_id === t.id).map((d) => ({ id: d.attachment_id, name: d.filename, url: d.url, kind: d.kind })) : [] }];
    });
    return ok({ items });
  });
}
