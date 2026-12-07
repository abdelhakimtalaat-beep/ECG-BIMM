'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader, Spinner, useToast } from '@/components/ui';
import { useApp } from '@/components/store';
import { api } from '@/lib/client';
import { isRd } from '@/lib/aiTickets';
import { SubmitForm } from '@/components/ai/SubmitForm';
import { TicketList } from '@/components/ai/TicketList';
import { TicketDrawer } from '@/components/ai/TicketDrawer';
import { Repository } from '@/components/ai/Repository';
import { Admin, Dashboard, Reports } from '@/components/ai/Dashboards';
import type { Ctx, Engineer, Row } from '@/components/ai/shared';

const PAGES: [string, string, 'all' | 'rd' | 'admin'][] = [['dashboard', 'Dashboard', 'all'], ['submit', 'Submit New Request', 'all'], ['mine', 'My Tickets', 'all'], ['rd', 'R&D Ticket Management', 'rd'], ['skills', 'AI Skills & MCP Repository', 'all'], ['solutions', 'AI Solutions Repository', 'all'], ['reports', 'Reports & Analytics', 'rd'], ['admin', 'Administration', 'admin']];

export default function AiTicketsPage() {
  const { me } = useApp(); const toast = useToast(); const rd = isRd(me as any); const admin = me.role === 'admin';
  const [page, setPage] = useState('dashboard'); const [bucket, setBucket] = useState('all'); const [rows, setRows] = useState<Row[] | null>(null); const [engineers, setEngineers] = useState<Engineer[]>([]); const [openId, setOpenId] = useState<string | null>(null);
  const reload = useCallback(async () => { const r = await api<{ tickets: Row[]; engineers?: Engineer[] }>('/api/ai-tickets'); setRows(r.tickets); setEngineers(r.engineers ?? []); }, []);
  useEffect(() => { reload().catch((e) => toast(e.message, 'err')); const t = new URLSearchParams(window.location.search).get('t'); if (t) setOpenId(t); }, [reload]);   // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { setOpenId(null); try { const u = new URL(window.location.href); u.searchParams.delete('t'); window.history.replaceState(null, '', u.toString()); } catch { /* ignore */ } };
  const ctx: Ctx = useMemo(() => ({ rows: rows ?? [], rd, admin, meId: me.id, engineers, reload, open: setOpenId }), [rows, rd, admin, me.id, engineers, reload]);
  const pages = PAGES.filter(([, , who]) => who === 'all' || (who === 'rd' && rd) || (who === 'admin' && admin));
  const go = (p: string, b?: string) => { setPage(p); if (b) setBucket(b); };
  return (<div>
    <PageHeader title="AI Tickets" subtitle="Ask the BIM R&D team for AI integrations, MCP Skills, workflow automation and research. Everything is tracked here from your idea to the released solution." />
    <nav className="mb-4 flex flex-wrap gap-1 border-b border-slate-200" role="tablist" aria-label="AI Tickets sections">{pages.map(([k, l]) => <button key={k} role="tab" aria-selected={page === k} onClick={() => setPage(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${page === k ? 'border-brand-600 text-brand-800' : 'border-transparent text-slate-600 hover:text-brand-700'}`}>{l}</button>)}</nav>
    {!rows ? <Spinner /> : <>
      {page === 'dashboard' && <Dashboard ctx={ctx} go={go} />}
      {page === 'submit' && <SubmitForm rows={ctx.rows} onCreated={async (id) => { await reload(); setPage('mine'); setOpenId(id); }} />}
      {page === 'mine' && <TicketList ctx={ctx} mode="mine" bucket="all" setBucket={setBucket} />}
      {page === 'rd' && rd && <TicketList ctx={ctx} mode="rd" bucket={bucket} setBucket={setBucket} />}
      {page === 'skills' && <Repository kind="skill" onOpen={setOpenId} canOpen={(id) => ctx.rows.some((r) => r.id === id)} />}
      {page === 'solutions' && <Repository kind="solution" onOpen={setOpenId} canOpen={(id) => ctx.rows.some((r) => r.id === id)} />}
      {page === 'reports' && rd && <Reports ctx={ctx} />}
      {page === 'admin' && admin && <Admin ctx={ctx} />}</>}
    {openId && <TicketDrawer key={openId} id={openId} ctx={ctx} onClose={close} />}
  </div>);
}
