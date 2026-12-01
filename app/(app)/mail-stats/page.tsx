'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartBox } from '@/components/charts';
import { Empty, PageHeader, Spinner, useToast } from '@/components/ui';
import { api, fmtDateTime } from '@/lib/client';
import { LEVEL_COLOR, periodLabel, rateLevel, weeklyRate, type Group, type StatRow } from '@/lib/mailStats';
import { useApp } from '@/components/store';

interface Data { configured: boolean; mailbox: string | null; group: Group; periods: string[]; lastSync: string | null; ignore: string[]; rows: StatRow[]; totals: number[]; total: number }
const CAT: Record<string, string> = { department_manager: 'Department Manager', bim_manager: 'BIM Manager', bim_coordinator: 'BIM Coordinator', bim_specialist: 'BIM Specialist', rd_engineer: 'R&D BIM Engineer', other: 'Other' };

export default function MailStatsPage() {
  const { me } = useApp(); const toast = useToast();
  const [group, setGroup] = useState<Group>('week'); const [count, setCount] = useState(12); const [cat, setCat] = useState('');
  const [d, setD] = useState<Data | null>(null); const [busy, setBusy] = useState(false); const auto = useRef(false); const file = useRef<HTMLInputElement>(null); const [ign, setIgn] = useState('');
  const load = useCallback(async () => { try { setD(await api<Data>(`/api/mail-stats?group=${group}&count=${count}${cat ? `&category=${cat}` : ''}`)); } catch (e: any) { toast(e.message, 'err'); } }, [group, count, cat, toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (d) setIgn((v) => (v === '' ? d.ignore.join('\n') : v)); }, [d]);
  const sync = useCallback(async (quiet = false) => {
    setBusy(true);
    try { let r: any; let n = 0; do { r = await api('/api/mail-stats', { method: 'POST', body: {} }); n += r.stored; } while (!r.done); await load(); if (!quiet) toast(`Updated: ${n} new e-mail${n === 1 ? '' : 's'} from the engineers`); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }, [load, toast]);
  /* open the page -> bring the numbers up to date when the last update is older than one hour */
  useEffect(() => { if (d?.configured && !auto.current && (!d.lastSync || Date.now() - new Date(d.lastSync).getTime() > 3600_000)) { auto.current = true; sync(true); } }, [d, sync]);
  const upload = async (f: File) => {
    setBusy(true);
    try { const r: any = await api('/api/mail-stats/upload', { method: 'POST', raw: f, headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(f.name) } }); await load(); if (r.noSubject) toast('The file has no Subject column, so the ignore list was not applied. Add the Subject column in Excel and upload again.', 'err'); toast(`${r.ignoredBySubject ? `${r.ignoredBySubject} ignored by subject${r.removed ? `, ${r.removed} taken out of the earlier count` : ''}. ` : ''}${r.added} new e-mail${r.added === 1 ? '' : 's'} from the engineers added (${r.read} rows read${r.from ? `, ${r.from} to ${r.to}` : ''}; ${r.ignored} from other senders ignored${r.matched - r.added > 0 ? `; ${r.matched - r.added} already counted` : ''})`); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  const saveIgnore = async () => { try { const r: any = await api('/api/mail-stats/ignore', { method: 'PUT', body: { phrases: ign.split(/\r?\n/) } }); setIgn(r.phrases.join('\n')); toast('Ignore list saved. It applies to the next upload or update.'); } catch (e: any) { toast(e.message, 'err'); } };
  const switchGroup = (g: Group) => { setGroup(g); setCount(g === 'month' ? 6 : 12); };
  if (me.role !== 'admin') return <Empty title="Not available" hint="Only the Administrator can open this page." />;
  return (<div className="space-y-4">
    <PageHeader title="E-mail Statistics" subtitle={d ? `E-mails received${d.mailbox ? ` in ${d.mailbox}` : ''} from the people of the org chart · only the sender and the date are read, never the subject or the text${d.lastSync ? ` · updated ${fmtDateTime(new Date(d.lastSync))}` : ''}` : 'Loading…'}
      actions={<><input ref={file} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} /><button className="btn-secondary" disabled={busy} onClick={() => file.current?.click()}><Upload size={16} />Upload file</button>{d?.configured && <button className="btn-secondary" disabled={busy} onClick={() => sync()}><RefreshCw size={16} className={busy ? 'animate-spin' : ''} />{busy ? 'Updating…' : 'Update now'}</button>}</>} />
    {!d ? <Spinner label="Loading" /> : <>
      {!d.configured && <details className="card p-3 text-sm"><summary className="cursor-pointer font-medium">How to get the numbers in: upload an Outlook export, or connect Microsoft 365 (IT)</summary>
        <div className="mt-2 space-y-2 text-slate-700"><p><b>Upload file (no IT needed).</b> In desktop Excel: Data → Get Data → From Online Services → From Microsoft Exchange Online → your mailbox → Mail → Transform Data. Expand the <b>Sender</b> column (double-arrow icon) and keep only <b>Address</b>; keep <b>DateTimeReceived</b>; remove the other columns; Close &amp; Load; save as .xlsx. Then press <b>Upload file</b>. Each later time: Data → Refresh All, save, upload. The same mail is never counted twice. Only the sender address and the date are read, and only mails from the org chart are kept. Keep the <b>Subject</b> column too if you want to ignore ACC access mails by subject.</p>
          <p><b>Automatic (needs IT once).</b> Register an app in Microsoft Entra with the Graph application permission Mail.Read (admin consent), limit it to your mailbox, then add <code>MS_TENANT_ID</code>, <code>MS_CLIENT_ID</code>, <code>MS_CLIENT_SECRET</code> and <code>MS_MAILBOX</code> in Vercel and redeploy.</p></div></details>}
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <div><p className="label">View</p><div className="flex gap-1">{(['week', 'month'] as Group[]).map((g) => <button key={g} aria-pressed={group === g} onClick={() => switchGroup(g)} className={`rounded-full border px-3 py-1 text-sm ${group === g ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{g === 'week' ? 'Weekly' : 'Monthly'}</button>)}</div></div>
        <div><p className="label">Period</p><select className="input w-44" value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Number of periods">{(group === 'week' ? [4, 8, 12, 26] : [3, 6, 12]).map((n) => <option key={n} value={n}>{group === 'week' ? `Last ${n} weeks` : `Last ${n} months`}</option>)}</select></div>
        <div><p className="label">People</p><select className="input w-52" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by job category"><option value="">All org chart</option>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <p className="ml-auto text-sm text-slate-600"><b>{d.total}</b> e-mail{d.total === 1 ? '' : 's'} in this period</p></div>
      {(() => {
        const per = d.rows.filter((r) => r.total > 0).map((r) => { const w = weeklyRate(r.total, group, d.periods.length); return { key: r.id, name: r.name, value: r.total, perWeek: Math.round(w * 10) / 10, color: LEVEL_COLOR[rateLevel(w)] }; });
        return <ChartBox title="E-mails per engineer" subtitle={`E-mails received from each person in this period (${group === 'week' ? `last ${count} weeks` : `last ${count} months`}). The colour follows the average per week.`} height={per.length ? Math.min(640, 60 + 30 * per.length) : 120}>
          {per.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={per} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }}><CartesianGrid horizontal={false} stroke="#E2E8F0" /><XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} allowDecimals={false} /><YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11, fill: '#475569' }} interval={0} />
            <Tooltip cursor={{ fill: '#EEF5FD' }} formatter={(v: any, _n: any, it: any) => [`${v} e-mails (${it.payload.perWeek} per week)`, '']} separator="" />
            <Bar dataKey="value" radius={[0, 4, 4, 0]}>{per.map((x) => <Cell key={x.key} fill={x.color} />)}<LabelList dataKey="value" position="right" style={{ fontSize: 11, fontWeight: 600, fill: '#0F172A' }} /></Bar></BarChart></ResponsiveContainer> : <p className="p-4 text-sm text-slate-500">No e-mails from the org chart in this period.</p>}</ChartBox>;
      })()}
      <div className="flex flex-wrap gap-4 text-xs text-slate-600" aria-label="Colour code">{([['green', '10 or more e-mails per week'], ['orange', 'from 5 to under 10 per week'], ['red', '4 or fewer per week']] as const).map(([k, t]) => <span key={k}><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: LEVEL_COLOR[k] }} />{t}</span>)}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><th className="px-3 py-2">Person</th><th className="px-3 py-2">Job category</th>{d.periods.map((p) => <th key={p} className="whitespace-nowrap px-3 py-2 text-right">{group === 'week' ? `Week of ${periodLabel(p, group)}` : periodLabel(p, group)}</th>)}<th className="px-3 py-2 text-right">Total</th></tr></thead>
        <tbody>{d.rows.map((r) => <tr key={r.id} className="border-b border-slate-100"><td className="px-3 py-2 font-medium">{r.name}</td><td className="whitespace-nowrap px-3 py-2 text-slate-600">{CAT[r.category] ?? r.category}</td>{r.counts.map((n, i) => <td key={i} className={`px-3 py-2 text-right ${n ? '' : 'text-slate-300'}`}>{n || '·'}</td>)}<td className="px-3 py-2 text-right font-semibold">{r.total}</td></tr>)}
          {!d.rows.length && <tr><td className="px-3 py-6 text-center text-slate-500" colSpan={d.periods.length + 3}>No people in the org chart match.</td></tr>}</tbody>
        <tfoot><tr className="border-t border-slate-200 bg-slate-50 font-semibold"><td className="px-3 py-2" colSpan={2}>All</td>{d.totals.map((n, i) => <td key={i} className="px-3 py-2 text-right">{n}</td>)}<td className="px-3 py-2 text-right">{d.total}</td></tr></tfoot></table></div>
      <details className="card p-3 text-sm"><summary className="cursor-pointer font-medium">Ignore e-mails by subject (for example ACC access and permission mails)</summary>
        <div className="mt-2 space-y-2"><p className="text-slate-600">One phrase per line. An e-mail whose subject contains the phrase is not counted (case does not matter; “RE:” and “FW:” are ignored). Put <b>^</b> at the start to match only the beginning of the subject, or <b>$</b> at the end to match only the end, for example <code>-ACC$</code> matches “3444-ACC” but not “ACC model problem”. The subject is read only to decide, and is never stored. It works for files that include the <b>Subject</b> column (and for the Microsoft connection). To take already counted mails out again, upload the file again.</p>
          <textarea className="input h-28 w-full max-w-xl font-mono text-xs" value={ign} onChange={(e) => setIgn(e.target.value)} aria-label="Ignore phrases" />
          <div><button className="btn-secondary btn-sm" onClick={saveIgnore}>Save ignore list</button></div></div></details>
      <p className="text-xs text-slate-500">Counts use the e-mail address in the org chart. History starts about 6 months back from the first update. Times are in Cairo time; a week starts on Monday.</p></>}
  </div>);
}
