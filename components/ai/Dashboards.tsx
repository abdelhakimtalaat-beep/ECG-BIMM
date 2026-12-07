'use client';
import { useMemo } from 'react';
import { ChartBox, HBar } from '@/components/charts';
import { Empty } from '@/components/ui';
import { todayLocal } from '@/lib/client';
import { REQUESTER_BUCKETS, RD_BUCKETS, countBy, inRdBucket, inRequesterBucket, isOverdue, mgmtKpis, recurring, workload } from '@/lib/aiTickets';
import { Progress, Tile, downloadCsv, type Ctx } from './shared';

const bars = (l: { name: string; value: number }[]) => l.map((x) => ({ key: x.name, ...x }));
const short = (s: string) => (s.length > 22 ? s.slice(0, 21) + '…' : s);

/** Dashboard: requester tiles for everybody; R&D and management blocks for the team. `go(page, bucket)` jumps to the filtered list. */
export function Dashboard({ ctx, go }: { ctx: Ctx; go: (page: string, bucket?: string) => void }) {
  const today = todayLocal(); const me = { id: ctx.meId, role: ctx.admin ? 'admin' : 'rd_engineer' }; const mine = useMemo(() => ctx.rows.filter((r) => r.requester_id === ctx.meId), [ctx.rows, ctx.meId]);
  const k = useMemo(() => mgmtKpis(ctx.rows, today), [ctx.rows, today]);
  return (<div className="space-y-6">
    <section><h2 className="mb-2 text-sm font-semibold text-brand-900">My requests</h2>
      {!mine.length ? <Empty title="You have not sent an AI request yet" hint="Use “Submit New Request” in the menu above to send your first idea." /> :
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{REQUESTER_BUCKETS.map(([key, label]) => { const n = mine.filter((t) => inRequesterBucket(key, t)).length; return <Tile key={key} label={label} value={n} tone={key === 'awaiting' && n ? 'amber' : key === 'completed' ? 'green' : 'brand'} onClick={() => go('mine')} />; })}</div>}</section>
    {ctx.rd && <section><h2 className="mb-2 text-sm font-semibold text-brand-900">R&D engineer dashboard</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">{RD_BUCKETS.map(([key, label]) => { const n = ctx.rows.filter((t) => inRdBucket(key, t, me, today)).length; return <Tile key={key} label={label} value={n} tone={key === 'overdue' && n ? 'red' : key === 'high' && n ? 'amber' : 'brand'} onClick={() => go('rd', key)} />; })}</div></section>}
    {ctx.admin && <section><h2 className="mb-2 text-sm font-semibold text-brand-900">BIM Management dashboard</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5"><Tile label="Total requests" value={k.total} /><Tile label="Open requests" value={k.open} /><Tile label="Completed (released)" value={k.completed} tone="green" /><Tile label="Rejected / deferred" value={k.rejectedDeferred} /><Tile label="Overdue" value={k.overdue} tone={k.overdue ? 'red' : 'green'} />
        <Tile label="Skills developed" value={k.skillsDeveloped} tone="green" /><Tile label="Skills under development" value={k.skillsUnderDev} tone="amber" /><Tile label="Avg days to a decision" value={k.avgEvalDays ?? '–'} /><Tile label="Avg development days" value={k.avgDevDays ?? '–'} /><Tile label="Avg days to first review" value={k.avgFirstResponseDays ?? '–'} /></div></section>}
  </div>);
}

/** Reports & Analytics (R&D team) and the management part (administrator). */
export function Reports({ ctx }: { ctx: Ctx }) {
  const today = todayLocal(); const rows = ctx.rows; const wl = useMemo(() => workload(rows, ctx.engineers, today), [rows, ctx.engineers, today]); const rec = useMemo(() => recurring(rows), [rows]); const k = useMemo(() => mgmtKpis(rows, today), [rows, today]);
  if (!rows.length) return <Empty title="No data yet" hint="Reports appear when the first requests are submitted." />;
  const chart = (title: string, data: { name: string; value: number }[], sub?: string) => <ChartBox title={title} subtitle={sub} height={Math.max(180, Math.min(data.length, 10) * 30 + 40)}><HBar data={bars(data.slice(0, 10).map((d) => ({ ...d, name: short(d.name) })))} /></ChartBox>;
  const exportAll = () => downloadCsv(`ai-tickets-report-${today}.csv`, [['Engineer', 'Active', 'In development', 'In testing', 'Overdue', 'Avg progress %', 'Completed'], ...wl.map((w) => [w.name, w.active, w.dev, w.testing, w.overdue, w.progress, w.completed]), [], ['Category', 'Software', 'Tickets', 'Votes', 'Open'], ...rec.map((r) => [r.category, r.software, r.count, r.votes, r.open])]);
  return (<div className="space-y-4">
    <div className="flex items-center justify-between"><p className="text-sm text-slate-600">{rows.length} requests · {k.open} open · average {k.avgEvalDays ?? '–'} days to a decision, {k.avgDevDays ?? '–'} days of development</p><button className="btn-secondary btn-sm" onClick={() => { try { exportAll(); } catch (e: any) { alert(e.message); } }}>Export CSV</button></div>
    <div className="grid gap-4 lg:grid-cols-2">{chart('Requests by category', countBy(rows, (t) => t.category))}{chart('Requests by software', countBy(rows, (t) => t.software))}{chart('Requests by discipline', countBy(rows, (t) => t.requester_department))}{chart('Requests by business unit', countBy(rows, (t) => t.requester_business_unit))}{chart('Requests by status', countBy(rows, (t) => t.status))}{chart('Requests by priority', countBy(rows, (t) => t.priority))}</div>
    <section className="card p-4"><h3 className="text-sm font-semibold text-brand-900">Recurring requests</h3><p className="mb-2 text-xs text-slate-500">Same category and software asked two or more times: good candidates for one shared company-wide solution.</p>
      {!rec.length ? <p className="text-sm text-slate-500">No recurring requests yet.</p> : <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Category</th><th>Software</th><th className="text-right">Tickets</th><th className="text-right">Votes</th><th className="text-right">Open</th></tr></thead><tbody>{rec.map((r, i) => <tr key={i} className="border-t border-slate-100"><td className="py-1">{r.category}</td><td>{r.software}</td><td className="text-right">{r.count}</td><td className="text-right">{r.votes}</td><td className="text-right">{r.open}</td></tr>)}</tbody></table>}</section>
    <section className="card overflow-x-auto p-4"><h3 className="text-sm font-semibold text-brand-900">R&D team workload</h3>
      {!wl.length ? <p className="text-sm text-slate-500">No R&D engineers yet. Give a user the portal role “R&D Engineer” in Administration.</p> : <table className="mt-2 w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Engineer</th><th className="text-right">Active</th><th className="text-right">Development</th><th className="text-right">Testing</th><th className="text-right">Overdue</th><th className="pl-4">Avg progress</th><th className="text-right">Completed</th></tr></thead>
        <tbody>{wl.map((w) => <tr key={w.id} className="border-t border-slate-100"><td className="py-1.5 font-medium">{w.name}</td><td className="text-right">{w.active}</td><td className="text-right">{w.dev}</td><td className="text-right">{w.testing}</td><td className={`text-right ${w.overdue ? 'font-semibold text-red-600' : ''}`}>{w.overdue}</td><td className="pl-4"><Progress v={w.progress} /></td><td className="text-right">{w.completed}</td></tr>)}</tbody></table>}</section>
  </div>);
}

/** Administration: what the administrator controls here, and the live rules. */
export function Admin({ ctx }: { ctx: Ctx }) {
  const today = todayLocal(); const over = ctx.rows.filter((t) => isOverdue(t as any, today)); const un = ctx.rows.filter((t) => !t.assignee_id && !['Closed', 'Released', 'Rejected', 'Duplicate Request', 'Already Available Solution', 'Not Technically Feasible', 'Outside BIM Department Scope', 'Deferred'].includes(t.status));
  return (<div className="space-y-4"><div className="grid gap-3 sm:grid-cols-3"><Tile label="R&D engineers" value={ctx.engineers.length} hint="Users with the portal role R&D Engineer" /><Tile label="Unassigned open tickets" value={un.length} tone={un.length ? 'amber' : 'green'} /><Tile label="Overdue tickets" value={over.length} tone={over.length ? 'red' : 'green'} /></div>
    <section className="card space-y-2 p-4 text-sm"><h3 className="font-semibold text-brand-900">How the module is governed</h3>
      <ul className="list-disc space-y-1 pl-5 text-slate-700"><li>Every employee can submit and follow his own requests, vote on approved initiatives and search the repository.</li><li>R&D Engineers (portal role “R&D Engineer”) take, evaluate, develop, test and propose the release of tickets. Their internal notes and files are never visible to requesters.</li><li>Only the Administrator approves, rejects or defers a request, releases a solution, reassigns tickets and deprecates solutions.</li><li>Nothing is deployed automatically: releasing records the deployment approval, the deployment itself stays a manual, reviewed step.</li><li>Every change is written to the audit trail of the ticket. Requesters receive an e-mail on each status change or action required.</li><li>To add an R&D engineer, set the user’s role to “R&D Engineer” in Administration → Users.</li></ul></section>
    <section className="card p-4"><h3 className="mb-2 text-sm font-semibold text-brand-900">Tickets needing attention</h3>
      {[...un.map((t) => ({ t, why: 'Unassigned' })), ...over.map((t) => ({ t, why: 'Overdue' }))].slice(0, 15).map(({ t, why }, i) => <button key={i} className="flex w-full items-center gap-2 border-t border-slate-100 py-1.5 text-left text-sm first:border-0 hover:bg-slate-50" onClick={() => ctx.open(t.id)}><span className="font-mono text-xs text-slate-500">AI-{String(t.ticket_no).padStart(4, '0')}</span><span className="flex-1 truncate">{t.title}</span><span className={`text-xs font-semibold ${why === 'Overdue' ? 'text-red-600' : 'text-amber-600'}`}>{why}</span></button>)}
      {!un.length && !over.length && <p className="text-sm text-slate-500">Nothing needs attention.</p>}</section></div>);
}
