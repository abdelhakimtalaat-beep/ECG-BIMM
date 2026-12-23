'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useApp } from '@/components/store';
import { useProfile } from '@/components/profile';
import { Badge, Confirm, Empty, Field, Modal, PageHeader, SearchBox, Spinner, useToast } from '@/components/ui';
import { api, fmtDateTime } from '@/lib/client';
import { PRIORITIES, SOFTWARE, STATUS_LABEL, TICKET_STATUSES, TICKET_TYPES, RD_LABEL, canAnswer, canAssign, canReopen, canResolve, canReturn, isAdmin, isBimType, parseWatchers, problemHint, priorityRank, ticketNo, validateNew, validateWatchers } from '@/lib/tickets';

interface Row { id: string; ticket_no: number; ticket_type: string; project_name: string; software: string; title: string; priority: string; status: string; requester_id: string | null; requester_name: string; assignee_id: string | null; assignee_name: string | null; recipient?: boolean; created_at: string; updated_at: string }
interface Detail extends Row { is_public?: boolean; requester_branch?: string | null; requester_department?: string | null; requester_position?: string | null; requester_graduation_year?: number | null; problem: string; extension: string; mobile: string | null; requester_email: string | null; image_id: string | null; draft_answer?: string | null; draft_image_id?: string | null; draft_by?: string | null; final_answer: string | null; final_image_id: string | null; resolved_by: string | null; final_by?: string | null; resolved_at: string | null; watchers?: string[]; can_watch?: boolean; task?: { status: string; assignee_name: string | null } | null }
interface Person { id: string; name: string; job_title: string; job_category: string }
/** A field filled in automatically from the profile: shown dimmed and cannot be changed here. */
const DIM = 'input cursor-not-allowed bg-slate-100 text-slate-500 opacity-70';
const PTONE: Record<string, 'gray' | 'blue' | 'amber' | 'red'> = { Low: 'gray', Medium: 'blue', High: 'amber', Urgent: 'red' };
const STONE: Record<string, 'gray' | 'blue' | 'amber' | 'green'> = { New: 'gray', Assigned: 'blue', Answered: 'amber', Resolved: 'green' };
const CAT: Record<string, string> = { department_manager: 'Department Manager', bim_manager: 'BIM Manager', bim_coordinator: 'BIM Coordinator', bim_specialist: 'BIM Specialist', rd_engineer: RD_LABEL, other: 'Other' };

/** A screenshot is shrunk to 1600 px (JPEG) before it is uploaded; the server returns its id. */
async function uploadImage(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error('Choose a PNG, JPEG or WebP image');
  const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not process the image'))), 'image/jpeg', 0.85));
  return (await api<{ id: string }>('/api/tickets/image', { method: 'POST', raw: blob, headers: { 'Content-Type': 'image/jpeg', 'x-filename': encodeURIComponent(file.name.replace(/\.\w+$/, '') + '.jpg') } })).id;
}
/** Attach-image button with a small preview. `value` is the uploaded image id. */
function ImagePick({ value, onChange, label = 'Attach image' }: { value: string | null; onChange: (id: string | null) => void; label?: string }) {
  const toast = useToast(); const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false);
  return (<div className="flex items-start gap-3">
    <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { onChange(await uploadImage(f)); } catch (x: any) { toast(x.message, 'err'); } finally { setBusy(false); } }} />
    <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => ref.current?.click()}><ImagePlus size={14} />{busy ? 'Uploading…' : value ? 'Change image' : label}</button>
    {value && <><a href={`/api/files/${value}`} target="_blank" rel="noopener noreferrer"><img src={`/api/files/${value}`} alt="Attached" className="h-16 rounded border border-slate-200 object-cover" /></a><button type="button" className="btn-ghost btn-sm" onClick={() => onChange(null)}><Trash2 size={14} />Remove</button></>}</div>);
}
const Img = ({ id }: { id: string | null | undefined }) => id ? <a href={`/api/files/${id}`} target="_blank" rel="noopener noreferrer" className="mt-2 block"><img src={`/api/files/${id}`} alt="Attached" className="max-h-64 rounded border border-slate-200" /></a> : null;

