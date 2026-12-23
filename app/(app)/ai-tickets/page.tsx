'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageHeader, Spinner, useToast } from '@/components/ui';
import { useApp } from '@/components/store';
import { api } from '@/lib/client';
import { isRd } from '@/lib/aiTickets';
import { SubmitForm } from '@/components/ai/SubmitForm';
import { TicketList } from '@/components/ai/TicketList';
import { TicketDrawer } from '@/components/ai/TicketDrawer';
import { Admin, Dashboard, Reports } from '@/components/ai/Dashboards';
import type { Ctx, Engineer, Row } from '@/components/ai/shared';

const PAGES: [string, string, 'all' | 'rd' | 'admin' | 'assigned' | 'general'][] = [['dashboard', 'Dashboard', 'all'], ['submit', 'Submit New Ticket', 'all'], ['mine', 'My Tickets', 'all'], ['all', 'All Tickets', 'general'], ['assigned', 'Assigned to me', 'assigned'], ['rd', 'All Tickets', 'rd'], ['reports', 'Reports & Analytics', 'rd'], ['admin', 'Administration', 'admin']];

export default function AiTicketsPage() {
  const { me } = useApp(); const toast = useToast(); const rd = isRd(me as any); const admin = me.role === 'admin';
  const [page, setPage] = useState('dashboard'); const [bucket, setBucket] = useState('all'); const [rows, setRows] = useState<Row[] | null>(null); const [engineers, setEngineers] = useState<Engineer[]>([]); const [openId, setOpenId] = useState<string | null>(null);
  const reload = useCallback(async () => { const r = await api<{ tickets: Row[]; engineers?: Engineer[] }>('/api/ai-tickets'); setRows(r.tickets); setEngineers(r.engineers ?? []); }, []);
  useEffect(() => { reload().catch((e) => toast(e.message, 'err')); const t = new URLSearchParams(window.location.search).get('t'); if (t) setOpenId(t); }, [reload]);   // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { setOpenId(null); try { const u = new URL(window.location.href); u.searchParams.delete('t'); window.history.replaceState(null, '', u.toString()); } catch { /* ignore */ } };
  const ctx: Ctx = useMemo(() => ({ rows: rows ?? [], rd, admin, meId: me.id, engineers, reload, open: setOpenId }), [rows, rd, admin, me.id, engineers, reload]);
  const pages = PAGES.filter(([, , who]) => who === 'all' || (who === 'rd' && rd) || (who === 'admin' && admin) || (who === 'general' && !rd) || (who === 'assigned' && !rd && (rows ?? []).some((r) => r.assignee_id === me.id)));
  const go = (p: string, b?: string) => { setPage(p); if (b) setBucket(b); };
  return (<div>
    <PageHeader title="New Idea" subtitle="Send your idea to the BIM R&D team: a new tool, an AI solution, an update to a BIM standard or any general idea. Every submitted idea is visible to all colleagues, and everything is tracked here from your idea to the released solution." />
    <nav className="mb-4 flex flex-wrap gap-1 border-b border-slate-200" role="tablist" aria-label="New Idea sections">{pages.map(([k, l]) => <button key={k} role="tab" aria-selected={page === k} onClick={() => setPage(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${page === k ? 'border-brand-600 text-brand-800' : 'border-transparent text-slate-600 hover:text-brand-700'}`}>{l}</button>)}</nav>
    {!rows ? <Spinner /> : <>
      {page === 'dashboard' && <Dashboard ctx={ctx} go={go} />}
      {page === 'submit' && <SubmitForm rows={ctx.rows} onCreated={async (id) => { await reload(); setPage('mine'); setOpenId(id); }} />}
      {page === 'mine' && <TicketList ctx={ctx} mode="mine" bucket="all" setBucket={setBucket} />}
      {page === 'all' && !rd && <TicketList ctx={ctx} mode="all" bucket="all" setBucket={setBucket} />}
      {page === 'assigned' && <TicketList ctx={ctx} mode="assigned" bucket="all" setBucket={setBucket} />}
      {page === 'rd' && rd && <TicketList ctx={ctx} mode="rd" bucket={bucket} setBucket={setBucket} />}
      {page === 'reports' && rd && <Reports ctx={ctx} />}
      {page === 'admin' && admin && <Admin ctx={ctx} />}</>}
    {openId && <TicketDrawer key={openId} id={openId} ctx={ctx} onClose={close} />}
  </div>);
}
