'use client';
import { Badge } from '@/components/ui';
import { api, guardDownload, saveBlob } from '@/lib/client';
import { AI_FILE_EXTS, AI_FILE_MAX, aiFileOk, statusTone, timelineOf, type AiRow } from '@/lib/aiTickets';

/** A ticket as the list endpoint sends it. */
export interface Row extends AiRow { request_type?: string; votes: number; voted: boolean; updated_at: string; status_at: string; progress: number; is_sample?: boolean }
export interface Engineer { id: string; name: string }
export interface Ctx { rows: Row[]; rd: boolean; admin: boolean; meId: string; engineers: Engineer[]; reload: () => Promise<void>; open: (id: string) => void }

export const StatusPill = ({ s }: { s: string }) => <Badge tone={statusTone(s)}>{s}</Badge>;
const PTONE = { Low: 'gray', Medium: 'blue', High: 'amber', Urgent: 'red' } as const;
export const PriorityPill = ({ p }: { p: string }) => <Badge tone={(PTONE as any)[p] ?? 'gray'}>{p}</Badge>;
export const Progress = ({ v }: { v: number }) => <div className="flex items-center gap-2" title={`${v}%`}><div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-brand-500" style={{ width: `${v}%` }} /></div><span className="text-xs text-slate-500">{v}%</span></div>;

/** The colour-coded progress line (Requested > Under study > Approved > In Progress > Testing > Published, or ending in Rejected). */
export function Timeline({ t, labels }: { t: { status: string; resume_status?: string | null; released_at?: string | null }; labels?: boolean }) {
  const { steps, rejected, stage } = timelineOf(t); const dot = labels ? 20 : 14;
  return (<div className={labels ? 'w-full max-w-xl' : 'min-w-[8.5rem]'} role="img" aria-label={`Progress: ${stage}. ${steps.map((x) => `${x.label}${x.done ? ' reached' : ''}`).join(', ')}`} title={stage}>
    <div className="flex items-center">{steps.map((x, i) => <div key={x.label} className={`flex items-center ${i ? 'flex-1' : ''}`}>
      {i > 0 && <div className="h-0.5 flex-1" style={{ background: x.done ? (rejected ? '#0E5C7D' : '#111827') : '#CBD5E1' }} />}
      <div className="relative flex shrink-0 flex-col items-center">{labels && <span className={`absolute bottom-full mb-1 whitespace-nowrap text-xs ${x.current ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{x.label}</span>}
        <span className={`block rounded-full border ${x.current ? 'ring-2 ring-brand-400 ring-offset-1' : ''}`} style={{ width: dot, height: dot, background: x.done ? x.color : '#FFFFFF', borderColor: x.done ? '#111827' : '#CBD5E1' }} /></div></div>)}</div>
    {!labels && <p className="mt-0.5 text-[11px] font-medium text-slate-600">{stage}</p>}
  </div>);
}
/** A table as a CSV file (opens in Excel, any language). */
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  guardDownload(); const esc = (v: unknown) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  saveBlob(new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), name);
}
/** The message when a file cannot be attached, or null. */
export const checkFile = (f: File): string | null => !aiFileOk(f.name) ? `${f.name}: this file type is not accepted. Accepted: ${AI_FILE_EXTS.join(', ')}. Zip it, or add a link.` : f.size > AI_FILE_MAX ? `${f.name}: a file must be 4 MB or smaller. Add a link for bigger files (videos, models).` : f.size === 0 ? `${f.name}: the file is empty` : null;
export const sendFile = (ticketId: string, file: File, o: { kind?: string; internal?: boolean; pub?: boolean } = {}) =>
  api(`/api/ai-tickets/${ticketId}/files`, { method: 'POST', raw: file, headers: { 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(file.name), 'x-kind': o.kind ?? 'attachment', ...(o.internal ? { 'x-internal': '1' } : {}), ...(o.pub ? { 'x-public': '1' } : {}) } });
export const sizeText = (n: number | null | undefined) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
/** Tile used on the dashboards. */
export function Tile({ label, value, tone = 'brand', onClick, hint }: { label: string; value: React.ReactNode; tone?: 'brand' | 'amber' | 'red' | 'green'; onClick?: () => void; hint?: string }) {
  const c = { brand: 'text-brand-800', amber: 'text-amber-600', red: 'text-red-600', green: 'text-emerald-600' }[tone];
  const inner = <><p className="text-xs font-medium text-slate-500">{label}</p><p className={`mt-1 text-2xl font-bold ${c}`}>{value}</p>{hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}</>;
  return onClick ? <button type="button" onClick={onClick} className="card p-3 text-left transition hover:border-brand-300 hover:shadow-md">{inner}</button> : <div className="card p-3">{inner}</div>;
}
