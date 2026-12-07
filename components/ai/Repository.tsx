'use client';
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, ThumbsUp } from 'lucide-react';
import { Badge, Empty, SearchBox, Spinner, useToast } from '@/components/ui';
import { api, fmtDate } from '@/lib/client';
import { AI_CATEGORIES, AI_SOFTWARE, STAGES, aiNo, matches } from '@/lib/aiTickets';

interface Item { id: string; ticket_no: number; title: string; category: string; software: string; stage: string; status: string; kind: 'skill' | 'solution'; votes: number; voted: boolean; votable: boolean; description: string | null; solution: string | null; method: string | null; progress: number | null; release_version: string | null; release_notes: string | null; documentation: string | null; user_guide: string | null; released_at: string | null; deprecated_reason: string | null; docs: { id: string | null; name: string | null; url: string | null }[] }
const TONE: Record<string, 'gray' | 'blue' | 'amber' | 'red' | 'green'> = { 'Proposed Ideas': 'gray', 'Approved R&D Initiatives': 'blue', 'Solutions Under Development': 'amber', 'Released Company Solutions': 'green', 'Deprecated Solutions': 'red' };

/** Repository for everybody. `kind` splits "AI Skills & MCP" from "AI Solutions". Employees vote on approved initiatives here. */
export function Repository({ kind, onOpen, canOpen }: { kind: 'skill' | 'solution'; onOpen: (id: string) => void; canOpen: (id: string) => boolean }) {
  const toast = useToast(); const [items, setItems] = useState<Item[] | null>(null); const [q, setQ] = useState(''); const [stage, setStage] = useState(''); const [cat, setCat] = useState(''); const [sw, setSw] = useState(''); const [sort, setSort] = useState('votes'); const [sel, setSel] = useState<string | null>(null);
  const load = () => api<{ items: Item[] }>('/api/ai-tickets/repository').then((r) => setItems(r.items)).catch((e) => toast(e.message, 'err'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => (items ?? []).filter((x) => x.kind === kind && (!stage || x.stage === stage) && (!cat || x.category === cat) && (!sw || x.software === sw) && (!q.trim() || matches(x, q))).sort((a, b) => (sort === 'votes' ? b.votes - a.votes : sort === 'new' ? b.ticket_no - a.ticket_no : a.title.localeCompare(b.title))), [items, kind, stage, cat, sw, q, sort]);
  const vote = async (x: Item) => { try { await api(`/api/ai-tickets/${x.id}`, { method: 'PATCH', body: { action: 'vote', on: !x.voted } }); await load(); } catch (e: any) { toast(e.message, 'err'); } };
  if (!items) return <Spinner />;
  const one = list.find((x) => x.id === sel) ?? null;
  return (<div className="space-y-3">
    <p className="text-sm text-slate-600">{kind === 'skill' ? 'Skills and MCP tools requested, in development and available to the company.' : 'Automations, integrations and research solutions requested, in development and available to the company.'} Vote for the approved ones you would use: votes help the R&D team to prioritize.</p>
    <div className="flex flex-wrap items-center gap-2"><div className="w-64 max-w-full"><SearchBox value={q} onChange={setQ} placeholder="Search the repository" /></div>
      <select className="input w-56" aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)}><option value="">All stages</option>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
      <select className="input w-52" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{AI_CATEGORIES.map((s) => <option key={s}>{s}</option>)}</select>
      <select className="input w-44" aria-label="Software" value={sw} onChange={(e) => setSw(e.target.value)}><option value="">All software</option>{AI_SOFTWARE.map((s) => <option key={s}>{s}</option>)}</select>
      <select className="input w-40" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="votes">Most voted</option><option value="new">Newest</option><option value="az">A to Z</option></select><span className="text-sm text-slate-500">{list.length} found</span></div>
    {!list.length ? <Empty title="Nothing found" hint="Clear the filters, or submit a new request." /> : <ul className="grid gap-3 md:grid-cols-2">{list.map((x) => <li key={x.id} className="card flex flex-col p-3">
      <div className="flex flex-wrap items-center gap-1.5"><span className="font-mono text-xs text-slate-500">{aiNo(x.ticket_no)}</span><Badge tone={TONE[x.stage] ?? 'gray'}>{x.stage}</Badge>{x.release_version && <Badge tone="green">v{x.release_version}</Badge>}</div>
      <h3 className="mt-1 text-sm font-semibold text-brand-900">{x.title}</h3><p className="text-xs text-slate-500">{x.category} · {x.software}{x.method ? ` · ${x.method}` : ''}</p>
      {(x.solution || x.description) && <p className="mt-1 line-clamp-3 text-sm text-slate-700">{x.solution ?? x.description}</p>}
      {x.progress != null && x.stage === 'Solutions Under Development' && <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-brand-500" style={{ width: `${x.progress}%` }} /></div>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
        {x.votable ? <button className={`btn-sm ${x.voted ? 'btn-primary' : 'btn-secondary'}`} onClick={() => vote(x)} aria-pressed={x.voted}><ThumbsUp size={14} />{x.voted ? 'Voted' : 'Vote'} · {x.votes}</button> : <span className="text-xs text-slate-400">{x.stage === 'Proposed Ideas' ? 'Voting opens once approved' : ''}</span>}
        <button className="btn-ghost btn-sm ml-auto" onClick={() => (canOpen(x.id) ? onOpen(x.id) : setSel(sel === x.id ? null : x.id))}>{canOpen(x.id) ? 'Open ticket' : sel === x.id ? 'Hide details' : 'Details'}</button></div>
      {sel === x.id && <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2 text-sm">
        {x.released_at && <p className="text-xs text-slate-500">Released {fmtDate(x.released_at)}</p>}{x.deprecated_reason && <p className="text-red-700">Deprecated: {x.deprecated_reason}</p>}
        {x.description && <p className="whitespace-pre-wrap"><b>Request:</b> {x.description}</p>}{x.solution && <p className="whitespace-pre-wrap"><b>Solution:</b> {x.solution}</p>}
        {x.release_notes && <p className="whitespace-pre-wrap"><b>Release notes:</b> {x.release_notes}</p>}{x.user_guide && <p className="whitespace-pre-wrap"><b>User guide:</b> {x.user_guide}</p>}{x.documentation && <p className="whitespace-pre-wrap"><b>Documentation:</b> {x.documentation}</p>}
        {x.docs.map((d, i) => <a key={i} className="flex items-center gap-1 text-brand-700 underline" target="_blank" rel="noopener noreferrer" href={d.id ? `/api/files/${d.id}` : d.url ?? '#'}><ExternalLink size={12} />{d.name ?? d.url}</a>)}
        {!x.description && !x.solution && <p className="text-slate-500">Details are published once the request is approved.</p>}</div>}
    </li>)}</ul>}
  </div>);
}
