'use client';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, fmtDate } from '@/lib/client';
import { distinctDash, countBy, filterDash, timeSeries, toolTable, totals, type DashFilter, type DashRow } from '@/lib/toolDashboard';
import { ChartBox, HBar } from './charts';
import { Spinner, useToast } from './ui';

const axis = { fontSize: 12, fill: '#475569' };
const Kpi = ({ label, value, hint }: { label: string; value: number | string; hint?: string }) => <div className="card p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-brand-900">{typeof value === 'number' ? value.toLocaleString('en-US') : value}</p>{hint && <p className="text-xs text-slate-500">{hint}</p>}</div>;

/** Dashboard of the BIM Tools downloads: per tool, discipline, branch, business unit, department and over time. Counts only (no names), so general access may see it too. */
export function ToolsDashboard() {
  const toast = useToast(); const [d, setD] = useState<{ total: number; rows: DashRow[] } | null>(null); const [f, setF] = useState<DashFilter>({});
  useEffect(() => { api<{ total: number; rows: DashRow[] }>('/api/bim-tools/dashboard').then(setD).catch((e) => { toast(e.message, 'err'); setD({ total: 0, rows: [] }); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const rows = d?.rows ?? []; const shown = useMemo(() => filterDash(rows, f), [rows, f]);
  const t = useMemo(() => totals(shown), [shown]); const ts = useMemo(() => timeSeries(shown, f), [shown, f]); const table = useMemo(() => toolTable(shown), [shown]);
  if (!d) return <Spinner label="Loading" />;
  const set = (k: keyof DashFilter, v: string) => setF((x) => ({ ...x, [k]: v })); const active = Object.values(f).some(Boolean);
  const sel = (k: 'discipline' | 'branch' | 'business_unit' | 'department' | 'tool', label: string) => { const o = distinctDash(rows, k); return o.length ? <select className="input w-44" aria-label={label} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)}><option value="">{label}</option>{o.map((v) => <option key={v} value={v}>{v}</option>)}</select> : null; };
  const h = (n: number) => Math.max(160, 34 * n + 40);
  const byTool = countBy(shown, 'tool', 12); const byDisc = countBy(shown, 'discipline'); const byBranch = countBy(shown, 'branch', 12); const byBu = countBy(shown, 'business_unit', 12); const byDep = countBy(shown, 'department', 12);
  return (<div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <select className="input w-48" aria-label="Type" value={f.group ?? ''} onChange={(e) => set('group', e.target.value)}><option value="">Tools and user guides</option><option value="tool">Tool downloads only</option><option value="guide">User guides only</option></select>
      {sel('tool', 'All tools')}{sel('discipline', 'All disciplines')}{sel('business_unit', 'All business units')}{sel('branch', 'All branches')}{sel('department', 'All departments')}
      <label className="flex items-center gap-1 text-xs text-slate-500">From<input type="date" className="input w-36" value={f.from ?? ''} onChange={(e) => set('from', e.target.value)} /></label>
      <label className="flex items-center gap-1 text-xs text-slate-500">To<input type="date" className="input w-36" value={f.to ?? ''} onChange={(e) => set('to', e.target.value)} /></label>
      {active && <button className="btn-ghost btn-sm" onClick={() => setF({})}>Clear filters</button>}</div>
    {rows.length < d.total && <p className="text-xs text-slate-500">The latest {rows.length.toLocaleString('en-US')} of {d.total.toLocaleString('en-US')} downloads are counted.</p>}
    {!rows.length ? <p className="text-sm text-slate-500">No download has been recorded yet. The counts start from the day the download history was switched on.</p> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5"><Kpi label="Downloads" value={t.total} hint="tools + user guides" /><Kpi label="Tool downloads" value={t.tool} /><Kpi label="User guide downloads" value={t.guide} /><Kpi label="Last 30 days" value={t.last30} /><Kpi label="Tools downloaded" value={t.tools} /></div>
      {!shown.length ? <p className="text-sm text-slate-500">No download matches these filters.</p> : <>
        <ChartBox title={ts.mode === 'day' ? 'Downloads per day' : 'Downloads per month'} subtitle="Tool and user guide downloads" height={260}>
          <ResponsiveContainer width="100%" height="100%"><BarChart data={ts.points} margin={{ left: 0, right: 16, top: 8, bottom: 4 }}><CartesianGrid vertical={false} stroke="#E2E8F0" /><XAxis dataKey="name" tick={axis} minTickGap={20} /><YAxis tick={axis} allowDecimals={false} width={32} /><Tooltip cursor={{ fill: '#EEF5FD' }} /><Legend /><Bar dataKey="tool" name="Tool" stackId="a" fill="#1F6FC9" /><Bar dataKey="guide" name="User guide" stackId="a" fill="#E8A317" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
        </ChartBox>
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartBox title="Per tool" subtitle="Top 12" height={h(byTool.length)}><HBar data={byTool} /></ChartBox>
          <ChartBox title="Per discipline" height={h(byDisc.length)}><HBar data={byDisc} color="#0F55A8" /></ChartBox>
          <ChartBox title="Per branch" subtitle="From the profile of the person who downloaded" height={h(byBranch.length)}><HBar data={byBranch} color="#4F8FDB" /></ChartBox>
          <ChartBox title="Per business unit" height={h(byBu.length)}><HBar data={byBu} color="#0B2545" /></ChartBox>
          <ChartBox title="Per department" subtitle="Top 12" height={h(byDep.length)}><HBar data={byDep} color="#1F6FC9" /></ChartBox>
        </div>
        <section className="card overflow-x-auto p-4"><h3 className="mb-2 text-sm font-semibold text-brand-900">Per tool, in detail</h3>
          <table className="w-full text-sm"><thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="p-2">Tool</th><th className="p-2">Discipline</th><th className="p-2 text-right">Tool downloads</th><th className="p-2 text-right">User guide downloads</th><th className="p-2">Last download</th></tr></thead>
            <tbody>{table.map((r) => <tr key={r.tool + r.last} className="border-b border-slate-100"><td className="p-2 font-medium text-slate-800">{r.tool}</td><td className="p-2 text-slate-600">{r.discipline}</td><td className="p-2 text-right">{r.downloads}</td><td className="p-2 text-right">{r.guides}</td><td className="whitespace-nowrap p-2 text-slate-600">{fmtDate(r.last.slice(0, 10))}</td></tr>)}</tbody></table></section>
      </>}
    </>}
  </div>);
}
