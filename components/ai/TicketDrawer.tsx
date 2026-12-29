'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, ExternalLink, FileUp, Link2, Lock, Paperclip, ThumbsUp, Trash2 } from 'lucide-react';
import { ConvertDialog } from '@/components/ConvertDialog';
import { TICKET_TYPES } from '@/lib/tickets';
import { Badge, Confirm, Drawer, Field, Spinner, useToast } from '@/components/ui';
import { useProfile } from '@/components/profile';
import { useApp } from '@/components/store';
import { api, fmtDate, fmtDateTime as fmtDT, todayLocal } from '@/lib/client';
/** The shared formatter wants a Date; the API sends ISO text. */
const fmtDateTime = (s: string | Date | null | undefined) => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? fmtDT(d) : '—'; };
import { ACTION_NEEDED, AI_FEASIBILITY, AI_FILE_KINDS, AI_METHODS, SPECIAL_STATUSES, aiNo, isOverdue, safeUrl, votable, type Move } from '@/lib/aiTickets';
import { drawerLabels, typeGuide } from '@/lib/aiTypeGuide';
import { PriorityPill, StatusPill, Timeline, checkFile, sendFile, sizeText, type Ctx } from './shared';

interface Detail { ticket: any; comments: any[]; events: any[]; files: any[]; voted: boolean; stage: string | null; moves: Move[]; can: Record<string, boolean> }
const Sec = ({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) => <section className="mt-4 rounded-xl border border-slate-200 p-3"><div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-brand-900">{title}</h3>{right}</div>{children}</section>;
const Row2 = ({ k, v }: { k: string; v: React.ReactNode }) => (v === null || v === undefined || v === '' ? null : <div className="flex gap-2 py-0.5 text-sm"><dt className="w-36 shrink-0 text-slate-500">{k}</dt><dd className="min-w-0 flex-1 whitespace-pre-wrap break-words">{v}</dd></div>);

export function TicketDrawer({ id, ctx, onClose }: { id: string; ctx: Ctx; onClose: () => void }) {
  const { me } = useApp(); const toast = useToast(); const { ask } = useProfile(); const [d, setD] = useState<Detail | null>(null); const [busy, setBusy] = useState(false); const [conv, setConv] = useState(false); const [del, setDel] = useState(false);
  const load = useCallback(async () => { const r = await api<Detail>(`/api/ai-tickets/${id}`); setD(r); }, [id]);
  useEffect(() => { load().catch((e) => { toast(e.message, 'err'); onClose(); }); }, [load]);   // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (body: any, ok: string, then?: () => void): Promise<boolean> => { setBusy(true); try { await api(`/api/ai-tickets/${id}`, { method: 'PATCH', body }); toast(ok); await load(); await ctx.reload(); then?.(); return true; } catch (e: any) { toast(e.message, 'err'); return false; } finally { setBusy(false); } };
  if (!d) return <Drawer open onClose={onClose} title="Ticket" width="max-w-3xl"><Spinner /></Drawer>;
  const t = d.ticket; const can = d.can; const today = todayLocal(); const rd = can.rd; const tg = typeGuide(t.request_type); const dl = drawerLabels(t.request_type);
  return (<Drawer open onClose={onClose} title={`${aiNo(t.ticket_no, t.request_type)} · ${t.title}`} width="max-w-3xl">
    <div className="flex flex-wrap items-center gap-2"><StatusPill s={t.status} /><PriorityPill p={t.priority} />{d.stage && <Badge tone="blue">{d.stage}</Badge>}{isOverdue(t, today) && <Badge tone="red">Overdue</Badge>}{t.deprecated_at && <Badge tone="gray">Deprecated</Badge>}{t.is_sample && <Badge>Sample ticket</Badge>}
      {votable(t) && <button className={`btn-sm ml-auto ${d.voted ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} onClick={() => run({ action: 'vote', on: !d.voted }, d.voted ? 'Vote removed' : 'Thanks for your vote')}><ThumbsUp size={14} />{d.voted ? 'Voted' : 'Vote'} ({t.votes})</button>}</div>
    <div className="mt-8 px-1"><Timeline t={t} labels /></div>
    {can.own && ACTION_NEEDED[t.status] && <div role="status" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"><b>Action required:</b> {ACTION_NEEDED[t.status]}</div>}

    <Sec title="Ticket summary"><dl>
      <Row2 k="Project" v={t.project_name} /><Row2 k="Request type" v={t.request_type} /><Row2 k="Skill request" v={t.skill_kind} /><Row2 k="Software" v={t.software === 'Others' && t.software_other ? `Others: ${t.software_other}` : t.software} />
      <Row2 k="Assigned engineer" v={t.assignee_name ?? 'Not assigned yet'} /><Row2 k="Watchers" v={t.watchers?.length ? t.watchers.join(', ') : null} /><Row2 k="Submitted" v={fmtDateTime(t.created_at)} /><Row2 k="Expected delivery" v={t.eval_delivery_date ? fmtDate(t.eval_delivery_date) : null} />
      <Row2 k="Development progress" v={t.progress ? `${t.progress}%` : null} /></dl>
      {[[dl.description, t.description], [dl.current, t.current_workflow], [dl.proposed, t.proposed_workflow], [dl.outcome, t.expected_outcome], [dl.value, t.expected_value]].filter(([, v]) => v).map(([k, v]) => <div key={k} className="mt-2 rounded-lg bg-slate-50 p-2.5"><p className="label">{k}</p><p className="whitespace-pre-wrap text-sm">{v}</p></div>)}
      {[t.software_version, t.existing_tools, t.reference_standards, t.constraints_text].some(Boolean) && <dl className="mt-2 border-t border-slate-100 pt-2"><Row2 k="Software version" v={t.software_version} /><Row2 k={tg.details.tools?.label ?? 'Existing tools'} v={t.existing_tools} /><Row2 k={tg.details.standards.label} v={t.reference_standards} /><Row2 k={tg.details.constraints.label} v={t.constraints_text} /></dl>}
    </Sec>
    <Sec title="Requester"><dl><Row2 k="Name" v={t.requester_name} /><Row2 k="E-mail" v={t.requester_email} /><Row2 k="Business Unit" v={t.requester_business_unit} /><Row2 k="Discipline" v={t.requester_department} /><Row2 k="Position" v={t.requester_position} /><Row2 k="Ext. No." v={t.requester_ext} /><Row2 k="Mobile No." v={t.requester_mobile} /><Row2 k="Graduation year" v={t.requester_graduation_year} /></dl></Sec>

    <Moves d={d} busy={busy} run={run} ask={ask} />
    {rd && <Team d={d} ctx={ctx} busy={busy} run={run} />}
    {rd ? <EvalForm key={`e${t.updated_at}`} d={d} busy={busy} run={run} /> : (t.eval_decision || t.eval_solution) && <Sec title="Evaluation result"><dl><Row2 k="Decision" v={t.eval_decision} /><Row2 k="Reason" v={t.eval_reason} /><Row2 k="Proposed solution" v={t.eval_solution} /><Row2 k="Implementation method" v={t.eval_method} /><Row2 k="Expected delivery" v={t.eval_delivery_date ? fmtDate(t.eval_delivery_date) : null} /></dl></Sec>}
    <Release key={`r${t.updated_at}`} d={d} busy={busy} run={run} />
    <Conversation d={d} busy={busy} run={run} ask={ask} />
    <Files d={d} id={id} reload={async () => { await load(); await ctx.reload(); }} run={run} meId={me.id} />
    <Sec title="History and audit trail"><ol className="space-y-1 text-xs text-slate-600">{d.events.map((e, i) => <li key={i} className="flex flex-wrap gap-x-2"><span className="whitespace-nowrap text-slate-400">{fmtDateTime(e.at)}</span><b className="text-slate-700">{e.by_name}</b><span>{e.action}{e.from_status && e.to_status ? `: ${e.from_status} → ${e.to_status}` : ''}{e.note ? ` (${e.note})` : ''}</span>{e.internal && <span className="text-amber-600">internal</span>}</li>)}</ol></Sec>
    {can.admin && <div className="mt-6 flex gap-2"><button className="btn-secondary ml-auto" onClick={() => setConv(true)}><ArrowRightLeft size={14} />Convert to BIM Support</button><button className="btn-danger" onClick={() => setDel(true)}><Trash2 size={14} />Delete request</button></div>}
    {conv && <ConvertDialog title={`Convert ${aiNo(t.ticket_no, t.request_type)} to BIM Support`} intro="The request moves to the BIM Support tab as a ticket of the type you choose, with status New. It gets a new number, and the requester is told by e-mail. Assign it there." warning="The request is removed from New Idea together with its votes, evaluation, history and extra files. Only its text, the first image and the comments visible to the requester are kept in BIM Support. This cannot be undone." label="BIM Support ticket type" options={TICKET_TYPES} confirmLabel="Convert" onClose={() => setConv(false)} onConfirm={async (ticket_type) => { try { const r: any = await api(`/api/ai-tickets/${id}/convert`, { method: 'POST', body: { ticket_type } }); toast(`Converted to BIM Support ${r?.number ?? ''}`); setConv(false); await ctx.reload(); onClose(); } catch (e: any) { toast(e.message, 'err'); } }} />}
    <Confirm open={del} title="Delete request" message={`Delete ${aiNo(t.ticket_no, t.request_type)} with its comments, history, votes and files? This cannot be undone.`} confirmLabel="Delete" danger onClose={() => setDel(false)} onConfirm={async () => { setDel(false); try { await api(`/api/ai-tickets/${id}`, { method: 'DELETE' }); toast('Request deleted'); await ctx.reload(); onClose(); } catch (e: any) { toast(e.message, 'err'); } }} />
  </Drawer>);
}

/** The status buttons the rules allow now, with the note the move needs. */
function Moves({ d, busy, run, ask }: { d: Detail; busy: boolean; run: (b: any, ok: string, then?: () => void) => Promise<boolean>; ask: () => boolean }) {
  const [pick, setPick] = useState<Move | null>(null); const [note, setNote] = useState(''); const [dup, setDup] = useState('');
  const main = d.moves.filter((m) => !(SPECIAL_STATUSES as readonly string[]).includes(m.to) || m.label.startsWith('Resume')); const special = d.moves.filter((m) => !main.includes(m));
  if (!d.moves.length) return null;
  const go = async () => { if (!pick) return; if (pick.by === 'requester' && !ask()) return; await run({ action: 'status', to: pick.to, note: note.trim() || null, duplicate_no: pick.to === 'Duplicate Request' && /^\d+$/.test(dup.replace(/\D/g, '')) ? Number(dup.replace(/\D/g, '')) : null }, `Status: ${pick.to}`, () => { setPick(null); setNote(''); setDup(''); }); };
  const btn = (m: Move) => <button key={m.to} className={`btn-sm ${m.by === 'requester' || m.by === 'admin' && /Approve|Release/.test(m.label) ? 'btn-primary' : /Reject|Defer/.test(m.label) ? 'btn-secondary text-red-700' : 'btn-secondary'}`} disabled={busy} onClick={() => { setPick(m); setNote(''); }}>{m.label}</button>;
  return (<Sec title="Next step"><div className="flex flex-wrap gap-2">{main.map(btn)}</div>
    {special.length > 0 && <details className="mt-2 text-sm"><summary className="cursor-pointer text-slate-600">More: classify, put on hold, mark as duplicate...</summary><div className="mt-2 flex flex-wrap gap-2">{special.map(btn)}</div></details>}
    {pick && <div className="mt-3 rounded-lg border border-brand-300 bg-brand-50/40 p-3"><p className="mb-1 text-sm font-semibold text-brand-900">{pick.label} <span className="font-normal text-slate-500">→ {pick.to}</span></p>
      <textarea className="input min-h-[72px]" autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder={pick.hint ?? (pick.note === 'optional' ? 'Note (optional)' : 'Note')} aria-label="Note" />
      {pick.to === 'Duplicate Request' && <input className="input mt-2 w-60" value={dup} onChange={(e) => setDup(e.target.value)} placeholder="Original ticket number (optional)" aria-label="Original ticket number" />}
      <p className="mt-1 text-xs text-slate-500">{pick.note === 'required' ? 'A note is required. ' : ''}The note is shown to the requester in the conversation{pick.by === 'requester' ? ' and sent to the engineer' : ' and e-mailed with the status change'}.</p>
      <div className="mt-2 flex gap-2"><button className="btn-primary btn-sm" disabled={busy || (pick.note === 'required' && note.trim().length < 3)} onClick={go}>Confirm</button><button className="btn-ghost btn-sm" onClick={() => setPick(null)}>Cancel</button></div></div>}
  </Sec>);
}

/** Assignment, priority and development progress (R&D team). */
function Team({ d, ctx, busy, run }: { d: Detail; ctx: Ctx; busy: boolean; run: (b: any, ok: string) => Promise<boolean> }) {
  const t = d.ticket; const [eng, setEng] = useState(t.assignee_id ?? ''); const [prog, setProg] = useState<number>(t.progress ?? 0); const [pnote, setPnote] = useState('');
  return (<Sec title="Assignment, priority and progress"><div className="grid gap-3 sm:grid-cols-2">
    <Field label="Assigned engineer"><div className="flex gap-2"><select className="input" disabled={!d.can.assign} value={eng} onChange={(e) => setEng(e.target.value)}><option value="">— nobody —</option>{t.assignee_id && !ctx.engineers.some((e) => e.id === t.assignee_id) && <option value={t.assignee_id}>{t.assignee_name ?? 'Current engineer'}</option>}{ctx.engineers.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
      <button className="btn-secondary btn-sm" disabled={busy || !d.can.assign || eng === (t.assignee_id ?? '')} onClick={() => run({ action: 'assign', assignee_id: eng || null }, 'Assignment saved')}>Assign</button></div>
      {!t.assignee_id && d.can.assign && !ctx.admin && <button className="btn-primary btn-sm mt-2" disabled={busy} onClick={() => run({ action: 'assign', assignee_id: ctx.meId }, 'The ticket is yours')}>Take this ticket</button>}
      {!d.can.assign && <p className="mt-1 text-xs text-slate-500">Assigned to a colleague. Only the Administrator can reassign it.</p>}</Field>
    <Field label="Priority"><select className="input" value={t.priority} disabled={busy} onChange={(e) => run({ action: 'priority', priority: e.target.value }, 'Priority saved')}>{['Low', 'Medium', 'High', 'Urgent'].map((p) => <option key={p}>{p}</option>)}</select></Field>
    {d.can.manage && <div className="sm:col-span-2"><Field label={`Development progress: ${prog}%`}><div className="flex flex-wrap items-center gap-2"><input type="range" min={0} max={100} step={5} value={prog} onChange={(e) => setProg(Number(e.target.value))} className="min-w-[10rem] flex-1" aria-label="Progress" />
      <input className="input min-w-[10rem] flex-1" value={pnote} onChange={(e) => setPnote(e.target.value)} placeholder="Progress update for the requester (optional)" maxLength={2000} /><button className="btn-secondary btn-sm" disabled={busy || (prog === (t.progress ?? 0) && !pnote.trim())} onClick={() => run({ action: 'progress', progress: prog, note: pnote.trim() || null }, 'Progress saved')}>Save</button></div></Field></div>}
  </div></Sec>);
}

const EV: [string, string, 'area' | 'text'][] = [['eval_assessment', 'Technical assessment *', 'area'], ['eval_solution', 'Proposed solution *', 'area'], ['eval_approach', 'Development approach', 'area'], ['eval_impact', 'Potential impact across company projects', 'area'], ['eval_compat_bim', 'Compatibility with current BIM software', 'text'], ['eval_compat_mcp', 'Compatibility with the company MCP architecture', 'text'], ['eval_security', 'Security and confidentiality requirements', 'text'], ['eval_existing', 'Does an existing solution already cover it?', 'text'], ['eval_dependencies', 'Dependencies', 'text']];
/** The evaluation record (R&D team). The decision itself (approve / reject / defer) is made by the Administrator with the status buttons. */
function EvalForm({ d, busy, run }: { d: Detail; busy: boolean; run: (b: any, ok: string) => Promise<boolean> }) {
  const t = d.ticket; const keys = [...EV.map(([k]) => k), 'eval_feasibility', 'eval_method', 'eval_effort_days', 'eval_users', 'eval_delivery_date'];
  const [v, setV] = useState<Record<string, any>>(() => ({ ...Object.fromEntries(keys.map((k) => [k, t[k] ?? ''])), eval_standard: t.eval_standard === true ? 'yes' : t.eval_standard === false ? 'no' : '' }));
  const set = (k: string, x: any) => setV((o) => ({ ...o, [k]: x })); const ro = !d.can.evaluate;
  return (<Sec title="R&D evaluation record" right={t.eval_decision ? <Badge tone={t.eval_decision === 'Approved' ? 'green' : t.eval_decision === 'Rejected' ? 'red' : 'gray'}>{t.eval_decision}</Badge> : <Badge>No decision yet</Badge>}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Technical feasibility"><select className="input" disabled={ro} value={v.eval_feasibility} onChange={(e) => set('eval_feasibility', e.target.value)}><option value="">—</option>{AI_FEASIBILITY.map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Implementation method *"><select className="input" disabled={ro} value={v.eval_method} onChange={(e) => set('eval_method', e.target.value)}><option value="">—</option>{AI_METHODS.map((x) => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Estimated effort (days) *"><input className="input" disabled={ro} inputMode="decimal" value={v.eval_effort_days} onChange={(e) => set('eval_effort_days', e.target.value)} /></Field>
      <Field label="Expected delivery date *"><input type="date" className="input" disabled={ro} value={String(v.eval_delivery_date ?? '').slice(0, 10)} onChange={(e) => set('eval_delivery_date', e.target.value)} /></Field>
      <Field label="Users who may benefit"><input className="input" disabled={ro} inputMode="numeric" value={v.eval_users} onChange={(e) => set('eval_users', e.target.value)} /></Field>
      <Field label="Should it become a company-wide standard?"><select className="input" disabled={ro} value={v.eval_standard} onChange={(e) => set('eval_standard', e.target.value)}><option value="">—</option><option value="yes">Yes</option><option value="no">No</option></select></Field>
      {EV.map(([k, l, kind]) => <div key={k} className={kind === 'area' ? 'sm:col-span-2' : ''}><Field label={l}>{kind === 'area' ? <textarea className="input min-h-[64px]" disabled={ro} value={v[k]} onChange={(e) => set(k, e.target.value)} maxLength={4000} /> : <input className="input" disabled={ro} value={v[k]} onChange={(e) => set(k, e.target.value)} maxLength={4000} />}</Field></div>)}
    </div>
    {t.eval_reason && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm"><b>{t.eval_decision === 'Rejected' ? 'Rejection' : 'Deferral'} reason:</b> {t.eval_reason}</p>}
    <p className="mt-2 text-xs text-slate-500">Internal: never shown to the requester except the decision, its reason, the proposed solution, the method and the delivery date.{t.eval_by ? ` Last saved by ${t.eval_by}.` : ''}</p>
    {!ro && <div className="mt-2"><button className="btn-primary btn-sm" disabled={busy} onClick={() => run({ action: 'evaluate', fields: { ...v, eval_standard: v.eval_standard === 'yes' ? true : v.eval_standard === 'no' ? false : null } }, 'Evaluation saved')}>Save evaluation</button></div>}
  </Sec>);
}

/** Testing instructions, release notes and documentation. */
function Release({ d, busy, run }: { d: Detail; busy: boolean; run: (b: any, ok: string) => Promise<boolean> }) {
  const t = d.ticket; const [v, setV] = useState<Record<string, string>>({ testing_notes: t.testing_notes ?? '', release_version: t.release_version ?? '', release_notes: t.release_notes ?? '', documentation: t.documentation ?? '', user_guide: t.user_guide ?? '', lessons_learned: t.lessons_learned ?? '' }); const [why, setWhy] = useState(''); const [dep, setDep] = useState(false);
  const rd = d.can.rd; const edit = d.can.release_info; const has = ['testing_notes', 'release_version', 'release_notes', 'documentation', 'user_guide', 'lessons_learned'].some((k) => t[k]);
  if (!rd && !has) return null;
  const set = (k: string, x: string) => setV((o) => ({ ...o, [k]: x }));
  const F = ([['testing_notes', 'Testing instructions / test version'], ['release_version', 'Release version'], ['release_notes', 'Release notes'], ['documentation', 'Technical documentation'], ['user_guide', 'User guide'], ['lessons_learned', 'Lessons learned']] as [string, string][]).filter(([k]) => edit || t[k]);
  return (<Sec title="Testing and release" right={t.deploy_approved_by ? <span className="text-xs text-emerald-700">Deployment approved by {t.deploy_approved_by}{t.deploy_approved_at ? `, ${fmtDate(t.deploy_approved_at)}` : ''}</span> : undefined}>
    <div className="grid gap-3 sm:grid-cols-2">{F.map(([k, l]) => <div key={k} className={k === 'release_version' ? '' : 'sm:col-span-2'}><Field label={l}>{edit ? (k === 'release_version' ? <input className="input" value={v[k]} maxLength={40} onChange={(e) => set(k, e.target.value)} /> : <textarea className="input min-h-[64px]" value={v[k]} maxLength={6000} onChange={(e) => set(k, e.target.value)} />) : <p className="whitespace-pre-wrap text-sm">{t[k]}</p>}</Field></div>)}</div>
    {edit && <div className="mt-2 flex flex-wrap items-center gap-2"><button className="btn-primary btn-sm" disabled={busy} onClick={() => run({ action: 'release_info', fields: v }, 'Saved')}>Save</button><span className="text-xs text-slate-500">Release notes and a version are required before the Administrator can release. Releasing approves the deployment; nothing is deployed to production automatically.</span></div>}
    {d.can.deprecate && !t.deprecated_at && <div className="mt-3 border-t border-slate-100 pt-2">{dep ? <div className="flex flex-wrap gap-2"><input className="input min-w-[14rem] flex-1" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why is this solution deprecated?" /><button className="btn-secondary btn-sm text-red-700" disabled={busy || why.trim().length < 3} onClick={() => run({ action: 'deprecate', reason: why }, 'Marked as deprecated')}>Deprecate</button><button className="btn-ghost btn-sm" onClick={() => setDep(false)}>Cancel</button></div> : <button className="btn-ghost btn-sm text-red-700" onClick={() => setDep(true)}>Mark this solution as deprecated…</button>}</div>}
    {t.deprecated_at && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm">Deprecated on {fmtDate(t.deprecated_at)}: {t.deprecated_reason}{d.can.admin && <button className="btn-ghost btn-sm ml-2" disabled={busy} onClick={() => run({ action: 'deprecate', undo: true }, 'Restored')}>Restore</button>}</p>}
  </Sec>);
}

const KIND_LABEL: Record<string, string> = { comment: 'Comment', clarification: 'Clarification request', progress: 'Progress update', testing: 'Testing instructions', feedback: 'Feedback / modification request', release: 'Release notification', closure: 'Closure' };
/** The conversation between the requester and the R&D team (public) plus internal R&D notes (R&D only). */
function Conversation({ d, busy, run, ask }: { d: Detail; busy: boolean; run: (b: any, ok: string, then?: () => void) => Promise<boolean>; ask: () => boolean }) {
  const [body, setBody] = useState(''); const [kind, setKind] = useState('comment'); const [internal, setInternal] = useState(false); const rd = d.can.rd;
  return (<Sec title="Conversation">
    <ul className="space-y-2">{d.comments.map((c) => <li key={c.id} className={`rounded-lg border p-2.5 text-sm ${c.internal ? 'border-amber-300 bg-amber-50' : c.author_side === 'rd' ? 'border-brand-200 bg-brand-50/50' : 'border-slate-200 bg-white'}`}>
      <p className="mb-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500"><b className="text-slate-700">{c.author_name}</b><span>{c.author_side === 'rd' ? 'R&D team' : 'Requester'}</span><span>{fmtDateTime(c.created_at)}</span>{c.internal ? <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><Lock size={11} />Internal R&D note</span> : c.kind !== 'comment' && <Badge tone="blue">{KIND_LABEL[c.kind] ?? c.kind}</Badge>}</p>
      <p className="whitespace-pre-wrap">{c.body}</p></li>)}
      {!d.comments.length && <li className="text-sm text-slate-500">No messages yet.</li>}</ul>
    {d.can.comment ? <div className="mt-3"><textarea className="input min-h-[72px]" value={body} onChange={(e) => setBody(e.target.value)} placeholder={internal ? 'Internal note for the R&D team only' : rd ? 'Write to the requester' : 'Write a message to the R&D team'} aria-label="Message" maxLength={5000} />
      <div className="mt-2 flex flex-wrap items-center gap-2">{rd && <select className="input w-60" value={kind} onChange={(e) => setKind(e.target.value)} disabled={internal} aria-label="Message type">{Object.entries(KIND_LABEL).filter(([k]) => k !== 'closure').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        {rd && <label className="flex items-center gap-1.5 text-sm text-amber-800"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /><Lock size={13} />Internal note (the requester never sees it)</label>}
        <button className="btn-primary btn-sm ml-auto" disabled={busy || body.trim().length < 2} onClick={() => { if (!rd && !ask()) return; run({ action: 'comment', body: body.trim(), kind: internal ? 'comment' : kind, internal }, internal ? 'Internal note saved' : 'Message sent', () => { setBody(''); setKind('comment'); }); }}>{internal ? 'Save note' : 'Send message'}</button></div>
      {!rd && <p className="mt-1 text-xs text-slate-500">You can answer here. There is no need to create a new ticket for the same request.</p>}</div> : <p className="mt-2 text-xs text-slate-500">This ticket is closed.</p>}
  </Sec>);
}

/** Files and links of the ticket. Internal files are for the R&D team only; documentation of a released solution is public. */
function Files({ d, id, reload, run, meId }: { d: Detail; id: string; reload: () => Promise<void>; run: (b: any, ok: string) => Promise<boolean>; meId: string }) {
  const toast = useToast(); const ref = useRef<HTMLInputElement>(null); const [kind, setKind] = useState('attachment'); const [internal, setInternal] = useState(false); const [pub, setPub] = useState(false); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(false); const rd = d.can.rd;
  const up = async (fl: FileList | null) => { setBusy(true); try { for (const f of [...(fl ?? [])]) { const m = checkFile(f); if (m) { toast(m, 'err'); continue; } await sendFile(id, f, { kind, internal, pub }); } await reload(); toast('File added'); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); } };
  return (<Sec title={`Attachments (${d.files.length})`}>
    <ul className="divide-y divide-slate-100 text-sm">{d.files.map((f) => <li key={f.id} className="flex flex-wrap items-center gap-2 py-1.5"><Paperclip size={13} className="shrink-0 text-slate-400" />
      {f.attachment_id ? <a className="min-w-0 flex-1 truncate text-brand-700 underline" href={`/api/files/${f.attachment_id}`} {...(/\.(png|jpe?g|webp|gif)$/i.test(f.filename ?? '') ? { target: '_blank', rel: 'noopener noreferrer' } : { download: f.filename })}>{f.filename}</a> : <a className="inline-flex min-w-0 flex-1 items-center gap-1 truncate text-brand-700 underline" href={f.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={12} />{f.url}</a>}
      <span className="text-xs text-slate-400">{sizeText(f.size_bytes)} · {f.kind} · {f.by_name}</span>{f.internal && <Badge tone="amber">Internal</Badge>}{f.public_doc && <Badge tone="green">Public document</Badge>}
      {(rd || (f.by_id === meId && !f.internal && d.ticket.status !== 'Closed')) && <button className="btn-ghost btn-sm" aria-label={`Remove ${f.filename ?? 'link'}`} onClick={() => run({ action: 'remove_file', file_id: f.id }, 'Removed')}><Trash2 size={13} /></button>}</li>)}
      {!d.files.length && <li className="py-1 text-slate-500">No files yet.</li>}</ul>
    {d.can.comment && <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
      <div className="flex flex-wrap items-center gap-2"><select className="input w-36" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type">{AI_FILE_KINDS.filter((k) => rd || (k !== 'result' && k !== 'document')).map((k) => <option key={k}>{k}</option>)}</select>
        {rd && <label className="flex items-center gap-1 text-xs text-amber-800"><input type="checkbox" checked={internal} onChange={(e) => { setInternal(e.target.checked); if (e.target.checked) setPub(false); }} />Internal (R&D only)</label>}
        {rd && !internal && <label className="flex items-center gap-1 text-xs text-emerald-800"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} />Public document of a released solution</label>}
        <input ref={ref} type="file" multiple className="hidden" onChange={(e) => { up(e.target.files); e.target.value = ''; }} /><button className="btn-secondary btn-sm" disabled={busy} onClick={() => ref.current?.click()}><FileUp size={14} />{busy ? 'Uploading…' : 'Add files'}</button></div>
      <div className="flex flex-wrap gap-2"><input className="input min-w-[14rem] flex-1" dir="ltr" placeholder="https:// link (video, big file, document)" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Link" /><button className="btn-secondary btn-sm" disabled={!url.trim()} onClick={async () => { if (!safeUrl(url)) { toast('The link must start with http:// or https://', 'err'); return; } if (await run({ action: 'add_link', url, kind: kind === 'sample' || kind === 'result' || kind === 'document' ? kind : kind, internal, public_doc: pub }, 'Link added')) setUrl(''); }}><Link2 size={14} />Add link</button></div>
    </div>}
  </Sec>);
}