/** Ctrl+V of a screenshot anywhere inside the window attaches it. */
const pasteImage = (set: (id: string) => void, toast: (m: string, k?: 'ok' | 'err') => void) => async (e: React.ClipboardEvent) => {
  const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')) ?? [...e.clipboardData.items].find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
  if (!f) return; e.preventDefault(); try { set(await uploadImage(f)); toast('Image pasted'); } catch (x: any) { toast(x.message, 'err'); }
};
/** Type a part of the project number or name to find the project; pick it from the list. */
function ProjectPicker({ projects, value, onChange }: { projects: { id: string; project_no: string | null; name: string }[]; value: string; onChange: (id: string) => void }) {
  const label = (p: { project_no: string | null; name: string }) => `${p.project_no ? p.project_no + ' · ' : ''}${p.name}`; const cur = projects.find((p) => p.id === value);
  const [text, setText] = useState(cur ? label(cur) : ''); const [open, setOpen] = useState(false); const [hi, setHi] = useState(0);
  const words = (cur && text === label(cur) ? '' : text).toLowerCase().split(/\s+/).filter(Boolean);
  const list = useMemo(() => projects.filter((p) => { const l = label(p).toLowerCase(); return words.every((w) => l.includes(w)); }).slice(0, 8), [projects, text]);   // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (p: { id: string; project_no: string | null; name: string }) => { onChange(p.id); setText(label(p)); setOpen(false); };
  return (<div className="relative">
    <input className="input" role="combobox" aria-expanded={open} aria-controls="project-list" aria-autocomplete="list" placeholder="Type the project number or name" value={text} autoComplete="off"
      onChange={(e) => { setText(e.target.value); onChange(''); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
      onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); setOpen(true); } else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); } else if (e.key === 'Enter' && open && list[hi]) { e.preventDefault(); choose(list[hi]); } else if (e.key === 'Escape') setOpen(false); }} />
    {value ? <p className="mt-1 text-xs text-emerald-700">✓ Project selected</p> : text.trim() ? <p className="mt-1 text-xs text-amber-700">{list.length ? 'Pick the project from the list.' : 'No project matches.'}</p> : null}
    {open && list.length > 0 && !value && <ul id="project-list" role="listbox" className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white text-sm shadow-lg">{list.map((p, i) => <li key={p.id} role="option" aria-selected={i === hi}><button type="button" onMouseDown={(e) => { e.preventDefault(); choose(p); }} onMouseEnter={() => setHi(i)} className={`block w-full px-3 py-1.5 text-left ${i === hi ? 'bg-brand-50' : ''}`}>{label(p)}</button></li>)}</ul>}
  </div>);
}

