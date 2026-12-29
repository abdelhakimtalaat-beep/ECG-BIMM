// Converting a ticket between the two ticket systems: BIM Support (tickets) <-> New Idea (ai_tickets). Administrator only. Pure helpers (field mapping), unit tested.
import { AI_PRIORITIES, AI_PROJECT, AI_REQUEST_TYPES, AI_SOFTWARE, aiNo, categoryOf } from './aiTickets.ts';
import { PRIORITIES, SOFTWARE, TICKET_TYPES, ticketNo } from './tickets.ts';

const SOFT_TO_AI: Record<string, string> = { Revit: 'Autodesk Revit', 'Civil 3D': 'Autodesk Civil 3D', Navisworks: 'Autodesk Navisworks', 'Autodesk Forma': 'Autodesk Forma (ACC)', AutoCAD: 'Autodesk AutoCAD', 'Plant 3D': 'Autodesk Plant 3D', InfraWorks: 'Autodesk InfraWorks', ArcGIS: 'ArcGIS', 'N/A': 'N/A', Other: 'Others' };
const AI_TO_SOFT: Record<string, string> = Object.fromEntries(Object.entries(SOFT_TO_AI).map(([k, v]) => [v, k]));
export const aiSoftwareOf = (s: string) => SOFT_TO_AI[s] ?? ((AI_SOFTWARE as readonly string[]).includes(s) ? s : 'Others');
export const supportSoftwareOf = (s: string) => AI_TO_SOFT[s] ?? ((SOFTWARE as readonly string[]).includes(s) ? s : 'Other');
const NOTE = (from: string) => `Not provided. This request was converted from ${from}.`;
const prio = (p: string, list: readonly string[]) => (list.includes(p) ? p : 'Medium');
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export interface SupportTicket { ticket_no: number | string; ticket_type: string; title: string; problem: string; project_name: string; software: string; priority: string; extension?: string | null; mobile?: string | null; requester_id: string | null; requester_name: string; requester_email: string; requester_branch?: string | null; requester_department?: string | null; requester_position?: string | null; requester_graduation_year?: number | null; created_at?: string }
/** BIM Support ticket -> New Idea row. The five long text fields of an idea are required in the database, so what the ticket does not have says so. */
export function supportToIdea(t: SupportTicket, requestType: string, by: string) {
  if (!(AI_REQUEST_TYPES as readonly string[]).includes(requestType)) throw new Error('Select the New Idea type');
  const from = `BIM Support ticket ${ticketNo(t.ticket_no, t.ticket_type)}`; const software = aiSoftwareOf(t.software);
  return {
    title: t.title, project_name: AI_PROJECT, category: categoryOf(requestType), software, software_other: software === 'Others' && t.software !== 'Other' ? t.software : null, request_type: requestType,
    description: `${t.problem}\n\n— Converted by ${by} from ${from} (project: ${t.project_name}).`, current_workflow: NOTE(from), proposed_workflow: NOTE(from), expected_outcome: NOTE(from), expected_value: NOTE(from),
    priority: prio(t.priority, AI_PRIORITIES), requester_id: t.requester_id, requester_name: t.requester_name, requester_email: t.requester_email, requester_business_unit: t.requester_branch ?? null, requester_department: t.requester_department ?? null,
    requester_ext: t.extension ?? null, requester_mobile: t.mobile ?? null, requester_graduation_year: t.requester_graduation_year ?? null, requester_position: t.requester_position ?? null, from,
  };
}
export interface IdeaTicket { ticket_no: number | string; request_type: string; title: string; project_name?: string | null; software: string; software_other?: string | null; description: string; current_workflow?: string | null; proposed_workflow?: string | null; expected_outcome?: string | null; expected_value?: string | null; priority: string; requester_id: string | null; requester_name: string; requester_email: string; requester_business_unit?: string | null; requester_department?: string | null; requester_position?: string | null; requester_graduation_year?: number | null; requester_ext?: string | null; requester_mobile?: string | null }
const real = (s: string | null | undefined) => { const v = String(s ?? '').trim(); return v && !/^Not provided\. This request was converted from/i.test(v) ? v : ''; };
/** New Idea row -> BIM Support ticket. The idea's extra fields are written into the problem text so nothing the requester wrote is lost. */
export function ideaToSupport(t: IdeaTicket, ticketType: string, by: string) {
  if (!(TICKET_TYPES as readonly string[]).includes(ticketType)) throw new Error('Select the BIM Support ticket type');
  const from = `New Idea ${aiNo(t.ticket_no, t.request_type)}`; const software = supportSoftwareOf(t.software);
  const parts = [t.description.trim(), real(t.current_workflow) && `Current workflow:\n${real(t.current_workflow)}`, real(t.proposed_workflow) && `Proposed workflow:\n${real(t.proposed_workflow)}`, real(t.expected_outcome) && `Expected outcome:\n${real(t.expected_outcome)}`, real(t.expected_value) && `Expected value:\n${real(t.expected_value)}`,
    software === 'Other' && t.software !== 'Others' ? `Software: ${t.software}` : t.software_other ? `Software: ${t.software_other}` : '', `— Converted by ${by} from ${from} (${t.request_type}).`].filter(Boolean);
  return {
    title: clip(t.title, 200), problem: parts.join('\n\n'), project_name: t.project_name || AI_PROJECT, ticket_type: ticketType, software, priority: prio(t.priority, PRIORITIES), extension: String(t.requester_ext ?? '').trim() || '-', mobile: t.requester_mobile ?? null,
    requester_id: t.requester_id, requester_name: t.requester_name, requester_email: t.requester_email, requester_branch: t.requester_business_unit ?? null, requester_department: t.requester_department ?? null, requester_position: t.requester_position ?? null, requester_graduation_year: t.requester_graduation_year ?? null, from,
  };
}
