'use client';
import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { SpanScope } from '@/components/schedule/Gantt';
import { Confirm, Field, Modal, useToast } from '@/components/ui';
import { api, fmtDate, guardDownload, saveBlob } from '@/lib/client';
import { SCHEDULE_ACTIVITIES, SCHEDULE_DISCIPLINES, buildNew, cleanDisciplines, cleanName, datesError, dateOk, durationDays, finishFrom, flatRows, type Span, type Sub, type Act, type Content, type ExportLevel, type Group } from '@/lib/schedule';

const Check = ({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) => <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span>{sub && <span className="text-xs text-slate-400">{sub}</span>}</label>;
const toggle = (list: string[], v: string, on: boolean) => (on ? [...new Set([...list, v])] : list.filter((x) => x !== v));

/** Ticks for the usual disciplines plus the ones typed in ("other"). */
function DisciplinePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(''); const extra = value.filter((v) => !(SCHEDULE_DISCIPLINES as readonly string[]).includes(v));
  const add = () => { const n = cleanDisciplines([...value, text]); if (text.trim()) onChange(n); setText(''); };
  return (<div className="rounded-lg border border-slate-200 p-1"><div className="grid gap-x-2 sm:grid-cols-2">{SCHEDULE_DISCIPLINES.map((d) => <Check key={d} checked={value.includes(d)} onChange={(v) => onChange(toggle(value, d, v))} label={d} />)}</div>
    {extra.map((c) => <div key={c} className="flex items-center gap-2 px-1 py-1 text-sm"><span className="flex-1">{c}</span><span className="text-xs text-slate-400">other</span><button type="button" className="btn-ghost btn-sm" aria-label={`Remove ${c}`} onClick={() => onChange(value.filter((x) => x !== c))}><X size={13} /></button></div>)}
    <div className="mt-1 flex gap-2"><input className="input" value={text} maxLength={60} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="Other discipline…" aria-label="Other discipline" /><button type="button" className="btn-secondary btn-sm" onClick={add}>Add</button></div></div>);
}