export default function TroubleshootingPage() {
  const { me } = useApp(); const toast = useToast(); const admin = isAdmin(me); const { ask } = useProfile();
  const [rows, setRows] = useState<Row[] | null>(null); const [status, setStatus] = useState('all'); const [sw, setSw] = useState(''); const [type, setType] = useState(''); const [mine, setMine] = useState(false); const [reviewer, setReviewer] = useState(false); const [q, setQ] = useState(''); const [add, setAdd] = useState(false); const [openId, setOpenId] = useState<string | null>(null);
  const load = useCallback(async () => { try { const r = await api<{ tickets: Row[]; reviewer: boolean }>('/api/tickets'); setRows(r.tickets); setReviewer(r.reviewer); } catch (e: any) { toast(e.message, 'err'); setRows([]); } }, [toast]);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => (rows ?? []).filter((t) => (!mine || t.requester_id === me.id || t.assignee_id === me.id || !!t.recipient) && (status === 'all' || t.status === status) && (!sw || t.software === sw) && (!type || t.ticket_type === type) && (!q || `${ticketNo(t.ticket_no, t.ticket_type)} ${t.title} ${t.project_name} ${t.requester_name} ${t.assignee_name ?? ''}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(a.status === 'Resolved') - Number(b.status === 'Resolved') || priorityRank(b.priority) - priorityRank(a.priority) || b.created_at.localeCompare(a.created_at)), [rows, status, sw, type, q, mine, me.id]);
  const count = (s: string) => (rows ?? []).filter((t) => t.status === s).length;
  const todo = reviewer ? count('New') + count('Answered') : (rows ?? []).filter((t) => t.status === 'Assigned' && (t.assignee_id === me.id || (!t.assignee_id && t.recipient))).length;
  return (<div className="space-y-4">
    <PageHeader title="BIM Support" subtitle={rows ? `${rows.length} ticket${rows.length === 1 ? '' : 's'}${todo ? ` · ${todo} need${todo === 1 ? 's' : ''} your action` : ''}` : 'Loading…'} actions={<button className="btn-primary" onClick={() => ask() && setAdd(true)}><Plus size={16} />New ticket</button>} />
    <div className="card flex flex-wrap items-center gap-2 p-3"><SearchBox value={q} onChange={setQ} placeholder="Search tickets" />
      <button onClick={() => setMine(!mine)} aria-pressed={mine} title="Show only the tickets you sent or that were sent to you. Without it you also see every resolved ticket of everybody." className={`rounded-full border px-3 py-1 text-sm ${mine ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>My tickets only</button>
      <select className="input w-44" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by ticket type"><option value="">All types</option>{TICKET_TYPES.map((x) => <option key={x}>{x}</option>)}</select>
      <select className="input w-44" value={sw} onChange={(e) => setSw(e.target.value)} aria-label="Filter by software"><option value="">All software</option>{SOFTWARE.map((x) => <option key={x}>{x}</option>)}</select>
      {['all', ...TICKET_STATUSES].map((s) => <button key={s} onClick={() => setStatus(s)} aria-pressed={status === s} className={`rounded-full border px-3 py-1 text-sm ${status === s ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{s === 'all' ? 'All' : STATUS_LABEL[s]}{s !== 'all' && rows ? ` (${count(s)})` : ''}</button>)}</div>
    {!rows ? <Spinner label="Loading" /> : !shown.length ? <Empty title={rows.length ? 'No ticket matches' : 'No tickets yet'} hint={rows.length ? 'Change the search or the filters.' : admin ? 'Tickets sent by users appear here. Each one is routed automatically: Troubleshooting to the project BIM Managers and Coordinators, New Tool and New Skill to the BIM Managers.' : 'Press "New ticket" to send a problem or a new tool request to the BIM Department.'} />
      : <div className="card overflow-x-auto p-0"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><th className="px-3 py-2">No.</th><th className="px-3 py-2">Title</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Project</th><th className="px-3 py-2">Software</th><th className="px-3 py-2">Priority</th><th className="px-3 py-2">From</th><th className="px-3 py-2">Assigned to</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Date</th></tr></thead>
        <tbody>{shown.map((t) => <tr key={t.id} tabIndex={0} onClick={() => setOpenId(t.id)} onKeyDown={(e) => e.key === 'Enter' && setOpenId(t.id)} className="cursor-pointer border-b border-slate-100 hover:bg-brand-50 focus:bg-brand-50 focus:outline-none">
          <td className="whitespace-nowrap px-3 py-2 font-medium text-brand-700">{ticketNo(t.ticket_no, t.ticket_type)}</td><td className="min-w-[14rem] px-3 py-2 font-medium">{t.title}</td><td className="whitespace-nowrap px-3 py-2"><Badge tone={isBimType(t.ticket_type) ? 'blue' : 'gray'}>{t.ticket_type}</Badge></td><td className="min-w-[10rem] px-3 py-2">{t.project_name}</td><td className="px-3 py-2">{t.software}</td><td className="px-3 py-2"><Badge tone={PTONE[t.priority]}>{t.priority}</Badge></td><td className="px-3 py-2">{t.requester_name}</td><td className="px-3 py-2">{t.assignee_name ?? <span className="text-slate-400">—</span>}</td><td className="px-3 py-2"><Badge tone={STONE[t.status]}>{STATUS_LABEL[t.status]}</Badge></td><td className="whitespace-nowrap px-3 py-2 text-slate-500">{fmtDateTime(new Date(t.created_at))}</td></tr>)}</tbody></table></div>}
    {add && <NewQuery onClose={() => setAdd(false)} onDone={async () => { setAdd(false); await load(); }} />}
    {openId && <TicketModal id={openId} reviewer={reviewer} onClose={() => setOpenId(null)} onChanged={load} />}
  </div>);
}

function NewQuery({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data, me } = useApp(); const toast = useToast(); const [busy, setBusy] = useState(false); const [img, setImg] = useState<string | null>(null);
  const pr = useProfile().state; const fromProfile = !!pr?.complete; const pp = pr?.profile;   /* complete profile: name, branch, department, position, extension and mobile are filled in and dimmed (the server takes them from the profile too) */
  const [f, setF] = useState({ project_id: '', ticket_type: '', software: '', title: '', problem: '', priority: '', extension: fromProfile ? pp!.ext : '', mobile: fromProfile ? pp!.mobile ?? '' : '' }); const [watch, setWatch] = useState('');
  useEffect(() => { if (fromProfile) setF((x) => ({ ...x, extension: pp!.ext, mobile: pp!.mobile ?? '' })); }, [fromProfile, pp?.ext, pp?.mobile]);   // eslint-disable-line react-hooks/exhaustive-deps
  const projects = useMemo(() => [...data.projects].sort((a, b) => `${a.project_no ?? ''} ${a.name}`.localeCompare(`${b.project_no ?? ''} ${b.name}`, undefined, { numeric: true })), [data.projects]);
  const bim = projects.find((p) => (p.project_no ?? '').trim().toUpperCase() === 'BIM'); const isTool = isBimType(f.ticket_type); const locked = isTool && !!bim;   /* New Tool and New Skill tickets always belong to project BIM */
  const bad = validateNew(f) ?? validateWatchers(watch); const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const setType = (e: { target: { value: string } }) => { const v = e.target.value; setF((x) => ({ ...x, ticket_type: v, project_id: isBimType(v) && bim ? bim.id : x.project_id === bim?.id ? '' : x.project_id })); };
  const send = async () => { setBusy(true); try { const r: any = await api('/api/tickets', { body: { ...f, mobile: f.mobile.trim() || null, image_id: img, watchers: parseWatchers(watch).emails } }); toast(`Ticket ${ticketNo(r.ticket_no, f.ticket_type)} sent${r.routed?.length ? ` to ${r.routed.join(', ')}` : ' to the BIM Department'}. You will get the solution by e-mail${(r.mail?.receipt === 'sent' || r.mail?.receipt === 'queued') ? ' (a receipt was e-mailed to you)' : ''}`); onDone(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  return (<Modal open onClose={onClose} wide title="New BIM Support ticket" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!!bad || busy} onClick={send} title={bad ?? undefined}>{busy ? 'Sending…' : 'Send'}</button></>}>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" onPaste={pasteImage(setImg, toast)}>
      <Field label="Ticket type *"><select className="input" value={f.ticket_type} onChange={setType}><option value="">— select the type —</option>{TICKET_TYPES.map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Project *">{locked ? <input className="input cursor-not-allowed bg-slate-100 text-slate-500 opacity-70" disabled value={`${bim!.project_no ? bim!.project_no + ' · ' : ''}${bim!.name}`} aria-label="Project (fixed for this ticket type)" /> : <ProjectPicker projects={projects} value={f.project_id} onChange={(id) => setF((v) => ({ ...v, project_id: id }))} />}
</Field>
      <Field label="Software *"><select className="input" value={f.software} onChange={set('software')}><option value="">— select the software —</option>{SOFTWARE.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field label="Title *"><input className="input" maxLength={200} value={f.title} onChange={set('title')} placeholder="Short summary of the problem" /></Field></div>
      <div className="sm:col-span-2"><Field label="Description *"><textarea rows={5} className="input" maxLength={6000} value={f.problem} onChange={set('problem')} placeholder={problemHint(f.ticket_type)} /></Field></div>
      <Field label="Priority *"><select className="input" value={f.priority} onChange={set('priority')}><option value="">— select the priority —</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></Field>
      <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:col-span-2"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="label mb-0">Your details (from your profile)</p><Link href="/profile?back=/troubleshooting" className="text-xs font-medium text-brand-700 hover:underline">{fromProfile ? 'Change them in My profile' : 'Fill in My profile'}</Link></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name"><input className={DIM} disabled value={(fromProfile && pp!.full_name) || me.full_name || me.email} aria-label="Name (from your profile)" /></Field>
          <Field label="Branch"><input className={DIM} disabled value={pp?.branch || '—'} aria-label="Branch (from your profile)" /></Field>
          <Field label="Department"><input className={DIM} disabled value={pp?.department || '—'} aria-label="Department (from your profile)" /></Field>
          <Field label="Position"><input className={DIM} disabled value={pp?.position || '—'} aria-label="Position (from your profile)" /></Field>
          {fromProfile ? <><Field label="Extension"><input className={DIM} disabled value={f.extension} aria-label="Extension (from your profile)" /></Field>
            <Field label="Mobile No."><input className={DIM} disabled value={f.mobile || '—'} aria-label="Mobile (from your profile)" /></Field></>
          : <><Field label="Extension *"><input className="input" inputMode="numeric" maxLength={20} value={f.extension} onChange={set('extension')} placeholder="e.g. 1234" /></Field>
            <Field label="Mobile No. (optional)"><input className="input" inputMode="tel" maxLength={25} value={f.mobile} onChange={set('mobile')} placeholder="e.g. 0100 000 0000" /></Field></>}
        </div></div>
      <div className="sm:col-span-2"><Field label="Watchers (optional)"><input className="input" value={watch} onChange={(e) => setWatch(e.target.value)} placeholder="ECG e-mail addresses (@ecgsa.com), separated by commas" aria-label="Watchers" /></Field>
        <p className="mt-1 text-xs text-slate-500">{validateWatchers(watch) ?? (parseWatchers(watch).emails.length ? `${parseWatchers(watch).emails.length} watcher${parseWatchers(watch).emails.length === 1 ? '' : 's'}: they are e-mailed now and when the solution is sent, until the ticket is closed.` : 'Watchers get an e-mail when the ticket is sent and when it is closed with the solution.')}</p></div>
      <div><p className="label">Image (optional)</p><ImagePick value={img} onChange={setImg} label="Attach image" /><p className="mt-1 text-xs text-slate-500">Or paste a screenshot here with Ctrl+V.</p></div>
    </div>
    <p className="mt-3 text-xs text-slate-500">Fields marked * are required. Troubleshooting and Review Family tickets go to the BIM Managers and BIM Coordinators of the selected project, who solve them or forward them to an engineer. The solution is reviewed and then e-mailed to you.</p>
  </Modal>);
}

function TicketModal({ id, reviewer, onClose, onChanged }: { id: string; reviewer: boolean; onClose: () => void; onChanged: () => Promise<any> | void }) {
  const { me } = useApp(); const toast = useToast(); const admin = isAdmin(me); const canReview = admin || reviewer; const { ask } = useProfile();
  const [d, setD] = useState<{ ticket: Detail; events: { at: string; by_name: string; action: string; note: string | null; body?: string | null; image_id?: string | null }[]; people: Person[] } | null>(null); const [busy, setBusy] = useState(false); const [del, setDel] = useState(false);
  const [assignee, setAssignee] = useState(''); const [handNote, setHandNote] = useState(''); const [text, setText] = useState(''); const [img, setImg] = useState<string | null>(null); const [note, setNote] = useState(''); const [watch, setWatch] = useState(''); const [er, setEr] = useState({ open: false, text: '', by: '', at: '', img: null as string | null });
  const refresh = useCallback(async () => { const r = await api<any>(`/api/tickets/${id}`); setD(r); const t: Detail = r.ticket; setAssignee(''); setHandNote(''); setText(t.status === 'Answered' ? t.draft_answer ?? '' : ''); setImg(t.status === 'Answered' ? t.draft_image_id ?? null : null); setNote(''); setWatch((t.watchers ?? []).join(', ')); }, [id]);
  useEffect(() => { refresh().catch((e) => { toast(e.message, 'err'); onClose(); }); }, [refresh]);   // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (body: any, ok: string, close = false) => { setBusy(true); try { const r: any = await api(`/api/tickets/${id}`, { method: 'PATCH', body }); toast(ok + (r?.task === 'no-employee' ? ' (no task was added: that person is not in the org chart)' : r?.task === 'no-owner' ? ' (no task was added: no BIM Manager found for the project)' : r?.task === 'failed' ? ' (the task could not be added; check that migration 054 was run)' : '') + (r?.mail === 'failed' ? ' (the e-mail could not be sent)' : r?.mail === 'off' ? ' (e-mail is not set up)' : '')); onChanged(); if (close) onClose(); else refresh(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  if (!d) return <Modal open onClose={onClose} title="Ticket" footer={<button className="btn-secondary" onClick={onClose}>Close</button>}><Spinner label="Loading" /></Modal>;
  const t = d.ticket; const u = { id: me.id, role: me.role, reviewer }; const lite = { status: t.status, requester_id: t.requester_id, assignee_id: t.assignee_id, recipient: !!t.recipient };
  const row = (k: string, v: React.ReactNode) => v ? <div className="flex gap-2 py-0.5 text-sm"><dt className="w-28 shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 flex-1 break-words">{v}</dd></div> : null;
  return (<Modal open onClose={onClose} wide title={`${ticketNo(t.ticket_no, t.ticket_type)} · ${t.title}`} footer={<><button className="btn-secondary" onClick={onClose}>Close</button>{admin && <button className="btn-secondary" disabled={busy} onClick={() => run({ action: 'visibility', public: !t.is_public }, t.is_public ? 'Now private again' : 'Now visible to all users')}>{t.is_public ? 'Visible to all users · make private' : 'Make visible to all users'}</button>}{admin && <button className="btn-danger ml-auto" onClick={() => setDel(true)}><Trash2 size={14} />Delete</button>}</>}>
    <div className="mb-3 flex flex-wrap items-center gap-2"><Badge tone={STONE[t.status]}>{STATUS_LABEL[t.status]}</Badge><Badge tone={PTONE[t.priority]}>{t.priority}</Badge><Badge tone={isBimType(t.ticket_type) ? 'blue' : 'gray'}>{t.ticket_type}</Badge></div>
    <dl>{row('Project', t.project_name)}{row('Software', t.software)}{row('From', `${t.requester_name}${t.requester_email ? ` (${t.requester_email})` : ''}`)}{row('Position', t.requester_position)}{row('Department', t.requester_department)}{row('Branch', t.requester_branch)}{row('Graduation year', t.requester_graduation_year == null ? null : String(t.requester_graduation_year))}{row('Extension', t.extension)}{row('Mobile', t.mobile)}{row('Assigned to', t.assignee_name)}{row('Task', t.task ? `${t.task.assignee_name ?? '—'} · ${t.task.status} (Tasks tab)` : null)}{row('Sent', fmtDateTime(new Date(t.created_at)))}</dl>
    {(t.can_watch || !!t.watchers?.length) && <div className="mt-3 rounded-lg border border-slate-200 p-3"><p className="label">Watchers</p>
      {t.can_watch ? <><div className="flex flex-wrap gap-2"><input className="input min-w-[16rem] flex-1" value={watch} onChange={(e) => setWatch(e.target.value)} placeholder="ECG e-mail addresses (@ecgsa.com), separated by commas" aria-label="Watchers" />
        <button className="btn-secondary btn-sm" disabled={busy || !!validateWatchers(watch) || parseWatchers(watch).emails.join() === (t.watchers ?? []).join()} onClick={() => run({ action: 'watchers', watchers: parseWatchers(watch).emails }, 'Watchers saved')}>Save watchers</button></div>
        <p className="mt-1 text-xs text-slate-500">{validateWatchers(watch) ?? 'Watchers follow this ticket by e-mail until it is closed.'}</p></>
        : <p className="text-sm">{t.watchers!.join(', ')}</p>}</div>}
    <div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="label">Description</p><p className="whitespace-pre-wrap text-sm">{t.problem}</p><Img id={t.image_id} /></div>

    {(() => {   /* Every response after the description, in order: solutions (with their pictures), hand-overs, returns and the requester's reopen reasons */
      const shown = (e: { action: string; note: string | null; body?: string | null }) => !!e.body || (!!e.note && (e.action === 'Reopened' || e.action.startsWith('Handed over') || e.action === 'Returned to the engineer'));
      const lastSol = t.status === 'Resolved' ? d.events.map((e, i) => (e.action === 'Solution sent to the requester' ? i : -1)).filter((i) => i >= 0).pop() : undefined;   /* the latest one is the Final solution block below (an old one without a saved text is simply not listed; an earlier response added by the Administrator must stay listed) */
      const lastDraft = t.status === 'Answered' ? d.events.map((e, i) => (e.action === 'Final solution sent for review' && e.body ? i : -1)).filter((i) => i >= 0).pop() : undefined;   /* shown in the review box below */
      const items = d.events.filter((e, i) => shown(e) && i !== lastSol && i !== lastDraft); if (!items.length) return null;
      return <div className="mt-3 space-y-2"><p className="label">Responses ({items.length + (lastSol !== undefined ? 1 : 0)})</p>{items.map((e, i) => { const sol = !!e.body; const back = e.action === 'Reopened'; return <div key={i} className={`rounded-lg border p-3 ${sol ? 'border-emerald-200 bg-emerald-50/60' : back ? 'border-amber-200 bg-amber-50/60' : 'border-slate-200 bg-white'}`}>
        <p className="mb-1 text-xs text-slate-600"><b>{e.action}</b> · {e.by_name} · {fmtDateTime(new Date(e.at))}</p><p className="whitespace-pre-wrap text-sm">{e.body ?? e.note}</p><Img id={e.image_id} />{sol && e.note && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{e.note}</p>}</div>; })}</div>;
    })()}

    {t.status === 'Resolved' && <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3"><p className="label">Final solution</p><p className="mb-1 text-xs text-slate-600">{t.final_by && <>Resolved by: <b>{t.final_by}</b></>}{t.resolved_by && <> · Reviewed by: <b>{t.resolved_by}</b></>}</p><p className="whitespace-pre-wrap text-sm">{t.final_answer}</p><Img id={t.final_image_id} />
      {canReopen(u, lite) && <div className="mt-3 border-t border-emerald-200 pt-3"><Field label={t.requester_id === me.id ? 'The problem is not solved? Tell us why' : 'Reopen this ticket? Write the reason'}><textarea rows={2} className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field><button className="btn-secondary btn-sm mt-2" disabled={busy || note.trim().length < 3} onClick={() => ask() && run({ action: 'reopen', note }, 'Ticket reopened')}>Reopen</button></div>}</div>}

    {canAssign(u, lite) && !(t.assignee_id === me.id && t.task) && <div className="mt-3 rounded-lg border border-brand-300 bg-brand-50/40 p-3"><div className="flex flex-wrap items-center gap-3"><button className="btn-primary" disabled={busy} onClick={() => run({ action: 'take' }, 'It is yours. Added to your tasks (In Progress)')}>I will solve it</button>
      <p className="min-w-[14rem] flex-1 text-xs text-slate-600">The ticket is assigned to you and added to your tasks in the Tasks tab (In Progress) under its project.</p></div></div>}

    {canAssign(u, lite) && <div className="mt-3 rounded-lg border border-slate-200 p-3"><p className="label">{admin && t.status === 'New' ? 'Transfer to (nobody was found automatically)' : 'Cannot solve it? Hand it over to another person from the org chart'}</p><div className="flex flex-wrap gap-2"><select className="input w-80" value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Hand over to">
      <option value="">— choose a person —</option>{Object.keys(CAT).map((c) => { const g = d.people.filter((x) => x.job_category === c); return g.length ? <optgroup key={c} label={CAT[c]}>{g.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.job_title}</option>)}</optgroup> : null; })}</select>
      <input className="input min-w-[12rem] flex-1" value={handNote} onChange={(e) => setHandNote(e.target.value)} placeholder="Note for him (optional)" maxLength={500} aria-label="Note" />
      <button className="btn-primary btn-sm" disabled={busy || !assignee} onClick={() => run({ action: 'assign', assignee_id: assignee, note: handNote.trim() || null }, 'Handed over. He was e-mailed', true)}>{t.status === 'New' ? 'Transfer' : 'Hand over'}</button></div>
      <p className="mt-1 text-xs text-slate-500">Only people who have a portal account are listed. The ticket is added to his tasks (In Progress) under the project.</p></div>}

    {t.status === 'Answered' && canReview && <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3" onPaste={pasteImage(setImg, toast)}><p className="label">Final solution by {t.draft_by ?? 'the engineer'}: review, edit and confirm</p>
      <textarea rows={6} className="input" value={text} onChange={(e) => setText(e.target.value)} aria-label="Final solution to send to the requester" /><div className="mt-2"><ImagePick value={img} onChange={setImg} label="Attach image" /></div>
      <div className="mt-3 flex flex-wrap gap-2"><button className="btn-primary" disabled={busy || text.trim().length < 3} onClick={() => run({ action: 'resolve', text, image_id: img }, 'Solution sent to the requester by e-mail', true)}>Confirm and send to {t.requester_name}</button></div>
      {canReturn(u, lite) && <div className="mt-3 border-t border-amber-300 pt-3"><Field label="Not good enough? Return it to the engineer with a note"><textarea rows={2} className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field><button className="btn-secondary btn-sm mt-2" disabled={busy || note.trim().length < 3} onClick={() => run({ action: 'return', note }, 'Returned to the engineer')}>Return to {t.assignee_name}</button></div>}</div>}
    {t.status === 'Answered' && !canReview && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Your final solution was sent for review. It reaches the requester after a reviewer confirms it.{t.draft_answer ? <span className="mt-2 block whitespace-pre-wrap text-slate-700">{t.draft_answer}</span> : null}<Img id={t.draft_image_id} /></p>}

    {t.status !== 'Answered' && canAnswer(u, lite) && <div className="mt-3 rounded-lg border border-brand-300 bg-brand-50/40 p-3" onPaste={pasteImage(setImg, toast)}><p className="label">Final solution {admin ? '(you confirm it right away, or save it as a draft for review)' : '(a reviewer checks it before it is sent to the requester)'}</p>
      <textarea rows={6} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write the final solution step by step. You can also add an image or paste a screenshot (Ctrl+V)" aria-label="Final solution" />
      <div className="mt-2"><ImagePick value={img} onChange={setImg} label="Attach image" /><p className="mt-1 text-xs text-slate-500">Or paste a screenshot anywhere in this box with Ctrl+V.</p></div>
      <div className="mt-3 flex flex-wrap gap-2"><button className="btn-primary" disabled={busy || text.trim().length < 3} onClick={() => run({ action: 'answer', text, image_id: img }, 'Final solution sent for review', true)}>Send for review</button>
        {admin && <button className="btn-secondary" disabled={busy || text.trim().length < 3} onClick={() => run({ action: 'resolve', text, image_id: img }, 'Solution sent to the requester by e-mail', true)}>Send to {t.requester_name} now</button>}</div></div>}

    {admin && <div className="mt-4 rounded-lg border border-slate-200 p-3">{!er.open ? <button className="btn-ghost btn-sm" onClick={() => setEr({ ...er, open: true })}>Add earlier response…</button> : <div onPaste={pasteImage((x) => setEr((o) => ({ ...o, img: x })), toast)}>
      <p className="label">Add an earlier response to the history</p><p className="mb-2 text-xs text-slate-500">For a response that was given before the portal kept every answer. It is added in order by its date and time. No e-mail is sent and the status does not change.</p>
      <textarea rows={4} className="input" value={er.text} onChange={(e) => setEr({ ...er, text: e.target.value })} placeholder="The response, as it was sent" aria-label="Earlier response" />
      <div className="mt-2 flex flex-wrap gap-2"><input className="input w-64" value={er.by} onChange={(e) => setEr({ ...er, by: e.target.value })} placeholder="Written by (name)" aria-label="Written by" /><input type="datetime-local" className="input w-56" value={er.at} onChange={(e) => setEr({ ...er, at: e.target.value })} aria-label="Date and time it was sent" /></div>
      <div className="mt-2"><ImagePick value={er.img} onChange={(x) => setEr({ ...er, img: x })} label="Attach image (optional)" /></div>
      <div className="mt-3 flex gap-2"><button className="btn-primary btn-sm" disabled={busy || er.text.trim().length < 3 || er.by.trim().length < 2 || !er.at} onClick={async () => { await run({ action: 'add_response', text: er.text, by: er.by, at: new Date(er.at).toISOString(), image_id: er.img }, 'Earlier response added'); setEr({ open: false, text: '', by: '', at: '', img: null }); }}>Add to history</button><button className="btn-ghost btn-sm" onClick={() => setEr({ open: false, text: '', by: '', at: '', img: null })}>Cancel</button></div></div>}</div>}

    <div className="mt-4"><p className="label">History</p><ol className="space-y-1.5 border-l-2 border-slate-200 pl-3 text-sm">{d.events.map((e, i) => <li key={i}><span className="font-medium">{e.action}</span> <span className="text-slate-500">· {e.by_name} · {fmtDateTime(new Date(e.at))}</span>{e.note && !e.body && e.action !== 'Reopened' && !e.action.startsWith('Handed over') && e.action !== 'Returned to the engineer' && <p className="whitespace-pre-wrap text-slate-600">{e.note}</p>}</li>)}</ol></div>
    <Confirm open={del} title="Delete ticket" message={`Delete ${ticketNo(t.ticket_no, t.ticket_type)} and its images?`} confirmLabel="Delete" danger onClose={() => setDel(false)} onConfirm={async () => { setDel(false); try { await api(`/api/tickets/${id}`, { method: 'DELETE' }); toast('Ticket deleted'); onChanged(); onClose(); } catch (e: any) { toast(e.message, 'err'); } }} />
  </Modal>);
}
