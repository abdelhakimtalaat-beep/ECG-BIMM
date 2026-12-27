// "E-mail project" (Portfolio, Administrator only): one e-mail with the project information and its photo to the fixed BIM distribution lists.
/** The people it goes to (shown to the Administrator before he sends). */
export const PROJECT_MAIL_TO = ['BIM-NC <Bim-NC@ecgsa.com>', 'BIM-SV <BIM-SV@ecgsa.com>', 'BIM-Alex <Bim-Alex@ecgsa.com>'];
export const PROJECT_MAIL_CC = ['Mohamed Mahmoud Saleh <mohamed.saleh@ecgsa.com>', 'Tawfik Aydieh <Tawfik.Aydieh@ecgsa.com>'];

export interface MailProject {
  project_no?: string | null; name: string; client?: string | null; type?: string | null; status?: string | null; cde?: string | null; deltek_number?: string | null;
  project_manager?: string | null; technical_manager?: string | null; city?: string | null; country?: string | null; built_up_area?: number | null; typicality?: string | null;
  stages?: string[] | null; lods?: string[] | null; notes?: string | null;
}
export interface MailTeam { manager?: string[]; coordinator?: string[]; member?: string[] }

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The facts of the project that are filled in, label + value (empty ones are left out). The BIM Manager and BIM Coordinator are written under the title instead. */
export function projectFacts(p: MailProject, team: MailTeam = {}): [string, string][] {
  const where = [p.city, p.country].filter(Boolean).join(', '), join = (a?: string[] | null) => (a?.length ? a.join(', ') : '');
  const rows: [string, string][] = [
    ['Project No.', p.project_no ?? ''], ['Project name', p.name], ['Status', p.status ?? ''], ['Client', p.client ?? ''], ['Type', p.type ?? ''], ['Location', where],
    ['Built-up area', p.built_up_area != null ? `${new Intl.NumberFormat('en-US').format(p.built_up_area)} m²` : ''], ['Typicality', p.typicality ?? ''],
    ['CDE', p.cde ?? ''], ['Deltek No.', p.deltek_number ?? ''], ['Project Manager', p.project_manager ?? ''], ['Technical Manager', p.technical_manager ?? ''],
    ['Stages', join(p.stages)], ['LOD', join(p.lods)],
    ['BIM Members', join(team.member)], ['Notes', (p.notes ?? '').trim()],
  ];
  return rows.filter(([, v]) => v !== '');
}
/** Subject, plain text and HTML of the e-mail. The photo is referenced as cid:project-photo when `hasPhoto`. */
export function projectMailMessage(p: MailProject, team: MailTeam, o: { note?: string; hasPhoto: boolean; by: string; link?: string | null }): { subject: string; text: string; html: string } {
  const facts = projectFacts(p, team), title = [p.project_no, p.name].filter(Boolean).join(' - '), note = (o.note ?? '').trim();
  const subject = `New Project | ${title}`;   /* New Project | [Project Number] - [Project Name] */
  const leads = [['BIM Manager', (team.manager ?? []).join(', ')], ['BIM Coordinator', (team.coordinator ?? []).join(', ')]].filter(([, v]) => v);
  const text = [subject, ...(leads.length ? leads.map(([k, v]) => `${k}: ${v}`) : []), '', ...(note ? [note, ''] : []), ...facts.map(([k, v]) => `${k}: ${v}`), ...(o.hasPhoto ? ['', '(The project photo is shown in the e-mail.)'] : []), ...(o.link ? ['', `Open it in the portal: ${o.link}`] : []), '', `Sent by ${o.by}, ECG BIM Department`].join('\n');
  const rows = facts.map(([k, v], i) => `<tr style="background:${i % 2 ? '#f7f9fb' : '#ffffff'}"><td style="padding:7px 12px;width:34%;color:#5b6b7c;font-size:13px;vertical-align:top">${esc(k)}</td><td style="padding:7px 12px;font-size:14px;color:#1f2d3d;white-space:pre-line">${esc(v)}</td></tr>`).join('');
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f1f4f8;font-family:Segoe UI,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:20px 0"><tr><td align="center">
<table role="presentation" width="620" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%;background:#ffffff;border:1px solid #dde3ea;border-radius:8px;overflow:hidden">
<tr><td style="background:#0f2a4a;padding:18px 24px"><div style="font-size:12px;letter-spacing:1px;color:#9fb6d3;text-transform:uppercase">ECG · BIM Management Department</div><div style="font-size:20px;font-weight:600;color:#ffffff;margin-top:4px">${esc(title)}</div>${leads.map(([k, v]) => `<div style="font-size:13px;color:#cfe0f5;margin-top:4px">${esc(k)}: <b style="color:#ffffff">${esc(v)}</b></div>`).join('')}</td></tr>
${o.hasPhoto ? '<tr><td><img src="cid:project-photo" alt="Project photo" width="620" style="display:block;width:100%;height:auto;border:0"></td></tr>' : ''}
${note ? `<tr><td style="padding:16px 24px 0 24px;font-size:14px;line-height:1.6;color:#1f2d3d;white-space:pre-line">${esc(note)}</td></tr>` : ''}
<tr><td style="padding:16px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3e8ee;border-radius:6px">${rows}</table></td></tr>
${o.link ? `<tr><td align="center" style="padding:0 24px 18px 24px"><a href="${esc(o.link)}" style="display:inline-block;background:#0f2a4a;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 22px;border-radius:6px">Open in the BIM Portal</a></td></tr>` : ''}
<tr><td style="background:#f1f4f8;padding:10px 24px;font-size:11px;color:#7a8896">Sent by ${esc(o.by)} from the ECG BIM Portal.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
