import { handle } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { one } from '@/lib/db';
import { getReviewerIds } from '@/lib/ticketAccess';
import { z } from 'zod';
import { requireProfile } from '@/lib/profileServer';
import { logDownload } from '@/lib/toolDownloadsServer';
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser();
    const { id } = await ctx.params; z.string().uuid().parse(id);
    const a = await one<any>('select kind,mime,data,filename from attachments where id=$1', [id]);
    if (!a) throw new ApiError(404, 'File not found');
    if (a.kind === 'employee_cv' && me.role !== 'admin' && me.role !== 'bim_manager' && !(me.employee_id && await one('select 1 from employees where id=$1 and cv_id=$2', [me.employee_id, id]))) throw new ApiError(403, 'You do not have permission to open CVs');
    if (a.kind === 'employee_doc' && me.role !== 'admin' && !(me.employee_id && await one('select 1 from employee_documents where attachment_id=$1 and employee_id=$2', [id, me.employee_id]))) throw new ApiError(403, 'This document is private');
    if (a.kind === 'ticket_image' && me.role !== 'admin' && !(await getReviewerIds()).includes(me.id) && !(await one('select 1 from tickets where (image_id=$1 or draft_image_id=$1 or final_image_id=$1) and (requester_id=$2 or assignee_id=$2 or exists (select 1 from ticket_recipients r where r.ticket_id=tickets.id and r.user_id=$2))', [id, me.id])) && !(await one(`select 1 from attachments where id=$1 and created_by=$2`, [id, me.email])) && !(await one(`select 1 from tickets where status='Resolved' and (image_id=$1 or final_image_id=$1)`, [id])) && !(await one(`select 1 from ticket_events e join tickets t on t.id=e.ticket_id where e.image_id=$1 and not e.internal and (t.status='Resolved' or t.requester_id=$2 or t.assignee_id=$2)`, [id, me.id]))) throw new ApiError(403, 'You cannot open this image');   /* the pictures of a resolved ticket are shared like the ticket */
    if (a.kind === 'ai_file') {   /* AI ticket files: role-based. R&D team and Administrator: all. The requester: his own ticket, never internal files. Everyone: documentation of a released solution. */
      const f = await one<any>(`select f.internal, f.public_doc, t.requester_id, t.released_at, t.deprecated_at from ai_ticket_files f join ai_tickets t on t.id=f.ticket_id where f.attachment_id=$1`, [id]);
      const rd = me.role === 'admin' || me.role === 'rd_engineer';
      if (!f || !(rd || (!f.internal && (f.requester_id === me.id || (f.public_doc && f.released_at))))) throw new ApiError(403, 'You do not have permission to open this file');
    }
    if (me.is_guest && a.kind === 'tool_icon' && !(await one('select 1 from bim_tools where icon_id=$1 and general_access', [id]))) throw new ApiError(403, 'This tool is not available for general access');
    if (me.is_guest && a.kind === 'tool_file' && !(await one('select 1 from bim_tool_versions v join bim_tools t on t.id=v.tool_id where v.file_id=$1 and t.general_access', [id]))) throw new ApiError(403, 'This tool is not available for general access');
    if (me.is_guest && a.kind === 'tool_guide' && !(await one('select 1 from bim_tools where guide_id=$1 and general_access', [id]))) throw new ApiError(403, 'This tool is not available for general access');
    if (a.kind === 'tool_file' || a.kind === 'tool_guide') {
      await requireProfile(me);   /* general access: the profile must be complete before a tool or a guide is downloaded */
      /* the download history (the page of the file never fails because of it) */
      const d = a.kind === 'tool_file' ? await one<any>('select t.id, t.name, v.version from bim_tool_versions v join bim_tools t on t.id=v.tool_id where v.file_id=$1', [id]) : await one<any>('select id, name, null::text as version from bim_tools where guide_id=$1', [id]);
      if (d) await logDownload(me, { toolId: d.id, toolName: d.name, version: d.version, what: a.kind === 'tool_file' ? 'setup' : 'guide' });
    }
    const isImage = String(a.mime).startsWith('image/');
    if (me.is_guest && !me.guest_downloads && !isImage && a.kind !== 'tool_file' && a.kind !== 'tool_guide') throw new ApiError(403, 'Downloading files is turned off for general access');   /* pictures still show on the page; PDFs and other files are not handed out */
    const safe = String(a.filename || 'file').replace(/[^\w.\- ]+/g, '_');
    const disposition = isImage ? 'inline' : `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(String(a.filename || 'file'))}`;
    return new Response(new Uint8Array(a.data), { headers: { 'Content-Type': a.mime, 'Cache-Control': a.kind === 'tool_file' || a.kind === 'tool_guide' ? 'private, no-store' : 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': disposition } });
  });
}
