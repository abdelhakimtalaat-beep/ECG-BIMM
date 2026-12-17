'use client';
import { compareByStatusThenManager, managerNames } from '@/lib/projectSort';
import { useMemo, useState } from 'react';
import { BellRing, ChevronDown, ChevronRight, FolderPlus, Pencil, Plus, Repeat, Trash2, UsersRound } from 'lucide-react';
import { useApp } from '@/components/store';
import { SearchSelect } from '@/components/SearchSelect';
import { occurrences, REPEAT_MAX, type Freq } from '@/lib/taskRepeat';
import { TaskCalendar } from '@/components/TaskCalendar';
import { Badge, Confirm, Empty, Field, Modal, PageHeader, StatusBadge, useToast } from '@/components/ui';
import { api, fmtDate } from '@/lib/client';
import { TASK_STATUSES, TASK_TEMPLATES, canEditTasks, commentMissing, canManageSubAreas, canEditTeamTasks, canManageTeams, isOverdue, managedProjectIds, taskStats } from '@/lib/tasks';
import type { Task, Team } from '@/lib/types';

const TONE: Record<string, 'gray' | 'blue' | 'amber' | 'green'> = { 'Not Started': 'gray', 'In Progress': 'blue', Pending: 'amber', Completed: 'green' };

export default function TasksPage() {
  const { me, data, emp, refresh, today } = useApp(); const toast = useToast();
  const areas = data.task_areas ?? [], tasks = data.tasks ?? [];
  const pById = useMemo(() => new Map(data.projects.map((p) => [p.id, p])), [data.projects]);
  const byStatusMgr = useMemo(() => compareByStatusThenManager(managerNames(data.assignments, data.employees)), [data.assignments, data.employees]);

  // one area per BIM Manager: employees tagged BIM Manager plus anybody who manages a project
  const managers = useMemo(() => {
    const ids = new Set(data.assignments.filter((a) => a.role === 'manager').map((a) => a.employee_id));
    data.employees.forEach((e) => { if (e.job_category === 'bim_manager') ids.add(e.id); });
    areas.forEach((a) => ids.add(a.manager_id));
    return [...ids].map((id) => emp.get(id)).filter((e): e is NonNullable<typeof e> => !!e && (e.active || areas.some((a) => a.manager_id === e.id))).sort((a, b) => a.name.localeCompare(b.name));
  }, [data.assignments, data.employees, areas, emp]);

  interface Group { id: string; name: string; kind: 'manager' | 'team'; team?: Team }
  const teams = data.teams ?? [];
  const groups: Group[] = useMemo(() => [...managers.map((m): Group => ({ id: m.id, name: m.name, kind: 'manager' })), ...teams.map((t): Group => ({ id: t.id, name: t.name, kind: 'team', team: t }))], [managers, teams]);
  const mine = me.employee_id && managers.some((m) => m.id === me.employee_id) ? me.employee_id : null;
  const [who, setWho] = useState<string>(mine ?? 'all');
  const [status, setStatus] = useState<string>('all');
  const [assignee, setAssignee] = useState<string>('all');
  const [open, setOpen] = useState<Set<string>>(new Set(mine ? [mine] : []));
  const [taskForm, setTaskForm] = useState<{ area_id: string; task?: Task } | null>(null);
  const [addArea, setAddArea] = useState<Group | null>(null);
  const [teamForm, setTeamForm] = useState<Partial<Team> | null>(null); const [delTeam, setDelTeam] = useState<Team | null>(null);
  const [delTask, setDelTask] = useState<Task | null>(null);
  const [delArea, setDelArea] = useState<string | null>(null);
  const [wrapDone, setWrapDone] = useState(() => { try { return localStorage.getItem('tasksWrapDone') === '1'; } catch { return false; } });
  const [showDone, setShowDone] = useState<Set<string>>(new Set()); // project areas whose completed tasks the user has opened again
  const setWrap = (v: boolean) => { setWrapDone(v); setShowDone(new Set()); try { localStorage.setItem('tasksWrapDone', v ? '1' : '0'); } catch {} };

  const overdue = tasks.filter((t) => isOverdue(t, today));
  const myOverdue = overdue.filter((t) => t.assignee_id && t.assignee_id === me.employee_id).length;
  const shown = groups.filter((m) => who === 'all' || m.id === who);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const visible = (t: Task) => (status === 'all' || (status === 'overdue' ? isOverdue(t, today) : t.status === status)) && (assignee === 'all' || (assignee === 'none' ? !t.assignee_id : t.assignee_id === assignee));
  const call = async (fn: () => Promise<any>, msg?: string) => { try { await fn(); if (msg) toast(msg); refresh(); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <div className="space-y-4">
      <PageHeader title="BIM Manager Tasks" subtitle="Each BIM Manager has an area. He adds his projects; he and his BIM Coordinators add and track the tasks. The Administrator can also create teams and choose their members; team members add projects and tasks. Everyone else can view."
        actions={canManageTeams(me.role) ? <button className="btn-primary" onClick={() => setTeamForm({})}><UsersRound size={16} />Add team</button> : undefined} />
      {overdue.length > 0 && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
        <BellRing size={18} className="shrink-0" /><span><b>{overdue.length} task{overdue.length === 1 ? ' is' : 's are'} overdue</b>{myOverdue > 0 && <> — <b>{myOverdue}</b> assigned to you</>}. Their due date has passed and they are not completed.</span>
        <button className="btn-secondary btn-sm ml-auto" onClick={() => { setStatus(status === 'overdue' ? 'all' : 'overdue'); setWho('all'); }}>{status === 'overdue' ? 'Show all tasks' : 'Show overdue tasks'}</button></div>}
      <div className="card flex flex-wrap items-end gap-3 p-3">
        <Field label="BIM Manager / Team"><select className="input w-56" value={who} onChange={(e) => setWho(e.target.value)}><option value="all">All BIM Managers and teams</option>{groups.map((m) => <option key={m.id} value={m.id}>{m.kind === 'team' ? `Team: ${m.name}` : m.name}</option>)}</select></Field>
        <Field label="Status"><select className="input w-40" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option>{TASK_STATUSES.map((s) => <option key={s}>{s}</option>)}<option value="overdue">⚠ Overdue only</option></select></Field>
        <Field label="Assignee"><select className="input w-48" value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="all">Everyone</option><option value="none">Unassigned</option>{data.employees.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={wrapDone} onChange={(e) => setWrap(e.target.checked)} />Wrap completed tasks</label>
        {me.employee_id && <button className="btn-secondary" onClick={() => setAssignee(assignee === me.employee_id ? 'all' : me.employee_id!)}>{assignee === me.employee_id ? 'Show everyone' : 'My tasks'}</button>}
      </div>

      {!shown.length ? <Empty title="No BIM Managers or teams found" /> : shown.map((m) => {
        const myAreas = areas.filter((a) => (m.kind === 'team' ? a.team_id : a.manager_id) === m.id).sort((a, b) => { const pa = a.project_id ? pById.get(a.project_id) : null, pb = b.project_id ? pById.get(b.project_id) : null; if (pa && pb) return byStatusMgr(pa, pb); if (pa && !pb) return -1; if (!pa && pb) return 1; return (a.custom_name ?? '').localeCompare(b.custom_name ?? ''); });
        const all = tasks.filter((t) => myAreas.some((a) => a.id === t.area_id));
        const st = taskStats(all, today);
        const editor = m.kind === 'team' ? canEditTeamTasks(me.role, me.employee_id, m.team!.member_ids) : canEditTasks(me.role, me.employee_id, m.id, data.assignments);
        const manage = m.kind === 'team' ? editor : canManageSubAreas(me.role, me.employee_id, m.id);
        const isOpen = open.has(m.id) || who !== 'all' || status === 'overdue';
        return (
          <section key={m.id} className="card overflow-hidden">
            <button className="flex w-full flex-wrap items-center gap-3 bg-brand-50 px-4 py-3 text-left" onClick={() => toggle(m.id)} aria-expanded={isOpen}>
              {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
              {m.kind === 'team' && <UsersRound size={16} className="text-brand-700" />}<span className="text-base font-semibold text-brand-900">{m.kind === 'team' ? `Team: ${m.name}` : m.name}</span>
              <span className="text-xs text-slate-500">{myAreas.length} project{myAreas.length === 1 ? '' : 's'}</span>
              <span className="ml-auto flex flex-wrap gap-2 text-xs"><Badge tone="blue">{st.open} open</Badge>{st.overdue > 0 && <Badge tone="red">{st.overdue} overdue</Badge>}<Badge tone="green">{st.done} done</Badge></span>
            </button>
            {isOpen && <div className="space-y-4 p-4">
              <TaskCalendar tasks={all.filter(visible)} today={today} isLate={(t) => isOverdue(t, today)} onOpen={editor ? (t) => setTaskForm({ area_id: t.area_id, task: t }) : undefined}
                detail={(t) => { const ar = areas.find((a) => a.id === t.area_id); const p = ar?.project_id ? pById.get(ar.project_id) : null; const label = p ? `${p.project_no ? p.project_no + ' · ' : ''}${p.name}` : (ar?.custom_name ?? null); return [label, t.assignee_id ? emp.get(t.assignee_id)?.name : 'Unassigned', t.status, [t.start_date, t.due_date].filter(Boolean).map((d) => fmtDate(d!)).join(' → ')].filter(Boolean).join(' · '); }} />
              {m.kind === 'team' && <p className="text-sm text-slate-600"><b>Members:</b> {m.team!.member_ids.length ? m.team!.member_ids.map((id) => emp.get(id)?.name ?? '—').join(', ') : 'none yet'}</p>}
              <div className="flex flex-wrap gap-2">{manage && <button className="btn-secondary btn-sm" onClick={() => setAddArea(m)}><FolderPlus size={14} />Add project / section</button>}
                {m.kind === 'team' && canManageTeams(me.role) && <><button className="btn-secondary btn-sm" onClick={() => setTeamForm(m.team!)}><Pencil size={14} />Edit team &amp; members</button><button className="btn-ghost btn-sm text-red-600" onClick={() => setDelTeam(m.team!)}><Trash2 size={14} />Delete team</button></>}</div>
              {!myAreas.length && <p className="text-sm text-slate-500">No projects yet.{manage ? (m.kind === 'team' ? ' Add a project to start tracking tasks.' : ' Add one of your projects to start tracking tasks.') : ''}</p>}
              {myAreas.map((a) => {
                const p = pById.get(a.project_id); const rows = tasks.filter((t) => t.area_id === a.id && visible(t));
                const wrapped = wrapDone && status !== 'Completed' && !showDone.has(a.id); const doneRows = rows.filter((t) => t.status === 'Completed'); const shownRows = wrapped ? rows.filter((t) => t.status !== 'Completed') : rows;
                return (
                  <div key={a.id} className="rounded-lg border border-slate-200">
                    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                      <b className="text-sm text-brand-800">{p ? `${p.project_no ? `${p.project_no} · ` : ''}${p.name}` : (a.custom_name ?? 'Section')}</b>{p ? <StatusBadge status={p.status} /> : <Badge tone="gray">Not a project</Badge>}
                      <span className="ml-auto flex gap-2">
                        {editor && <button className="btn-primary btn-sm" onClick={() => setTaskForm({ area_id: a.id })}><Plus size={14} />Add task</button>}
                        {manage && <button className="btn-ghost btn-sm text-red-600" aria-label="Remove project" onClick={() => setDelArea(a.id)}><Trash2 size={14} /></button>}
                      </span>
                    </div>
                    {!rows.length ? <p className="p-3 text-sm text-slate-500">No tasks{status !== 'all' || assignee !== 'all' ? ' match the filters' : ' yet'}.</p> : (
                      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Task', 'Building', 'Assignee', 'Start date', 'Due date', 'Status', 'Comment', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                        <tbody>{shownRows.map((t) => { const late = isOverdue(t, today); return (
                          <tr key={t.id} className={`border-t border-slate-100 ${late ? 'bg-red-50/60' : ''}`}>
                            <td className="td min-w-[14rem] font-medium">{t.title}{t.series_id && <span className="ml-1.5 inline-flex align-middle text-brand-600" title="Repeating task"><Repeat size={13} aria-label="Repeating task" /></span>}</td>
                            <td className="td whitespace-nowrap">{t.building_no ?? '—'}</td>
                            <td className="td whitespace-nowrap">{t.assignee_id ? emp.get(t.assignee_id)?.name ?? '—' : <span className="text-slate-400">Unassigned</span>}</td>
                            <td className="td whitespace-nowrap">{t.start_date ? fmtDate(t.start_date) : '—'}</td>
                            <td className={`td whitespace-nowrap ${late ? 'font-semibold text-red-600' : ''}`}>{t.due_date ? fmtDate(t.due_date) : '—'}{late && <span className="ml-1 inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-xs font-medium text-white"><BellRing size={11} />overdue</span>}</td>
                            <td className="td">{editor ? <select className="input w-36" value={t.status} aria-label={`Status of ${t.title}`} onChange={(e) => e.target.value === 'Pending' && commentMissing('Pending', t.comment) ? setTaskForm({ area_id: a.id, task: { ...t, status: 'Pending' } }) : call(() => api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { status: e.target.value } }))}>{TASK_STATUSES.map((s) => <option key={s}>{s}</option>)}</select> : <Badge tone={TONE[t.status] ?? 'gray'}>{t.status}</Badge>}</td>
                            <td className="td max-w-[16rem] text-xs text-slate-600" title={t.comment ?? ''}><span className="line-clamp-2">{t.comment ?? ''}</span></td>
                            <td className="td whitespace-nowrap">{editor && <><button className="btn-ghost btn-sm" aria-label="Edit task" onClick={() => setTaskForm({ area_id: a.id, task: t })}><Pencil size={14} /></button><button className="btn-ghost btn-sm text-red-600" aria-label="Delete task" onClick={() => setDelTask(t)}><Trash2 size={14} /></button></>}</td>
                          </tr>); })}
                          {doneRows.length > 0 && (wrapped || showDone.has(a.id)) && <tr className="border-t border-slate-100 bg-green-50/60"><td className="td" colSpan={8}><button className="inline-flex items-center gap-1 text-sm font-medium text-green-800" aria-expanded={!wrapped} onClick={() => setShowDone((s) => { const n = new Set(s); n.has(a.id) ? n.delete(a.id) : n.add(a.id); return n; })}>{wrapped ? <ChevronRight size={14} /> : <ChevronDown size={14} />}{wrapped ? `${doneRows.length} completed task${doneRows.length === 1 ? '' : 's'} — show` : `Hide ${doneRows.length} completed task${doneRows.length === 1 ? '' : 's'}`}</button></td></tr>}</tbody></table></div>)}
                  </div>);
              })}
            </div>}
          </section>);
      })}

      {teamForm && <TeamForm init={teamForm} onClose={() => setTeamForm(null)} onDone={async () => { setTeamForm(null); refresh(); }} />}
      <Confirm open={!!delTeam} title="Delete team" message={`Delete team "${delTeam?.name}" with its projects and ${tasks.filter((t) => areas.some((a) => a.id === t.area_id && a.team_id === delTeam?.id)).length} task(s)?`} confirmLabel="Delete" danger onClose={() => setDelTeam(null)} onConfirm={() => { const t = delTeam!; setDelTeam(null); call(() => api(`/api/teams/${t.id}`, { method: 'DELETE' }), 'Team deleted'); }} />
      {addArea && <AddArea group={addArea} onClose={() => setAddArea(null)} onDone={async () => { setAddArea(null); refresh(); }} />}
      {taskForm && <TaskForm {...taskForm} onClose={() => setTaskForm(null)} onDone={async () => { setTaskForm(null); refresh(); }} />}
      {delTask?.series_id && <Modal open onClose={() => setDelTask(null)} title="Delete repeating task" footer={<button className="btn-secondary" onClick={() => setDelTask(null)}>Cancel</button>}>
        <p className="mb-3 text-sm">"{delTask.title}" repeats. What do you want to delete?</p>
        <div className="flex flex-col gap-2">{([['', 'Only this task'], ['following', 'This task and the following ones'], ['all', 'All tasks of the series']] as const).map(([scope, label]) => <button key={scope} className={scope === 'all' ? 'btn-danger' : 'btn-secondary'} onClick={() => { const t = delTask!; setDelTask(null); call(() => api(`/api/tasks/${t.id}${scope ? `?scope=${scope}` : ''}`, { method: 'DELETE' }), 'Deleted'); }}>{label}</button>)}</div></Modal>}
      <Confirm open={!!delTask && !delTask.series_id} title="Delete task" message={`Delete "${delTask?.title}"?`} confirmLabel="Delete" danger onClose={() => setDelTask(null)} onConfirm={() => { const t = delTask!; setDelTask(null); call(() => api(`/api/tasks/${t.id}`, { method: 'DELETE' }), 'Task deleted'); }} />
      <Confirm open={!!delArea} title="Remove section" message={`Remove this section? Its ${tasks.filter((t) => t.area_id === delArea).length} task(s) will be deleted too.`} confirmLabel="Remove" danger onClose={() => setDelArea(null)} onConfirm={() => { const id = delArea!; setDelArea(null); call(() => api(`/api/task-areas/${id}`, { method: 'DELETE' }), 'Project removed'); }} />
    </div>
  );
}

