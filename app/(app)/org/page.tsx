'use client';
import Link from 'next/link';
import { compareByStatusThenManager, managerNames } from '@/lib/projectSort';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Maximize2, Minus, Plus, Search, UserPlus, ChevronsDownUp, ChevronsUpDown, FileDown, ImagePlus, Trash2, Crop, UserMinus, Undo2 } from 'lucide-react';
import { useApp } from '@/components/store';
import { Badge, Confirm, Drawer, Empty, Field, Modal, PageHeader, StatusBadge, useToast } from '@/components/ui';
import { api, fmtDate, fmtDateTime, loadOriginalPhoto, loadPhotoForEdit, resizeImage, saveBlob, saveOriginalPhoto } from '@/lib/client';
import { chainToRoot } from '@/lib/metrics';
import { CARD_H, CARD_W, descendants, layoutTree, type OrgMode } from '@/lib/orgLayout';
import type { Employee } from '@/lib/types';
import { canEditOwnEmployee, isAdmin } from '@/lib/can';
import { ImageCropper } from '@/components/ImageCropper';
import { isResigned, onChart } from '@/lib/resign';

const CAT_STYLE: Record<string, string> = {
  department_manager: 'bg-[#0B2545] text-white border-[#0B2545]',
  bim_manager: 'bg-brand-600 text-white border-brand-700',
  bim_coordinator: 'bg-brand-100 text-brand-900 border-brand-300',
  bim_specialist: 'bg-white text-brand-900 border-brand-400',
  rd_engineer: 'bg-white text-brand-900 border-brand-400 border-dashed',
  other: 'bg-slate-100 text-slate-800 border-slate-300',
};
const LOC_STYLE: Record<string, string> = {
  NC: 'bg-emerald-100 text-emerald-950 border-emerald-600',
  SV: 'bg-amber-100 text-amber-950 border-amber-500',
  ALEX: 'bg-orange-100 text-orange-950 border-orange-400',
};
const LOC_NEUTRAL = 'bg-white text-slate-900 border-slate-400';
const cardClass = (e: Employee, by: 'location' | 'role') => by === 'role' || e.job_category === 'department_manager' ? CAT_STYLE[e.job_category] : LOC_STYLE[(e.team_location ?? '').toUpperCase()] ?? LOC_NEUTRAL;
const CAT_LABEL: Record<string, string> = { department_manager: 'Department Manager', bim_manager: 'BIM Manager', bim_coordinator: 'BIM Coordinator', bim_specialist: 'BIM Specialist', rd_engineer: 'R&D BIM Engineer', other: 'Other' };
const PAD = 40;

function Avatar({ e, size, className = '' }: { e: Employee; size: number; className?: string }) {
  const init = e.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const st = { width: size, height: size };
  if (e.photo_id) return <img src={`/api/files/${e.photo_id}`} alt={`Photo of ${e.name}`} style={st} className={`shrink-0 rounded-xl bg-white object-cover ${className}`} />;
  return <span style={st} role="img" aria-label={`No photo for ${e.name}`} className={`flex shrink-0 items-center justify-center rounded-xl bg-slate-200/80 text-2xl font-bold text-slate-500 ${className}`}>{init}</span>;
}
const CV_MAX = 4 * 1024 * 1024;
async function uploadCv(id: string, f: File) {
  if (f.size > CV_MAX) throw new Error('The CV must be 4 MB or smaller');
  if (!/\.(pdf|docx?)$/i.test(f.name)) throw new Error('Choose a PDF, DOC or DOCX file');
  await api(`/api/employees/${id}/cv`, { raw: f, headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(f.name) } });
}
async function uploadPhotoBlob(id: string, blob: Blob, name: string) {
  await api(`/api/employees/${id}/photo`, { raw: blob, headers: { 'Content-Type': 'image/jpeg', 'x-filename': encodeURIComponent(name) } });
}
async function uploadPhoto(id: string, f: File) {
  const blob = await resizeImage(f);
  await api(`/api/employees/${id}/photo`, { raw: blob, headers: { 'Content-Type': 'image/jpeg', 'x-filename': encodeURIComponent(f.name) } });
}

