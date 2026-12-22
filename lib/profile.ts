// User profile (Name, Business Unit, Branch, Department, Ext., Mobile, Serial No., Position, Graduation year). Pure (no imports, so the tests can load it); unit tested.
// A profile must be complete before a person sends a BIM ticket, proposes an idea or reopens a ticket with a message.
// The lists below come from ECG_Departments.xlsx (Business Units and their Departments).

export const BUSINESS_UNITS: Record<string, readonly string[]> = {
  'Architectural Business Unit': ['Projects Management', 'Architecture', 'Urban and Landscape', 'Healthcare', '3D Visualization', 'Interior Design', 'TRC', 'Documents Control', 'Coordination'],
  'Engineering Business Unit': ['Projects Management', 'Structure', 'Electrical', 'Communication', 'HVAC', 'Mechanical', 'TCGS'],
  'Infrastructure Business Unit': ['Projects Management', 'Water & Wastewater Consultant', 'Transportation', 'Environmental & Solid Waste', 'Civil 3D & GIS'],
  'Construction Services Business Unit': ['Projects Management', 'Projects Support', 'Technical Office'],
  'Tendering & Cost Management Business Unit': ['Commercial', 'Technical Specifications', 'Tendering'],
  'Projects Control': ['Engineering Development', 'Permits', 'Project Planning & Cost Control', 'QHSE', 'BIM Management'],
  'International Business Unit': ['Architectural Team', 'Landscape Team', 'Interior Design Team', 'Structure Team', 'Electrical Team', 'Communication Team', 'HVAC Team', 'Mechanical Team', 'Construction Technical Office Team', 'Infrastructure Team', 'BIM Team'],
};
export const BUSINESS_UNIT_LIST = Object.keys(BUSINESS_UNITS);
export const departmentsOf = (bu: string): readonly string[] => BUSINESS_UNITS[bu] ?? [];
export const BRANCHES = ['Nasr City', 'Smart Village', 'Alexandria', 'Assiut', 'KSA', 'Qatar', 'UAE', 'Kuwait'] as const;

/** Who must complete the profile before sending. 'guests' = General access users only; 'everyone' = every user. Other users can still fill it in. */
export type ProfileScope = 'guests' | 'everyone';
export const PROFILE_REQUIRED_FOR = 'guests' as ProfileScope;
export const profileRequired = (u: { is_guest?: boolean | null }) => PROFILE_REQUIRED_FOR === 'everyone' || u.is_guest === true;

export interface Profile { full_name: string; business_unit: string; branch: string; department: string; ext: string; mobile: string | null; serial_no: string; position: string; graduation_year: number | null }
export const EMPTY_PROFILE: Profile = { full_name: '', business_unit: '', branch: '', department: '', ext: '', mobile: null, serial_no: '', position: '', graduation_year: null };

export const PROFILE_LABELS: Record<keyof Profile, string> = { full_name: 'Name', business_unit: 'Business Unit', branch: 'Branch', department: 'Department', ext: 'Ext. Number', mobile: 'Mobile No.', serial_no: 'Serial No.', position: 'Position', graduation_year: 'Graduation year' };
/** Every field is mandatory except the mobile number. */
export const REQUIRED_FIELDS: (keyof Profile)[] = ['full_name', 'business_unit', 'branch', 'department', 'ext', 'serial_no', 'position', 'graduation_year'];

const t = (v: unknown) => String(v ?? '').trim();
/** Cleans what was typed: trims text, turns the year into a number, drops a mobile number that is only spaces. */
export function cleanProfile(b: Partial<Record<keyof Profile, unknown>> | null | undefined): Profile {
  const y = t(b?.graduation_year); const m = t(b?.mobile);
  return { full_name: t(b?.full_name).replace(/\s+/g, ' '), business_unit: t(b?.business_unit), branch: t(b?.branch), department: t(b?.department), ext: t(b?.ext), mobile: m || null, serial_no: t(b?.serial_no), position: t(b?.position).replace(/\s+/g, ' '), graduation_year: /^\d{4}$/.test(y) ? Number(y) : null };
}