/** Add activities: tick the buildings, the stages of the project scope and the activities (the usual five, plus your own). */
export function AddActivities({ projectId, contents, stages, fromScope, existing, onClose, onDone }: { projectId: string; contents: Content[]; stages: string[]; fromScope: boolean; existing: Act[]; onClose: () => void; onDone: () => Promise<void> | void }) {
  const toast = useToast(); const [cs, setCs] = useState<string[]>([]); const [ss, setSs] = useState<string[]>([]); const [as, setAs] = useState<string[]>([]); const [custom, setCustom] = useState<string[]>([]); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [disc, setDisc] = useState<string[]>([]);
  const plan = useMemo(() => buildNew(existing, { content_ids: cs, stages: ss, activities: as, custom, disciplines: disc }), [existing, cs, ss, as, custom, disc]);
  const addCustom = () => { const n = cleanName(text); if (!n) return; if (!custom.some((c) => c.toLowerCase() === n.toLowerCase()) && !SCHEDULE_ACTIVITIES.some((a) => a.toLowerCase() === n.toLowerCase())) setCustom([...custom, n]); else if (SCHEDULE_ACTIVITIES.some((a) => a.toLowerCase() === n.toLowerCase())) setAs((x) => [...new Set([...x, SCHEDULE_ACTIVITIES.find((a) => a.toLowerCase() === n.toLowerCase())!])]); setText(''); };
  const save = async () => { setBusy(true); try { const r = await api<{ added: number; skipped: number }>(`/api/projects/${projectId}/schedule`, { body: { content_ids: cs, stages: ss, activities: as, custom, disciplines: disc } }); toast(`${r.added} activities added${r.skipped ? ` (${r.skipped} already existed)` : ''}. Click an activity to enter its dates.`); await onDone(); onClose(); } catch (e: any) { toast(e.message, 'err'); setBusy(false); } };
  const allSel = <button type="button" className="text-xs text-brand-700 underline" onClick={() => setCs(cs.length === contents.length ? [] : contents.map((c) => c.id))}>{cs.length === contents.length ? 'Clear' : 'Select all'}</button>;
  return (<Modal open onClose={onClose} wide title="Add activities" footer={<><span className="mr-auto text-sm text-slate-600">{plan.error && (cs.length || ss.length || as.length || custom.length) ? plan.error : plan.rows.length ? `${plan.rows.length} activities will be added${plan.skipped ? ` (${plan.skipped} already exist)` : ''}` : ''}</span><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !!plan.error} onClick={save}>Add {plan.rows.length || ''} activities</button></>}>
    <div className="grid gap-4 md:grid-cols-3">
      <section><div className="mb-1 flex items-center justify-between"><p className="label">1. Buildings</p>{contents.length > 1 && allSel}</div>
        {!contents.length ? <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">This project has no buildings yet. Add them first in the project’s Contents (Projects Portfolio, open the project).</p> : <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 p-1">{contents.map((c) => <Check key={c.id} checked={cs.includes(c.id)} onChange={(v) => setCs(toggle(cs, c.id, v))} label={c.name} sub={c.kind} />)}</div>}</section>
      <section><p className="label mb-1">2. Stages</p><div className="rounded-lg border border-slate-200 p-1">{stages.map((s) => <Check key={s} checked={ss.includes(s)} onChange={(v) => setSs(toggle(ss, s, v))} label={s} />)}</div>
        <p className="mt-1 text-xs text-slate-500">{fromScope ? 'The stages in the scope of this project.' : 'This project has no stages in its scope yet, so the usual ones are listed. Set them in the project details.'}</p></section>
      <section><p className="label mb-1">3. Activities under each stage</p><div className="rounded-lg border border-slate-200 p-1">{SCHEDULE_ACTIVITIES.map((a) => <Check key={a} checked={as.includes(a)} onChange={(v) => setAs(toggle(as, a, v))} label={a} />)}
        {custom.map((c) => <div key={c} className="flex items-center gap-2 px-1 py-1 text-sm"><span className="flex-1">{c}</span><span className="text-xs text-slate-400">other</span><button className="btn-ghost btn-sm" aria-label={`Remove ${c}`} onClick={() => setCustom(custom.filter((x) => x !== c))}><X size={13} /></button></div>)}</div>
        <div className="mt-2 flex gap-2"><input className="input" value={text} maxLength={120} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} placeholder="Other activity…" aria-label="Other activity" /><button type="button" className="btn-secondary btn-sm" disabled={!text.trim()} onClick={addCustom}><Plus size={14} />Add</button></div></section>
    </div>
    <section className="mt-4"><p className="label mb-1">4. Disciplines under each activity (optional)</p><DisciplinePicker value={disc} onChange={setDisc} /><p className="mt-1 text-xs text-slate-500">Each ticked discipline becomes a sub-activity under every activity created now, with its own planned and actual dates. Click an activity to add or remove disciplines later; click a discipline to enter its dates.</p></section></Modal>);
}

