/** New Idea form: the intro, section titles, labels, tool tips and optional "additional details" change with the request type.
 *  Pure data (no imports) so it is unit-tested and shared by the submit form, the ticket drawer and the validation messages. */
export interface Fld { label: string; hint: string }
export interface TypeGuide {
  intro: string;                 /* one-line explanation shown under the type selector */
  title: string;                 /* tool tip of the title field */
  description: Fld;
  current: Fld; proposed: Fld; outcome: Fld; value: Fld;
  workflowTitle: string;         /* heading of section 2 */
  required: boolean;             /* section 2 fields mandatory? (false for General Idea) */
  attach: string;                /* what to attach */
  details: { version: Fld; tools: Fld | null; standards: Fld; constraints: Fld };   /* section 4, "tools" hidden when not relevant */
  checkFirst?: string;           /* amber reminder before sending */
}
const DEFAULT_TYPE = 'New Tool';
const T: Record<string, TypeGuide> = {
  'New Tool': {
    intro: 'A new add-in, plugin, Dynamo/pyRevit script or automation that the BIM team would build for you.',
    title: 'Name the tool by what it does, for example "Batch-rename sheets from a spreadsheet"',
    description: { label: 'Request description *', hint: 'What should the tool do? Who will use it, in which software, and how often?' },
    current: { label: 'Current workflow / existing problem *', hint: 'How is this done manually today? How long does it take, how many people repeat it, and where do mistakes happen?' },
    proposed: { label: 'Proposed tool behaviour *', hint: 'Describe what you would click and what happens: inputs (selection, Excel file, parameters), the steps, and where the tool should live (ribbon button, Dynamo, script).' },
    outcome: { label: 'Expected output *', hint: 'What does the tool produce or change? For example: renamed sheets, a schedule exported to Excel, parameters filled in the model.' },
    value: { label: 'Expected value / time saved *', hint: 'Time saved per use and how many times per project or per month. Numbers help, for example "30 min per sheet set, 20 sets a month".' },
    workflowTitle: '2. Tool requirements',
    required: true,
    attach: 'Screenshots of the manual steps, a sample model or Excel file, a video of the current workflow (optional)',
    details: {
      version: { label: 'Software version', hint: 'e.g. Revit 2025' },
      tools: { label: 'Existing tools, add-ins or scripts already used', hint: 'Anything that partly does this today' },
      standards: { label: 'Reference standards or company documents', hint: 'Naming rules, BEP, EIR, parameter list...' },
      constraints: { label: 'Technical constraints', hint: 'Software versions to support, no internet access, IT restrictions, API limits...' } },
  },
  'AI Solution': {
    intro: 'An AI Skill, MCP tool or AI-assisted workflow. No technical or AI knowledge is needed to describe it.',
    title: 'A short name for the request, for example "Audit Revit models against company standards"',
    description: { label: 'Request description *', hint: 'What do you need? Write it as you would explain it to a colleague. No technical or AI knowledge is needed.' },
    current: { label: 'Current workflow / existing problem *', hint: 'How is it done today, or what is the problem? How long does it take, and who does it?' },
    proposed: { label: 'Proposed AI-assisted workflow *', hint: 'How would you like AI to help? Describe the steps you imagine and what you would give to the AI (a model, a document, a question).' },
    outcome: { label: 'Expected outcome *', hint: 'What should you get at the end? For example a report, a model change, a checklist, a document.' },
    value: { label: 'Expected value / quality improvement *', hint: 'Time saved, fewer mistakes, better quality... Numbers help (for example "2 hours per drawing set").' },
    workflowTitle: '2. Workflow',
    required: true,
    attach: 'Screenshots, sample files or models, reference documents, videos (optional)',
    details: {
      version: { label: 'Software version', hint: 'e.g. Revit 2025' },
      tools: { label: 'Existing AI tools or MCP Skills involved', hint: 'Skills or AI tools already used for something similar' },
      standards: { label: 'Reference standards or company documents', hint: 'BEP, EIR, company standard the AI must follow...' },
      constraints: { label: 'Data and security constraints', hint: 'Confidential data involved, client restrictions, what must never leave the company...' } },
    checkFirst: 'Do not paste confidential client data into the description. Describe the data instead; the team will ask for samples if needed.',
  },
  'Update BIM Standard': {
    intro: 'A change to a company BIM standard, template, naming rule, parameter list, BEP/EIR template or modelling guideline.',
    title: 'Name the document and the change, for example "Add fire rating parameter to door family standard"',
    description: { label: 'Summary of the change *', hint: 'Which standard, template or document should change, and in one or two sentences what should change?' },
    current: { label: 'Current rule and the issue *', hint: 'Quote the current requirement (document, version, clause or page) and explain what does not work: unclear, missing, outdated, or conflicts with a client requirement.' },
    proposed: { label: 'Proposed change *', hint: 'Write the new wording or rule as you would like to see it. Say if it is an addition, a change or a removal.' },
    outcome: { label: 'Documents and templates affected *', hint: 'Which documents, Revit templates, families, naming sheets, or checklists must be updated if this is accepted? Which disciplines or projects are impacted?' },
    value: { label: 'Reason and benefit *', hint: 'Why change it: client or contract requirement, ISO 19650, lessons learned, repeated clashes or rework. Give an example from a project if you can.' },
    workflowTitle: '2. Change request',
    required: true,
    attach: 'The current document page, a marked-up copy, a project example or a client requirement (optional)',
    details: {
      version: { label: 'Standard / document version', hint: 'e.g. ECG BIM Standard rev. 3' },
      tools: null,
      standards: { label: 'Related standards, clauses or client documents', hint: 'ISO 19650 part, EIR clause, BEP section, client standard...' },
      constraints: { label: 'Impact on running projects', hint: 'Does it affect projects already in progress? Is a transition period needed?' } },
    checkFirst: 'Standard changes are reviewed by the BIM Department before they are approved. Quote the exact document, version and clause so the review is quick.',
  },
  'General Idea': {
    intro: 'Any suggestion for the BIM department or the portal. Short is fine: a title and a few lines are enough.',
    title: 'Your idea in a few words, for example "Monthly BIM tips newsletter"',
    description: { label: 'Your idea *', hint: 'Describe the idea and the problem or opportunity behind it. A few lines are enough.' },
    current: { label: 'Current situation (optional)', hint: 'What happens today, or what is missing?' },
    proposed: { label: 'How could it work (optional)', hint: 'Any thoughts on how to do it, even rough ones.' },
    outcome: { label: 'What would change (optional)', hint: 'What would be better if the idea is done?' },
    value: { label: 'Benefit (optional)', hint: 'Who benefits and how much, if you know.' },
    workflowTitle: '2. More about the idea (optional)',
    required: false,
    attach: 'A sketch, screenshot or link that explains the idea (optional)',
    details: {
      version: { label: 'Related software version', hint: 'e.g. Revit 2025' },
      tools: null,
      standards: { label: 'Related document or standard', hint: 'If the idea relates to one' },
      constraints: { label: 'Anything else we should know', hint: '' } },
  },
};
/** The guide of a request type; an empty or unknown type gets the neutral New Tool guide. */
export const typeGuide = (type: string): TypeGuide => T[type] ?? T[DEFAULT_TYPE];
/** Label of a stored field for the ticket drawer (no "*" and no "(optional)"), following the ticket's type. */
export const plainLabel = (l: string) => l.replace(/\s*\*$/, '').replace(/\s*\(optional\)$/, '');
export const drawerLabels = (type: string) => { const g = typeGuide(type); return { description: plainLabel(g.description.label), current: plainLabel(g.current.label), proposed: plainLabel(g.proposed.label), outcome: plainLabel(g.outcome.label), value: plainLabel(g.value.label) }; };