export default function OrgPage() {
  const { me, data, refresh, emp } = useApp(); const toast = useToast();
  const admin = isAdmin(me);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [term, setTerm] = useState('');
  const [mode, setMode] = useState<OrgMode>('horizontal');
  const [colorBy, setColorBy] = useState<'location' | 'role'>('location');
  const [view, setView] = useState({ x: 20, y: 20, k: 0.9 });
  const photoInput = useRef<HTMLInputElement>(null);
  const [cropFor, setCropFor] = useState<{ id: string; file: File; orig: boolean } | null>(null);
  const cvInput = useRef<HTMLInputElement>(null);
  const canOpenCv = (e: { id: string }) => me.role === 'admin' || me.role === 'bim_manager' || me.employee_id === e.id; // own CV always
  const canUpload = (e: { id: string }) => admin || me.employee_id === e.id; // each engineer: own photo and CV
  const [editing, setEditing] = useState<Partial<Employee> & { _new?: boolean } | null>(null);
  const [confirmDeact, setConfirmDeact] = useState<Employee | null>(null); const [confirmDel, setConfirmDel] = useState<Employee | null>(null);
  const [resignFor, setResignFor] = useState<Employee | null>(null); const [showResigned, setShowResigned] = useState(false);
  /* Resigned employees are not on the chart (their records stay; administrators find them under "Resigned"). */
  const chartEmps = useMemo(() => onChart(data.employees), [data.employees]);
  const resigned = useMemo(() => data.employees.filter(isResigned).sort((a, b) => String(b.resigned_at).localeCompare(String(a.resigned_at)) || a.name.localeCompare(b.name)), [data.employees]);
  const vp = useRef<HTMLDivElement>(null); const content = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const layout = useMemo(() => layoutTree(chartEmps.map((e) => ({ id: e.id, reports_to: e.reports_to })), collapsed, mode), [chartEmps, collapsed, mode]);
  const chain = useMemo(() => new Set(sel ? chainToRoot(chartEmps, sel) : []), [sel, chartEmps]);
  const W = layout.width + PAD * 2, H = layout.height + PAD * 2;

  const fit = useCallback(() => { // fit the chart width; scroll down for the rest
    const el = vp.current; if (!el || !W) return;
    const k = Math.min(1.1, Math.max(0.2, (el.clientWidth - 24) / W));
    setView({ k, x: (el.clientWidth - W * k) / 2, y: 8 });
  }, [W]);
  const fitAll = useCallback(() => {
    const el = vp.current; if (!el || !W) return;
    const k = Math.min(1.2, Math.max(0.1, Math.min(el.clientWidth / W, el.clientHeight / H)));
    setView({ k, x: (el.clientWidth - W * k) / 2, y: 8 });
  }, [W, H]);
  useEffect(() => { if (mode === 'horizontal') fitAll(); else fit(); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // wheel zoom around the cursor (non-passive so the page does not scroll)
    const el = vp.current; if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
      setView((v) => { const k = Math.min(2.5, Math.max(0.15, v.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); return { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k }; });
    };
    el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h);
  }, []);
  const zoom = (f: number) => { const el = vp.current!; const mx = el.clientWidth / 2, my = el.clientHeight / 2; setView((v) => { const k = Math.min(2.5, Math.max(0.15, v.k * f)); return { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k }; }); };

  const results = useMemo(() => {
    const t = term.trim().toLowerCase(); if (!t) return [];
    return (admin ? data.employees : chartEmps).filter((e) => [e.name, e.employee_code, e.job_title, e.discipline, CAT_LABEL[e.job_category]].some((s) => (s || '').toLowerCase().includes(t))).slice(0, 8);
  }, [term, data.employees, chartEmps, admin]);
  const focus = (id: string) => {
    if (isResigned(emp.get(id) ?? {})) { setTerm(''); setOpen(id); return; }   /* not on the chart: open the record */
    setSel(id); setTerm('');
    const anc = chainToRoot(chartEmps, id).slice(1); // expand collapsed ancestors
    setCollapsed((c) => { const n = new Set(c); anc.forEach((a) => n.delete(a)); return n; });
    setTimeout(() => { const p = layoutTree(chartEmps.map((e) => ({ id: e.id, reports_to: e.reports_to })), new Set([...collapsed].filter((c) => !anc.includes(c))), mode).placed.get(id); const el = vp.current;
      if (p && el) setView((v) => ({ ...v, x: el.clientWidth / 2 - (p.x + PAD + CARD_W / 2) * v.k, y: el.clientHeight / 3 - (p.y + PAD) * v.k })); }, 50);
  };
  const toggle = (id: string) => setCollapsed((c) => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const collapseAll = () => setCollapsed(new Set(chartEmps.filter((e) => chartEmps.some((x) => x.reports_to === e.id) && e.job_category !== 'department_manager').map((e) => e.id)));

  const exportImg = async (kind: 'png' | 'pdf') => {
    const node = content.current; if (!node) return;
    try {
      const { toPng } = await import('html-to-image');
      const png = await toPng(node, { pixelRatio: 2.5, backgroundColor: '#ffffff', width: W, height: H, style: { transform: 'none', left: '0', top: '0' } });
      if (kind === 'png') { const b = await (await fetch(png)).blob(); saveBlob(b, 'ecg-bim-organization-chart.png'); return; }
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: W > H * 1.15 ? 'landscape' : 'portrait', unit: 'pt', format: 'a3' });
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
      const s = Math.min((pw - 60) / W, 1.6), top = 56, usable = ph - top - 24;
      const pageH = usable / s; // chart pixels that fit on one page
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = png; });
      const px = img.width / W; // device pixels per chart pixel
      const pages = Math.max(1, Math.ceil(H / pageH));
      for (let i = 0; i < pages; i++) {
        if (i) pdf.addPage();
        pdf.setFontSize(14); pdf.setTextColor(11, 37, 69); pdf.text('ECG BIM Department — Organization Chart', 30, 28);
        pdf.setFontSize(8); pdf.setTextColor(100); pdf.text(`Generated ${fmtDateTime(new Date())} · page ${i + 1} of ${pages}`, 30, 40);
        const sy = i * pageH, sh = Math.min(pageH, H - sy);
        const c = document.createElement('canvas'); c.width = img.width; c.height = Math.max(1, Math.round(sh * px));
        const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, Math.round(sy * px), img.width, c.height, 0, 0, c.width, c.height);
        pdf.addImage(c.toDataURL('image/png'), 'PNG', (pw - W * s) / 2, top, W * s, sh * s);
      }
      pdf.save('ecg-bim-organization-chart.pdf');
    } catch (e: any) { toast('Export failed: ' + e.message, 'err'); }
  };

  const detail = open ? emp.get(open) : null;
  const byStatusMgr = useMemo(() => compareByStatusThenManager(managerNames(data.assignments, data.employees)), [data.assignments, data.employees]);
  const projectsOf = (id: string) => data.assignments.filter((a) => a.employee_id === id).map((a) => ({ a, p: data.projects.find((p) => p.id === a.project_id)! })).filter((x) => x.p).sort((x, y) => byStatusMgr(x.p, y.p));
  const reports = (id: string) => chartEmps.filter((e) => e.reports_to === id);

  return (
    <>
      <PageHeader title="Department Organization Chart" subtitle="Generated from employee and reporting-relationship data. Scroll the mouse wheel to zoom in and out, drag to move, click a card for details."
        actions={<>{admin && <button className="btn-primary" onClick={() => setEditing({ _new: true, job_category: 'bim_coordinator', reports_to: data.employees.find((e) => e.job_category === 'department_manager')?.id ?? null })}><UserPlus size={16} />Add employee</button>}
          <button className="btn-secondary" onClick={() => exportImg('png')}><Download size={16} />PNG</button><button className="btn-secondary" onClick={() => exportImg('pdf')}><Download size={16} />PDF</button></>} />
      <div className="card no-print mb-3 flex flex-wrap items-center gap-2 p-3">
        <div className="relative w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Find by name, ID, role or discipline" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search employees" />
          {results.length > 0 && <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">{results.map((e) => <li key={e.id}><button className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-brand-50" onClick={() => focus(e.id)}><span>{e.name}</span><span className="text-xs text-slate-500">{isResigned(e) ? 'Resigned · ' : ''}{e.employee_code ?? ''} · {e.job_title}</span></button></li>)}</ul>}
        </div>
        <button className="btn-secondary btn-sm" onClick={() => zoom(1.2)} aria-label="Zoom in"><Plus size={14} /></button>
        <button className="btn-secondary btn-sm" onClick={() => zoom(1 / 1.2)} aria-label="Zoom out"><Minus size={14} /></button>
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Chart layout">
          {([['side', 'Vertical'], ['horizontal', 'Horizontal']] as const).map(([m, l]) => <button key={m} aria-pressed={mode === m} className={`px-3 py-1.5 text-sm ${mode === m ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`} onClick={() => setMode(m)}>{l}</button>)}
        </div>
        <button className="btn-secondary btn-sm" onClick={fit}><Maximize2 size={14} />Fit width</button>
        <button className="btn-secondary btn-sm" onClick={fitAll}>Fit all</button>
        <button className="btn-secondary btn-sm" onClick={() => setCollapsed(new Set())}><ChevronsUpDown size={14} />Expand all</button>
        <button className="btn-secondary btn-sm" onClick={collapseAll}><ChevronsDownUp size={14} />Collapse teams</button>
        {admin && <button className="btn-secondary btn-sm" onClick={() => setShowResigned(true)}><UserMinus size={14} />Resigned ({resigned.length})</button>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500">Colour by</span>
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Colour cards by">
            {([['location', 'Location'], ['role', 'Role']] as const).map(([m, l]) => <button key={m} aria-pressed={colorBy === m} className={`px-2.5 py-1 ${colorBy === m ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`} onClick={() => setColorBy(m)}>{l}</button>)}
          </div>
          {colorBy === 'location'
            ? [['NC', LOC_STYLE.NC], ['SV', LOC_STYLE.SV], ['Alex', LOC_STYLE.ALEX]].map(([k, c]) => <span key={k} className={`rounded border px-2 py-0.5 ${c}`}>{k}</span>)
            : Object.entries(CAT_LABEL).filter(([k]) => k !== 'other').map(([k, v]) => <span key={k} className={`rounded border px-2 py-0.5 ${CAT_STYLE[k]}`}>{v}</span>)}
        </div>
      </div>

      {!data.employees.length ? <Empty title="No employees yet" hint="Add the first employee or run the seed script." /> : (
        <div ref={vp} className="card relative h-[78vh] min-h-[480px] cursor-grab touch-none overflow-hidden bg-[radial-gradient(#DCEAFA_1px,transparent_1px)] [background-size:18px_18px] active:cursor-grabbing"
          onPointerDown={(e) => { if ((e.target as HTMLElement).closest('[data-card]')) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = drag.current; if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })); }}
          onPointerUp={() => { drag.current = null; }}>
          <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }}>
            <div ref={content} style={{ position: 'relative', width: W, height: H, background: 'transparent' }}>
              <svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0 }} aria-hidden>
                <g transform={`translate(${PAD},${PAD})`}>
                  {[...layout.paths].map((l) => ({ l, hi: chain.has(l.c) && chain.has(l.p) })).sort((a, b) => Number(a.hi) - Number(b.hi)).map(({ l, hi }) => (
                    <path key={l.p + l.c} d={l.d} fill="none" stroke={hi ? '#E8A317' : '#8DB9EA'} strokeWidth={hi ? 3.5 : 2.2} strokeLinejoin="round" />))}
                </g>
              </svg>
              {[...layout.placed.values()].map((p) => {
                const e = emp.get(p.id)!; const nKids = chartEmps.filter((x) => x.reports_to === e.id).length; const isCol = collapsed.has(e.id);
                return (
                  <div key={e.id} data-card style={{ position: 'absolute', left: p.x + PAD, top: p.y + PAD, width: CARD_W, height: CARD_H }}>
                    <button onClick={() => { setSel(e.id); setOpen(e.id); }} className={`flex h-full w-full items-center gap-3 rounded-xl border-2 p-3 text-left shadow-card transition hover:shadow-lg ${cardClass(e, colorBy)} ${!e.active ? 'opacity-50' : ''} ${sel === e.id ? 'ring-4 ring-amber-400' : chain.has(e.id) ? 'ring-2 ring-amber-300' : ''}`}>
                      <Avatar e={e} size={88} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm opacity-90">{e.job_title}{e.team_location ? ` (${e.team_location})` : ''}</span>
                        <span className="line-clamp-2 block text-[17px] font-bold leading-tight">{e.employee_code ? `${e.employee_code}-` : ''}{e.name}</span>
                        <span className="mt-0.5 block truncate text-sm opacity-90">{[e.discipline, e.year_value].filter(Boolean).join('-')}{!e.active ? ' · inactive' : ''}</span>
                      </span>
                    </button>
                    {nKids > 0 && <button onClick={() => toggle(e.id)} aria-label={isCol ? 'Expand branch' : 'Collapse branch'} className={`absolute flex h-7 items-center ${mode === 'side' ? '-right-3.5 top-1/2 -translate-y-1/2' : '-bottom-3.5 left-1/2 -translate-x-1/2'} gap-0.5 rounded-full border border-brand-300 bg-white px-2 text-sm text-brand-700 shadow hover:bg-brand-50`}>{isCol ? <ChevronRight size={14} /> : <ChevronDown size={14} />}{nKids}</button>}
                  </div>);
              })}
            </div>
          </div>
        </div>)}

      <Drawer open={!!detail} onClose={() => setOpen(null)} title={detail?.name ?? ''}>
        {detail && <div className="space-y-5">
          <div className="flex items-center gap-4">
            <Avatar e={detail} size={120} />
            <div className="space-y-1"><p className="text-lg font-semibold">{detail.name}</p><p className="text-sm text-slate-600">{detail.job_title}</p>
              {canUpload(detail) && <div className="flex flex-wrap gap-2 pt-1">
                <button className="btn-secondary btn-sm" onClick={() => photoInput.current?.click()}><ImagePlus size={14} />{detail.photo_id ? 'Replace photo' : 'Add photo'}</button>
                {detail.photo_id && <button className="btn-secondary btn-sm" onClick={async () => { try { const r = await loadPhotoForEdit('employee', detail.id, detail.photo_id!); setCropFor({ id: detail.id, file: r.file, orig: !r.fromOriginal }); } catch (e: any) { toast(e.message, 'err'); } }}><Crop size={14} />Edit / crop</button>}
                {detail.photo_id && <button className="btn-secondary btn-sm" title="Put back the photo exactly as it was uploaded" onClick={async () => { try { const o = await loadOriginalPhoto('employee', detail.id); if (!o) { toast('No original is stored for this photo (it was uploaded before originals were kept). Upload it again to enable Reset.', 'err'); return; } if (!window.confirm('Reset the photo to the original upload (removes the crop)?')) return; await uploadPhotoBlob(detail.id, await resizeImage(o, 800), 'original.jpg'); toast('Photo reset to the original'); refresh(); } catch (e: any) { toast(e.message, 'err'); } }}>Reset to original</button>}
                {admin && detail.photo_id && <button className="btn-secondary btn-sm" aria-label="Remove photo" onClick={async () => { try { await api(`/api/employees/${detail.id}/photo`, { method: 'DELETE' }); toast('Photo removed'); refresh(); } catch (e: any) { toast(e.message, 'err'); } }}><Trash2 size={14} /></button>}
                <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) setCropFor({ id: detail.id, file: f, orig: true }); }} />
              </div>}</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 text-sm">
            <p className="label">CV</p>
            {detail.cv_id ? <div className="flex flex-wrap items-center gap-2">
                {canOpenCv(detail) ? <a className="btn-secondary btn-sm" href={`/api/files/${detail.cv_id}`} download={detail.cv_filename ?? undefined}><FileDown size={14} />Download CV</a> : <span className="text-slate-600">CV on file</span>}
                <span className="min-w-0 truncate text-xs text-slate-500">{detail.cv_filename}</span></div>
              : <p className="text-slate-500">No CV uploaded.</p>}
            {canUpload(detail) && <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn-secondary btn-sm" onClick={() => cvInput.current?.click()}><ImagePlus size={14} />{detail.cv_id ? 'Replace CV' : 'Upload CV'}</button>
              {admin && detail.cv_id && <button className="btn-secondary btn-sm" aria-label="Remove CV" onClick={async () => { try { await api(`/api/employees/${detail.id}/cv`, { method: 'DELETE' }); toast('CV removed'); refresh(); } catch (e: any) { toast(e.message, 'err'); } }}><Trash2 size={14} /></button>}
              <input ref={cvInput} type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; try { await uploadCv(detail.id, f); toast('CV saved'); refresh(); } catch (e: any) { toast(e.message, 'err'); } }} />
              <span className="self-center text-xs text-slate-400">PDF, DOC or DOCX, up to 4 MB</span></div>}
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[['Employee ID', detail.employee_code ?? 'Not supplied'], ['Email', detail.email ?? '—'], ['Mobile', detail.mobile ?? '—'], ['Ext.', detail.ext ?? '—'], ['Role', detail.job_title], ['Category', CAT_LABEL[detail.job_category]], ['Discipline', detail.discipline ?? '—'], ['Year (as supplied)', detail.year_value ?? '—'], ['Team location', detail.team_location ?? '—'],
              ['Reports to', detail.reports_to ? emp.get(detail.reports_to)?.name : '—'], ['Status', detail.resigned_at ? `Resigned on ${fmtDate(detail.resigned_at)}${detail.last_working_day ? ` (last day ${fmtDate(detail.last_working_day)})` : ''}` : detail.active ? 'Active' : 'Inactive']].map(([k, v]) => <div key={String(k)}><p className="label">{k}</p><p>{v}</p></div>)}
          </div>
          {canUpload(detail) && <EmployeeHr id={detail.id} />}
          {detail.notes && <p className="rounded bg-slate-50 p-3 text-sm">{detail.notes}</p>}
          {detail.resigned_at && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Resigned on {fmtDate(detail.resigned_at)}{detail.last_working_day ? `, last working day ${fmtDate(detail.last_working_day)}` : ''}. Not shown on the org chart; all records are kept.{admin && detail.resign_note ? <><br /><span className="text-amber-800">Note: {detail.resign_note}</span></> : null}</p>}
          {!admin && !detail.resigned_at && canEditOwnEmployee(me, detail.id) && <div><button className="btn-primary btn-sm" onClick={() => setEditing({ ...detail, _self: true } as any)}>Edit my information</button></div>}
          {admin && detail.resigned_at && <div className="flex flex-wrap gap-2"><button className="btn-secondary btn-sm" onClick={() => setEditing({ ...detail })}>Edit details</button>
            <button className="btn-primary btn-sm" onClick={async () => { try { await api(`/api/employees/${detail.id}/resign`, { method: 'DELETE' }); toast(`${detail.name} is back on the org chart`); refresh(); } catch (e: any) { toast(e.message, 'err'); } }}><Undo2 size={14} />Reinstate</button></div>}
          {admin && !detail.resigned_at && <div className="flex flex-wrap gap-2"><button className="btn-secondary btn-sm" onClick={() => setEditing({ ...detail })}>Edit / transfer</button>
            <button className="btn-secondary btn-sm" onClick={() => setEditing({ _new: true, job_category: 'bim_coordinator', reports_to: detail.id })}>Add direct report</button>
            <button className="btn-secondary btn-sm" onClick={() => (detail.active ? setConfirmDeact(detail) : api(`/api/employees/${detail.id}`, { method: 'PATCH', body: { active: true } }).then(refresh))}>{detail.active ? 'Deactivate' : 'Reactivate'}</button>
            <button className="btn-secondary btn-sm" onClick={() => setResignFor(detail)}><UserMinus size={14} />Resigned</button>
            <button className="btn-secondary btn-sm text-red-600" onClick={() => setConfirmDel(detail)}>Delete</button></div>}
          {!!detail.education?.some((r) => r.degree || r.major || r.university || r.year) && <div><p className="label">Education</p><table className="w-full text-left text-sm"><thead><tr>{['Degree', 'Major', 'University', 'Year'].map((h) => <th key={h} className="pr-2 text-xs font-medium text-slate-500">{h}</th>)}</tr></thead><tbody>{detail.education!.filter((r) => r.degree || r.major || r.university || r.year).map((r, i) => <tr key={i}><td className="pr-2">{r.degree}</td><td className="pr-2">{r.major}</td><td className="pr-2">{r.university}</td><td>{r.year}</td></tr>)}</tbody></table></div>}
          <div><p className="label">Direct reports ({reports(detail.id).length})</p>{reports(detail.id).length ? <ul className="space-y-1">{reports(detail.id).map((r) => <li key={r.id}><button className="text-sm text-brand-700 hover:underline" onClick={() => { setOpen(r.id); setSel(r.id); }}>{r.name}</button> <span className="text-xs text-slate-500">{r.job_title}</span></li>)}</ul> : <p className="text-sm text-slate-500">None</p>}</div>
          <div><p className="label">Assigned projects ({projectsOf(detail.id).length})</p>
            {projectsOf(detail.id).length ? <ul className="max-h-80 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">{projectsOf(detail.id).map(({ a, p }) => <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span className="min-w-0"><span className="block truncate">{p.project_no ? `${p.project_no} · ` : ''}{p.name}</span><span className="text-xs text-slate-500">{a.role}</span></span><StatusBadge status={p.status} /></li>)}</ul>
              : <p className="text-sm text-slate-500">No project assignments in the data.</p>}
            <Link href="/teams" className="mt-2 inline-block text-xs text-brand-600 hover:underline">Open Teams & Assignments →</Link></div>
        </div>}
      </Drawer>

      <Confirm open={!!confirmDeact} onClose={() => setConfirmDeact(null)} danger title="Deactivate employee" confirmLabel="Deactivate"
        message={<>Deactivate <b>{confirmDeact?.name}</b>? They stay in the chart (greyed out) and keep their history. {confirmDeact && data.assignments.some((a) => a.employee_id === confirmDeact.id) ? 'They still have project assignments — reassign those on the Teams page.' : ''}</>}
        onConfirm={async () => { try { await api(`/api/employees/${confirmDeact!.id}`, { method: 'PATCH', body: { active: false } }); toast('Deactivated'); setConfirmDeact(null); refresh(); } catch (e: any) { toast(e.message, 'err'); } }} />
      <Confirm open={!!confirmDel} onClose={() => setConfirmDel(null)} danger title="Delete employee" confirmLabel="Delete permanently"
        message={confirmDel && <>Permanently delete <b>{confirmDel.name}</b> from the org chart? {reports(confirmDel.id).length ? `${reports(confirmDel.id).length} direct report(s) will move up to ${confirmDel.reports_to ? emp.get(confirmDel.reports_to)?.name : 'the top level'}. ` : ''}{projectsOf(confirmDel.id).length ? `Their ${projectsOf(confirmDel.id).length} project assignment(s) will be removed. ` : ''}A linked portal user is deactivated, and their <b>CV, photo and documents are deleted</b>. This cannot be undone. If the person left the company, use <b>Resigned</b> instead: it removes them from the chart and keeps everything.</>}
        onConfirm={async () => { try { await api(`/api/employees/${confirmDel!.id}`, { method: 'DELETE' }); toast('Employee deleted'); setConfirmDel(null); setOpen(null); setSel(null); refresh(); } catch (e: any) { toast(e.message, 'err'); } }} />
      {resignFor && <ResignDialog e={resignFor} reports={reports(resignFor.id).length} managerName={resignFor.reports_to ? emp.get(resignFor.reports_to)?.name ?? null : null} projects={projectsOf(resignFor.id).length}
        onClose={() => setResignFor(null)} onDone={() => { setResignFor(null); setOpen(null); setSel(null); refresh(); }} />}
      <Modal open={showResigned} onClose={() => setShowResigned(false)} title={`Resigned employees (${resigned.length})`} footer={<button className="btn-secondary" onClick={() => setShowResigned(false)}>Close</button>}>
        <p className="mb-3 text-sm text-slate-600">Not shown on the org chart. Their profile, CV, documents, evaluations and project history are kept. Open a record to see it or to reinstate the person.</p>
        {resigned.length ? <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">{resigned.map((r) => <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
          <Avatar e={r} size={32} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-xs text-slate-500">{r.job_title}{r.employee_code ? ` · ${r.employee_code}` : ''}</span></span>
          <span className="shrink-0 text-right text-xs text-slate-500">Resigned {fmtDate(r.resigned_at!)}{r.last_working_day ? <><br />Last day {fmtDate(r.last_working_day)}</> : null}</span><button className="btn-secondary btn-sm" onClick={() => { setShowResigned(false); setOpen(r.id); }}>Open</button></li>)}</ul>
          : <p className="text-sm text-slate-500">Nobody is marked as resigned.</p>}
      </Modal>
      {cropFor && <ImageCropper file={cropFor.file} title="Crop photo" outWidth={600} aspects={[{ label: 'Square', value: 1 }]} onCancel={() => setCropFor(null)} onDone={async (b, n) => { const { id, file, orig } = cropFor; setCropFor(null); try { await uploadPhotoBlob(id, b, n); if (orig) await saveOriginalPhoto('employee', id, file).catch(() => {}); toast('Photo saved'); refresh(); } catch (e: any) { toast(e.message, 'err'); } }} />}
      {editing && <EmployeeForm init={editing} self={!admin && !!(editing as any)._self} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    </>
  );
}