/** The first problem with a profile, or null. `thisYear` is passed in so the tests do not depend on the clock. */
export function validateProfile(p: Profile, thisYear = new Date().getFullYear()): string | null {
  if (p.full_name.length < 3) return 'Enter your full name'; if (p.full_name.length > 120) return 'The name is too long';
  if (!BUSINESS_UNIT_LIST.includes(p.business_unit)) return 'Select your Business Unit';
  if (!(BRANCHES as readonly string[]).includes(p.branch)) return 'Select your Branch';
  if (!departmentsOf(p.business_unit).includes(p.department)) return 'Select your Department';
  if (!p.ext) return 'Enter your extension number'; if (p.ext.length > 20 || !/^[\d\s+\-()#.]+$/.test(p.ext)) return 'The extension can only contain digits';
  if (p.mobile && !/^[\d\s+\-()]{6,25}$/.test(p.mobile)) return 'The mobile number is not valid';
  if (!p.serial_no) return 'Enter your serial number'; if (p.serial_no.length > 30) return 'The serial number is too long';
  if (p.position.length < 2) return 'Enter your position'; if (p.position.length > 100) return 'The position is too long';
  if (p.graduation_year == null) return 'Enter your graduation year (4 digits)'; if (p.graduation_year < 1950 || p.graduation_year > thisYear) return `The graduation year must be between 1950 and ${thisYear}`;
  return null;
}
/** The labels of the mandatory fields that are still empty or not valid (for the "please complete" message). */
export function missingFields(p: Partial<Profile> | null | undefined, thisYear = new Date().getFullYear()): string[] {
  const c = cleanProfile(p as any); const out: string[] = [];
  if (c.full_name.length < 3) out.push('full_name'); if (!BUSINESS_UNIT_LIST.includes(c.business_unit)) out.push('business_unit'); if (!(BRANCHES as readonly string[]).includes(c.branch)) out.push('branch');
  if (!departmentsOf(c.business_unit).includes(c.department)) out.push('department'); if (!c.ext) out.push('ext'); if (!c.serial_no) out.push('serial_no'); if (c.position.length < 2) out.push('position');
  if (c.graduation_year == null || c.graduation_year < 1950 || c.graduation_year > thisYear) out.push('graduation_year');
  return out.map((k) => PROFILE_LABELS[k as keyof Profile]);
}
export const profileComplete = (p: Partial<Profile> | null | undefined, thisYear?: number) => !!p && missingFields(p, thisYear).length === 0 && validateProfile(cleanProfile(p as any), thisYear) === null;
export const INCOMPLETE_MESSAGE = 'Please complete your profile first (My profile, in the menu at the top right). It is needed before you send a ticket, an idea or a message.';

// ---------------------------------------------------------------------------------------------------------------------
// Org chart -> profile. An engineer who is on the org chart (the employee record linked to his portal user) does not type
// his details twice: the profile reads them from the org-chart record. The record wins for the fields it holds (they are
// shown read-only in My profile with a link to the org chart); Business Unit / Department, which the org chart does not
// hold, come from the saved profile, or default to the BIM Department (Projects Control / BIM Management).
// ---------------------------------------------------------------------------------------------------------------------
export interface OrgSource { name: string | null; job_title: string | null; employee_code: string | null; ext: string | null; mobile: string | null; year_value: number | null; team_location: string | null; education: { degree?: string | null; year?: string | number | null }[] | null }
/** The department an org-chart engineer belongs to (the BIM Department sits under Projects Control). */
export const BIM_DEPARTMENT = { business_unit: 'Projects Control', department: 'BIM Management' } as const;
const BRANCH_ALIASES: Record<string, string> = { nc: 'Nasr City', sv: 'Smart Village', alex: 'Alexandria', alexandria: 'Alexandria' };
/** The org-chart "team location" tag (NC / SV / Alex ...) as a profile Branch, or '' when it is not one of the company branches. */
export const branchFromLocation = (loc: string | null | undefined): string => {
  const k = t(loc).toLowerCase(); if (!k) return ''; if (BRANCH_ALIASES[k]) return BRANCH_ALIASES[k];
  return (BRANCHES as readonly string[]).find((b) => b.toLowerCase() === k) ?? '';
};
/** Graduation year of an org-chart record: the Bachelor row of the education table, else the earliest education year, else the "year" of the chart card. */
export function graduationFromOrg(e: Pick<OrgSource, 'education' | 'year_value'>): number | null {
  const yr = (v: unknown) => { const m = /\b(19[5-9]\d|20\d\d)\b/.exec(t(v)); return m ? Number(m[1]) : null; };
  const rows = (e.education ?? []).map((r) => ({ deg: t(r.degree).toLowerCase(), y: yr(r.year) })).filter((r) => r.y != null) as { deg: string; y: number }[];
  const bach = rows.find((r) => /bachelor|b\.?\s?sc|b\.?\s?eng|\bbs\b|\bba\b/.test(r.deg));
  if (bach) return bach.y; if (rows.length) return Math.min(...rows.map((r) => r.y));
  return e.year_value && e.year_value >= 1950 ? e.year_value : null;
}
/** The profile fields the org-chart record supplies (only the non-empty ones). */
export function profileFromOrg(e: OrgSource): Partial<Profile> {
  const out: Partial<Profile> = {}; const set = <K extends keyof Profile>(k: K, v: Profile[K] | '' | null) => { if (v !== '' && v != null) out[k] = v as Profile[K]; };
  set('full_name', t(e.name).replace(/\s+/g, ' ')); set('position', t(e.job_title)); set('ext', t(e.ext)); set('mobile', t(e.mobile)); set('serial_no', t(e.employee_code));
  set('branch', branchFromLocation(e.team_location)); set('graduation_year', graduationFromOrg(e));
  return out;
}
export type OrgLocked = (keyof Profile)[];
/** Saved profile + org-chart record -> the profile to use and the fields that come from the org chart (read-only in My profile). No record: the saved profile unchanged. */
export function mergeProfile(saved: Profile, org: OrgSource | null | undefined): { profile: Profile; locked: OrgLocked } {
  if (!org) return { profile: saved, locked: [] };
  const fromOrg = profileFromOrg(org); const locked = Object.keys(fromOrg) as OrgLocked; const p: Profile = { ...saved, ...fromOrg } as Profile;
  const bu = saved.business_unit || BIM_DEPARTMENT.business_unit; p.business_unit = bu;
  p.department = departmentsOf(bu).includes(saved.department) ? saved.department : bu === BIM_DEPARTMENT.business_unit ? BIM_DEPARTMENT.department : '';   /* org-chart engineers belong to the BIM Department unless the profile says otherwise */
  return { profile: p, locked };
}