/** Dates and note of one activity. */
export function EditActivity({ projectId, act, building, onClose, onDone }: { projectId: string; act: Act; building: string; onClose: () => void; onDone: () => Promise<void> | void }) {
  const toast = useToast(); const [f, setF] = useState({ planned_start: act.planned_start ?? '', planned_end: act.planned_end ?? '', actual_start: act.actual_start ?? '', actual_end: act.actual_end ?? '', note: act.note ?? '', activity: act.activity }); const [disc, setDisc] = useState<string[]>((act.subs ?? []).map((x) => x.discipline)); const [busy, setBusy] = useState(false); const [del, setDel] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v })); const bad = datesError({ planned_start: f.planned_start || null, planned_end: f.planned_end || null, actual_start: f.actual_start || null, actual_end: f.actual_end || null });
  const save = async () => { setBusy(true); try { await api(`/api/projects/${projectId}/schedule/${act.id}`, { method: 'PUT', body: { planned_start: f.planned_start || null, planned_end: f.planned_end || null, actual_start: f.actual_start || null, actual_end: f.actual_end || null, note: f.note.trim() || null, disciplines: disc, ...(act.is_custom ? { activity: f.activity } : {}) } }); toast('Saved'); await onDone(); onClose(); } catch (e: any) { toast(e.message, 'err'); setBusy(false); } };
  const D = ({ k, label }: { k: 'planned_start' | 'planned_end' | 'actual_start' | 'actual_end'; label: string }) => <Field label={label}><div className="flex gap-1"><input type="date" className="input" value={f[k]} onChange={(e) => set(k, e.target.value)} />{f[k] && <button type="button" className="btn-ghost btn-sm" aria-label={`Clear ${label}`} onClick={() => set(k, '')}><X size={13} /></button>}</div></Field>;
  return (<Modal open onClose={onClose} title={`${act.activity} · ${building} · ${act.stage}`} footer={<><button className="btn-danger mr-auto" onClick={() => setDel(true)}>Delete</button><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !!bad} onClick={save}>Save</button></>}>
    <div className="space-y-3">{act.is_custom && <Field label="Activity name"><input className="input" value={f.activity} maxLength={120} onChange={(e) => set('activity', e.target.value)} /></Field>}
      <div className="grid gap-3 sm:grid-cols-2"><D k="planned_start" label="Planned start" /><D k="planned_end" label="Planned finish" /><D k="actual_start" label="Actual start" /><D k="actual_end" label="Actual finish" /></div>
      <div><p className="label mb-1">Disciplines (sub-activities)</p><DisciplinePicker value={disc} onChange={setDisc} /><p className="mt-1 text-xs text-slate-500">Unticking a discipline removes its sub-activity and its dates.</p></div>
      {bad && <p role="alert" className="text-sm text-red-600">{bad}</p>}<Field label="Note (optional)"><textarea className="input min-h-[60px]" maxLength={1000} value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
      <p className="text-xs text-slate-500">Leave “Actual finish” empty while the activity is open. Dates can be left empty and entered later.</p></div>
    <Confirm open={del} title="Delete activity" message={`Delete “${act.activity}” (${building}, ${act.stage}) from the schedule?`} confirmLabel="Delete" danger onClose={() => setDel(false)} onConfirm={async () => { setDel(false); try { await api(`/api/projects/${projectId}/schedule/${act.id}`, { method: 'DELETE' }); toast('Deleted'); await onDone(); onClose(); } catch (e: any) { toast(e.message, 'err'); } }} />
  </Modal>);
}

