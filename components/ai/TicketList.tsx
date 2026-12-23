'use client';
import { useMemo, useState } from 'react';
import { Download, ThumbsUp } from 'lucide-react';
import { DataTable, Empty, SearchBox, useToast, type Col } from '@/components/ui';
import { api } from '@/lib/client';
import { fmtDate, todayLocal } from '@/lib/client';
import { AI_PROJECT, AI_REQUEST_TYPES, AI_SOFTWARE, AI_STATUSES, RD_BUCKETS, aiNo, inRdBucket, isOverdue, matches, priorityRank, timelineOf, votable } from '@/lib/aiTickets';
import { PriorityPill, StatusPill, Timeline, downloadCsv, type Ctx, type Row } from './shared';

/** My Tickets (everybody) and R&D Ticket Management (R&D team): the same table with the filters of the specification. */
export function TicketList({ ctx, mode, bucket, setBucket }: { ctx: Ctx; mode: 'mine' | 'rd' | 'assigned' | 'all'; bucket: string; setBucket: (b: string) => void }) {
  const toast = useToast(); const today = todayLocal();
  const vote = async (r: Row) => { try { await api(`/api/ai-tickets/${r.id}`, { method: 'PATCH', body: { action: 'vote', on: !r.voted } }); await ctx.reload(); } catch (e: any) { toast(e.message, 'err'); } }; const me = { id: ctx.meId, role: ctx.admin ? 'admin' : 'rd_engineer' };
  const [q, setQ] = useState(''); const [f, setF] = useState({ status: '', type: '', software: '', engineer: '', project: '', from: '', to: '' }); const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const base = useMemo(() => (mode === 'mine' ? ctx.rows.filter((r) => r.requester_id === ctx.meId) : mode === 'assigned' ? ctx.rows.filter((r) => r.assignee_id === ctx.meId) : ctx.rows), [ctx.rows, ctx.meId, mode]);
  const shown = useMemo(() => base.filter((r) => (mode !== 'rd' || inRdBucket(bucket, r, me, today)) && (!q.trim() || matches(r, q)) && (!f.status || r.status === f.status) && (!f.type || r.request_type === f.type) && (!f.software || r.software === f.software)
    && (!f.engineer || (f.engineer === 'none' ? !r.assignee_id : r.assignee_id === f.engineer)) && (!f.project || f.project === AI_PROJECT) && (!f.from || r.created_at.slice(0, 10) >= f.from) && (!f.to || r.created_at.slice(0, 10) <= f.to)),
    [base, mode, bucket, q, f, today]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cols: Col<Row>[] = [
    { key: 'no', header: 'No.', sort: (r) => r.ticket_no, render: (r) => <span className="font-mono text-xs text-slate-600">{aiNo(r.ticket_no, r.request_type)}</span> },
    { key: 'title', header: 'Title', sort: (r) => r.title, render: (r) => <span className="font-medium text-slate-800">{r.title}{r.is_sample && <span className="ml-1 text-[10px] font-normal text-slate-400">(sample)</span>}</span> },
    { key: 'type', header: 'Type', hideBelow: 'lg', sort: (r) => r.request_type ?? '', render: (r) => <span className="text-xs">{r.request_type}</span> },
    { key: 'software', header: 'Software', hideBelow: 'md', sort: (r) => r.software, render: (r) => <span className="text-xs">{r.software}</span> },
    ...(mode === 'rd' || mode === 'all' ? [{ key: 'by', header: 'Requester', hideBelow: 'lg' as const, sort: (r: Row) => r.requester_name ?? '', render: (r: Row) => <span className="text-xs">{r.requester_name}<br /><span className="text-slate-400">{r.requester_department}</span></span> }] : []),
    { key: 'priority', header: 'Priority', sort: (r) => priorityRank(r.priority), render: (r) => <PriorityPill p={r.priority} /> },
    { key: 'status', header: 'Status', sort: (r) => r.status, render: (r) => <span className="inline-flex flex-wrap items-center gap-1"><StatusPill s={r.status} />{isOverdue(r, today) && <span className="text-[10px] font-semibold text-red-600">OVERDUE</span>}</span> },
    { key: 'eng', header: 'Engineer', hideBelow: 'md', sort: (r) => r.assignee_name ?? '', render: (r) => <span className="text-xs">{r.assignee_name ?? <span className="text-slate-400">Unassigned</span>}</span> },
    { key: 'progress', header: 'Progress', hideBelow: 'md', sort: (r) => timelineOf(r).steps.filter((x) => x.done).length, render: (r) => <Timeline t={r} /> },
    ...(mode === 'rd' || mode === 'all' ? [{ key: 'votes', header: 'Votes', sort: (r: Row) => r.votes, render: (r: Row) => votable(r) ? <button type="button" className={`btn-sm ${r.voted ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={r.voted} aria-label={`${r.voted ? 'Remove vote from' : 'Vote for'} ${aiNo(r.ticket_no, r.request_type)}`} onClick={(e) => { e.stopPropagation(); vote(r); }}><ThumbsUp size={13} />{r.votes}</button> : <span className="text-xs text-slate-400">{r.votes || ''}</span> }] : []),
    { key: 'date', header: 'Submitted', sort: (r) => r.created_at, render: (r) => <span className="whitespace-nowrap text-xs">{fmtDate(r.created_at)}</span> },
  ];
  const exportCsv = () => downloadCsv(`ai-tickets-${today}.csv`, [['No.', 'Title', 'Software', 'Type', 'Priority', 'Status', 'Requester', 'Business Unit', 'Department', 'Engineer', 'Progress %', 'Votes', 'Delivery date', 'Submitted', 'Decided', 'Released'],
    ...shown.map((r) => [aiNo(r.ticket_no, r.request_type), r.title, r.software, r.request_type, r.priority, r.status, r.requester_name, r.requester_business_unit, r.requester_department, r.assignee_name, r.progress, r.votes, (r as any).eval_delivery_date, r.created_at.slice(0, 10), r.decided_at?.slice(0, 10), r.released_at?.slice(0, 10)])]);
  return (<div className="space-y-3">
    {mode === 'rd' && <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Ticket groups">{RD_BUCKETS.map(([k, l]) => { const n = base.filter((r) => inRdBucket(k, r, me, today)).length; return <button key={k} role="tab" aria-selected={bucket === k} onClick={() => setBucket(k)} className={`rounded-full border px-3 py-1 text-xs font-medium ${bucket === k ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-400'}`}>{l} <b>{n}</b></button>; })}</div>}
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-64 max-w-full"><SearchBox value={q} onChange={setQ} placeholder="Ticket number or words in the title" /></div>
      <select className="input w-44" aria-label="Status" value={f.status} onChange={(e) => set('status', e.target.value)}><option value="">All statuses</option>{AI_STATUSES.filter((s) => s === f.status || base.some((r) => r.status === s)).map((s) => <option key={s} value={s}>{s} ({base.filter((r) => r.status === s).length})</option>)}</select>
      <select className="input w-52" aria-label="Type" value={f.type} onChange={(e) => set('type', e.target.value)}><option value="">All types</option>{AI_REQUEST_TYPES.map((s) => <option key={s}>{s}</option>)}</select>
      <select className="input w-44" aria-label="Software" value={f.software} onChange={(e) => set('software', e.target.value)}><option value="">All software</option>{AI_SOFTWARE.map((s) => <option key={s}>{s}</option>)}</select>
      <select className="input w-36" aria-label="Project" value={f.project} onChange={(e) => set('project', e.target.value)}><option value="">All projects</option><option>{AI_PROJECT}</option></select>
      {(mode === 'rd' || ctx.rd) && <select className="input w-44" aria-label="Assigned engineer" value={f.engineer} onChange={(e) => set('engineer', e.target.value)}><option value="">All engineers</option><option value="none">Unassigned</option>{ctx.engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}
      <label className="flex items-center gap-1 text-xs text-slate-500">From<input type="date" className="input w-36" value={f.from} onChange={(e) => set('from', e.target.value)} /></label>
      <label className="flex items-center gap-1 text-xs text-slate-500">To<input type="date" className="input w-36" value={f.to} onChange={(e) => set('to', e.target.value)} /></label>
      <span className="text-sm text-slate-500">{shown.length} of {base.length}</span>
      {mode === 'rd' && <button className="btn-secondary btn-sm ml-auto" onClick={() => { try { exportCsv(); } catch (e: any) { alert(e.message); } }}><Download size={14} />Export CSV</button>}
    </div>
    <DataTable rows={shown} cols={cols} rowKey={(r) => r.id} onRow={(r) => ctx.open(r.id)} initialSort={{ key: 'date', dir: 'desc' }} empty={<Empty title={base.length ? 'No ticket matches' : mode === 'mine' ? 'You have not sent an AI request yet' : 'No tickets yet'} hint={base.length ? 'Clear some of the filters.' : mode === 'mine' ? 'Open “Submit New Ticket” to send your first one.' : undefined} />} />
  </div>);
}
