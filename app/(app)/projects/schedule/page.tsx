'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarRange, Download, Image, Plus, Search } from 'lucide-react';
import { useApp } from '@/components/store';
import { Confirm, Empty, Field, PageHeader, Spinner, StatusBadge, useToast } from '@/components/ui';
import { Gantt, ZOOMS, type SpanScope } from '@/components/schedule/Gantt';
import { AddActivities, EditActivity, EditSub, ExportDialog, SpanDialog } from '@/components/schedule/Dialogs';
import { api, fmtDate, guardDownload, saveBlob, todayLocal } from '@/lib/client';
import { managerNames } from '@/lib/projectSort';
import { delayDays, groupRows, percentDone, rangeOf, statusOf, type Act, type Content, type Span, type Sub } from '@/lib/schedule';

interface Summary { project_id: string; activities: number; done: number; late: number; buildings: number; first_start: string | null; last_end: string | null }
interface Detail { project: { id: string; name: string; project_no: string | null }; stages: string[]; stages_from_scope: boolean; contents: Content[]; activities: Act[]; spans: Span[]; can_edit: boolean }

export default function SchedulePage() {
  const { me, data } = useApp(); const toast = useToast(); const [pid, setPid] = useState<string | null>(null); const [sum, setSum] = useState<Summary[] | null>(null);
  const [q, setQ] = useState(''); const [mine, setMine] = useState(true); const [only, setOnly] = useState(false);
  const loadSum = useCallback(async () => { try { setSum((await api<{ projects: Summary[] }>('/api/schedule/summary')).projects); } catch (e: any) { toast(e.message, 'err'); setSum([]); } }, [toast]);
  useEffect(() => { loadSum(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const by = useMemo(() => new Map((sum ?? []).map((s) => [s.project_id, s])), [sum]);
  const myIds = useMemo(() => new Set(data.assignments.filter((a) => a.employee_id === me.employee_id && (a.role === 'manager' || a.role === 'coordinator')).map((a) => a.project_id)), [data.assignments, me.employee_id]);
  const mgr = useMemo(() => managerNames(data.assignments, data.employees), [data.assignments, data.employees]);
  const canHaveMine = myIds.size > 0;
  const list = useMemo(() => { const t = q.trim().toLowerCase(); return data.projects.filter((p) => (!(mine && canHaveMine) || myIds.has(p.id)) && (!only || by.has(p.id)) && (!t || `${p.project_no ?? ''} ${p.name}`.toLowerCase().includes(t))).sort((a, b) => Number(by.has(b.id)) - Number(by.has(a.id)) || (a.project_no ?? a.name).localeCompare(b.project_no ?? b.name)); }, [data.projects, q, mine, only, canHaveMine, myIds, by]);
  if (pid) return <ProjectSchedule projectId={pid} onBack={() => { setPid(null); loadSum(); }} />;
  return (<div className="space-y-4">
    <PageHeader title="Time Schedule" subtitle="Planned and actual dates of the BIM activities of each project, building by building, as a bar chart. BIM Managers and BIM Coordinators build the schedule of their own projects." />
    <div className="card flex flex-wrap items-end gap-3 p-3">
      <Field label="Search"><div className="relative"><Search size={14} className="absolute left-2.5 top-3 text-slate-400" /><input className="input w-72 pl-8" placeholder="Project name or number…" value={q} onChange={(e) => setQ(e.target.value)} /></div></Field>
      {canHaveMine && <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />My projects only</label>}
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Only projects with a schedule</label>
      <span className="pb-2 text-sm text-slate-500">{list.length} projects</span></div>
    {!sum ? <Spinner /> : !list.length ? <Empty title="No project found" hint="Clear the search or the filters." /> :
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="p-2">Project</th><th className="p-2">BIM Manager</th><th className="p-2">Status</th><th className="p-2 text-right">Buildings</th><th className="p-2 text-right">Activities</th><th className="p-2">Done</th><th className="p-2 text-right">Past planned finish</th><th className="p-2">Planned span</th></tr></thead>
        <tbody>{list.map((p) => { const s = by.get(p.id); return <tr key={p.id} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" tabIndex={0} onClick={() => setPid(p.id)} onKeyDown={(e) => e.key === 'Enter' && setPid(p.id)}>
          <td className="p-2 font-medium text-brand-900">{p.project_no ? `${p.project_no} · ` : ''}{p.name}</td><td className="p-2 text-xs">{mgr.get(p.id) ?? ''}</td><td className="p-2"><StatusBadge status={p.status} /></td>
          <td className="p-2 text-right">{s?.buildings ?? 0}</td><td className="p-2 text-right">{s?.activities ?? 0}</td>
          <td className="p-2">{s ? <span className="flex items-center gap-2"><span className="flex h-2 w-24 overflow-hidden rounded-full bg-slate-200"><span className="bg-emerald-500" style={{ width: `${Math.round((s.done / s.activities) * 100)}%` }} /></span><span className="text-xs">{Math.round((s.done / s.activities) * 100)}%</span></span> : <span className="text-xs text-slate-400">No schedule yet</span>}</td>
          <td className={`p-2 text-right ${s?.late ? 'font-semibold text-red-600' : ''}`}>{s?.late ?? ''}</td><td className="whitespace-nowrap p-2 text-xs">{s?.first_start && s.last_end ? `${fmtDate(s.first_start)} to ${fmtDate(s.last_end)}` : ''}</td></tr>; })}</tbody></table></div>}
  </div>);
}

function ProjectSchedule({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const toast = useToast(); const [d, setD] = useState<Detail | null>(null); const [zoom, setZoom] = useState('Month'); const [add, setAdd] = useState(false); const [edit, setEdit] = useState<Act | null>(null); const [exp, setExp] = useState(false); const [sp, setSp] = useState<SpanScope | null>(null); const [editSub, setEditSub] = useState<{ act: Act; sub: Sub } | null>(null); const [rm, setRm] = useState<{ cid: string; stage: string | null; label: string } | null>(null); const today = todayLocal();
  const load = useCallback(async () => { const r = await api<Detail>(`/api/projects/${projectId}/schedule`); setD(r); }, [projectId]);
  useEffect(() => { load().catch((e) => { toast(e.message, 'err'); onBack(); }); }, [load]);   // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => (d ? groupRows(d.activities, d.contents) : []), [d]);
  if (!d) return <Spinner />;
  const rng = rangeOf(d.activities); const late = d.activities.filter((a) => delayDays(a, today) > 0).length; const done = percentDone(d.activities);
  const nameOf = (id: string) => d.contents.find((c) => c.id === id)?.name ?? '';
  const exportCsv = () => { try { guardDownload(); const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [['Building', 'Stage', 'Activity', 'Discipline', 'Planned start', 'Planned finish', 'Actual start', 'Actual finish', 'Status', 'Days late', 'Note'], ...groups.flatMap((g) => g.stages.flatMap((s) => s.acts.flatMap((a) => [[g.content.name, a.stage, a.activity, '', a.planned_start, a.planned_end, a.actual_start, a.actual_end, statusOf(a, today), delayDays(a, today) || '', a.note], ...(a.subs ?? []).map((x) => [g.content.name, a.stage, a.activity, x.discipline, x.planned_start, x.planned_end, x.actual_start, x.actual_end, statusOf(x, today), delayDays(x, today) || '', x.note])])))];
    saveBlob(new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `time-schedule-${d.project.project_no ?? 'project'}-${today}.csv`); } catch (e: any) { toast(e.message, 'err'); } };
  return (<div className="space-y-3">
    <button className="btn-ghost btn-sm" onClick={onBack}><ArrowLeft size={14} />All projects</button>
    <PageHeader title={`Time Schedule · ${d.project.project_no ? d.project.project_no + ' · ' : ''}${d.project.name}`} subtitle={d.can_edit ? 'Add the activities of each building, then click an activity to enter its planned and actual dates.' : 'Read only. The schedule is kept by the project’s BIM Manager and BIM Coordinators.'} />
    <div className="flex flex-wrap items-center gap-3">
      {d.can_edit && <button className="btn-primary" onClick={() => setAdd(true)}><Plus size={15} />Add activities</button>}
      <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm" role="group" aria-label="Scale">{Object.keys(ZOOMS).map((z) => <button key={z} aria-pressed={zoom === z} className={`rounded-md px-3 py-1 ${zoom === z ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`} onClick={() => setZoom(z)}>{z}</button>)}</div>
      <span className="text-sm text-slate-600">{d.activities.length} activities · {done}% done{late ? <> · <b className="text-red-600">{late} past planned finish</b></> : ''}{rng ? ` · ${fmtDate(rng.min)} to ${fmtDate(rng.max)}` : ''}</span>
      {d.activities.length > 0 && <div className="ml-auto flex gap-2"><button className="btn-secondary btn-sm" onClick={() => setExp(true)}><Image size={14} />Export image / PDF</button><button className="btn-secondary btn-sm" onClick={exportCsv}><Download size={14} />Export CSV</button></div>}</div>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legend"><span className="flex items-center gap-1.5"><span className="h-2.5 w-6 rounded-sm border border-sky-500 bg-sky-300" />Planned</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-6 rounded-sm border border-emerald-700 bg-emerald-500" />Actual</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-6 rounded-sm border border-red-700 bg-red-500" />Actual, past the planned finish</span><span className="flex items-center gap-1.5"><span className="h-3 w-px bg-red-500" />Today</span></div>
    {!d.activities.length ? <Empty title="No activities yet" hint={d.can_edit ? 'Use “Add activities”: choose the buildings, the stages of the project scope and the activities (Squad check, DC Review, TRC Review, BIM Review, Client Submission or your own).' : 'The BIM Manager has not built the schedule of this project yet.'} action={d.can_edit ? <button className="btn-primary" onClick={() => setAdd(true)}><CalendarRange size={15} />Add activities</button> : undefined} /> :
      <Gantt groups={groups} spans={d.spans ?? []} projectName={d.project.name} ppd={ZOOMS[zoom]} today={today} canEdit={d.can_edit} onEdit={setEdit} onEditSub={(act, sub) => setEditSub({ act, sub })} onSpan={setSp} onRemove={(cid, stage, label) => setRm({ cid, stage, label })} />}
    {exp && <ExportDialog groups={groups} spans={d.spans ?? []} projectName={`${d.project.project_no ? d.project.project_no + ' · ' : ''}${d.project.name}`} today={today} onClose={() => setExp(false)} />}
    {sp && <SpanDialog key={`${sp.content_id}|${sp.stage}`} projectId={projectId} scope={sp} current={(d.spans ?? []).find((x) => x.content_id === sp.content_id && x.stage === sp.stage)} onClose={() => setSp(null)} onDone={load} />}
    {add && <AddActivities projectId={projectId} contents={d.contents} stages={d.stages} fromScope={d.stages_from_scope} existing={d.activities} onClose={() => setAdd(false)} onDone={load} />}
    {editSub && <EditSub key={editSub.sub.id} projectId={projectId} act={editSub.act} sub={editSub.sub} building={nameOf(editSub.act.content_id)} onClose={() => setEditSub(null)} onDone={load} />}
    {edit && <EditActivity key={edit.id} projectId={projectId} act={edit} building={nameOf(edit.content_id)} onClose={() => setEdit(null)} onDone={load} />}
    <Confirm open={!!rm} title="Remove activities" message={`Remove all activities of ${rm?.label ?? ''} from the schedule, with their dates?`} confirmLabel="Remove" danger onClose={() => setRm(null)} onConfirm={async () => { const x = rm!; setRm(null); try { await api(`/api/projects/${projectId}/schedule?content_id=${x.cid}${x.stage ? `&stage=${encodeURIComponent(x.stage)}` : ''}`, { method: 'DELETE' }); toast('Removed'); await load(); } catch (e: any) { toast(e.message, 'err'); } }} />
  </div>);
}