/** Export the chart as an image (PNG) or a PDF: choose the detail level (buildings only, buildings and stages, or every activity) and which buildings and stages. */
export function ExportDialog({ groups, spans, projectName, today, onClose }: { groups: Group[]; spans: Span[]; projectName: string; today: string; onClose: () => void }) {
  const toast = useToast(); const [fmt, setFmt] = useState<'png' | 'pdf'>('pdf'); const [level, setLevel] = useState<ExportLevel>('activities'); const [cs, setCs] = useState<string[]>(groups.map((g) => g.content.id));
  const stageList = useMemo(() => [...new Set(groups.flatMap((g) => g.stages.map((s) => s.stage)))], [groups]); const [ss, setSs] = useState<string[]>(stageList); const [busy, setBusy] = useState(false);
  const rows = useMemo(() => flatRows(groups, { level, content_ids: cs, stages: ss, today, spans, project: projectName }), [groups, level, cs, ss, today, spans, projectName]);
  const go = async () => {
    setBusy(true);
    try {
      guardDownload(); const { planChart, schedulePng, schedulePdf } = await import('@/lib/scheduleExport');
      const sub = `${level === 'buildings' ? 'Buildings' : level === 'stages' ? 'Buildings and stages' : 'Buildings, stages and activities'} · printed ${fmtDate(today)}`;
      const plan = planChart(rows, `Time Schedule · ${projectName}`, sub, today); if (!plan) { toast('Nothing to export: select at least one building and one stage', 'err'); setBusy(false); return; }
      const blob = fmt === 'png' ? await schedulePng(plan) : await schedulePdf(plan); saveBlob(blob, `time-schedule-${projectName.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'project'}-${today}.${fmt}`); toast(fmt === 'png' ? 'Image saved' : 'PDF saved'); onClose();
    } catch (e: any) { toast(e.message || 'Export failed', 'err'); setBusy(false); }
  };
  const radio = (v: ExportLevel, label: string, hint: string) => <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50"><input type="radio" name="level" className="mt-1" checked={level === v} onChange={() => setLevel(v)} /><span><b>{label}</b><span className="block text-xs text-slate-500">{hint}</span></span></label>;
  return (<Modal open onClose={onClose} wide title="Export the time schedule" footer={<><span className="mr-auto text-sm text-slate-600">{rows.length ? `${rows.length} rows` : 'Nothing selected'}</span><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !rows.length} onClick={go}>{busy ? 'Preparing…' : `Export ${fmt === 'png' ? 'image (PNG)' : 'PDF'}`}</button></>}>
    <div className="grid gap-4 md:grid-cols-3">
      <section><p className="label mb-1">File</p><div className="rounded-lg border border-slate-200 p-1"><label className="flex items-center gap-2 px-1 py-1 text-sm"><input type="radio" name="fmt" checked={fmt === 'pdf'} onChange={() => setFmt('pdf')} />PDF (A3 landscape, several pages if long)</label><label className="flex items-center gap-2 px-1 py-1 text-sm"><input type="radio" name="fmt" checked={fmt === 'png'} onChange={() => setFmt('png')} />Image (PNG)</label></div>
        <p className="label mb-1 mt-3">Show</p><div className="rounded-lg border border-slate-200 p-1">{radio('buildings', 'Buildings only', 'One bar per building')}{radio('stages', 'Buildings and stages', 'A bar for each stage of each building')}{radio('activities', 'Every activity', 'Buildings, stages and all their activities')}</div></section>
      <section><div className="mb-1 flex items-center justify-between"><p className="label">Buildings</p><button type="button" className="text-xs text-brand-700 underline" onClick={() => setCs(cs.length === groups.length ? [] : groups.map((g) => g.content.id))}>{cs.length === groups.length ? 'Clear' : 'Select all'}</button></div>
        <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 p-1">{groups.map((g) => <Check key={g.content.id} checked={cs.includes(g.content.id)} onChange={(v) => setCs(toggle(cs, g.content.id, v))} label={g.content.name} sub={`${g.acts.length}`} />)}</div></section>
      <section><div className="mb-1 flex items-center justify-between"><p className="label">Stages</p><button type="button" className="text-xs text-brand-700 underline" onClick={() => setSs(ss.length === stageList.length ? [] : stageList)}>{ss.length === stageList.length ? 'Clear' : 'Select all'}</button></div>
        <div className="max-h-64 overflow-auto rounded-lg border border-slate-200 p-1">{stageList.map((s) => <Check key={s} checked={ss.includes(s)} onChange={(v) => setSs(toggle(ss, s, v))} label={s} />)}</div></section>
    </div></Modal>);
}

/** Planned duration of the project, a building or a stage: start plus a number of days, or start and finish. */
export function SpanDialog({ projectId, scope, current, onClose, onDone }: { projectId: string; scope: SpanScope; current?: Span; onClose: () => void; onDone: () => Promise<void> | void }) {
  const toast = useToast(); const [start, setStart] = useState(current?.planned_start ?? ''); const [end, setEnd] = useState(current?.planned_end ?? ''); const [days, setDays] = useState(current ? String(durationDays(current.planned_start, current.planned_end)) : ''); const [busy, setBusy] = useState(false);
  const bad = start && end && !dateOk(start) ? 'Enter a valid start' : start && end && end < start ? 'The finish is before the start' : null;
  const onStart = (v: string) => { setStart(v); const n = Number(days); if (dateOk(v) && n >= 1) setEnd(finishFrom(v, n)); };
  const onDays = (v: string) => { setDays(v.replace(/\D/g, '').slice(0, 5)); const n = Number(v); if (dateOk(start) && n >= 1) setEnd(finishFrom(start, n)); };
  const onEnd = (v: string) => { setEnd(v); const n = durationDays(start || null, v || null); if (n && n > 0) setDays(String(n)); };
  const call = async (body: object, msg: string) => { setBusy(true); try { await api(`/api/projects/${projectId}/schedule/spans`, { method: 'PUT', body: { content_id: scope.content_id, stage: scope.stage, ...body } }); toast(msg); await onDone(); onClose(); } catch (e: any) { toast(e.message, 'err'); setBusy(false); } };
  return (<Modal open onClose={onClose} title={`Planned duration · ${scope.label}`} footer={<>{current && <button className="btn-danger mr-auto" disabled={busy} onClick={() => call({ clear: true }, 'Duration cleared')}>Clear</button>}<button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !start || !end || !!bad} onClick={() => call({ planned_start: start, planned_end: end }, 'Duration saved')}>Save</button></>}>
    <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-3"><Field label="Start"><input type="date" className="input" value={start} onChange={(e) => onStart(e.target.value)} /></Field><Field label="Duration (days)"><input inputMode="numeric" className="input" value={days} onChange={(e) => onDays(e.target.value)} placeholder="e.g. 90" /></Field><Field label="Finish"><input type="date" className="input" value={end} onChange={(e) => onEnd(e.target.value)} /></Field></div>
      {bad && <p role="alert" className="text-sm text-red-600">{bad}</p>}
      <p className="text-xs text-slate-500">Calendar days, the start day counted. Enter the start with either the number of days or the finish; the other one follows. It is drawn as an outlined bar around the activities, and a red “+n” shows when the activities run past it.</p></div></Modal>);
}

