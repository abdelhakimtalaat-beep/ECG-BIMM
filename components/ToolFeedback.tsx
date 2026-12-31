'use client';
import { useCallback, useEffect, useState } from 'react';
import { Star, ThumbsUp, Trash2 } from 'lucide-react';
import { api, fmtDateTime } from '@/lib/client';
import { FB_BODY_MAX, FB_LABEL, statusesFor } from '@/lib/toolFeedback';
import { Badge, Spinner, useToast } from './ui';
import { useProfile } from './profile';

interface Review { id: string; stars: number; body: string | null; author_name: string; created_at: string; mine: boolean }
interface Msg { id: string; kind: 'help' | 'proposal'; body: string; status: string; author_name: string; author_email: string | null; reply: string | null; replied_by: string | null; replied_at: string | null; created_at: string; mine: boolean; votes: number; voted: boolean; can_answer: boolean; assignee_employee_id: string | null; assignee_name: string | null }
interface Person { id: string; name: string; job_title: string; email: string; has_account: boolean }
interface Resp { summary: { n: number; avg: number }; reviews: Review[]; messages: Msg[]; staff: boolean; admin: boolean; people: Person[] }

export function Stars({ value, size = 16, onPick }: { value: number; size?: number; onPick?: (n: number) => void }) {
  return <span className="inline-flex items-center gap-0.5" role={onPick ? 'radiogroup' : 'img'} aria-label={`${value} of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => {
    const on = n <= Math.round(value); const s = <Star size={size} className={on ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />;
    return onPick ? <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${n} star${n > 1 ? 's' : ''}`} className="rounded p-0.5 hover:scale-110" onClick={() => onPick(n)}>{s}</button> : <span key={n}>{s}</span>;
  })}</span>;
}