function AddArea({ group, onClose, onDone }: { group: { id: string; kind: 'manager' | 'team' }; onClose: () => void; onDone: () => void }) {
  const { data } = useApp(); const toast = useToast(); const [mode, setMode] = useState<'project' | 'custom'>('project'); const [pid, setPid] = useState(''); const [custom, setCustom] = useState('');
  const isTeam = group.kind === 'team';
  const used = new Set((data.task_areas ?? []).filter((a) => (isTeam ? a.team_id : a.manager_id) === group.id && a.project_id).map((a) => a.project_id as string));
  const opts = (isTeam ? data.projects.map((p) => p.id) : managedProjectIds(group.id, data.assignments)).filter((id) => !used.has(id)).map((id) => data.projects.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p).sort(compareByStatusThenManager(managerNames(data.assignments, data.employees)));
  const title = custom.trim();
  const save = async () => { try { const body: any = { ...(isTeam ? { team_id: group.id } : { manager_id: group.id }) }; if (mode === 'project') body.project_id = pid; else body.custom_name = title; await api('/api/task-areas', { body }); toast(mode === 'project' ? 'Project added' : 'Section added'); onDone(); } catch (e: any) { toast(e.message, 'err'); } };
  return <Modal open onClose={onClose} title="Add section" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={mode === 'project' ? !pid : !title} onClick={save}>Add</button></>}>
    <div className="mb-3 flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-sm" role="tablist" aria-label="Kind of section">
      <button type="button" role="tab" aria-selected={mode === 'project'} className={`flex-1 rounded-md px-3 py-1.5 ${mode === 'project' ? 'bg-white font-medium text-brand-900 shadow-sm' : 'text-slate-600'}`} onClick={() => setMode('project')}>From a project</button>
      <button type="button" role="tab" aria-selected={mode === 'custom'} className={`flex-1 rounded-md px-3 py-1.5 ${mode === 'custom' ? 'bg-white font-medium text-brand-900 shadow-sm' : 'text-slate-600'}`} onClick={() => setMode('custom')}>Other (type a title)</button></div>
    {mode === 'project' ? <>
      <Field label={isTeam ? 'Project' : "Project (one of this BIM Manager's projects)"}><SearchSelect ariaLabel="Project" options={opts.map((p) => ({ value: p.id, label: `${p.project_no ? `${p.project_no} · ` : ''}${p.name}` }))} value={pid} onChange={setPid} /></Field>
      {!opts.length && <p className="mt-2 text-sm text-slate-500">All available projects are already added.</p>}</> :
      <Field label="Title" hint="A free-text title for tasks that are not tied to a project, e.g. “Department admin”, “Training”, “Weekly reports”."><input className="input" autoFocus placeholder="e.g. Department admin" value={custom} maxLength={200} onChange={(e) => setCustom(e.target.value)} /></Field>}
  </Modal>;
}