/** Administrator: mark an employee as resigned (date + optional note). */
function ResignDialog({ e, reports, managerName, projects, onClose, onDone }: { e: Employee; reports: number; managerName: string | null; projects: number; onClose: () => void; onDone: () => void }) {
  const toast = useToast(); const today = new Date().toISOString().slice(0, 10); const [date, setDate] = useState(today); const [last, setLast] = useState(today); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api(`/api/employees/${e.id}/resign`, { method: 'POST', body: { date, last_day: last, note } }); toast(`${e.name} removed from the org chart. All records are kept`); onDone(); } catch (x: any) { toast(x.message, 'err'); } finally { setBusy(false); } };
  return (<Modal open onClose={onClose} title={`${e.name} resigned`} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !date || !last || last < date} onClick={save}>{busy ? 'Saving…' : 'Remove from the org chart'}</button></>}>
    <div className="space-y-3 text-sm">
      <ul className="list-disc space-y-1 pl-5 text-slate-700">
        <li>{e.name} is removed from the org chart, and their portal sign-in is switched off.</li>
        <li><b>Everything is kept:</b> profile, CV, photo, documents, certificates, evaluations, project history and tasks. Administrators find them under “Resigned”.</li>
        {reports > 0 && <li>{reports} direct report(s) move up to {managerName ?? 'the top of the chart'}.</li>}
        {projects > 0 && <li>They are still listed on {projects} project(s): reassign those on the Teams page if needed.</li>}
        <li>You can reinstate them later.</li>
      </ul>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Resignation date *"><input type="date" className="input" value={date} onChange={(x) => { setDate(x.target.value); if (last < x.target.value) setLast(x.target.value); }} /></Field>
        <Field label="Last working day *"><input type="date" className="input" min={date} value={last} onChange={(x) => setLast(x.target.value)} /></Field>
      </div>
      <Field label="Note (optional, administrators only)"><textarea className="input" rows={2} maxLength={1000} value={note} onChange={(x) => setNote(x.target.value)} placeholder="e.g. handover to…" /></Field>
    </div>
  </Modal>);
}

