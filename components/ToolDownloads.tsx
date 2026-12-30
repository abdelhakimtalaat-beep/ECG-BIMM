'use client';
import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { api, fmtDateTime } from '@/lib/client';
import { DL_LABEL, GROUP_LABEL, dlGroup, distinctDl, downloadsCsv, filterDl, summarizeDl, type DlFilter, type DlRow } from '@/lib/toolDownloads';
import { Badge, Spinner, useToast } from './ui';

/** Download history of a tool: who (with Business unit, Branch, Department), which version, when. Tool downloads and user guide downloads are counted apart, with filters. */
export function ToolDownloads({ toolId, toolName }: { toolId: string; toolName: string }) {
  const toast = useToast(); const [d, setD] = useState<{ total: number; rows: DlRow[] } | null>(null); const [f, setF] = useState<DlFilter>({});
  useEffect(() => { api<{ total: number; rows: DlRow[] }>(`/api/bim-tools/${toolId}/downloads`).then(setD).catch((e) => { toast(e.message, 'err'); setD({ total: 0, rows: [] }); }); }, [toolId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rows = d?.rows ?? []; const shown = useMemo(() => filterDl(rows, f), [rows, f]); const sum = useMemo(() => summarizeDl(shown), [shown]);
  if (!d) return <Spinner label="Loading" />;
  const set = (k: keyof DlFilter, v: string) => setF((x) => ({ ...x, [k]: v })); const active = Object.values(f).some(Boolean);
  const csv = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([downloadsCsv(toolName, shown)], { type: 'text/csv;charset=utf-8' })); a.download = `${toolName.replace(/[^\w.\- ]+/g, '_')} - downloads.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const sel = (k: 'business_unit' | 'branch' | 'department' | 'version', label: string) => { const o = distinctDl(rows, k); return o.length ? <select className="input w-40" aria-label={label} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)}><option value="">{label}</option>{o.map((x) => <option key={x} value={x}>{x}</option>)}</select> : null; };
  return (<div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-2">{(['tool', 'guide'] as const).map((g) => <div key={g} className="rounded-lg border border-slate-200 px-3 py-2"><p className="text-xs font-semibold uppercase text-slate-500">{g === 'tool' ? 'Tool downloads' : 'User guide downloads'}</p><p className="text-sm"><b className="text-lg text-brand-900">{sum[g].n}</b> by <b>{sum[g].people}</b> {sum[g].people === 1 ? 'person' : 'people'}</p></div>)}</div>
    <div className="flex flex-wrap items-center gap-2">
      <select className="input w-44" aria-label="Type" value={f.group ?? ''} onChange={(e) => set('group', e.target.value)}><option value="">All (tool and user guide)</option><option value="tool">Tool downloads</option><option value="guide">User guide downloads</option></select>
      {sel('business_unit', 'All business units')}{sel('branch', 'All branches')}{sel('department', 'All departments')}{sel('version', 'All versions')}
      <input className="input w-44" placeholder="Name or e-mail" aria-label="Search" value={f.q ?? ''} onChange={(e) => set('q', e.target.value)} />
      <label className="flex items-center gap-1 text-xs text-slate-500">From<input type="date" className="input w-36" value={f.from ?? ''} onChange={(e) => set('from', e.target.value)} /></label>
      <label className="flex items-center gap-1 text-xs text-slate-500">To<input type="date" className="input w-36" value={f.to ?? ''} onChange={(e) => set('to', e.target.value)} /></label>
      {active && <button className="btn-ghost btn-sm" onClick={() => setF({})}>Clear filters</button>}
      {!!shown.length && <button className="btn-secondary btn-sm ml-auto" onClick={csv}><Download size={14} />Export to Excel (CSV)</button>}</div>
    <p className="text-xs text-slate-500">{shown.length} of {rows.length} line{rows.length === 1 ? '' : 's'} shown{rows.length < d.total ? ` (the latest ${rows.length} of ${d.total} are loaded)` : ''}. Files stored in the portal are counted when they are downloaded. For a link (SharePoint, the server) the portal counts the click on the link, not the download itself, and cannot see anyone who opens such a link directly.</p>
    {!shown.length ? <p className="text-sm text-slate-500">{rows.length ? 'No download matches these filters.' : 'Nobody has downloaded this tool yet.'}</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="p-2">Date and time</th><th className="p-2">Person</th><th className="p-2">Business unit</th><th className="p-2">Branch</th><th className="p-2">Department</th><th className="p-2">Version</th><th className="p-2">What</th></tr></thead>
      <tbody>{shown.map((r, i) => <tr key={i} className="border-b border-slate-100 align-top"><td className="whitespace-nowrap p-2 text-slate-600">{fmtDateTime(new Date(r.at))}</td><td className="p-2">{r.user_name && <span className="font-medium text-slate-800">{r.user_name} </span>}<span className="text-xs text-slate-500">{r.user_email}</span>{r.is_guest && <> <Badge tone="amber">General access</Badge></>}</td><td className="p-2 text-slate-600">{r.business_unit || '—'}</td><td className="p-2 text-slate-600">{r.branch || '—'}</td><td className="p-2 text-slate-600">{r.department || '—'}</td><td className="p-2">{r.version ?? '—'}</td><td className="p-2"><Badge tone={dlGroup(r.what) === 'guide' ? 'green' : 'blue'}>{GROUP_LABEL[dlGroup(r.what)]}</Badge> <span className="text-xs text-slate-500">{DL_LABEL[r.what]}</span></td></tr>)}</tbody></table></div>}
  </div>);
}
