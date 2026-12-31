import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { requireProfile } from '@/lib/profileServer';

export const dynamic = 'force-dynamic';
/** Vote for (or take back the vote from) an update request of a tool. Everybody who sees the tool votes, except on his own request; one vote per person. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const tid = z.string().uuid().parse((await ctx.params).id); const b = z.object({ fid: z.string().uuid(), on: z.boolean() }).parse(await json(req));
    const f = await one<{ author_id: string | null }>(`select f.author_id from bim_tool_feedback f join bim_tools t on t.id=f.tool_id where f.id=$1 and f.tool_id=$2 and f.kind='proposal' ${me.is_guest ? 'and t.general_access' : ''}`, [b.fid, tid]); if (!f) throw new ApiError(404, 'Not found');
    await requireProfile(me);
    if (f.author_id === me.id) throw new ApiError(400, 'You cannot vote on your own request');
    if (b.on) await q('insert into bim_tool_votes(feedback_id,user_id) values($1,$2) on conflict do nothing', [b.fid, me.id]); else await q('delete from bim_tool_votes where feedback_id=$1 and user_id=$2', [b.fid, me.id]);
    const n = await one<{ n: number }>('select count(*)::int as n from bim_tool_votes where feedback_id=$1', [b.fid]); return ok({ votes: n?.n ?? 0, voted: b.on });
  });
}