/** The Feedback tab of a BIM tool: reviews (1 to 5 stars), questions / troubleshooting and update proposals. Open to every signed-in user, general access included. */
export function ToolFeedback({ toolId, onSummary }: { toolId: string; onSummary?: (s: { n: number; avg: number }) => void }) {
  const toast = useToast(); const { ask } = useProfile(); const [d, setD] = useState<Resp | null>(null); const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0); const [comment, setComment] = useState(''); const [kind, setKind] = useState<'help' | 'proposal'>('help'); const [text, setText] = useState(''); const [ans, setAns] = useState<Record<string, string>>({}); const [st, setSt] = useState<Record<string, string>>({}); const [asg, setAsg] = useState<Record<string, string>>({});
  const base = `/api/bim-tools/${toolId}/feedback`;
  const load = useCallback(async () => { const r = await api<Resp>(base); setD(r); onSummary?.(r.summary); const mine = r.reviews.find((x) => x.mine); if (mine) { setStars(mine.stars); setComment(mine.body ?? ''); } }, [base]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load().catch((e) => toast(e.message, 'err')); }, [load]);   // eslint-disable-line react-hooks/exhaustive-deps
  const post = async (body: any, ok: string) => { if (!ask()) return false; setBusy(true); try { await api(base, { method: 'POST', body }); toast(ok); await load(); return true; } catch (e: any) { toast(e.message, 'err'); return false; } finally { setBusy(false); } };
  const del = async (fid: string) => { if (!window.confirm('Delete this?')) return; try { await api(`${base}?fid=${fid}`, { method: 'DELETE' }); await load(); } catch (e: any) { toast(e.message, 'err'); } };
  const answer = async (m: Msg) => { setBusy(true); try { const r: any = await api(base, { method: 'PATCH', body: { id: m.id, reply: ans[m.id]?.trim() || undefined, status: st[m.id] && st[m.id] !== m.status ? st[m.id] : undefined } }); toast(r?.mail ? 'Saved. The sender is notified by e-mail' : 'Saved'); setAns((x) => ({ ...x, [m.id]: '' })); await load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  const assign = async (m: Msg, employee: string | null) => { setBusy(true); try { const r: any = await api(base, { method: 'PATCH', body: { id: m.id, assignee_employee_id: employee } }); toast(employee ? (r?.note === 'no-account' ? 'Assigned and e-mailed. This person has no portal account, so he cannot answer in the portal' : 'Assigned. The engineer is notified by e-mail') : 'Assignment removed'); await load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  const vote = async (m: Msg) => { if (!ask()) return; try { await api(`${base}/vote`, { method: 'POST', body: { fid: m.id, on: !m.voted } }); await load(); } catch (e: any) { toast(e.message, 'err'); } };
  if (!d) return <Spinner label="Loading" />;
  const mineRev = d.reviews.find((r) => r.mine);
  return (<div className="space-y-5">
    <section>
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-brand-900">Reviews</h3>{d.summary.n > 0 ? <><Stars value={d.summary.avg} /><span className="text-sm text-slate-600">{d.summary.avg.toFixed(1)} of 5 ({d.summary.n} review{d.summary.n > 1 ? 's' : ''})</span></> : <span className="text-sm text-slate-500">No review yet</span>}</div>
      <div className="mt-2 rounded-lg border border-slate-200 p-3"><p className="text-sm font-medium">{mineRev ? 'Your review (you can change it)' : 'Rate this tool'}</p>
        <div className="mt-1"><Stars value={stars} size={24} onPick={setStars} /></div>
        <textarea className="input mt-2 h-16" placeholder="Your comment (optional)" maxLength={FB_BODY_MAX} value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="mt-2 flex gap-2"><button className="btn-primary btn-sm" disabled={busy || !stars} onClick={() => post({ kind: 'review', stars, body: comment }, 'Thank you for your review')}>{mineRev ? 'Update my review' : 'Send review'}</button>{mineRev && <button className="btn-ghost btn-sm text-red-600" onClick={() => del(mineRev.id)}><Trash2 size={14} />Delete mine</button>}</div></div>
      <ul className="mt-2 space-y-2">{d.reviews.filter((r) => !r.mine || r.body).slice(0, 50).map((r) => <li key={r.id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm"><div className="flex flex-wrap items-center gap-2"><Stars value={r.stars} size={14} /><b className="text-slate-800">{r.author_name}</b><span className="text-xs text-slate-400">{fmtDateTime(new Date(r.created_at))}</span></div>{r.body && <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.body}</p>}</li>)}</ul>
    </section>
    <section>
      <h3 className="font-semibold text-brand-900">Ask, report a problem or propose an update</h3>
      <p className="text-xs text-slate-500">Questions are private: only you, the Administrator, the BIM Managers and the engineer assigned to it see them. Update requests are visible to everybody who sees this tool, and everybody can vote on them. You get every answer and every status change by e-mail.</p>
      <div className="mt-2 rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap gap-4 text-sm">{(['help', 'proposal'] as const).map((k) => <label key={k} className="flex items-center gap-2"><input type="radio" name="fbkind" checked={kind === k} onChange={() => setKind(k)} />{k === 'help' ? 'Ask how to use it / troubleshooting' : 'Propose an update of the tool'}</label>)}</div>
        <textarea className="input mt-2 h-24" placeholder={kind === 'help' ? 'Describe your question or the problem (Revit version, what you did, the message you see)…' : 'Describe the update you propose and why it helps…'} maxLength={FB_BODY_MAX} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn-primary btn-sm mt-2" disabled={busy || text.trim().length < 5} onClick={async () => { if (await post({ kind, body: text }, 'Sent. You will get the answer by e-mail')) setText(''); }}>Send</button></div>
      {(['help', 'proposal'] as const).map((k) => { const list = d.messages.filter((m) => m.kind === k).sort((a, b) => (k === 'proposal' ? b.votes - a.votes : 0)); return (<div key={k} className="mt-4">
        <h4 className="text-sm font-semibold text-brand-900">{k === 'help' ? 'Questions and troubleshooting' : 'Update requests (everybody can vote)'}</h4>
        <ul className="mt-1 space-y-2">{list.map((m) => <li key={m.id} className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={m.status === 'Open' || m.status === 'New' ? 'amber' : m.status === 'Closed' ? 'gray' : 'green'}>{m.status}</Badge><b className="text-slate-800">{m.author_name}</b>{m.author_email && <span className="text-xs text-slate-500">{m.author_email}</span>}<span className="text-xs text-slate-400">{fmtDateTime(new Date(m.created_at))}</span>
            {m.assignee_name && <Badge tone="blue" title="Assigned engineer">{m.assignee_name}</Badge>}
            <span className="ml-auto flex items-center gap-1">{k === 'proposal' && <button type="button" className={`btn-sm ${m.voted ? 'btn-primary' : 'btn-secondary'}`} disabled={m.mine} title={m.mine ? 'You cannot vote on your own request' : m.voted ? 'Remove my vote' : 'Vote for this update'} onClick={() => vote(m)}><ThumbsUp size={14} />{m.votes}</button>}
              {(m.mine || d.admin) && <button className="btn-ghost btn-sm text-red-600" title="Delete" onClick={() => del(m.id)}><Trash2 size={14} /></button>}</span></div>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{m.body}</p>
          {m.reply && <div className="mt-2 rounded bg-emerald-50 px-3 py-2"><p className="text-xs font-semibold text-emerald-800">Answer from {m.replied_by}{m.replied_at ? ` · ${fmtDateTime(new Date(m.replied_at))}` : ''}</p><p className="mt-0.5 whitespace-pre-wrap text-slate-800">{m.reply}</p></div>}
          {d.admin && <div className="mt-2 flex flex-wrap items-center gap-2"><select className="input w-64" aria-label="Assign an engineer" value={asg[m.id] ?? m.assignee_employee_id ?? ''} onChange={(e) => setAsg((x) => ({ ...x, [m.id]: e.target.value }))}><option value="">Assign an engineer (org chart)…</option>{d.people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.has_account ? '' : ' (no portal account)'}</option>)}</select>
            <button className="btn-secondary btn-sm" disabled={busy || !(asg[m.id] ?? m.assignee_employee_id) || (asg[m.id] ?? m.assignee_employee_id) === m.assignee_employee_id} onClick={() => assign(m, asg[m.id]!)}>Assign and e-mail</button>{m.assignee_employee_id && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => { setAsg((x) => ({ ...x, [m.id]: '' })); assign(m, null); }}>Remove assignment</button>}</div>}
          {m.can_answer && <div className="mt-2 space-y-2"><textarea className="input h-16" placeholder={m.reply ? 'Add another answer…' : 'Your answer…'} maxLength={3000} value={ans[m.id] ?? ''} onChange={(e) => setAns((x) => ({ ...x, [m.id]: e.target.value }))} />
            <div className="flex flex-wrap items-center gap-2"><label className="text-xs text-slate-500">Status <select className="input ml-1 w-40" value={st[m.id] ?? m.status} onChange={(e) => setSt((x) => ({ ...x, [m.id]: e.target.value }))}>{statusesFor(k).map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
              <button className="btn-primary btn-sm" disabled={busy || (!(ans[m.id] ?? '').trim() && (st[m.id] ?? m.status) === m.status)} onClick={() => answer(m)}>Save and e-mail the sender</button></div></div>}
        </li>)}{!list.length && <li className="text-sm text-slate-500">{k === 'help' ? (d.staff ? 'No question yet.' : 'You have not sent a question yet.') : 'No update request yet.'}</li>}</ul></div>); })}
    </section>
  </div>);
}