/** Dates and note of one discipline (sub-activity) of an activity. */
export function EditSub({ projectId, act, sub, building, onClose, onDone }: { projectId: string; act: Act; sub: Sub; building: string; onClose: () => void; onDone: () => Promise<void> | void }) {
  const toast = useToast(); const [f, setF] = useState({ planned_start: sub.planned_start ?? '', planned_end: sub.planned_end ?? '', actual_start: sub.actual_start ?? '', actual_end: sub.actual_end ?? '', note: sub.note ?? '' }); const [busy, setBusy] = useState(false); const [del, setDel] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v })); const bad = datesError({ planned_start: f.planned_start || null, planned_end: f.planned_end || null, actual_start: f.actual_start || null, actual_end: f.actual_end || null });
  const url = `/api/projects/${projectId}/schedule/${act.id}/subs/${sub.id}`;
  const save = async () => { setBusy(true); try { await api(url, { method: 'PUT', body: { planned_start: f.planned_start || null, planned_end: f.planned_end || null, actual_start: f.actual_start || null, actual_end: f.actual_end || null, note: f.note.trim() || null } }); toast('Saved'); await onDone(); onClose(); } catch (e: any) { toast(e.message, 'err'); setBusy(false); } };
  const days = durationDays(f.planned_start || null, f.planned_end || null);
  const D = ({ k, label }: { k: 'planned_start' | 'planned_end' | 'actual_start' | 'actual_end'; label: string }) => <Field label={label}><div className="flex gap-1"><input type="date" className="input" value={f[k]} onChange={(e) => set(k, e.target.value)} />{f[k] && <button type="button" className="btn-ghost btn-sm" aria-label={`Clear ${label}`} onClick={() => set(k, '')}><X size={13} /></button>}</div></Field>;
  return (<Modal open onClose={onClose} title={`${sub.discipline} · ${act.activity} · ${building} · ${act.stage}`} footer={<><button className="btn-danger mr-auto" onClick={() => setDel(true)}>Remove discipline</button><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !!bad} onClick={save}>Save</button></>}>
    <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><D k="planned_start" label="Planned start" /><D k="planned_end" label="Planned finish" /><D k="actual_start" label="Actual start" /><D k="actual_end" label="Actual finish" /></div>
      {days ? <p className="text-sm text-slate-600">Planned duration: <b>{days} days</b></p> : null}
      {bad && <p role="alert" className="text-sm text-red-600">{bad}</p>}<Field label="Note (optional)"><textarea className="input min-h-[60px]" maxLength={1000} value={f.note} onChange={(e) => set('note', e.target.value)} /></Field></div>
    <Confirm open={del} title="Remove discipline" message={`Remove “${sub.discipline}” from ${act.activity} (${building}, ${act.stage}), with its dates?`} confirmLabel="Remove" danger onClose={() => setDel(false)} onConfirm={async () => { setDel(false); try { await api(url, { method: 'DELETE' }); toast('Removed'); await onDone(); onClose(); } catch (e: any) { toast(e.message, 'err'); } }} />
  </Modal>);
}
