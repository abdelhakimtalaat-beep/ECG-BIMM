// Client-side mirror of the server rules (lib/rules.ts), used only to show/hide controls.
import type { Me } from './types';
import { canEditProjectNo as _pn, canEditOwnEmployee as _oe, canEditReel as _er2, canEditOwnReel as _eo, canCreateProject as _cp, canEditReels as _er, isAdminRole, projectScopeFor } from './rules.ts';
export const isAdmin = (u: Me | null) => isAdminRole(u?.role);
export const canManageData = isAdmin;
export const canCreateProjects = (u: Me | null) => _cp(u?.role);
export const canEditReels = (u: Me | null) => _er(u?.role);
export const canEditReel = (u: Me | null, status: string) => _er2(u?.role, status);
/** Specialists / R&D engineers: topic and software of their own Planned reel. */
export const canEditOwnReel = (u: Me | null, r: { status: string; employee_id: string | null }) => _eo(u?.role, r.status, !!u?.employee_id && u.employee_id === r.employee_id);
export function canEditProject(u: Me | null, managerIds: string[] = [], coordIds: string[] = []): 'full' | 'manager' | 'coordinator' | 'none' {
  return projectScopeFor(u?.role, !!u?.employee_id && (u.role === 'bim_coordinator' ? coordIds : managerIds).includes(u.employee_id));
}
/** Every engineer on the org chart may fill in / correct a project number (server rule in lib/rules.ts). */
export const canEditProjectNo = (u: Me | null) => _pn(u?.role, !!u?.employee_id);
/** An engineer edits his own org-chart record (contact and personal data only). */
export const canEditOwnEmployee = (u: Me | null, employeeId: string) => _oe(u?.role, u?.employee_id, employeeId);
