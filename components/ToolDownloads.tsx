'use client';
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api, fmtDateTime } from '@/lib/client';
import { DL_LABEL, downloadsCsv, type DlRow } from '@/lib/toolDownloads';
import { Badge, Spinner, useToast } from './ui';

/** Download history of a tool: who, which version, when. For the Administrator, the BIM Managers and everybody on the org chart. */
export function ToolDownloads({ toolId, toolName }: { toolId: string; toolName: string }) {
  const toast = useToast(); const [d, setD] = useState<{ total: number; people: number; rows: DlRow[] } | null>(null);
  useEffect(() => { api<{ total: number; people: number; rows: DlRow[] }>(`/api/bim-tools/${toolId}/downloads`).then(setD).catch((e) => { toast(e.message, 'err'); setD({ total: 0, people: 0, rows: [] }); }); }, [toolId]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Spinner label="Loading" />;
  const csv = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([downloadsCsv(toolName, d.rows)], { type: 'text/csv;charset=utf-8' })); a.download = `${toolName.replace(/[^\w.\- ]+/g, '_')} - downloads.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  return (<div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3 text-sm"><span><b>{d.total}</b> download{d.total === 1 ? '' : 's'} by <b>{d.people}</b> {d.people === 1 ? 'person' : 'people'}</span>{d.rows.length < d.total && <span className="text-xs text-slate-500">(the latest {d.rows.length} are listed)</span>}
      {!!d.rows.length && <button className="btn-secondary btn-sm ml-auto" onClick={csv}><Download size={14} />Export to Excel (CSV)</button>}</div>
    <p className="text-xs text-slate-500">Setup files and the user guide stored in the portal are counted at the moment they are downloaded. For a link (SharePoint, the server) the portal counts the click on the link, not the download itself, and cannot see anyone who opens such a link directly.</p>
    {!d.rows.length ? <p className="text-sm text-slate-500">Nobody has downloaded this tool yet.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="p-2">Date and time</th><th className="p-2">Person</th><th className="p-2">Version</th><th className="p-2">What</th></tr></thead>
      <tbody>{d.rows.map((r, i) => <tr key={i} className="border-b border-slate-100"><td className="whitespace-nowrap p-2 text-slate-600">{fmtDateTime(new Date(r.at))}</td><td className="p-2">{r.user_name && <span className="font-medium text-slate-800">{r.user_name} </span>}<span className="text-xs text-slate-500">{r.user_email}</span>{r.is_guest && <> <Badge tone="amber">General access</Badge></>}</td><td className="p-2">{r.version ?? '—'}</td><td className="p-2 text-slate-600">{DL_LABEL[r.what]}</td></tr>)}</tbody></table></div>}
  </div>);
}