function TaskForm({ area_id, task, onClose, onDone }: { area_id: string; task?: Task; onClose: () => void; onDone: () => void }) {
  const { data, emp } = useApp(); const toast = useToast();
  const isTpl = (TASK_TEMPLATES as readonly string[]).includes(task?.title ?? '');
  const [preset, setPreset] = useState<string>(task ? (isTpl ? task.title : '__other') : '');
  const [f, setF] = useState({ building_no: task?.building_no ?? '', comment: task?.comment ?? '', title: task?.title ?? '', start_date: task?.start_date ?? '', due_date: task?.due_date ?? '', assignee_id: task?.assignee_id ?? '', status: task?.status ?? 'Not Started' });
  const area = (data.task_areas ?? []).find((a) => a.id === area_id);
  const team = new Set(area?.team_id ? (data.teams ?? []).find((t) => t.id === area.team_id)?.member_ids ?? [] : area?.project_id ? data.assignments.filter((a) => a.project_id === area.project_id).map((a) => a.employee_id) : []);
  const act = data.employees.filter((e) => e.active || e.id === f.assignee_id);
  const title = (preset === '__other' ? f.title : preset).trim();
  const needC = commentMissing(f.status, f.comment);
  const bad = !!f.start_date && !!f.due_date && f.due_date < f.start_date;
  const [rep, setRep] = useState(false); const [freq, setFreq] = useState<Freq>('weekly'); const [days, setDays] = useState<Set<number>>(new Set()); const [until, setUntil] = useState('');
  const occ = useMemo(() => (rep && until ? occurrences(f.start_date || null, f.due_date || null, { freq, weekdays: [...days], until }) : []), [rep, freq, days, until, f.start_date, f.due_date]);
  const repBad = rep && (!(f.start_date || f.due_date) || !until || !occ.length || occ.length > REPEAT_MAX || (freq === 'days' && !days.size));
  const DAYS: [string, number][] = [['Sat', 6], ['Sun', 0], ['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5]];
  const save = async () => {
    const body = { building_no: f.building_no.trim() || null, comment: f.comment.trim() || null, title, start_date: f.start_date || null, due_date: f.due_date || null, assignee_id: f.assignee_id || null, status: f.status };
    try { const r: any = task ? await api(`/api/tasks/${task.id}`, { method: 'PATCH', body }) : await api('/api/tasks', { body: { ...body, area_id, repeat: rep ? { freq, weekdays: [...days], until } : null } }); if (r?.count) { toast(`${r.count} repeating tasks added${(r.mail === 'sent' || r.mail === 'queued') ? '; the assignee was notified of the first one' : ''}`); onDone(); return; } toast((r?.mail === 'sent' || r?.mail === 'queued') ? 'Saved — assignee notified by e-mail' : r?.mail === 'failed' ? 'Saved, but the e-mail could not be sent' : r?.mail === 'off' ? 'Saved — e-mail notifications are not set up yet (SMTP_USER / SMTP_PASS)' : r?.mail === 'skipped' ? 'Saved — no e-mail sent (no assignee, or the assignee has no e-mail address)' : 'Saved'); onDone(); } catch (e: any) { toast(e.message, 'err'); }
  };
  return <Modal open onClose={onClose} title={task ? 'Edit task' : 'Add task'} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!title || bad || needC || repBad} onClick={save}>Save</button></>}>
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2"><Field label="Task"><select className="input" value={preset} onChange={(e) => setPreset(e.target.value)}><option value="">— choose a task —</option>{TASK_TEMPLATES.map((t) => <option key={t}>{t}</option>)}<option value="__other">Other (type a new task)…</option></select></Field>
        {preset === '__other' && <input className="input mt-2" autoFocus placeholder="Type the task name" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</div>
      <div className="col-span-2"><Field label="Building No."><input className="input" placeholder="e.g. B1, Tower A, 12" value={f.building_no} onChange={(e) => setF({ ...f, building_no: e.target.value })} /></Field></div>
      <Field label="Start date"><input type="date" className="input" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
      <Field label="Due date"><input type="date" className="input" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
      {bad && <p className="col-span-2 rounded bg-red-50 p-2 text-sm text-red-700">The due date is before the start date.</p>}
      {!task && <div className="col-span-2 rounded-lg border border-slate-200 p-3">
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4" checked={rep} onChange={(e) => setRep(e.target.checked)} /><Repeat size={14} />Repeat this task</label>
        {rep && <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Repeat"><select className="input" value={freq} onChange={(e) => setFreq(e.target.value as Freq)}><option value="daily">Every day</option><option value="weekly">Every week (same weekday)</option><option value="monthly">Every month (same day)</option><option value="days">On certain days of the week</option></select></Field>
          <Field label="Repeat until"><input type="date" className="input" value={until} min={f.start_date || f.due_date || undefined} onChange={(e) => setUntil(e.target.value)} /></Field>
          {freq === 'days' && <div className="col-span-2"><p className="label">Days</p><div className="flex flex-wrap gap-1.5">{DAYS.map(([n, i]) => <button type="button" key={n} aria-pressed={days.has(i)} onClick={() => setDays((x) => { const m = new Set(x); m.has(i) ? m.delete(i) : m.add(i); return m; })} className={`rounded-lg border px-3 py-1.5 text-sm ${days.has(i) ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{n}</button>)}</div></div>}
          <p className={`col-span-2 text-xs ${repBad && (until || freq === 'days') ? 'text-red-700' : 'text-slate-500'}`}>{!(f.start_date || f.due_date) ? 'Set a start or due date first: the repeat starts from it.' : !until ? 'Choose the date to repeat until.' : freq === 'days' && !days.size ? 'Choose at least one day.' : !occ.length ? 'The end date must be on or after the first date.' : occ.length > REPEAT_MAX ? `That would create ${occ.length}+ tasks (the limit is ${REPEAT_MAX}). Choose an earlier end date.` : `${occ.length} task${occ.length === 1 ? '' : 's'} will be created, from ${fmtDate(occ[0].start ?? occ[0].due!)} to ${fmtDate(occ[occ.length - 1].start ?? occ[occ.length - 1].due!)}. Each has the same length as the first. Only the first one starts with your chosen status; the others start as Not Started.`}</p></div>}</div>}
      <Field label="Assignee"><select className="input" value={f.assignee_id} onChange={(e) => setF({ ...f, assignee_id: e.target.value })}><option value="">— unassigned —</option>
        <optgroup label={area?.team_id ? 'Team members' : 'Project team'}>{act.filter((e) => team.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup>
        <optgroup label="Other engineers">{act.filter((e) => !team.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</optgroup></select></Field>
      <Field label="Status"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{TASK_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <div className="col-span-2"><Field label={f.status === 'Pending' ? 'Comment (required for Pending) *' : 'Comment'} hint={needC ? 'Explain why the task is pending.' : undefined}><textarea rows={3} className={`input ${needC ? 'border-red-400' : ''}`} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} /></Field></div>
    </div>
  </Modal>;
}

function TeamForm({ init, onClose, onDone }: { init: Partial<Team>; onClose: () => void; onDone: () => void }) {
  const { data } = useApp(); const toast = useToast(); const isNew = !init.id;
  const [name, setName] = useState(init.name ?? ''); const [sel, setSel] = useState<Set<string>>(new Set(init.member_ids ?? [])); const [find, setFind] = useState('');
  const list = data.employees.filter((e) => (e.active || sel.has(e.id)) && (!find.trim() || e.name.toLowerCase().includes(find.trim().toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name));
  const tog = (id: string) => setSel((x) => { const n = new Set(x); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const save = async () => { try { const body = { name: name.trim(), member_ids: [...sel] }; await api(isNew ? '/api/teams' : `/api/teams/${init.id}`, { method: isNew ? 'POST' : 'PATCH', body }); toast(isNew ? 'Team added' : 'Team updated'); onDone(); } catch (e: any) { toast(e.message, 'err'); } };
  return <Modal open onClose={onClose} title={isNew ? 'Add team' : 'Edit team'} footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!name.trim()} onClick={save}>Save</button></>}>
    <div className="space-y-3">
      <Field label="Team name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={`Members (${sel.size} selected)`} hint="Members can add projects and add or edit the tasks of this team.">
        <input className="input mb-2" placeholder="Search engineers…" value={find} onChange={(e) => setFind(e.target.value)} /></Field>
      <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 p-2">{list.map((e) => <label key={e.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" className="h-4 w-4" checked={sel.has(e.id)} onChange={() => tog(e.id)} />{e.name}<span className="text-xs text-slate-500">{e.job_title}</span></label>)}</div>
    </div>
  </Modal>;
}
