// Project time schedule (Gantt): pure rules, unit tested. Dates are 'YYYY-MM-DD' texts.
export const SCHEDULE_ACTIVITIES = ['Squad check', 'DC Review', 'TRC Review', 'BIM Review', 'Client Submission'] as const;
export const SCHEDULE_STAGE_ORDER = ['Concept Design', 'Schematic Design', 'Design Development', 'Tender Documents', 'Permits', 'IFC', 'Shop Drawings', 'As-Built'];
export const MAX_ACTIVITY_NAME = 120; export const MAX_NEW_AT_ONCE = 400;

export interface Sub { id: string; schedule_id: string; discipline: string; planned_start: string | null; planned_end: string | null; actual_start: string | null; actual_end: string | null; note: string | null }
export interface Act { id: string; content_id: string; stage: string; activity: string; is_custom: boolean; planned_start: string | null; planned_end: string | null; actual_start: string | null; actual_end: string | null; note: string | null; subs?: Sub[]; position?: number }
export const SCHEDULE_DISCIPLINES = ['Architecture', 'Interior Design', 'Structure', 'HVAC', 'Electrical', 'Telecommunication', 'Plumbing & Fire Fighting', 'Civil & Infrastructure', 'Landscape'] as const;
export const MAX_DISCIPLINES = 12;
/** A clean, de-duplicated discipline list (usual names keep their spelling). */
export function cleanDisciplines(v: unknown): string[] {
  const out: string[] = [], seen = new Set<string>();
  for (const x of Array.isArray(v) ? v : []) { const c = cleanName(x).slice(0, 60); const k = c.toLowerCase(); if (!c || seen.has(k)) continue; seen.add(k); out.push((SCHEDULE_DISCIPLINES as readonly string[]).find((d) => d.toLowerCase() === k) ?? c); }
  return out.slice(0, MAX_DISCIPLINES);
}
export interface Content { id: string; name: string; kind: string }

const DAY = 86_400_000;
export function dateOk(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z'); return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s && s >= '2000-01-01' && s <= '2100-12-31';
}
export const dayNum = (s: string) => Math.round(Date.parse(s + 'T00:00:00Z') / DAY);
export const dayText = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => dayText(dayNum(s) + n);

/** Duration in calendar days, both ends included; null when a date is missing. */
export const durationDays = (start: string | null | undefined, end: string | null | undefined): number | null => (start && end ? dayNum(end) - dayNum(start) + 1 : null);
/** Finish date of a period that starts on `start` and lasts `days` calendar days (the start day counts). */
export const finishFrom = (start: string, days: number) => addDays(start, Math.max(1, Math.round(days)) - 1);
export interface Span { content_id: string | null; stage: string | null; planned_start: string; planned_end: string }
export const spanKey = (content_id: string | null | undefined, stage: string | null | undefined) => `${content_id ?? ''}|${stage ?? ''}`;
export const spanMap = (spans: Span[]) => new Map(spans.map((x) => [spanKey(x.content_id, x.stage), x]));
export function spanError(x: { planned_start?: string | null; planned_end?: string | null; content_id?: string | null; stage?: string | null }): string | null {
  if (x.stage && !x.content_id) return 'A stage duration belongs to a building';
  if (!x.planned_start || !x.planned_end) return 'Enter the start and the duration (or the finish)';
  if (!dateOk(x.planned_start) || !dateOk(x.planned_end)) return 'Enter valid dates';
  if (x.planned_end < x.planned_start) return 'The finish is before the start';
  return null;
}
/** Days by which the activities' last planned finish passes the set duration (0 when within it or nothing to compare). */
export function overrunDays(span: Pick<Span, 'planned_end'> | undefined, acts: Pick<Act, 'planned_end'>[]): number {
  if (!span) return 0; const last = acts.map((a) => a.planned_end).filter(Boolean).sort().pop(); return last && last > span.planned_end ? dayNum(last) - dayNum(span.planned_end) : 0;
}

