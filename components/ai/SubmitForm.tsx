'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { FileUp, Link2, Plus, Search, Trash2 } from 'lucide-react';
import { Badge, Field, useToast } from '@/components/ui';
import { useProfile } from '@/components/profile';
import { useApp } from '@/components/store';
import { api } from '@/lib/client';
import { AI_CATEGORIES, AI_FILE_KINDS, AI_PRIORITIES, AI_PROJECT, AI_REQUEST_TYPES, AI_SKILL_KINDS, AI_SOFTWARE, SKILL_CATEGORY, aiNo, matches, safeUrl, validateAiNew } from '@/lib/aiTickets';
import { checkFile, sendFile, sizeText, type Row } from './shared';

const HELP = {
  title: 'A short name for the request, for example "Audit Revit models against company standards"',
  description: 'What do you need? Write it as you would explain it to a colleague. No technical or AI knowledge is needed.',
  current: 'How is it done today, or what is the problem? How long does it take, and who does it?',
  proposed: 'How would you like AI to help? Describe the steps you imagine.',
  outcome: 'What should you get at the end? For example a report, a model change, a document.',
  value: 'Time saved, fewer mistakes, better quality... Numbers help (for example "2 hours per drawing set").',
};
type Att = { key: string; file?: File; url?: string; kind: string };
const dim = 'cursor-not-allowed bg-slate-100 text-slate-500 opacity-70';

