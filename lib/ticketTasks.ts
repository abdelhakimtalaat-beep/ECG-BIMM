// BIM Ticket -> Tasks tab. A ticket that is taken ("I will solve it") or handed over becomes an In Progress task of that person,
// under the ticket's project; the project is added to the BIM Manager's area when it is not there yet.
import { one, q } from './db';
import { ticketNo } from './tickets';

/** The project with Project No. "BIM" (used by New Tool tickets), or null. */
export const bimProjectId = async () => (await one<{ id: string }>(`select id from projects where upper(btrim(project_no))='BIM' order by created_at limit 1`).catch(() => null))?.id ?? null;
/** The employee record of a portal user (users.employee_id, or the org chart row with the same e-mail). */
export const employeeOfUser = async (userId: string) => (await one<{ id: string }>(`select coalesce(u.employee_id, e.id) as id from users u left join employees e on lower(e.email)=lower(u.email) where u.id=$1`, [userId]))?.id ?? null;

/** Whose area the task goes in: the person himself when he is a BIM Manager, else the project's BIM Manager, else any BIM Manager, else the person. */
async function areaOwner(actorEmp: string | null, projectId: string): Promise<string | null> {
  if (actorEmp && (await one(`select 1 x from employees where id=$1 and job_category='bim_manager'`, [actorEmp]))) return actorEmp;
  const pm = await one<{ employee_id: string }>(`select employee_id from project_assignments where project_id=$1 and role='manager' limit 1`, [projectId]); if (pm) return pm.employee_id;
  const any = await one<{ id: string }>(`select id from employees where active and job_category='bim_manager' order by lower(name) limit 1`); return any?.id ?? actorEmp;
}
export type TaskResult = 'created' | 'updated' | 'no-employee' | 'no-owner' | 'failed';
export interface TicketTaskIn { ticketId: string; ticketNo: number; title: string; type: string; requester: string; projectId: string; assigneeEmp: string | null; actorEmp: string | null; by: string }
/** Creates (or moves) the task of a ticket for the person who solves it. Never throws: a problem is returned as 'failed'. */
export async function syncTicketTask(o: TicketTaskIn): Promise<TaskResult> {
  try {
    if (!o.assigneeEmp) return 'no-employee';
    const owner = await areaOwner(o.actorEmp ?? o.assigneeEmp, o.projectId); if (!owner) return 'no-owner';
    if (!(await one('select 1 x from task_areas where manager_id=$1 and project_id=$2', [owner, o.projectId]))) await q('insert into task_areas(manager_id,project_id,created_by) values($1,$2,$3)', [owner, o.projectId, o.by]);   /* the project is added when it is not there yet */
    const area = (await one<{ id: string }>('select id from task_areas where manager_id=$1 and project_id=$2', [owner, o.projectId]))!.id;
    const no = ticketNo(o.ticketNo, o.type); const title = `[${no}] ${o.title}`.slice(0, 300); const note = `BIM Ticket ${no} (${o.type}) from ${o.requester}`;
    const have = await one<{ id: string }>('select id from tasks where ticket_id=$1', [o.ticketId]);
    if (have) { await q(`update tasks set assignee_id=$2, status='In Progress', comment=$3, updated_at=now() where id=$1`, [have.id, o.assigneeEmp, note]); return 'updated'; }
    await q(`insert into tasks(area_id,title,start_date,assignee_id,status,comment,created_by,ticket_id) values($1,$2,current_date,$3,'In Progress',$4,$5,$6)`, [area, title, o.assigneeEmp, note, o.by, o.ticketId]); return 'created';
  } catch { return 'failed'; }
}
/** The task follows the ticket: Completed when it is resolved, In Progress again when it is reopened. Never throws. */
export const setTicketTaskStatus = (ticketId: string, status: 'Completed' | 'In Progress') => q(`update tasks set status=$2, updated_at=now() where ticket_id=$1`, [ticketId, status]).then(() => true).catch(() => false);
export const ticketTask = (ticketId: string) => one<{ status: string; assignee_name: string | null }>(`select t.status, e.name as assignee_name from tasks t left join employees e on e.id=t.assignee_id where t.ticket_id=$1`, [ticketId]).catch(() => null);
