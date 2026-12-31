'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useProfile } from '@/components/profile';
import { ToolFeedback, Stars } from '@/components/ToolFeedback';
import { ToolDownloads } from '@/components/ToolDownloads';
import { ToolsDashboard } from '@/components/ToolsDashboard';
import { Copy, Download, ExternalLink, FileUp, ImagePlus, Pencil, Play, Plus, Puzzle, Trash2, X } from 'lucide-react';
import { useApp } from '@/components/store';
import { Badge, Confirm, Empty, Field, Modal, PageHeader, SearchBox, Spinner, useToast } from '@/components/ui';
import { api, fmtDate } from '@/lib/client';
import { TOOL_DISCIPLINES, TOOL_FILE_EXTS, TOOL_FILE_MAX, TOOL_SOFTWARE, fileSizeText, latestOf, newestFirst, toolFileOk } from '@/lib/bimTools';
import { videoSrc } from '@/lib/video';

interface Ver { id: string; version: string; released: string | null; notes: string | null; file_id: string | null; file_name: string | null; file_size: number | null; file_url: string | null }
interface Tool { id: string; name: string; icon_id: string | null; discipline?: string; server_path?: string | null; guide_id?: string | null; guide_url?: string | null; rating_avg?: number | null; rating_n?: number; downloads_n?: number; guide_name?: string | null; guide_size?: number | null; software: string[]; software_versions: string | null; brief: string | null; tutorial: string | null; tutorial_url: string | null; general_access?: boolean; versions: Ver[] }

