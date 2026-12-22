// Role rules in one pure place. lib/perm.ts (server) and lib/can.ts (UI) both use these, and tests/rules.test.ts pins them.
//
//   admin            (Department Manager)  everything: adds/imports projects, assignments, org chart, users, reel statuses
//   bim_manager      edits only projects where he is the assigned BIM Manager (not Project No.) and Planned BIM Reels; the rest is read-only
//   bim_coordinator  edits only projects where he is the assigned BIM Coordinator (same fields as a BIM Manager) and Planned BIM Reels; the rest is read-only
//   viewer, rd_engineer (R&D BIM Engineer), bim_specialist (BIM Specialist)   read-only
export type RoleName = 'admin' | 'bim_manager' | 'bim_coordinator' | 'viewer' | 'rd_engineer' | 'bim_specialist';
export type Scope = 'full' | 'manager' | 'coordinator' | 'none';

/** isAssigned: the user holds the matching assignment (manager for bim_manager, coordinator for bim_coordinator) on the project. */
export const projectScopeFor = (role: RoleName | undefined | null, isAssigned = false): Scope =>
  role === 'admin' ? 'full' : (role === 'bim_manager' || role === 'bim_coordinator') && isAssigned ? 'manager' : 'none';
/** Only the Administrator adds (or imports) projects. */
export const canCreateProject = (role: RoleName | undefined | null) => role === 'admin';
export const REEL_EDITORS: RoleName[] = ['admin', 'bim_manager', 'bim_coordinator'];
export const canEditReels = (role: RoleName | undefined | null) => !!role && REEL_EDITORS.includes(role);
/** BIM Managers/Coordinators may edit a reel only while it is still Planned (and may add new Planned ones). */
export const canEditReel = (role: RoleName | undefined | null, status: string) => role === 'admin' || (canEditReels(role) && status === 'Planned');
/** BIM Specialists and R&D BIM Engineers may edit the topic and software of their OWN reel while it is still Planned. */
export const REEL_OWN_EDITORS: RoleName[] = ['bim_specialist', 'rd_engineer'];
export const OWN_REEL_FIELDS = ['topic', 'software'] as const;
export const canEditOwnReel = (role: RoleName | undefined | null, status: string, isOwner: boolean) => !!role && REEL_OWN_EDITORS.includes(role) && isOwner && status === 'Planned';
/** Changing a reel's status is Administrator-only. */
export const canChangeReelStatus = (role: RoleName | undefined | null) => role === 'admin';
/** Org chart, team assignments, workload settings, imports, users: administrator only. */
export const isAdminRole = (role: RoleName | undefined | null) => role === 'admin';

/** The project number can be filled in or corrected by every engineer who is on the org chart (BIM Manager, BIM Coordinator, BIM Specialist, R&D Engineer), on any project; every change is in the audit log.
 *  The viewer role and users without an org-chart record cannot. */
export const PROJECT_NO_EDITORS: RoleName[] = ['admin', 'bim_manager', 'bim_coordinator', 'bim_specialist', 'rd_engineer'];
export const canEditProjectNo = (role: RoleName | undefined | null, hasEmployee: boolean) => !!role && PROJECT_NO_EDITORS.includes(role) && (role === 'admin' || hasEmployee);
/** Org chart: what an engineer may change on his OWN record (contact and personal data). Name, ID, job title, category, e-mail, reporting line, notes and active state stay with the Administrator. */
export const SELF_EDIT_FIELDS = ['discipline', 'year_value', 'team_location', 'mobile', 'ext', 'birth_date', 'job_start_date', 'gender', 'education', 'other_certificates'] as const;
export const canEditOwnEmployee = (role: RoleName | undefined | null, ownEmployeeId: string | null | undefined, employeeId: string) => !!role && role !== 'viewer' && !!ownEmployeeId && ownEmployeeId === employeeId;
/** The first requested field a person may not change on this record, or null. The Administrator may change everything. */
export const employeeFieldsDenied = (role: RoleName | undefined | null, fields: string[]): string | null => (role === 'admin' ? null : fields.find((f) => !(SELF_EDIT_FIELDS as readonly string[]).includes(f)) ?? null);

const ADMIN_ONLY = ['project_no']; // the Workload Factors are editable by everyone who can edit the project
const ALL = ['project_no', 'typicality', 'function_type', 'coordination_type', 'bim_standards', 'scope_items', 'scope_site', 'plot_area', 'name', 'cde', 'type', 'deltek_number', 'project_manager', 'technical_manager', 'client', 'built_up_area', 'country', 'city', 'revit_version', 'forma_url', 'forma_email', 'stages', 'lods', 'status', 'notes'];
export const PROJECT_FIELDS: Record<Scope, string[]> = {
  full: ALL,
  manager: ALL.filter((f) => !ADMIN_ONLY.includes(f)),
  coordinator: [],
  none: [],
};

/** Who changes the BIM Coordinators of a project: the Administrator, or the BIM Manager assigned to that project. Only the Administrator changes the BIM Manager or other members. */
export const canManageCoordinators = (role: RoleName | undefined | null, isProjectManager: boolean) => role === 'admin' || (role === 'bim_manager' && isProjectManager);
export const canChangeAssignmentRole = (role: RoleName | undefined | null, isProjectManager: boolean, assignmentRole: string) =>
  role === 'admin' || (assignmentRole === 'coordinator' && canManageCoordinators(role, isProjectManager));