/** Submit New Request. The requester's details come from his profile (dimmed). The project is always BIM – R&D. */
export function SubmitForm({ rows, onCreated }: { rows: Row[]; onCreated: (id: string) => void }) {
  const toast = useToast(); const { me } = useApp(); const { state: ps, ask } = useProfile(); const [busy, setBusy] = useState(false);
  const [f, setF] = useState<Record<string, string>>({ title: '', category: '', software: '', software_other: '', request_type: '', skill_kind: '', description: '', current_workflow: '', proposed_workflow: '', expected_outcome: '', expected_value: '', priority: 'Medium', software_version: '', existing_tools: '', reference_standards: '', api_requirements: '', constraints_text: '' });
  const [atts, setAtts] = useState<Att[]>([]); const [link, setLink] = useState(''); const [linkKind, setLinkKind] = useState('reference'); const [tech, setTech] = useState(false); const fileRef = useRef<HTMLInputElement>(null);
  const [repo, setRepo] = useState<{ id: string; ticket_no: number; title: string; category: string; software: string; stage: string }[]>([]);
  useEffect(() => { api<{ items: any[] }>('/api/ai-tickets/repository').then((r) => setRepo(r.items)).catch(() => {}); }, []);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const p = ps?.profile; const filled = !!ps?.complete;
  /* "Has it already been asked?": while the title is typed, similar tickets and solutions of the repository are listed */
  const similar = useMemo(() => (f.title.trim().length < 4 ? [] : repo.filter((x) => matches(x, f.title)).slice(0, 5)), [repo, f.title]);
  const isSkill = f.category === SKILL_CATEGORY;
  const info: [string, string][] = [['Project', AI_PROJECT], ['Requester name', (filled && p?.full_name) || me.full_name || ''], ['Requester e-mail', me.email], ['Business Unit', filled ? p!.business_unit : ''], ['Discipline (Department)', filled ? p!.department : ''], ['Ext. No.', filled ? p!.ext : ''], ['Mobile No.', filled ? p!.mobile ?? '' : ''], ['Graduation year', filled ? String(p!.graduation_year ?? '') : '']];
  const addFiles = (fl: FileList | null) => { const ok: Att[] = []; for (const x of [...(fl ?? [])]) { const m = checkFile(x); if (m) toast(m, 'err'); else ok.push({ key: Math.random().toString(36).slice(2), file: x, kind: /^image\//.test(x.type) ? 'attachment' : 'sample' }); } setAtts((a) => [...a, ...ok].slice(0, 15)); };
  const addLink = () => { const u = safeUrl(link); if (!u) { toast('The link must start with http:// or https://', 'err'); return; } setAtts((a) => [...a, { key: Math.random().toString(36).slice(2), url: u, kind: linkKind }].slice(0, 15)); setLink(''); };
  const submit = async () => {
    const bad = validateAiNew(f as any); if (bad) { toast(bad, 'err'); return; } if (!ask()) return;
    setBusy(true); let id = ''; let failed = 0;
    try {
      const r = await api<{ id: string; ticket_no: number }>('/api/ai-tickets', { body: f }); id = r.id;
      for (const a of atts) { try { if (a.file) await sendFile(id, a.file, { kind: a.kind }); else await api(`/api/ai-tickets/${id}`, { method: 'PATCH', body: { action: 'add_link', url: a.url, kind: a.kind } }); } catch { failed++; } }
      toast(failed ? `Request ${aiNo(r.ticket_no)} sent, but ${failed} attachment(s) could not be added. Open the ticket to add them again.` : `Request ${aiNo(r.ticket_no)} sent. You will get e-mails when its status changes.`, failed ? 'err' : 'ok');
      onCreated(id);
    } catch (e: any) { toast(e.message, 'err'); setBusy(false); }
  };
  const area = (k: keyof typeof HELP | string, key: string, label: string, hint: string, min = 'min-h-[88px]') => <Field label={label}><textarea className={`input ${min}`} value={f[key]} onChange={(e) => set(key, e.target.value)} placeholder={hint} /></Field>;
  return (<div className="mx-auto max-w-4xl space-y-5">
    {ps && !ps.complete && <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your profile is not complete, so your details below are empty. <Link href="/profile?back=/ai-tickets" className="font-semibold underline">Complete my profile</Link> to have them filled in automatically.</div>}
    <section className="card p-4"><h2 className="mb-3 text-sm font-semibold text-brand-900">Requester</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{info.map(([k, v]) => <Field key={k} label={k}><input className={`input ${dim}`} disabled value={v} aria-label={k} /></Field>)}</div>
      <p className="mt-2 text-xs text-slate-500">These details come from your profile and cannot be changed here. <Link href="/profile?back=/ai-tickets" className="underline">Edit my profile</Link></p></section>

    <section className="card space-y-3 p-4"><h2 className="text-sm font-semibold text-brand-900">1. What do you need?</h2>
      <Field label="Ticket title *" hint={HELP.title}><input className="input" value={f.title} maxLength={150} onChange={(e) => set('title', e.target.value)} /></Field>
      {similar.length > 0 && <div className="rounded-lg border border-brand-200 bg-brand-50/50 p-3 text-sm" role="status"><p className="mb-1 flex items-center gap-1.5 font-semibold text-brand-900"><Search size={14} />Maybe it already exists. Please check before you send:</p>
        <ul className="space-y-1">{similar.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-slate-500">{aiNo(x.ticket_no)}</span><span>{x.title}</span><Badge tone="blue">{x.stage}</Badge></li>)}</ul>
        <p className="mt-1 text-xs text-slate-600">Approved requests can be voted on in the repository. Send a new request only if yours is different.</p></div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Request category *"><select className="input" value={f.category} onChange={(e) => set('category', e.target.value)}><option value="">— select —</option>{AI_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Request type *"><select className="input" value={f.request_type} onChange={(e) => set('request_type', e.target.value)}><option value="">— select —</option>{AI_REQUEST_TYPES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Related software / platform *"><select className="input" value={f.software} onChange={(e) => set('software', e.target.value)}><option value="">— select —</option>{AI_SOFTWARE.map((c) => <option key={c}>{c}</option>)}</select></Field>
        {f.software === 'Others' ? <Field label="Name of the software *"><input className="input" value={f.software_other} maxLength={80} onChange={(e) => set('software_other', e.target.value)} /></Field> : <Field label="Priority *"><select className="input" value={f.priority} onChange={(e) => set('priority', e.target.value)}>{AI_PRIORITIES.map((c) => <option key={c}>{c}</option>)}</select></Field>}
        {f.software === 'Others' && <Field label="Priority *"><select className="input" value={f.priority} onChange={(e) => set('priority', e.target.value)}>{AI_PRIORITIES.map((c) => <option key={c}>{c}</option>)}</select></Field>}
        {isSkill && <Field label="What kind of Skill request is it? *"><select className="input" value={f.skill_kind} onChange={(e) => set('skill_kind', e.target.value)}><option value="">— select —</option>{AI_SKILL_KINDS.map((c) => <option key={c}>{c}</option>)}</select></Field>}
      </div>
      {area('description', 'description', 'Request description *', HELP.description)}</section>

    <section className="card space-y-3 p-4"><h2 className="text-sm font-semibold text-brand-900">2. Workflow</h2>
      {area('current', 'current_workflow', 'Current workflow / existing problem *', HELP.current)}{area('proposed', 'proposed_workflow', 'Proposed AI-assisted workflow *', HELP.proposed)}
      <div className="grid gap-3 sm:grid-cols-2">{area('outcome', 'expected_outcome', 'Expected outcome *', HELP.outcome, 'min-h-[72px]')}{area('value', 'expected_value', 'Expected value / quality improvement *', HELP.value, 'min-h-[72px]')}</div></section>

    <section className="card space-y-3 p-4"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-brand-900">3. Attachments</h2><span className="text-xs text-slate-500">Screenshots, sample files, reference documents, videos (optional)</span></div>
      <div className="flex flex-wrap items-center gap-2"><input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} /><button type="button" className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}><FileUp size={14} />Add files (up to 4 MB each)</button></div>
      <div className="flex flex-wrap items-end gap-2"><div className="min-w-[14rem] flex-1"><input className="input" dir="ltr" placeholder="https:// link to a video, a big file or a document" value={link} onChange={(e) => setLink(e.target.value)} aria-label="Link" /></div>
        <select className="input w-40" value={linkKind} onChange={(e) => setLinkKind(e.target.value)} aria-label="Link type">{AI_FILE_KINDS.filter((k) => k !== 'result' && k !== 'document').map((k) => <option key={k}>{k}</option>)}</select><button type="button" className="btn-secondary btn-sm" onClick={addLink}><Link2 size={14} />Add link</button></div>
      {atts.length > 0 && <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">{atts.map((a) => <li key={a.key} className="flex items-center gap-2 px-3 py-1.5"><span className="min-w-0 flex-1 truncate">{a.file ? `${a.file.name} (${sizeText(a.file.size)})` : a.url}</span>
        <select className="input w-32 py-1 text-xs" value={a.kind} aria-label="File type" onChange={(e) => setAtts((x) => x.map((y) => (y.key === a.key ? { ...y, kind: e.target.value } : y)))}>{AI_FILE_KINDS.filter((k) => k !== 'result' && k !== 'document').map((k) => <option key={k}>{k}</option>)}</select>
        <button type="button" className="btn-ghost btn-sm" aria-label="Remove" onClick={() => setAtts((x) => x.filter((y) => y.key !== a.key))}><Trash2 size={14} /></button></li>)}</ul>}
      <p className="text-xs text-amber-700">Do not attach files that are confidential beyond the company. Tickets are never sent to an outside AI service.</p></section>

    <section className="card p-4"><button type="button" className="flex w-full items-center justify-between text-left text-sm font-semibold text-brand-900" onClick={() => setTech(!tech)} aria-expanded={tech}><span>4. Technical details (optional)</span><span className="btn-ghost btn-sm">{tech ? 'Hide' : <><Plus size={14} />Show</>}</span></button>
      {tech && <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Software version"><input className="input" value={f.software_version} maxLength={80} onChange={(e) => set('software_version', e.target.value)} placeholder="e.g. Revit 2025" /></Field>
        <Field label="Existing AI tools or MCP Skills involved"><input className="input" value={f.existing_tools} maxLength={1000} onChange={(e) => set('existing_tools', e.target.value)} /></Field>
        <Field label="Reference standards or company documents"><input className="input" value={f.reference_standards} maxLength={1000} onChange={(e) => set('reference_standards', e.target.value)} placeholder="BEP, EIR, company standard..." /></Field>
        <Field label="Known API or integration requirements"><input className="input" value={f.api_requirements} maxLength={1000} onChange={(e) => set('api_requirements', e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Additional technical constraints"><textarea className="input min-h-[60px]" value={f.constraints_text} maxLength={1000} onChange={(e) => set('constraints_text', e.target.value)} /></Field></div></div>}</section>

    <div className="flex items-center justify-end gap-3"><p className="text-xs text-slate-500">Fields marked * are required.</p><button className="btn-primary" disabled={busy} onClick={submit}>{busy ? 'Sending…' : 'Submit request'}</button></div>
  </div>);
}