/** The icon is shrunk to 256 px and kept as PNG (a transparent background stays transparent). */
async function iconBlob(file: File): Promise<Blob> {
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw new Error('Choose a PNG, JPEG or WebP image for the icon');
  const bmp = await createImageBitmap(file); const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not process the image'))), 'image/png'));
}
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
function Icon({ t, size = 'h-14 w-14' }: { t: { name: string; icon_id: string | null }; size?: string }) {
  return <div className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-50 ring-1 ring-brand-100`}>{t.icon_id ? <img src={`/api/files/${t.icon_id}`} alt="" className="h-full w-full object-contain p-1.5" loading="lazy" /> : <span className="text-lg font-bold text-brand-700" aria-hidden>{initials(t.name) || <Puzzle size={22} />}</span>}</div>;
}

export default function BimToolsPage() {
  const { me } = useApp(); const toast = useToast(); const canEdit = me.role === 'admin' || me.role === 'bim_manager';
  const noDownload = false;   /* general access only sees the tools the Administrator ticked, and may download those (the server enforces it) */
  const [tools, setTools] = useState<Tool[] | null>(null); const [seeDl, setSeeDl] = useState(false); const [dash, setDash] = useState(false); const [view, setView] = useState<'tools' | 'dashboard'>('tools'); const [term, setTerm] = useState(''); const [sw, setSw] = useState(''); const [disc, setDisc] = useState('');
  const [open, setOpen] = useState<string | null>(null); const [edit, setEdit] = useState<Tool | 'new' | null>(null); const [del, setDel] = useState<Tool | null>(null);
  const load = useCallback(async () => { try { const r = await api<{ tools: Tool[]; downloads?: boolean; dashboard?: boolean }>('/api/bim-tools'); setTools(r.tools); setSeeDl(r.downloads === true); setDash(r.dashboard === true); } catch (e: any) { toast(e.message, 'err'); setTools([]); } }, [toast]);
  useEffect(() => { load(); }, [load]);
  const toggleGeneral = async (t: Tool) => { try { await api(`/api/bim-tools/${t.id}`, { method: 'PATCH', body: { general_access: !t.general_access } }); toast(t.general_access ? `${t.name}: removed from general access` : `${t.name}: available for general access`); await load(); } catch (e: any) { toast(e.message, 'err'); } };
  const shown = useMemo(() => (tools ?? []).filter((t) => (!sw || t.software.includes(sw)) && (!disc || (t.discipline ?? 'General') === disc) && (!term.trim() || `${t.name} ${t.brief ?? ''} ${t.software.join(' ')} ${t.discipline ?? ''}`.toLowerCase().includes(term.trim().toLowerCase()))), [tools, term, sw, disc]);
  const used = useMemo(() => TOOL_SOFTWARE.filter((s) => (tools ?? []).some((t) => t.software.includes(s))), [tools]);
  const detail = tools?.find((t) => t.id === open) ?? null;

  return <div className="space-y-4">
    <PageHeader title="BIM Tools" subtitle="The add-ins and tools of the BIM department: what they do, how to use them, and where to download them" actions={canEdit ? <button className="btn-primary btn-sm" onClick={() => setEdit('new')}><Plus size={14} />New BIM Tool</button> : undefined} />
    {dash && <div role="tablist" className="flex gap-1 border-b border-slate-200">{([['tools', 'Tools'], ['dashboard', 'Dashboard']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${view === k ? 'border-brand-600 text-brand-800' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{l}</button>)}</div>}
    {view === 'dashboard' && dash ? <ToolsDashboard /> : tools === null ? <Spinner /> : <>
      {tools.length > 0 && <div className="flex flex-wrap items-center gap-2">
        <div className="w-64 max-w-full"><SearchBox value={term} onChange={setTerm} placeholder="Search tools" /></div>
        <select className="input w-44" aria-label="Software" value={sw} onChange={(e) => setSw(e.target.value)}><option value="">All software</option>{used.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        <select className="input w-48" aria-label="Discipline" value={disc} onChange={(e) => setDisc(e.target.value)}><option value="">All disciplines</option>{TOOL_DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        <span className="text-sm text-slate-500">{shown.length} of {tools.length} tools</span>
      </div>}
      {!tools.length && <Empty title="No BIM tools yet" hint={canEdit ? 'Press “New BIM Tool” to add the first one.' : 'The BIM team has not added a tool yet.'} action={canEdit ? <button className="btn-primary" onClick={() => setEdit('new')}><Plus size={14} />New BIM Tool</button> : undefined} />}
      {tools.length > 0 && !shown.length && <Empty title="No tool matches" hint="Clear the search or choose All software and All disciplines." />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((t) => { const last = latestOf<Ver>(t.versions); return <article key={t.id} className="card flex flex-col rounded-2xl border-2 border-slate-200 p-4 transition hover:border-brand-300 hover:shadow-lg">
          <div className="flex items-start gap-3">
            <Icon t={t} />
            <div className="min-w-0 flex-1"><h2 className="truncate text-base font-semibold text-brand-900" title={t.name}>{t.name}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{last ? <>Version <b className="text-slate-700">{last.version}</b>{last.released ? ` · ${fmtDate(last.released)}` : ''}</> : 'No version yet'}</p></div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">{t.software.map((s) => <Badge key={s} tone="blue">{s}</Badge>)}<Badge tone="green" title="Discipline">{t.discipline ?? 'General'}</Badge>{!!t.rating_n && <span className="inline-flex items-center gap-1 text-xs text-slate-600" title={`${t.rating_n} review(s)`}><Stars value={t.rating_avg ?? 0} size={12} />{(t.rating_avg ?? 0).toFixed(1)} ({t.rating_n})</span>}{t.software_versions && <Badge title="Supported software versions">{t.software_versions}</Badge>}</div>
          <p className="mt-2 line-clamp-3 flex-1 whitespace-pre-wrap text-sm text-slate-600">{t.brief || 'No description yet.'}</p>
          {me.role === 'admin' && <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-600" title="Tick to make this tool visible, with its files, to general access accounts"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={!!t.general_access} onChange={() => toggleGeneral(t)} />Available for general access</label>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn-primary btn-sm" onClick={() => setOpen(t.id)}>Open</button>
            {last && !noDownload && (last.file_id || last.file_url) && <DownloadLink v={last} toolId={t.id} className="btn-secondary btn-sm" label="Download" />}
          </div>
        </article>; })}
      </div>
    </>}
    {detail && <ToolWindow t={detail} canEdit={canEdit} seeDl={seeDl} noDownload={noDownload} onClose={() => setOpen(null)} onEdit={() => { setEdit(detail); setOpen(null); }} onDelete={() => { setDel(detail); setOpen(null); }} />}
    {edit && <ToolForm tool={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={async (id) => { setEdit(null); await load(); setOpen(id); }} />}
    <Confirm open={!!del} danger title="Delete BIM tool" confirmLabel="Delete" onClose={() => setDel(null)}
      message={<>Delete <b>{del?.name}</b> with its {del?.versions.length ?? 0} version(s), icon and uploaded setup files? This cannot be undone.</>}
      onConfirm={async () => { try { await api(`/api/bim-tools/${del!.id}`, { method: 'DELETE' }); toast('Tool deleted'); setDel(null); load(); } catch (e: any) { toast(e.message, 'err'); } }} />
  </div>;
}

/** Links of a tool (SharePoint, server) are opened through the portal: it checks the access (and the profile of a general-access user), writes the download history and forwards. */
const goUrl = (toolId: string, q: string) => `/api/bim-tools/${toolId}/go?${q}`;
function DownloadLink({ v, toolId, className, label }: { v: Ver; toolId: string; className: string; label?: string }) {
  const { ask } = useProfile(); const gate = (e: React.MouseEvent) => { if (!ask()) e.preventDefault(); };
  if (v.file_id) return <a className={className} href={`/api/files/${v.file_id}`} download onClick={gate}><Download size={14} />{label ?? 'Download'}{!label && v.file_size ? ` (${fileSizeText(v.file_size)})` : ''}</a>;
  if (v.file_url) return <a className={className} href={goUrl(toolId, `v=${v.id}`)} target="_blank" rel="noopener noreferrer" onClick={gate}><ExternalLink size={14} />{label ? 'Download' : 'Open download link'}</a>;
  return null;
}

/** One tool in its own window: overview, versions with setup files, and the tutorial. */
function ToolWindow({ t, canEdit, seeDl, noDownload, onClose, onEdit, onDelete }: { t: Tool; canEdit: boolean; seeDl: boolean; noDownload: boolean; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const toast = useToast(); const { ask } = useProfile(); const [tab, setTab] = useState<'overview' | 'versions' | 'tutorial' | 'feedback' | 'downloads'>('overview'); const vs = useMemo<Ver[]>(() => newestFirst<Ver>(t.versions), [t.versions]); const last = vs[0] ?? null; const src = videoSrc(t.tutorial_url);
  const tabs: [typeof tab, string][] = [['overview', 'Overview'], ['versions', `Versions (${vs.length})`], ['tutorial', 'Help'], ['feedback', 'Feedback'], ...(seeDl ? [['downloads', `Downloads (${t.downloads_n ?? 0})`] as [typeof tab, string]] : [])];
  return <Modal open wide onClose={onClose} title={t.name} footer={<>{canEdit && <><button className="btn-ghost btn-sm mr-auto text-red-600" onClick={onDelete}><Trash2 size={14} />Delete</button><button className="btn-secondary" onClick={onEdit}><Pencil size={14} />Edit</button></>}<button className="btn-primary" onClick={onClose}>Close</button></>}>
    <div className="space-y-4">
      <div className="flex items-center gap-4"><Icon t={t} size="h-20 w-20" />
        <div className="min-w-0"><div className="flex flex-wrap gap-1">{t.software.map((s) => <Badge key={s} tone="blue">{s}</Badge>)}</div>
          <p className="mt-1 text-sm text-slate-600">{t.software_versions ? <>Works with: <b>{t.software_versions}</b></> : null}{t.software_versions && last ? ' · ' : ''}{last ? <>Latest version: <b>{last.version}</b>{last.released ? ` (${fmtDate(last.released)})` : ''}</> : 'No version yet'}</p>
          {last && !noDownload && (last.file_id || last.file_url) && <div className="mt-2"><DownloadLink v={last} toolId={t.id} className="btn-primary btn-sm" /></div>}</div></div>
      <div className="flex gap-1 border-b border-slate-200" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? 'border-brand-600 text-brand-800' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{l}</button>)}</div>
      {tab === 'feedback' && <ToolFeedback toolId={t.id} />}
      {tab === 'downloads' && seeDl && <ToolDownloads toolId={t.id} toolName={t.name} />}
      {tab === 'overview' && <div className="space-y-3">
        <p className="whitespace-pre-wrap text-sm text-slate-700">{t.brief || 'No description has been added yet.'}</p>
        <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="font-semibold text-slate-600">Discipline</dt><dd className="text-slate-800">{t.discipline ?? 'General'}</dd>
        </dl>
      </div>}
      {tab === 'versions' && (vs.length ? <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{vs.map((v, i) => <li key={v.id} className="flex flex-wrap items-start gap-3 px-3 py-2.5 text-sm">
        <div className="min-w-0 flex-1"><p className="font-semibold text-slate-800">{v.version} {i === 0 && <Badge tone="green">Latest</Badge>}</p>
          <p className="text-xs text-slate-500">{v.released ? fmtDate(v.released) : 'No date'}{v.file_name ? ` · ${v.file_name}` : ''}</p>{v.notes && <p className="mt-1 whitespace-pre-wrap text-slate-600">{v.notes}</p>}</div>
        {!noDownload && <DownloadLink v={v} toolId={t.id} className="btn-secondary btn-sm shrink-0" />}
        {!v.file_id && !v.file_url && <span className="text-xs text-slate-400">No setup file</span>}
      </li>)}</ul> : <p className="text-sm text-slate-500">No version has been added yet.</p>)}
      {noDownload && tab === 'versions' && <p className="text-xs text-slate-500">Downloading is turned off for general access.</p>}
      {tab === 'tutorial' && <div className="space-y-3">
        {src && (src.kind === 'file' ? <video className="aspect-video w-full rounded-xl bg-slate-900" src={src.src} controls playsInline /> : src.kind === 'embed' ? <iframe className="aspect-video w-full rounded-xl bg-slate-900" src={src.src} title={`${t.name} tutorial`} allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="no-referrer" /> : null)}
        {t.tutorial_url && <a className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline" href={t.tutorial_url} target="_blank" rel="noopener noreferrer">{src && src.kind !== 'external' ? <ExternalLink size={14} /> : <Play size={14} />}{src && src.kind !== 'external' ? 'Video does not play? Open it in a new tab' : 'Open the tutorial video'}</a>}
        {t.tutorial ? <p className="whitespace-pre-wrap text-sm text-slate-700">{t.tutorial}</p> : !t.tutorial_url && !t.guide_id && !t.guide_url && !t.server_path && <p className="text-sm text-slate-500">No help has been added for this tool yet.</p>}
        {(t.guide_id || t.guide_url) && <div className="space-y-1"><p className="text-sm font-semibold text-slate-600">User guide</p><div className="flex flex-wrap gap-2">
          {t.guide_id && <a className="btn-secondary btn-sm inline-flex" href={`/api/files/${t.guide_id}`} download onClick={(e) => { if (!ask()) e.preventDefault(); }}><Download size={14} />{t.guide_name || 'User guide.pdf'}{t.guide_size ? ` (${fileSizeText(t.guide_size)})` : ''}</a>}
          {t.guide_url && <a className="btn-secondary btn-sm inline-flex" href={goUrl(t.id, 'guide=1')} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!ask()) e.preventDefault(); }}><ExternalLink size={14} />{t.guide_id ? 'Open the user guide link' : 'Open the user guide (PDF)'}</a>}</div></div>}
        {t.server_path && <div className="space-y-1"><p className="text-sm font-semibold text-slate-600">Path of Tutorial Video on ECG Server</p><div className="flex min-w-0 items-start gap-2"><code dir="ltr" className="min-w-0 flex-1 break-all rounded bg-slate-100 px-2 py-1 text-xs text-slate-800">{t.server_path}</code><button type="button" className="btn-ghost btn-sm shrink-0" title="Copy the path" onClick={() => { navigator.clipboard?.writeText(t.server_path!).then(() => toast('Path copied'), () => toast('Could not copy. Select the path and copy it.', 'err')); }}><Copy size={14} />Copy</button></div></div>}
      </div>}
    </div>
  </Modal>;
}

interface VerForm { key: string; id: string | null; version: string; released: string; notes: string; file_url: string; old_name: string | null; old_size: number | null; keep_file: boolean; file: File | null }
const newVer = (): VerForm => ({ key: Math.random().toString(36).slice(2), id: null, version: '', released: new Date().toISOString().slice(0, 10), notes: '', file_url: '', old_name: null, old_size: null, keep_file: true, file: null });

/** Add or edit a tool. The form is saved first, then the icon and the setup files are uploaded one by one. */
function ToolForm({ tool, onClose, onSaved }: { tool: Tool | null; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast(); const [busy, setBusy] = useState(false); const iconRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ discipline: tool?.discipline ?? '', server_path: tool?.server_path ?? '', name: tool?.name ?? '', software_versions: tool?.software_versions ?? '', brief: tool?.brief ?? '', tutorial: tool?.tutorial ?? '', tutorial_url: tool?.tutorial_url ?? '', guide_url: tool?.guide_url ?? '' });
  const [sw, setSw] = useState<string[]>(tool?.software ?? []);
  const guideRef = useRef<HTMLInputElement>(null); const [guide, setGuide] = useState<File | null>(null); const [dropGuide, setDropGuide] = useState(false);
  const [icon, setIcon] = useState<{ blob: Blob; name: string; url: string } | null>(null); const [dropIcon, setDropIcon] = useState(false);
  const [vs, setVs] = useState<VerForm[]>(tool ? newestFirst<Ver>(tool.versions).map((v) => ({ key: v.id, id: v.id, version: v.version, released: v.released ?? '', notes: v.notes ?? '', file_url: v.file_url ?? '', old_name: v.file_name, old_size: v.file_size, keep_file: true, file: null })) : [newVer()]);
  useEffect(() => () => { if (icon) URL.revokeObjectURL(icon.url); }, [icon]);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const setV = (key: string, p: Partial<VerForm>) => setVs((a) => a.map((v) => (v.key === key ? { ...v, ...p } : v)));
  const pickFile = (key: string, file: File | undefined) => { if (!file) return; if (!toolFileOk(file.name)) { toast(`This file type is not accepted. Accepted: ${TOOL_FILE_EXTS.join(', ')}. Zip it, or paste a download link.`, 'err'); return; } if (file.size > TOOL_FILE_MAX) { toast('The setup file must be 4 MB or smaller. Upload a bigger file to SharePoint or the server and paste its link instead.', 'err'); return; } setV(key, { file }); };
  const save = async () => {
    if (f.name.trim().length < 2) { toast('Enter the tool name', 'err'); return; } if (!f.discipline) { toast('Select the discipline of this tool', 'err'); return; } if (!sw.length) { toast('Select the software this tool works with', 'err'); return; }
    if (vs.some((v) => !v.version.trim())) { toast('Enter the version number of every version, or remove the empty one', 'err'); return; }
    setBusy(true); let id = tool?.id ?? ''; let step = 'saving the tool';
    try {
      const body = { ...f, software: sw, versions: vs.map((v) => ({ id: v.id, version: v.version, released: v.released || null, notes: v.notes, file_url: v.file_url, keep_file: v.keep_file && !v.file })) };
      const r = tool ? await api<{ id: string; versions: string[] }>(`/api/bim-tools/${tool.id}`, { method: 'PUT', body }) : await api<{ id: string; versions: string[] }>('/api/bim-tools', { method: 'POST', body });
      id = r.id;
      if (icon) { step = 'uploading the icon'; await api(`/api/bim-tools/${id}/icon`, { method: 'POST', raw: icon.blob, headers: { 'Content-Type': 'image/png', 'x-filename': encodeURIComponent(icon.name) } }); }
      else if (dropIcon && tool?.icon_id) { step = 'removing the icon'; await api(`/api/bim-tools/${id}/icon`, { method: 'DELETE' }); }
      if (guide) { step = 'uploading the user guide'; await api(`/api/bim-tools/${id}/guide`, { method: 'POST', raw: guide, headers: { 'Content-Type': 'application/pdf', 'x-filename': encodeURIComponent(guide.name) } }); }
      else if (dropGuide && tool?.guide_id) { step = 'removing the user guide'; await api(`/api/bim-tools/${id}/guide`, { method: 'DELETE' }); }
      for (const [i, v] of vs.entries()) if (v.file) { step = `uploading the setup file of ${v.version}`; await api(`/api/bim-tools/${id}/versions/${r.versions[i]}/file`, { method: 'POST', raw: v.file, headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(v.file.name) } }); }
      toast('Tool saved'); onSaved(id);
    } catch (e: any) {
      if (id && id !== tool?.id) { toast(`The tool was saved, but ${step} failed: ${e.message}. Open it and edit to try again.`, 'err'); onSaved(id); }   /* a new tool exists already: do not create it twice */
      else { toast(`Failed ${step}: ${e.message}`, 'err'); setBusy(false); }
    }
  };
  const iconUrl = icon ? icon.url : !dropIcon && tool?.icon_id ? `/api/files/${tool.icon_id}` : null;
  return <Modal open wide onClose={onClose} title={tool ? `Edit ${tool.name}` : 'New BIM Tool'} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-50 ring-1 ring-brand-100">{iconUrl ? <img src={iconUrl} alt="Tool icon" className="h-full w-full object-contain p-1.5" /> : <Puzzle size={28} className="text-brand-400" />}</div>
        <div className="flex flex-wrap gap-2"><input ref={iconRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { const blob = await iconBlob(file); setIcon({ blob, name: file.name, url: URL.createObjectURL(blob) }); setDropIcon(false); } catch (x: any) { toast(x.message, 'err'); } }} />
          <button type="button" className="btn-secondary btn-sm" onClick={() => iconRef.current?.click()}><ImagePlus size={14} />{iconUrl ? 'Change icon' : 'Upload icon'}</button>
          {iconUrl && <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => { setIcon(null); setDropIcon(true); }}>Remove icon</button>}
          <p className="w-full text-xs text-slate-500">PNG, JPEG or WebP. A square picture with a clear background works best.</p></div>
      </div>
      <Field label="Tool name *"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={120} autoFocus /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Discipline *"><select className="input" value={f.discipline} onChange={(e) => set('discipline', e.target.value)}><option value="">Select the discipline</option>{TOOL_DISCIPLINES.map((d) => <option key={d} value={d}>{d}</option>)}</select></Field>
      </div>
      <div>
        <p className="label">Software *</p>
        <div className="flex flex-wrap gap-2">{TOOL_SOFTWARE.map((s) => <label key={s} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${sw.includes(s) ? 'border-brand-600 bg-brand-50 font-semibold text-brand-900' : 'border-slate-300 text-slate-700'}`}><input type="checkbox" className="accent-brand-600" checked={sw.includes(s)} onChange={() => setSw((a) => (a.includes(s) ? a.filter((x) => x !== s) : [...a, s]))} />{s}</label>)}</div>
      </div>
      <Field label="Supported software versions" hint="For example 2023 to 2026, or Revit 2024 and 2025."><input className="input" value={f.software_versions} onChange={(e) => set('software_versions', e.target.value)} maxLength={120} /></Field>
      <Field label="Brief" hint="What the tool does, in a few lines."><textarea className="input min-h-[80px]" value={f.brief} onChange={(e) => set('brief', e.target.value)} maxLength={2000} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tutorial video link" hint="YouTube, Vimeo, a .mp4 file or any web page."><input className="input" dir="ltr" placeholder="https://" value={f.tutorial_url} onChange={(e) => set('tutorial_url', e.target.value)} maxLength={1000} /></Field>
        <Field label="Tutorial steps (optional)" hint="How to install and use it, step by step."><textarea className="input min-h-[80px]" value={f.tutorial} onChange={(e) => set('tutorial', e.target.value)} maxLength={8000} /></Field>
      </div>
        <div><p className="label">User guide (PDF, up to 4 MB)</p>
          <input ref={guideRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; if (!/\.pdf$/i.test(file.name)) { toast('The user guide must be a PDF file', 'err'); return; } if (file.size > TOOL_FILE_MAX) { toast('The user guide must be 4 MB or smaller. Upload a bigger one to SharePoint or the server and paste its link in the tutorial steps.', 'err'); return; } setGuide(file); setDropGuide(false); }} />
          {guide ? <p className="flex items-center gap-2 text-sm"><FileUp size={14} className="text-brand-600" /><span className="min-w-0 truncate">{guide.name} ({fileSizeText(guide.size)})</span><button type="button" className="btn-ghost btn-sm" onClick={() => setGuide(null)}>Cancel</button></p>
            : tool?.guide_id && !dropGuide ? <p className="flex items-center gap-2 text-sm"><FileUp size={14} className="text-emerald-600" /><span className="min-w-0 truncate">{tool.guide_name} ({fileSizeText(tool.guide_size)})</span><button type="button" className="btn-ghost btn-sm" onClick={() => guideRef.current?.click()}>Replace</button><button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setDropGuide(true)}>Remove</button></p>
            : <button type="button" className="btn-secondary btn-sm" onClick={() => guideRef.current?.click()}><FileUp size={14} />Choose PDF</button>}
          {dropGuide && !guide && <p className="mt-1 text-xs text-amber-700">The user guide is removed when you save.</p>}</div>
        <Field label="Or a link to the user guide PDF" hint="For a bigger file: SharePoint, the server or a web address. Anyone who opens it needs access to that location."><input className="input" dir="ltr" placeholder="https://" value={f.guide_url} onChange={(e) => set('guide_url', e.target.value)} maxLength={1000} /></Field>
        <Field label="Path of Tutorial Video on ECG Server" hint="Where the tutorial video is kept on the server, for example \\server\folder\tool."><input className="input" dir="ltr" value={f.server_path} onChange={(e) => set('server_path', e.target.value)} maxLength={500} /></Field>
      <div>
        <div className="flex items-center justify-between"><p className="label">Versions and setup files</p><button type="button" className="btn-secondary btn-sm" onClick={() => setVs((a) => [newVer(), ...a])}><Plus size={14} />Add version</button></div>
        {!vs.length && <p className="text-sm text-slate-500">No version yet. Add one to give people a setup file to download.</p>}
        <ul className="space-y-3">{vs.map((v) => <li key={v.key} className="space-y-2 rounded-xl border border-slate-200 p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <Field label="Version *"><input className="input" value={v.version} onChange={(e) => setV(v.key, { version: e.target.value })} maxLength={40} placeholder="1.0.0" /></Field>
            <Field label="Release date"><input type="date" className="input" value={v.released} onChange={(e) => setV(v.key, { released: e.target.value })} /></Field>
            <button type="button" className="btn-ghost btn-sm self-end text-red-600" aria-label={`Remove version ${v.version}`} onClick={() => setVs((a) => a.filter((x) => x.key !== v.key))}><X size={14} />Remove</button>
          </div>
          <Field label="What is new (optional)"><textarea className="input min-h-[48px]" value={v.notes} onChange={(e) => setV(v.key, { notes: e.target.value })} maxLength={2000} /></Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><p className="label">Setup file (up to 4 MB)</p>
              {v.file ? <p className="flex items-center gap-2 text-sm"><FileUp size={14} className="text-brand-600" /><span className="min-w-0 truncate">{v.file.name} ({fileSizeText(v.file.size)})</span><button type="button" className="btn-ghost btn-sm" onClick={() => setV(v.key, { file: null })}>Cancel</button></p>
                : v.old_name && v.keep_file ? <p className="flex items-center gap-2 text-sm"><FileUp size={14} className="text-emerald-600" /><span className="min-w-0 truncate">{v.old_name} ({fileSizeText(v.old_size)})</span><button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setV(v.key, { keep_file: false })}>Remove</button></p>
                : <label className="btn-secondary btn-sm cursor-pointer"><FileUp size={14} />Choose file<input type="file" className="hidden" onChange={(e) => { pickFile(v.key, e.target.files?.[0]); e.target.value = ''; }} /></label>}
              {v.old_name && !v.keep_file && !v.file && <p className="mt-1 text-xs text-amber-700">The uploaded file is removed when you save.</p>}</div>
            <Field label="Or a download link (for bigger files)"><input className="input" dir="ltr" placeholder="https://" value={v.file_url} onChange={(e) => setV(v.key, { file_url: e.target.value })} maxLength={1000} /></Field>
          </div>
        </li>)}</ul>
      </div>
    </div>
  </Modal>;
}