/** The message for a wrong set of dates, or null. Every date is optional; an end may not be before its start. */
export function datesError(d: { planned_start?: string | null; planned_end?: string | null; actual_start?: string | null; actual_end?: string | null }): string | null {
  for (const [k, l] of [['planned_start', 'Planned start'], ['planned_end', 'Planned finish'], ['actual_start', 'Actual start'], ['actual_end', 'Actual finish']] as const) { const v = d[k]; if (v && !dateOk(v)) return `${l} is not a valid date`; }
  if (d.planned_start && d.planned_end && d.planned_end < d.planned_start) return 'Planned finish is before planned start';
  if (d.actual_start && d.actual_end && d.actual_end < d.actual_start) return 'Actual finish is before actual start';
  if (d.actual_end && !d.actual_start) return 'Enter the actual start before the actual finish';
  return null;
}
export const cleanName = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_ACTIVITY_NAME);

export type SStatus = 'Not started' | 'Starting late' | 'In progress' | 'Delayed' | 'Completed' | 'Completed late';
export const SSTATUS_TONE: Record<SStatus, 'gray' | 'amber' | 'blue' | 'red' | 'green'> = { 'Not started': 'gray', 'Starting late': 'amber', 'In progress': 'blue', Delayed: 'red', Completed: 'green', 'Completed late': 'amber' };
export function statusOf(a: Pick<Act, 'planned_start' | 'planned_end' | 'actual_start' | 'actual_end'>, today: string): SStatus {
  if (a.actual_end) return a.planned_end && a.actual_end > a.planned_end ? 'Completed late' : 'Completed';
  if (a.actual_start) return a.planned_end && today > a.planned_end ? 'Delayed' : 'In progress';
  return a.planned_start && today > a.planned_start ? 'Starting late' : 'Not started';
}
/** Days of delay: finished late (actual vs planned finish), or still open past its planned finish. Negative or none: 0. */
export function delayDays(a: Pick<Act, 'planned_end' | 'actual_end'>, today: string): number {
  if (!a.planned_end) return 0; const end = a.actual_end ?? today; return Math.max(0, dayNum(end) - dayNum(a.planned_end));
}