/** `self`: an engineer edits his own record: only contact and personal data can be changed; name, ID, job title, category, e-mail, reporting line and notes stay with the Administrator. */
function EmployeeForm({ init, self = false, onClose, onSaved }: { init: Partial<Employee> & { _new?: boolean }; self?: boolean; onClose: () => void; onSaved: () => void }) {
  const { data } = useApp(); const toast = useToast();
  const [f, setF] = useState({ employee_code: init.employee_code ?? '', name: init.name ?? '', job_title: init.job_title ?? '', job_category: init.job_category ?? 'bim_coordinator', discipline: init.discipline ?? '', year_value: init.year_value ?? ('' as any), team_location: init.team_location ?? '', email: init.email ?? '', mobile: init.mobile ?? '', ext: init.ext ?? '', notes: init.notes ?? '', reports_to: init.reports_to ?? '', birth_date: '', gender: '', job_start_date: '', education: Array.from({ length: 4 }, (_, i) => init.education?.[i] ?? { degree: '', major: '', university: '', year: '' }) });
  const [busy, setBusy] = useState(false); const [hrLoaded, setHrLoaded] = useState(!!init._new); // birthday / gender / job start date are private: loaded separately
  type Doc = { id: string; doc_type: string; attachment_id: string; filename: string; size_bytes: number };
  const [docs, setDocs] = useState<Doc[]>([]); const [others, setOthers] = useState<{ name: string; provider: string; doc_id: string | null }[]>([]); const [upBusy, setUpBusy] = useState(false);
  const [docType, setDocType] = useState('National ID'); const fileIn = useRef<HTMLInputElement>(null); const pick = useRef<{ kind: 'edu' | 'other' | 'doc'; i: number } | null>(null);
  const loadHr = useCallback(() => (init._new || !init.id ? Promise.resolve() : api<any>(`/api/employees/${init.id}/hr`).then((h) => { setF((x) => ({ ...x, birth_date: h.birth_date ?? '', gender: h.gender ?? '', job_start_date: h.job_start_date ?? '' })); setDocs(h.documents ?? []); setOthers(h.other_certificates ?? []); setHrLoaded(true); }).catch(() => {})), [init.id, init._new]);
  useEffect(() => { loadHr(); }, [loadHr]);
  const docOf = (id?: string | null) => docs.find((d) => d.id === id);
  /** Uploads a file now (it needs the saved employee); the link to the education row / certificate is saved with the Save button. */
  const sendDoc = async (file: File, type: string): Promise<string | null> => {
    if (file.size > 4 * 1024 * 1024) { toast('A document must be 4 MB or smaller', 'err'); return null; }
    setUpBusy(true);
    try { const r = await api<{ id: string }>(`/api/employees/${init.id}/documents`, { raw: file, headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(file.name), 'x-doc-type': encodeURIComponent(type) } }); await loadHr(); toast('Uploaded'); return r.id; }
    catch (e: any) { toast(e.message, 'err'); return null; } finally { setUpBusy(false); }
  };
  const dropDoc = async (docId: string) => { try { await api(`/api/employees/${init.id}/documents?doc=${docId}`, { method: 'DELETE' }); await loadHr(); } catch (e: any) { toast(e.message, 'err'); } };
  const onFile = async (file: File) => {
    const t = pick.current; if (!t) return;
    if (t.kind === 'edu') { const id = await sendDoc(file, 'University Certificate'); if (id) setF((x) => ({ ...x, education: x.education.map((r, j) => (j === t.i ? { ...r, cert_doc_id: id } : r)) })); }
    else if (t.kind === 'other') { const id = await sendDoc(file, 'Other Certificate'); if (id) setOthers((o) => o.map((r, j) => (j === t.i ? { ...r, doc_id: id } : r))); }
    else await sendDoc(file, docType);
  };
  const askFile = (kind: 'edu' | 'other' | 'doc', i = 0) => { pick.current = { kind, i }; fileIn.current?.click(); };
  const [photo, setPhoto] = useState<File | null>(null);
  const [cropNew, setCropNew] = useState<File | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : init.photo_id ? `/api/files/${init.photo_id}` : null), [photo, init.photo_id]);
  const titles = [...new Set(data.employees.map((e) => e.job_title))];
  const blockedIds = init.id ? new Set([init.id, ...descendants(layoutTree(data.employees.map((e) => ({ id: e.id, reports_to: e.reports_to })), new Set()).kids, init.id)]) : new Set<string>();
  const save = async () => {
    setBusy(true);
    try {
      const personal: any = { discipline: f.discipline || null, year_value: f.year_value === '' ? null : Number(f.year_value), team_location: f.team_location || null, mobile: f.mobile.trim() || null, ext: f.ext.trim() || null, education: f.education, ...(hrLoaded ? { birth_date: f.birth_date || null, gender: f.gender || null, job_start_date: f.job_start_date || null, other_certificates: others } : {}) };
      const body: any = self ? personal : { employee_code: f.employee_code || null, name: f.name, job_title: f.job_title, job_category: f.job_category, discipline: f.discipline || null, year_value: f.year_value === '' ? null : Number(f.year_value), team_location: f.team_location || null, email: f.email.trim() || null, mobile: f.mobile.trim() || null, ext: f.ext.trim() || null, notes: f.notes || null, reports_to: f.reports_to || null, education: f.education, ...(hrLoaded ? { birth_date: f.birth_date || null, gender: f.gender || null, job_start_date: f.job_start_date || null, other_certificates: others } : {}) };
      let id = init.id as string | undefined;
      if (init._new) id = (await api<{ id: string }>('/api/employees', { body })).id; else await api(`/api/employees/${init.id}`, { method: 'PATCH', body });
      let photoErr = '';
      if (photo && id) { try { await uploadPhoto(id, photo); } catch (e: any) { photoErr = e.message; } }
      if (photoErr) toast(`Saved, but the photo failed: ${photoErr}`, 'err'); else toast(init._new ? 'Employee added' : 'Saved');
      onSaved();
    } catch (e: any) { toast(e.message, 'err'); setBusy(false); }
  };
  return (
    <>
    <Modal open onClose={onClose} wide title={init._new ? 'Add employee' : self ? 'Edit my information' : `Edit ${init.name}`} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.name || !f.job_title} onClick={save}>Save</button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {self && <p className="rounded-lg bg-brand-50 p-3 text-sm text-slate-700 sm:col-span-2">You can update your contact and personal details. They also fill <b>My profile</b> and the details sent with your tickets. The greyed fields (name, employee ID, job title, category, e-mail, reporting line) are managed by the Administrator.</p>}
        <Field label="Name"><input className="input" disabled={self} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Employee ID" hint="Leave blank if not supplied."><input className="input" disabled={self} value={f.employee_code} onChange={(e) => setF({ ...f, employee_code: e.target.value })} /></Field>
        <Field label="Job title"><input list="titles" className="input" disabled={self} value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })} /><datalist id="titles">{titles.map((t) => <option key={t} value={t} />)}</datalist></Field>
        <Field label="Category"><select className="input" disabled={self} value={f.job_category} onChange={(e) => setF({ ...f, job_category: e.target.value as any })}>{Object.entries(CAT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Discipline"><input className="input" value={f.discipline} onChange={(e) => setF({ ...f, discipline: e.target.value })} /></Field>
        <Field label="Year (as shown on the chart)" hint={self ? 'Your graduation year if you have no education rows below.' : undefined}><input type="number" className="input" value={f.year_value} onChange={(e) => setF({ ...f, year_value: e.target.value as any })} /></Field>
        <Field label="Email" hint="Work e-mail. It becomes the sign-in name when a portal user is created for this person."><input type="email" className="input" disabled={self} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Mobile no."><input type="tel" className="input" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} /></Field>
        <Field label="Ext. no."><input className="input" value={f.ext} onChange={(e) => setF({ ...f, ext: e.target.value })} /></Field>
        <Field label="Birthday"><input type="date" className="input" value={f.birth_date} disabled={!hrLoaded} onChange={(e) => setF({ ...f, birth_date: e.target.value })} /></Field>
        <Field label="Gender"><select className="input" value={f.gender} disabled={!hrLoaded} onChange={(e) => setF({ ...f, gender: e.target.value })}><option value="">—</option><option>Male</option><option>Female</option></select></Field>
        <Field label="Job start date"><input type="date" className="input" value={f.job_start_date} disabled={!hrLoaded} onChange={(e) => setF({ ...f, job_start_date: e.target.value })} /></Field>
        <Field label="Team location"><input className="input" placeholder="NC / SV / Alex" value={f.team_location} onChange={(e) => setF({ ...f, team_location: e.target.value })} /></Field>
        <Field label="Reports to"><select className="input" disabled={self} value={f.reports_to} onChange={(e) => setF({ ...f, reports_to: e.target.value })}><option value="">(nobody — top of chart)</option>{data.employees.filter((e) => !blockedIds.has(e.id) && !isResigned(e)).map((e) => <option key={e.id} value={e.id}>{e.name} — {e.job_title}</option>)}</select></Field>
        <div className="flex items-center gap-4 sm:col-span-2">
          {preview ? <img src={preview} alt="Selected photo" className="h-24 w-24 rounded-xl object-cover ring-1 ring-slate-200" /> : <span className="flex h-24 w-24 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-400">No photo</span>}
          <Field label="Photo (optional)" hint="PNG, JPEG or WebP. It is resized automatically."><input type="file" accept="image/png,image/jpeg,image/webp" className="text-sm" onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ''; if (f) setCropNew(f); }} /></Field>
        </div>
        <div className="sm:col-span-2"><p className="label mb-1">Education</p>
          <div className="grid grid-cols-[1fr_1.4fr_1.4fr_5rem_7rem] gap-2 text-xs font-medium text-slate-500"><span>Degree</span><span>Major</span><span>University</span><span>Year</span><span>Certificate</span></div>
          {f.education.map((r, i) => { const d = docOf(r.cert_doc_id); return <div key={i} className="mt-1 grid grid-cols-[1fr_1.4fr_1.4fr_5rem_7rem] items-center gap-2">{(['degree', 'major', 'university', 'year'] as const).map((k) => <input key={k} className="input" aria-label={`${k} ${i + 1}`} value={r[k]} onChange={(e) => setF({ ...f, education: f.education.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />)}
            {d ? <span className="flex items-center gap-1"><a className="btn-secondary btn-sm" href={`/api/files/${d.attachment_id}`} target="_blank" rel="noopener noreferrer" title={d.filename}><FileDown size={14} />View</a><button type="button" className="btn-ghost btn-sm text-red-600" aria-label={`Remove certificate ${i + 1}`} onClick={async () => { await dropDoc(d.id); setF((x) => ({ ...x, education: x.education.map((y, j) => (j === i ? { ...y, cert_doc_id: null } : y)) })); }}><Trash2 size={14} /></button></span>
              : <button type="button" className="btn-secondary btn-sm" disabled={upBusy || !init.id} title={init.id ? 'Upload the degree certificate' : 'Save the employee first, then edit to upload'} onClick={() => askFile('edu', i)}><ImagePlus size={14} />Upload</button>}</div>; })}</div>
        <div className="sm:col-span-2 rounded-lg border border-slate-200 p-3"><p className="label mb-1">Other certificates</p>
          {others.length > 0 && <div className="grid grid-cols-[1.6fr_1.4fr_7rem_2rem] gap-2 text-xs font-medium text-slate-500"><span>Certificate name</span><span>Provider</span><span>Certificate</span><span /></div>}
          {others.map((r, i) => { const d = docOf(r.doc_id); return <div key={i} className="mt-1 grid grid-cols-[1.6fr_1.4fr_7rem_2rem] items-center gap-2">
            <input className="input" aria-label={`Certificate name ${i + 1}`} value={r.name} onChange={(e) => setOthers(others.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input className="input" aria-label={`Provider ${i + 1}`} value={r.provider} onChange={(e) => setOthers(others.map((x, j) => (j === i ? { ...x, provider: e.target.value } : x)))} />
            {d ? <a className="btn-secondary btn-sm" href={`/api/files/${d.attachment_id}`} target="_blank" rel="noopener noreferrer" title={d.filename}><FileDown size={14} />View</a>
              : <button type="button" className="btn-secondary btn-sm" disabled={upBusy || !init.id} title={init.id ? 'Upload the certificate' : 'Save the employee first, then edit to upload'} onClick={() => askFile('other', i)}><ImagePlus size={14} />Upload</button>}
            <button type="button" className="btn-ghost btn-sm text-red-600" aria-label={`Remove certificate ${i + 1}`} onClick={async () => { if (d) await dropDoc(d.id); setOthers(others.filter((_, j) => j !== i)); }}><Trash2 size={14} /></button></div>; })}
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => setOthers([...others, { name: '', provider: '', doc_id: null }])}><Plus size={14} />Add certificate</button>
          <div className="mt-4 border-t border-slate-200 pt-3"><p className="label mb-1">Employee documents <span className="font-normal text-slate-400">(National ID, passport … private to the Administrator)</span></p>
            {docs.filter((d) => ['National ID', 'Passport', 'Other'].includes(d.doc_type)).map((d) => <div key={d.id} className="flex items-center gap-2 py-1"><Badge tone="blue">{d.doc_type}</Badge><a className="min-w-0 flex-1 truncate text-brand-600 underline" href={`/api/files/${d.attachment_id}`} target="_blank" rel="noopener noreferrer">{d.filename}</a><span className="text-xs text-slate-400">{Math.max(1, Math.round(d.size_bytes / 1024))} KB</span>
              <button type="button" className="btn-ghost btn-sm text-red-600" aria-label={`Remove ${d.filename}`} onClick={() => dropDoc(d.id)}><Trash2 size={14} /></button></div>)}
            <div className="mt-1 flex flex-wrap items-center gap-2"><select className="input w-44" value={docType} onChange={(e) => setDocType(e.target.value)} aria-label="Document type">{['National ID', 'Passport', 'Other'].map((t) => <option key={t}>{t}</option>)}</select>
              <button type="button" className="btn-secondary btn-sm" disabled={upBusy || !init.id} title={init.id ? '' : 'Save the employee first, then edit to upload'} onClick={() => askFile('doc')}><ImagePlus size={14} />{upBusy ? 'Uploading…' : 'Upload document'}</button><span className="text-xs text-slate-400">PDF, Word or image, up to 4 MB</span></div></div>
          <input ref={fileIn} type="file" hidden accept=".pdf,.doc,.docx,image/png,image/jpeg,image/webp" onChange={(e) => { const f2 = e.target.files?.[0]; e.target.value = ''; if (f2) onFile(f2); }} /></div>
        {!self && <div className="sm:col-span-2"><Field label="Notes"><textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>}
      </div>
    </Modal>
    {cropNew && <ImageCropper file={cropNew} title="Crop photo" outWidth={600} aspects={[{ label: 'Square', value: 1 }]} onCancel={() => setCropNew(null)} onDone={(b, n) => { setPhoto(new File([b], n, { type: 'image/jpeg' })); setCropNew(null); }} />}
    </>
  );
}

/** Private details of one employee (Administrator and the employee himself): birthday, gender and job start date. Documents are managed in the Edit window. */
function EmployeeHr({ id }: { id: string }) {
  const [hr, setHr] = useState<{ birth_date: string | null; gender: string | null; job_start_date: string | null } | null>(null);
  useEffect(() => { setHr(null); api<any>(`/api/employees/${id}/hr`).then(setHr).catch(() => setHr(null)); }, [id]);
  if (!hr) return null;
  return <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 p-3 text-sm">{[['Birthday', hr.birth_date ? fmtDate(hr.birth_date) : '—'], ['Gender', hr.gender ?? '—'], ['Job start date', hr.job_start_date ? fmtDate(hr.job_start_date) : '—']].map(([k, v]) => <div key={k}><p className="label">{k}</p><p>{v}</p></div>)}</div>;
}
