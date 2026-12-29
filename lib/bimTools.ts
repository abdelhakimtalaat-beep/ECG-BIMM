// BIM Tools library (add-ins and tools with versions and setup files). Pure (no imports, so the tests can load it); unit tested.
export const TOOL_SOFTWARE = ['Revit', 'Civil 3D', 'Navisworks', 'Autodesk Forma', 'AutoCAD', 'Plant 3D', 'InfraWorks', 'ArcGIS', 'Dynamo', 'ACC', 'Other'] as const;
export const TOOL_DISCIPLINES = ['Architecture', 'Structure', 'MEP', 'Landscape', 'Infrastructure', 'HVAC', 'Electrical', 'Fire Protection', 'Plumbing', 'BIM', 'Coordination', 'General'] as const;
export const TOOL_FILE_MAX = 4 * 1024 * 1024;   /* keeps the upload under the hosting body limit; bigger setup files are given as a link */
/** A user guide must really be a PDF (the file starts with %PDF-), whatever its name says. */
export const isPdf = (b: ArrayLike<number>) => b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;
export const TOOL_ICON_MAX = 2 * 1024 * 1024;
/** Setup files: installers, add-in packages, scripts and documents. Anything else is refused. */
export const TOOL_FILE_EXTS = ['exe', 'msi', 'zip', '7z', 'rar', 'addin', 'dll', 'bundle', 'dyn', 'dyf', 'dynamo', 'py', 'pdf', 'txt', 'docx', 'xlsx', 'rfa', 'rvt', 'nwf'] as const;
export const toolFileExt = (name: string) => (String(name ?? '').match(/\.([A-Za-z0-9]{2,8})$/)?.[1] ?? '').toLowerCase();
export const toolFileOk = (name: string) => (TOOL_FILE_EXTS as readonly string[]).includes(toolFileExt(name));

export interface ToolVersionIn { id?: string | null; version: string; released: string | null; notes: string | null; file_url: string | null; keep_file: boolean }
export interface ToolIn { name: string; discipline: string; server_path: string | null; software: string[]; software_versions: string | null; brief: string | null; tutorial: string | null; tutorial_url: string | null; guide_url: string | null; versions: ToolVersionIn[] }
const str = (v: unknown, max: number) => { const s = String(v ?? '').replace(/\r\n/g, '\n').trim(); return s.length > max ? null : s; };
import { videoLink } from './video.ts';
const link = (v: unknown): string | null | undefined => { const s = videoLink(v); if (!s) return null; if (s.length > 1000 || !/^https?:\/\//i.test(s)) return undefined; try { new URL(s); return s; } catch { return undefined; } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && d >= '1990-01-01';

/** Checks and tidies what the form sends. Returns the clean tool, or the message to show. */
export function cleanTool(b: any): { ok: boolean; tool?: ToolIn; error?: string } {
  const name = str(b?.name, 120); if (!name || name.length < 2) return { ok: false, error: 'Enter the tool name (2 to 120 characters)' };
  const discipline = String(b?.discipline ?? '').trim(); if (!(TOOL_DISCIPLINES as readonly string[]).includes(discipline)) return { ok: false, error: 'Select the discipline of this tool' };
  const server_path = str(b?.server_path, 500); if (server_path === null) return { ok: false, error: 'The path on the ECG server is too long (500 characters at most)' };
  const software = ([...new Set<string>((Array.isArray(b?.software) ? b.software : []).map((s: unknown) => String(s)))] as string[]).filter((s) => (TOOL_SOFTWARE as readonly string[]).includes(s)) as string[];
  if (!software.length) return { ok: false, error: 'Select the software this tool works with' };
  const sv = str(b?.software_versions, 120), brief = str(b?.brief, 2000), tut = str(b?.tutorial, 8000);
  if (sv === null) return { ok: false, error: 'The software versions text is too long' }; if (brief === null) return { ok: false, error: 'The brief is too long (2000 characters at most)' }; if (tut === null) return { ok: false, error: 'The tutorial text is too long (8000 characters at most)' };
  const tu = link(b?.tutorial_url); if (tu === undefined) return { ok: false, error: 'The tutorial link must start with http:// or https://' };
  const gu = link(b?.guide_url); if (gu === undefined) return { ok: false, error: 'The user guide link must start with http:// or https://' };
  const raw = Array.isArray(b?.versions) ? b.versions : []; if (raw.length > 50) return { ok: false, error: 'At most 50 versions per tool' };
  const versions: ToolVersionIn[] = []; const seen = new Set<string>();
  for (const [i, v] of raw.entries()) {
    const ver = str(v?.version, 40); if (!ver) return { ok: false, error: `Version ${i + 1}: enter the version number (for example 1.2.0)` };
    if (seen.has(ver.toLowerCase())) return { ok: false, error: `Version ${ver} is listed twice` }; seen.add(ver.toLowerCase());
    const rel = String(v?.released ?? '').trim(); if (rel && !isDate(rel)) return { ok: false, error: `Version ${ver}: the release date is not valid` };
    const notes = str(v?.notes, 2000); if (notes === null) return { ok: false, error: `Version ${ver}: the notes are too long` };
    const fu = link(v?.file_url); if (fu === undefined) return { ok: false, error: `Version ${ver}: the download link must start with http:// or https://` };
    const id = v?.id ? String(v.id) : null; if (id && !UUID.test(id)) return { ok: false, error: 'Invalid version' };
    versions.push({ id, version: ver, released: rel || null, notes: notes || null, file_url: fu, keep_file: v?.keep_file !== false });
  }
  return { ok: true, tool: { name, discipline, server_path: server_path || null, software, software_versions: sv || null, brief: brief || null, tutorial: tut || null, tutorial_url: tu, guide_url: gu, versions } };
}

/** Natural version order: 1.10 is newer than 1.9; a leading "v" is ignored; text parts sort after numbers. */
export function compareVersions(a: string, b: string): number {
  const parts = (s: string) => String(s).trim().replace(/^v/i, '').split(/[.\-_ ]+/).filter(Boolean);
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i], q = y[i]; if (p === undefined) return -1; if (q === undefined) return 1;
    const n = /^\d+$/.test(p), m = /^\d+$/.test(q);
    if (n && m) { const d = Number(p) - Number(q); if (d) return d < 0 ? -1 : 1; } else if (n !== m) return n ? 1 : -1; else { const d = p.localeCompare(q); if (d) return d < 0 ? -1 : 1; }
  }
  return 0;
}
/** Newest first (by version number, then by release date). */
export const newestFirst = <T extends { version: string; released?: string | null }>(v: T[]): T[] => [...v].sort((a, b) => compareVersions(b.version, a.version) || String(b.released ?? '').localeCompare(String(a.released ?? '')));
export const latestOf = <T extends { version: string; released?: string | null }>(v: T[]): T | null => newestFirst(v)[0] ?? null;
export const fileSizeText = (n: number | null | undefined) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
