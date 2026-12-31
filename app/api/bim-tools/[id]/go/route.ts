import { z } from 'zod';
import { handle } from '@/lib/api';
import { ApiError, requireTab } from '@/lib/auth';
import { one } from '@/lib/db';
import { requireProfile } from '@/lib/profileServer';
import { logDownload } from '@/lib/toolDownloadsServer';

export const dynamic = 'force-dynamic';
/** Opens the download link of a tool version (?v=<version id>) or the link of its user guide (?guide=1): the portal checks the access and, for general access, the profile, writes the download history and then forwards to the link. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireTab('/bim-tools'); const id = z.string().uuid().parse((await ctx.params).id); const u = new URL(req.url); const v = u.searchParams.get('v'); const guide = u.searchParams.get('guide') === '1';
    const t = await one<{ id: string; name: string; guide_url: string | null }>(`select id,name,guide_url from bim_tools where id=$1 ${me.is_guest ? 'and general_access' : ''}`, [id]); if (!t) throw new ApiError(404, 'Tool not found');
    let url: string | null = null; let version: string | null = null;
    if (guide) url = t.guide_url; else { const r = await one<{ version: string; file_url: string | null }>('select version,file_url from bim_tool_versions where id=$1 and tool_id=$2', [z.string().uuid().parse(v), id]); url = r?.file_url ?? null; version = r?.version ?? null; }
    if (!url || !/^https?:\/\//i.test(url)) throw new ApiError(404, 'This tool has no link');
    await requireProfile(me);
    await logDownload(me, { toolId: t.id, toolName: t.name, version, what: guide ? 'guide_link' : 'setup_link' });
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  });
}
