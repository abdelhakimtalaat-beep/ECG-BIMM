import { z } from 'zod';
import { handle, json, ok } from '@/lib/api';
import { ApiError, requireUser } from '@/lib/auth';
import { audit, one, q } from '@/lib/db';
import { portalLink } from '@/lib/links';
import { mailEnabled, sendMail } from '@/lib/mailer';
import { PROJECT_MAIL_CC, PROJECT_MAIL_TO, projectMailMessage } from '@/lib/projectInfoMail';

/** The Administrator e-mails the project information and photo to the fixed BIM distribution lists. Sent now (not in the background) so he sees whether it worked. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const me = await requireUser(['admin']); const id = z.string().uuid().parse((await ctx.params).id);
    const b = z.object({ note: z.string().max(1500).optional() }).parse(await json(req));
    if (!mailEnabled()) throw new ApiError(503, 'E-mail is not configured on the server (SMTP_USER / SMTP_PASS)');
    const p = await one<any>('select * from projects where id=$1', [id]); if (!p) throw new ApiError(404, 'Project not found');
    const team = await q<{ role: string; name: string }>(`select pa.role, e.name from project_assignments pa join employees e on e.id=pa.employee_id and e.active where pa.project_id=$1 order by e.name`, [id]);
    const by = (r: string) => team.filter((x) => x.role === r).map((x) => x.name);
    const photo = p.photo_id ? await one<{ filename: string; mime: string; data: Buffer }>('select filename,mime,data from attachments where id=$1', [p.photo_id]) : null;
    const msg = projectMailMessage(p, { manager: by('manager'), coordinator: by('coordinator'), member: by('member') }, { note: b.note, hasPhoto: !!photo, by: me.full_name || me.email, link: portalLink('/projects') });
    try { await sendMail({ to: PROJECT_MAIL_TO, cc: PROJECT_MAIL_CC, subject: msg.subject, text: msg.text, html: msg.html, inline: photo ? [{ cid: 'project-photo', filename: photo.filename || 'project-photo', mime: photo.mime, data: photo.data }] : undefined }); }
    catch (e: any) { throw new ApiError(502, `The e-mail could not be sent: ${String(e?.message ?? e).slice(0, 200)}`); }
    await audit(null, me.email, 'email', 'project', id, `Project information e-mailed to the BIM lists: ${[p.project_no, p.name].filter(Boolean).join(' · ')}${photo ? ' (with photo)' : ''}`);
    return ok({ sent: true, photo: !!photo, to: PROJECT_MAIL_TO.length, cc: PROJECT_MAIL_CC.length });
  });
}
