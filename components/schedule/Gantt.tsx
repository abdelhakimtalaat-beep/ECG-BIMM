'use client';
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Clock, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui';
import { SSTATUS_TONE, addDays, barBox, dayNum, dayTicks, delayDays, durationDays, monthTicks, overrunDays, percentDone, rangeOf, spanKey, spanMap, statusOf, type Act, type Group, type Span, type Sub } from '@/lib/schedule';

const LEFT = 420; const ROW = 40; const DAYPPD = 16;   /* from this many pixels per day the header shows every day */
export interface SpanScope { content_id: string | null; stage: string | null; label: string }
const fmt = (d: string | null) => { if (!d) return '–'; const [y, m, dd] = d.split('-'); return `${dd}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]}-${y.slice(2)}`; };
export const ZOOMS: Record<string, number> = { Quarter: 1.5, Month: 4, Week: 10, Day: 26 };

/** Gantt chart: building > stage > activity. Light blue = planned, green = actual (red when it ran past the planned finish). */
export function Gantt({ groups, spans, projectName, ppd, today, canEdit, onEdit, onEditSub, onSpan, onRemove }: { groups: Group[]; spans: Span[]; projectName: string; ppd: number; today: string; canEdit: boolean; onEdit: (a: Act) => void; onEditSub: (a: Act, s: Sub) => void; onSpan: (s: SpanScope) => void; onRemove: (content_id: string, stage: string | null, label: string) => void }) {
  const sm = useMemo(() => spanMap(spans), [spans]); const dayMode = ppd >= DAYPPD; const HEAD = dayMode ? 48 : 30;
  const [shut, setShut] = useState<Set<string>>(new Set());
  const all = useMemo(() => groups.flatMap((g) => g.acts), [groups]);
  const rng = useMemo(() => { const r = rangeOf([...all, ...spans.map((x) => ({ planned_start: x.planned_start, planned_end: x.planned_end, actual_start: null, actual_end: null }))]); const lo = r ? (today < r.min ? today : r.min) : addDays(today, -15); const hi = r ? (today > r.max ? today : r.max) : addDays(today, 90); return { min: addDays(lo, -7), max: addDays(hi, 21) }; }, [all, spans, today]);
  const width = (dayNum(rng.max) - dayNum(rng.min) + 1) * ppd; const months = useMemo(() => monthTicks(rng.min, rng.max, ppd), [rng, ppd]);
  const toggle = (k: string) => setShut((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const shutBuildings = () => setShut(new Set(groups.map((g) => 'b' + g.content.id)));
  const shutStages = () => setShut(new Set(groups.flatMap((g) => g.stages.map((st) => 'b' + g.content.id + '|' + st.stage))));
  const days = useMemo(() => (dayMode ? dayTicks(rng.min, rng.max, ppd) : []), [dayMode, rng, ppd]);
  const shutActs = () => setShut(new Set(groups.flatMap((g) => g.acts.filter((a) => a.subs?.length).map((a) => 'a' + a.id))));
  const todayLeft = (dayNum(today) - dayNum(rng.min)) * ppd + ppd / 2;
  /* the duration button of a project / building / stage row, and the outlined bar of its duration */
  const durBtn = (sc: SpanScope, sp: Span | undefined, acts: Act[]) => { const n = sp ? durationDays(sp.planned_start, sp.planned_end) : null; const over = overrunDays(sp, acts);
    const txt = sp ? `${n} d` : 'Duration'; const tip = sp ? `Planned duration ${fmt(sp.planned_start)} to ${fmt(sp.planned_end)} (${n} days)${over ? `. Activities run ${over} days past it.` : ''}` : 'Set the planned duration';
    if (!canEdit && !sp) return null;
    return <button type="button" disabled={!canEdit} className={`flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${over ? 'border-red-300 bg-red-50 text-red-700' : sp ? 'border-brand-200 bg-white text-brand-800' : 'border-dashed border-slate-300 text-slate-500 hover:bg-white'} disabled:cursor-default`} title={tip} aria-label={`${sc.label}: ${tip}`} onClick={() => onSpan(sc)}><Clock size={11} />{txt}{over > 0 && <b>+{over}</b>}</button>; };
  const spanBar = (sp: Span | undefined, top: number, h: number) => { if (!sp) return null; const b = barBox(sp.planned_start, sp.planned_end, rng.min, ppd); return b ? <div className="absolute rounded-sm border-2 border-brand-700 bg-brand-100/40" style={{ left: b.left, width: b.width, top, height: h }} title={`Planned duration ${fmt(sp.planned_start)} to ${fmt(sp.planned_end)} (${durationDays(sp.planned_start, sp.planned_end)} days)`} /> : null; };
  const Bars = ({ a, small }: { a: Pick<Act, 'planned_start' | 'planned_end' | 'actual_start' | 'actual_end'>; small?: boolean }) => { const p = barBox(a.planned_start, a.planned_end, rng.min, ppd), r = barBox(a.actual_start, a.actual_end ?? (a.actual_start ? today : null), rng.min, ppd); const late = delayDays(a, today) > 0;
    return <div className="relative h-full" style={{ width }}>
      {p && <div className="absolute rounded-sm border border-sky-500 bg-sky-300" style={{ left: p.left, width: p.width, top: small ? 4 : 6, height: small ? 9 : 11 }} title={`Planned ${fmt(a.planned_start)} to ${fmt(a.planned_end)}`} />}
      {r && <div className={`absolute rounded-sm border ${late ? 'border-red-700 bg-red-500' : 'border-emerald-700 bg-emerald-500'} ${a.actual_end ? '' : 'opacity-80'}`} style={{ left: r.left, width: r.width, top: small ? 16 : 22, height: small ? 9 : 11 }} title={`Actual ${fmt(a.actual_start)} to ${a.actual_end ? fmt(a.actual_end) : 'in progress'}`} />}
    </div>; };
  if (!groups.length) return null;
  return (<div>
    <div className="mb-2 flex flex-wrap gap-2 text-sm" role="group" aria-label="Collapse or expand">
      <button className="btn-secondary btn-sm" onClick={shutBuildings}>Collapse all</button>
      <button className="btn-secondary btn-sm" onClick={shutStages}>Collapse stages</button>
      <button className="btn-secondary btn-sm" onClick={shutActs}>Collapse activities</button>
      <button className="btn-secondary btn-sm" onClick={() => setShut(new Set())}>Expand all</button></div>
  <div className="card overflow-auto" style={{ maxHeight: '70vh' }} role="region" aria-label="Time schedule chart" tabIndex={0}>
    <div className="relative" style={{ width: LEFT + width }}>
      {/* month header */}
      <div className="sticky top-0 z-30 flex border-b border-slate-300 bg-slate-100" style={{ height: HEAD }}>
        <div className="sticky left-0 z-40 flex shrink-0 items-center gap-0 border-r border-slate-300 bg-slate-100 text-[11px] font-semibold text-slate-600" style={{ width: LEFT }}><span className="w-[190px] px-2">Building / stage / activity</span><span className="w-[100px] px-1">Planned</span><span className="w-[100px] px-1">Actual</span><span className="px-1">Status</span></div>
        <div className="relative shrink-0" style={{ width }}>{months.map((m) => <div key={m.label + m.left} className="absolute top-0 flex items-center border-l border-slate-300 px-1 text-[11px] font-medium text-slate-600" style={{ left: m.left, width: m.width, height: dayMode ? 24 : '100%' }}><span className="truncate">{m.width > 36 ? m.label : ''}</span></div>)}
          {dayMode && days.map((d) => <div key={'d' + d.left} className={`absolute flex items-center justify-center border-l border-t border-slate-300 text-[10px] ${d.weekend ? 'bg-amber-100 text-amber-800' : 'text-slate-600'}`} style={{ left: d.left, width: ppd, top: 24, height: HEAD - 24 }}>{d.label}</div>)}</div></div>
      {/* month lines and today line, drawn once behind every row */}
      <div className="pointer-events-none absolute z-[1]" style={{ left: LEFT, top: HEAD, bottom: 0, width }} aria-hidden>
        {dayMode && days.filter((d) => d.weekend).map((d) => <div key={'w' + d.left} className="absolute bottom-0 top-0 bg-amber-50/70" style={{ left: d.left, width: ppd }} />)}
        {months.map((m) => <div key={'l' + m.left} className="absolute bottom-0 top-0 border-l border-slate-300" style={{ left: m.left }} />)}
        <div className="absolute bottom-0 top-0 w-px bg-red-500" style={{ left: todayLeft }} title={`Today ${fmt(today)}`} /></div>
      {(() => { const sp = sm.get(spanKey(null, null)); const r = rangeOf(all); const b = r ? barBox(r.min, r.max, rng.min, ppd) : null;
        return <div className="flex border-b border-slate-300 bg-brand-100" style={{ height: ROW - 4 }}>
          <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-slate-300 bg-brand-100 px-2" style={{ width: LEFT }}><span className="min-w-0 flex-1 truncate text-sm font-bold text-brand-900" title={projectName}>Project · {projectName}</span><span className="shrink-0 text-xs text-slate-600">{all.length} activities · {percentDone(all)}% done</span>{durBtn({ content_id: null, stage: null, label: 'Project' }, sp, all)}</div>
          <div className="relative shrink-0" style={{ width }}>{spanBar(sp, 6, 22)}{b && <div className="absolute rounded-sm bg-brand-800/70" style={{ left: b.left, width: b.width, top: 13, height: 7 }} />}</div></div>; })()}
      {groups.map((g) => { const bk = 'b' + g.content.id; const open = !shut.has(bk); const r = rangeOf(g.acts); const sp = r ? barBox(r.min, r.max, rng.min, ppd) : null; const done = percentDone(g.acts);
        return <div key={g.content.id}>
          <div className="flex border-b border-slate-200 bg-brand-50" style={{ height: ROW - 4 }}>
            <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-slate-200 bg-brand-50 px-1" style={{ width: LEFT }}>
              <button className="flex min-w-0 flex-1 items-center gap-1 text-left text-sm font-semibold text-brand-900" onClick={() => toggle(bk)} aria-expanded={open}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<span className="truncate">{g.content.name}</span><span className="shrink-0 text-xs font-normal text-slate-500">{g.content.kind}</span></button>
              <span className="shrink-0 text-xs text-slate-600">{g.acts.length} act. · {done}%</span>{durBtn({ content_id: g.content.id, stage: null, label: g.content.name }, sm.get(spanKey(g.content.id, null)), g.acts)}
              {canEdit && <button className="btn-ghost btn-sm" aria-label={`Remove all activities of ${g.content.name}`} onClick={() => onRemove(g.content.id, null, g.content.name)}><Trash2 size={13} /></button>}</div>
            <div className="relative shrink-0" style={{ width }}>{spanBar(sm.get(spanKey(g.content.id, null)), 5, 22)}{sp && <div className="absolute rounded-sm bg-brand-700/70" style={{ left: sp.left, width: sp.width, top: 13, height: 6 }} title={`${fmt(r!.min)} to ${fmt(r!.max)}`} />}</div></div>
          {open && g.stages.map((s) => { const sk = bk + '|' + s.stage; const sopen = !shut.has(sk); const sr = rangeOf(s.acts); const ssp = sr ? barBox(sr.min, sr.max, rng.min, ppd) : null;
            return <div key={sk}>
              <div className="flex border-b border-slate-100 bg-slate-50" style={{ height: ROW - 8 }}>
                <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-slate-200 bg-slate-50 pl-5 pr-1" style={{ width: LEFT }}>
                  <button className="flex min-w-0 flex-1 items-center gap-1 text-left text-[13px] font-medium text-slate-700" onClick={() => toggle(sk)} aria-expanded={sopen}>{sopen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<span className="truncate">{s.stage}</span></button>
                  <span className="shrink-0 text-xs text-slate-500">{percentDone(s.acts)}%</span>{durBtn({ content_id: g.content.id, stage: s.stage, label: `${g.content.name} / ${s.stage}` }, sm.get(spanKey(g.content.id, s.stage)), s.acts)}
                  {canEdit && <button className="btn-ghost btn-sm" aria-label={`Remove all ${s.stage} activities of ${g.content.name}`} onClick={() => onRemove(g.content.id, s.stage, `${g.content.name} / ${s.stage}`)}><Trash2 size={12} /></button>}</div>
                <div className="relative shrink-0" style={{ width }}>{spanBar(sm.get(spanKey(g.content.id, s.stage)), 4, 20)}{ssp && <div className="absolute rounded-sm bg-slate-400/70" style={{ left: ssp.left, width: ssp.width, top: 11, height: 5 }} />}</div></div>
              {sopen && s.acts.map((a) => { const st = statusOf(a, today); const dd = delayDays(a, today);
                return <div key={a.id}><div className={`flex border-b border-slate-100 ${canEdit ? 'cursor-pointer hover:bg-sky-50/60' : ''}`} style={{ height: ROW }} onClick={canEdit ? () => onEdit(a) : undefined} role={canEdit ? 'button' : undefined} tabIndex={canEdit ? 0 : undefined} onKeyDown={canEdit ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit(a); } } : undefined} aria-label={canEdit ? `Edit ${a.activity}` : undefined}>
                  <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-slate-200 bg-white text-xs" style={{ width: LEFT }}>
                    <span className="flex w-[190px] items-center truncate pl-6 pr-1 text-[13px] text-slate-800" title={a.activity}>{a.subs?.length ? <button type="button" className="mr-1 shrink-0 rounded p-0.5 hover:bg-slate-200" aria-label={`${shut.has('a' + a.id) ? 'Expand' : 'Collapse'} disciplines of ${a.activity}`} aria-expanded={!shut.has('a' + a.id)} onClick={(e) => { e.stopPropagation(); toggle('a' + a.id); }} onKeyDown={(e) => e.stopPropagation()}>{shut.has('a' + a.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</button> : <span className="mr-1 inline-block w-[17px] shrink-0" />}<span className="truncate">{a.activity}{a.is_custom && <span className="ml-1 text-[10px] text-slate-400">custom</span>}{!!a.subs?.length && <span className="ml-1 text-[10px] text-sky-700">{a.subs.length} disc.</span>}</span></span>
                    <span className="w-[100px] px-1 leading-tight text-slate-600">{fmt(a.planned_start)}<br />{fmt(a.planned_end)}</span>
                    <span className="w-[100px] px-1 leading-tight text-slate-600">{fmt(a.actual_start)}<br />{a.actual_end ? fmt(a.actual_end) : a.actual_start ? 'in progress' : '–'}</span>
                    <span className="flex flex-col gap-0.5 px-1"><Badge tone={SSTATUS_TONE[st]}>{st}</Badge>{dd > 0 && <span className="text-[10px] font-semibold text-red-600">{dd} d late</span>}</span></div>
                  <div className="shrink-0" style={{ width }}><Bars a={a} /></div></div>
                  {!shut.has('a' + a.id) && a.subs?.map((x) => { const sst = statusOf(x, today); const sd = delayDays(x, today);
                    return <div key={x.id} className={`flex border-b border-slate-100 bg-sky-50/30 ${canEdit ? 'cursor-pointer hover:bg-sky-50' : ''}`} style={{ height: 30 }} onClick={canEdit ? () => onEditSub(a, x) : undefined} role={canEdit ? 'button' : undefined} tabIndex={canEdit ? 0 : undefined} onKeyDown={canEdit ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEditSub(a, x); } } : undefined} aria-label={canEdit ? `Edit ${x.discipline} of ${a.activity}` : undefined}>
                      <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-slate-200 bg-sky-50 text-xs" style={{ width: LEFT }}>
                        <span className="w-[190px] truncate pl-16 pr-1 text-[12px] text-sky-900" title={x.discipline}>↳ {x.discipline}</span>
                        <span className="w-[100px] px-1 leading-tight text-slate-600">{fmt(x.planned_start)}<br />{fmt(x.planned_end)}</span>
                        <span className="w-[100px] px-1 leading-tight text-slate-600">{fmt(x.actual_start)}<br />{x.actual_end ? fmt(x.actual_end) : x.actual_start ? 'in progress' : '–'}</span>
                        <span className="flex flex-col gap-0.5 px-1"><Badge tone={SSTATUS_TONE[sst]}>{sst}</Badge>{sd > 0 && <span className="text-[10px] font-semibold text-red-600">{sd} d late</span>}</span></div>
                      <div className="shrink-0" style={{ width }}><Bars a={x} small /></div></div>; })}</div>; })}
            </div>; })}
        </div>; })}
    </div></div></div>);
}
