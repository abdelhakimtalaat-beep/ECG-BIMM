'use client';
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui';
import { SSTATUS_TONE, addDays, barBox, dayNum, delayDays, monthTicks, percentDone, rangeOf, statusOf, type Act, type Group } from '@/lib/schedule';

const LEFT = 420; const ROW = 40; const HEAD = 30;
const fmt = (d: string | null) => { if (!d) return '–'; const [y, m, dd] = d.split('-'); return `${dd}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]}-${y.slice(2)}`; };
export const ZOOMS: Record<string, number> = { Quarter: 1.5, Month: 4, Week: 10 };

/** Gantt chart: building > stage > activity. Light blue = planned, green = actual (red when it ran past the planned finish). */
export function Gantt({ groups, ppd, today, canEdit, onEdit, onRemove }: { groups: Group[]; ppd: number; today: string; canEdit: boolean; onEdit: (a: Act) => void; onRemove: (content_id: string, stage: string | null, label: string) => void }) {
  const [shut, setShut] = useState<Set<string>>(new Set());
  const all = useMemo(() => groups.flatMap((g) => g.acts), [groups]);
  const rng = useMemo(() => { const r = rangeOf(all); const lo = r ? (today < r.min ? today : r.min) : addDays(today, -15); const hi = r ? (today > r.max ? today : r.max) : addDays(today, 90); return { min: addDays(lo, -7), max: addDays(hi, 21) }; }, [all, today]);
  const width = (dayNum(rng.max) - dayNum(rng.min) + 1) * ppd; const months = useMemo(() => monthTicks(rng.min, rng.max, ppd), [rng, ppd]);
  const toggle = (k: string) => setShut((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const shutBuildings = () => setShut(new Set(groups.map((g) => 'b' + g.content.id)));
  const shutStages = () => setShut(new Set(groups.flatMap((g) => g.stages.map((st) => 'b' + g.content.id + '|' + st.stage))));
  const todayLeft = (dayNum(today) - dayNum(rng.min)) * ppd + ppd / 2;
  const Bars = ({ a }: { a: Act }) => { const p = barBox(a.planned_start, a.planned_end, rng.min, ppd), r = barBox(a.actual_start, a.actual_end ?? (a.actual_start ? today : null), rng.min, ppd); const late = delayDays(a, today) > 0;
    return <div className="relative h-full" style={{ width }}>
      {p && <div className="absolute rounded-sm border border-sky-500 bg-sky-300" style={{ left: p.left, width: p.width, top: 6, height: 11 }} title={`Planned ${fmt(a.planned_start)} to ${fmt(a.planned_end)}`} />}
      {r && <div className={`absolute rounded-sm border ${late ? 'border-red-700 bg-red-500' : 'border-emerald-700 bg-emerald-500'} ${a.actual_end ? '' : 'opacity-80'}`} style={{ left: r.left, width: r.width, top: 22, height: 11 }} title={`Actual ${fmt(a.actual_start)} to ${a.actual_end ? fmt(a.actual_end) : 'in progress'}`} />}
    </div>; };
  if (!groups.length) return null;
  return (<div>
    <div className="mb-2 flex flex-wrap gap-2 text-sm" role="group" aria-label="Collapse or expand">
      <button className="btn-secondary btn-sm" onClick={shutBuildings}>Collapse all</button>
      <button className="btn-secondary btn-sm" onClick={shutStages}>Collapse stages</button>
      <button className="btn-secondary btn-sm" onClick={() => setShut(new Set())}>Expand all</button></div>
  <div className="card overflow-auto" style={{ maxHeight: '70vh' }} role="region" aria-label="Time schedule chart" tabIndex={0}>
    <div className="relative" style={{ width: LEFT + width }}>
      {/* month header */}
      <div className="sticky top-0 z-30 flex border-b border-slate-300 bg-slate-100" style={{ height: HEAD }}>
        <div className="sticky left-0 z-40 flex shrink-0 items-center gap-0 border-r border-slate-300 bg-slate-100 text-[11px] font-semibold text-slate-600" style={{ width: LEFT }}><span className="w-[190px] px-2">Building / stage / activity</span><span className="w-[100px] px-1">Planned</span><span className="w-[100px] px-1">Actual</span><span className="px-1">Status</span></div>
        <div className="relative shrink-0" style={{ width }}>{months.map((m) => <div key={m.label + m.left} className="absolute top-0 flex h-full items-center border-l border-slate-300 px-1 text-[11px] font-medium text-slate-600" style={{ left: m.left, width: m.width }}><span className="truncate">{m.width > 36 ? m.label : ''}</span></div>)}</div></div>
      {/* month lines and today line, drawn once behind every row */}
      <div className="pointer-events-none absolute z-[1]" style={{ left: LEFT, top: HEAD, bottom: 0, width }} aria-hidden>
        {months.map((m) => <div key={'l' + m.left} className="absolute bottom-0 top-0 border-l border-slate-200" style={{ left: m.left }} />)}
        <div className="absolute bottom-0 top-0 w-px bg-red-500" style={{ left: todayLeft }} title={`Today ${fmt(today)}`} /></div>
      {groups.map((g) => { const bk = 'b' + g.content.id; const open = !shut.has(bk); const r = rangeOf(g.acts); const sp = r ? barBox(r.min, r.max, rng.min, ppd) : null; const done = percentDone(g.acts);
        return <div key={g.content.id}>
          <div className="flex border-b border-slate-200 bg-brand-50" style={{ height: ROW - 4 }}>
            <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-slate-200 bg-brand-50 px-1" style={{ width: LEFT }}>
              <button className="flex min-w-0 flex-1 items-center gap-1 text-left text-sm font-semibold text-brand-900" onClick={() => toggle(bk)} aria-expanded={open}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<span className="truncate">{g.content.name}</span><span className="shrink-0 text-xs font-normal text-slate-500">{g.content.kind}</span></button>
              <span className="shrink-0 text-xs text-slate-600">{g.acts.length} activities · {done}% done</span>
              {canEdit && <button className="btn-ghost btn-sm" aria-label={`Remove all activities of ${g.content.name}`} onClick={() => onRemove(g.content.id, null, g.content.name)}><Trash2 size={13} /></button>}</div>
            <div className="relative shrink-0" style={{ width }}>{sp && <div className="absolute rounded-sm bg-brand-700/70" style={{ left: sp.left, width: sp.width, top: 13, height: 6 }} title={`${fmt(r!.min)} to ${fmt(r!.max)}`} />}</div></div>
          {open && g.stages.map((s) => { const sk = bk + '|' + s.stage; const sopen = !shut.has(sk); const sr = rangeOf(s.acts); const ssp = sr ? barBox(sr.min, sr.max, rng.min, ppd) : null;
            return <div key={sk}>
              <div className="flex border-b border-slate-100 bg-slate-50" style={{ height: ROW - 8 }}>
                <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-slate-200 bg-slate-50 pl-5 pr-1" style={{ width: LEFT }}>
                  <button className="flex min-w-0 flex-1 items-center gap-1 text-left text-[13px] font-medium text-slate-700" onClick={() => toggle(sk)} aria-expanded={sopen}>{sopen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<span className="truncate">{s.stage}</span></button>
                  <span className="shrink-0 text-xs text-slate-500">{percentDone(s.acts)}% done</span>
                  {canEdit && <button className="btn-ghost btn-sm" aria-label={`Remove all ${s.stage} activities of ${g.content.name}`} onClick={() => onRemove(g.content.id, s.stage, `${g.content.name} / ${s.stage}`)}><Trash2 size={12} /></button>}</div>
                <div className="relative shrink-0" style={{ width }}>{ssp && <div className="absolute rounded-sm bg-slate-400/70" style={{ left: ssp.left, width: ssp.width, top: 11, height: 5 }} />}</div></div>
              {sopen && s.acts.map((a) => { const st = statusOf(a, today); const dd = delayDays(a, today);
                return <div key={a.id} className={`flex border-b border-slate-100 ${canEdit ? 'cursor-pointer hover:bg-sky-50/60' : ''}`} style={{ height: ROW }} onClick={canEdit ? () => onEdit(a) : undefined} role={canEdit ? 'button' : undefined} tabIndex={canEdit ? 0 : undefined} onKeyDown={canEdit ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit(a); } } : undefined} aria-label={canEdit ? `Edit ${a.activity}` : undefined}>
                  <div className="sticky left-0 z-10 flex shrink-0 items-center border-r border-slate-200 bg-white text-xs" style={{ width: LEFT }}>
                    <span className="w-[190px] truncate pl-10 pr-1 text-[13px] text-slate-800" title={a.activity}>{a.activity}{a.is_custom && <span className="ml-1 text-[10px] text-slate-400">custom</span>}</span>
                    <span className="w-[100px] px-1 leading-tight text-slate-600">{fmt(a.planned_start)}<br />{fmt(a.planned_end)}</span>
                    <span className="w-[100px] px-1 leading-tight text-slate-600">{fmt(a.actual_start)}<br />{a.actual_end ? fmt(a.actual_end) : a.actual_start ? 'in progress' : '–'}</span>
                    <span className="flex flex-col gap-0.5 px-1"><Badge tone={SSTATUS_TONE[st]}>{st}</Badge>{dd > 0 && <span className="text-[10px] font-semibold text-red-600">{dd} d late</span>}</span></div>
                  <div className="shrink-0" style={{ width }}><Bars a={a} /></div></div>; })}
            </div>; })}
        </div>; })}
    </div></div></div>);
}