/** First and last date of everything drawn; null when no date is entered yet. */
export function rangeOf(rows: Pick<Act, 'planned_start' | 'planned_end' | 'actual_start' | 'actual_end'>[]): { min: string; max: string } | null {
  let min = '', max = '';
  for (const r of rows) for (const d of [r.planned_start, r.planned_end, r.actual_start, r.actual_end]) if (d) { if (!min || d < min) min = d; if (!max || d > max) max = d; }
  return min ? { min, max } : null;
}
/** Left and width (pixels) of a bar. The finish day is included. A missing end draws a one-day marker. */
export function barBox(start: string | null, end: string | null, min: string, ppd: number): { left: number; width: number } | null {
  const s = start ?? end; if (!s) return null; const e = end ?? start!;
  return { left: (dayNum(s) - dayNum(min)) * ppd, width: Math.max(ppd, (dayNum(e) - dayNum(s) + 1) * ppd) };
}
/** Month columns between two dates (inclusive), each with its left and width in pixels. */
export function monthTicks(min: string, max: string, ppd: number): { label: string; left: number; width: number }[] {
  const out: { label: string; left: number; width: number }[] = []; const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let y = Number(min.slice(0, 4)), m = Number(min.slice(5, 7)); const base = dayNum(min);
  for (let guard = 0; guard < 600; guard++) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`; const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1; const next = `${ny}-${String(nm).padStart(2, '0')}-01`;
    const a = Math.max(dayNum(first), base), b = dayNum(next); out.push({ label: `${M[m - 1]} ${y}`, left: (a - base) * ppd, width: (b - a) * ppd });
    if (next > max) break; y = ny; m = nm;
  }
  return out;
}

/** One column per day between two dates (inclusive): day-of-month label, pixel position, weekend flag. Used when the scale is wide enough to show days. */
export function dayTicks(min: string, max: string, ppd: number): { label: string; left: number; weekend: boolean }[] {
  const out: { label: string; left: number; weekend: boolean }[] = []; const a = dayNum(min), b = dayNum(max);
  for (let n = a; n <= b && out.length < 4000; n++) { const dow = new Date(n * DAY).getUTCDay(); out.push({ label: String(Number(dayText(n).slice(8))), left: (n - a) * ppd, weekend: dow === 5 || dow === 6 }); }   /* Friday and Saturday weekend (Saudi/Gulf practice) */
  return out;
}

/** What "Add activities" will create: every building x stage x activity, minus what already exists. */
export function buildNew(existing: Pick<Act, 'content_id' | 'stage' | 'activity'>[], o: { content_ids: string[]; stages: string[]; activities: string[]; custom: string[]; disciplines?: string[] }): { rows: { content_id: string; stage: string; activity: string; is_custom: boolean; disciplines: string[] }[]; skipped: number; error: string | null } {
  const std = new Set<string>(SCHEDULE_ACTIVITIES.map((a) => a.toLowerCase()));
  const names: { name: string; is_custom: boolean }[] = []; const seen = new Set<string>();
  for (const n of [...o.activities, ...o.custom]) { const c = cleanName(n); const k = c.toLowerCase(); if (!c || seen.has(k)) continue; seen.add(k); names.push({ name: SCHEDULE_ACTIVITIES.find((a) => a.toLowerCase() === k) ?? c, is_custom: !std.has(k) }); }
  if (!o.content_ids.length) return { rows: [], skipped: 0, error: 'Select at least one building' };
  if (!o.stages.length) return { rows: [], skipped: 0, error: 'Select at least one stage' };
  if (!names.length) return { rows: [], skipped: 0, error: 'Select at least one activity' };
  const have = new Set(existing.map((e) => `${e.content_id}|${e.stage}|${e.activity.toLowerCase()}`)); const disc = cleanDisciplines(o.disciplines); const rows: { content_id: string; stage: string; activity: string; is_custom: boolean; disciplines: string[] }[] = []; let skipped = 0;
  for (const c of o.content_ids) for (const s of o.stages) for (const n of names) { if (have.has(`${c}|${s}|${n.name.toLowerCase()}`)) skipped++; else rows.push({ content_id: c, stage: s, activity: n.name, is_custom: n.is_custom, disciplines: disc }); }
  if (rows.length > MAX_NEW_AT_ONCE) return { rows: [], skipped, error: `That makes ${rows.length} activities at once. Add at most ${MAX_NEW_AT_ONCE}: choose fewer buildings or stages` };
  return { rows, skipped, error: rows.length ? null : 'All of these activities already exist' };
}

const stageRank = (s: string) => { const i = SCHEDULE_STAGE_ORDER.indexOf(s); return i < 0 ? 99 : i; };
const actRank = (a: string) => { const i = (SCHEDULE_ACTIVITIES as readonly string[]).indexOf(a); return i < 0 ? 99 : i; };
export interface Group { content: Content; stages: { stage: string; acts: Act[] }[]; acts: Act[] }
/** Building > stage > activities, in the order people think: stage order of the project, then the usual review sequence, then planned start. */
export function groupRows(acts: Act[], contents: Content[]): Group[] {
  const out: Group[] = [];
  for (const c of [...contents].sort((a, b) => a.name.localeCompare(b.name))) {
    const mine = acts.filter((a) => a.content_id === c.id); if (!mine.length) continue;
    const stages = [...new Set(mine.map((a) => a.stage))].sort((a, b) => stageRank(a) - stageRank(b) || a.localeCompare(b));
    out.push({ content: c, acts: mine, stages: stages.map((s) => ({ stage: s, acts: mine.filter((a) => a.stage === s).sort((a, b) => actRank(a.activity) - actRank(b.activity) || (a.planned_start ?? '9999').localeCompare(b.planned_start ?? '9999') || a.activity.localeCompare(b.activity)) })) });
  }
  return out;
}
/** Share of activities completed (0-100). */
export const percentDone = (acts: Pick<Act, 'actual_end'>[]) => (acts.length ? Math.round((acts.filter((a) => a.actual_end).length / acts.length) * 100) : 0);
/** The stages a project can schedule, in order: its own scope stages, or all the usual ones when none is set. */
export function stagesFor(projectStages: string[] | null | undefined): { stages: string[]; fromScope: boolean } {
  const own = (projectStages ?? []).filter(Boolean); const list = own.length ? own : SCHEDULE_STAGE_ORDER.slice(0, 7);
  return { stages: [...new Set(list)].sort((a, b) => stageRank(a) - stageRank(b) || a.localeCompare(b)), fromScope: own.length > 0 };
}

/* ------------------------------------------------------------ export (image / PDF) */
export type ExportLevel = 'buildings' | 'stages' | 'activities';
export interface FlatRow { kind: 'project' | 'building' | 'stage' | 'activity' | 'sub'; label: string; planned_start: string | null; planned_end: string | null; actual_start: string | null; actual_end: string | null; pct: number; status: string; late: number; custom?: boolean }
/** The rows of an exported chart: only the chosen buildings and stages, down to the chosen level. A building or stage row summarises its activities (earliest start, latest finish). */
export function flatRows(groups: Group[], o: { level: ExportLevel; content_ids?: string[]; stages?: string[]; today: string; spans?: Span[]; project?: string }): FlatRow[] {
  const out: FlatRow[] = []; const span = (acts: Act[]): Omit<FlatRow, 'kind' | 'label'> => {
    const min = (v: (string | null)[]) => v.filter(Boolean).sort()[0] ?? null; const max = (v: (string | null)[]) => v.filter(Boolean).sort().pop() ?? null; const pct = percentDone(acts);
    const all = acts.length > 0 && acts.every((a) => a.actual_end); const started = min(acts.map((a) => a.actual_start));
    return { planned_start: min(acts.map((a) => a.planned_start)), planned_end: max(acts.map((a) => a.planned_end)), actual_start: started, actual_end: all ? max(acts.map((a) => a.actual_end)) : null, pct, status: `${pct}% done`, late: acts.filter((a) => delayDays(a, o.today) > 0).length };
  };
  const sm = spanMap(o.spans ?? []);
  /* a set duration replaces the dates summed up from the activities */
  const withSpan = (r: Omit<FlatRow, 'kind' | 'label'>, sp: Span | undefined): Omit<FlatRow, 'kind' | 'label'> => (sp ? { ...r, planned_start: sp.planned_start, planned_end: sp.planned_end, status: `${r.status} · ${durationDays(sp.planned_start, sp.planned_end)} d` } : r);
  const chosen = groups.filter((g) => (!o.content_ids || o.content_ids.includes(g.content.id)) && g.stages.some((s) => !o.stages || o.stages.includes(s.stage)));
  if (o.project && chosen.length) out.push({ kind: 'project', label: o.project, ...withSpan(span(chosen.flatMap((g) => g.stages.filter((s) => !o.stages || o.stages.includes(s.stage)).flatMap((s) => s.acts))), sm.get(spanKey(null, null))) });
  for (const g of groups) {
    if (o.content_ids && !o.content_ids.includes(g.content.id)) continue;
    const stages = g.stages.filter((s) => !o.stages || o.stages.includes(s.stage)); if (!stages.length) continue;
    out.push({ kind: 'building', label: g.content.name, ...withSpan(span(stages.flatMap((s) => s.acts)), sm.get(spanKey(g.content.id, null))) });
    if (o.level === 'buildings') continue;
    for (const s of stages) {
      out.push({ kind: 'stage', label: s.stage, ...withSpan(span(s.acts), sm.get(spanKey(g.content.id, s.stage))) });
      if (o.level === 'stages') continue;
      for (const a of s.acts) {
        out.push({ kind: 'activity', label: a.activity, planned_start: a.planned_start, planned_end: a.planned_end, actual_start: a.actual_start, actual_end: a.actual_end, pct: a.actual_end ? 100 : 0, status: statusOf(a, o.today), late: delayDays(a, o.today) > 0 ? 1 : 0, custom: a.is_custom });
        for (const x of a.subs ?? []) out.push({ kind: 'sub', label: x.discipline, planned_start: x.planned_start, planned_end: x.planned_end, actual_start: x.actual_start, actual_end: x.actual_end, pct: x.actual_end ? 100 : 0, status: statusOf(x, o.today), late: delayDays(x, o.today) > 0 ? 1 : 0 });
      }
    }
  }
  return out;
}
