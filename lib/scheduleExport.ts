// Draws the time schedule straight onto a canvas (no screenshot) and saves it as a PNG image or a paginated PDF. Browser only.
import { addDays, barBox, dayNum, monthTicks, rangeOf, type FlatRow } from './schedule.ts';

const COL = { label: 300, planned: 150, actual: 150, status: 110 }; const LEFT = COL.label + COL.planned + COL.actual + COL.status;
const RH: Record<FlatRow['kind'], number> = { project: 30, sub: 22, building: 28, stage: 24, activity: 26 }; const TOP = 92; const HEAD = 28; const FONT = 'Arial, Helvetica, sans-serif';
const fmt = (d: string | null) => { if (!d) return '–'; const [y, m, dd] = d.split('-'); return `${dd}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]}-${y.slice(2)}`; };
const range2 = (a: string | null, b: string | null, open?: string) => (!a && !b ? '–' : `${fmt(a)}  →  ${b ? fmt(b) : open ?? '–'}`);

export interface Plan { rows: FlatRow[]; title: string; subtitle: string; today: string; min: string; max: string; ppd: number; width: number }
export function planChart(rows: FlatRow[], title: string, subtitle: string, today: string): Plan | null {
  if (!rows.length) return null;
  const r = rangeOf(rows.map((x) => ({ planned_start: x.planned_start, planned_end: x.planned_end, actual_start: x.actual_start, actual_end: x.actual_end }))); const lo = r ? (today < r.min ? today : r.min) : addDays(today, -15), hi = r ? (today > r.max ? today : r.max) : addDays(today, 90);
  const min = addDays(lo, -7), max = addDays(hi, 14); const days = dayNum(max) - dayNum(min) + 1; const ppd = Math.max(1.2, Math.min(12, 1300 / days));
  return { rows, title, subtitle, today, min, max, ppd, width: LEFT + Math.round(days * ppd) };
}
const rowsHeight = (rows: FlatRow[]) => rows.reduce((s, r) => s + RH[r.kind], 0);

/** One image: header (title, legend, months) and the rows from..to. */
function draw(p: Plan, from: number, to: number, scale: number, pageNo?: string): HTMLCanvasElement {
  const rows = p.rows.slice(from, to); const H = TOP + HEAD + rowsHeight(rows) + 8; const cv = document.createElement('canvas'); cv.width = Math.round(p.width * scale); cv.height = Math.round(H * scale);
  const c = cv.getContext('2d')!; c.scale(scale, scale); c.fillStyle = '#fff'; c.fillRect(0, 0, p.width, H); c.textBaseline = 'middle';
  c.fillStyle = '#0B2545'; c.font = `bold 20px ${FONT}`; c.fillText(p.title, 14, 24); c.fillStyle = '#475569'; c.font = `12px ${FONT}`; c.fillText(p.subtitle, 14, 46);
  if (pageNo) { c.textAlign = 'right'; c.fillText(pageNo, p.width - 14, 24); c.textAlign = 'left'; }
  /* legend */
  let lx = 14; const leg: [string, string, string][] = [['#7DD3FC', '#0EA5E9', 'Planned'], ['#22C55E', '#15803D', 'Actual'], ['#EF4444', '#B91C1C', 'Actual, past the planned finish']];
  for (const [f, s, t] of leg) { c.fillStyle = f; c.strokeStyle = s; c.lineWidth = 1; c.fillRect(lx, 62, 26, 10); c.strokeRect(lx + .5, 62.5, 25, 9); c.fillStyle = '#334155'; c.fillText(t, lx + 32, 67); lx += 32 + c.measureText(t).width + 22; }
  c.strokeStyle = '#EF4444'; c.beginPath(); c.moveTo(lx + 4, 60); c.lineTo(lx + 4, 74); c.stroke(); c.fillStyle = '#334155'; c.fillText(`Today (${fmt(p.today)})`, lx + 12, 67);
  /* header */
  const y0 = TOP; c.fillStyle = '#E2E8F0'; c.fillRect(0, y0, p.width, HEAD); c.fillStyle = '#334155'; c.font = `bold 11px ${FONT}`;
  c.fillText('Building / stage / activity', 8, y0 + HEAD / 2); c.fillText('Planned', COL.label + 8, y0 + HEAD / 2); c.fillText('Actual', COL.label + COL.planned + 8, y0 + HEAD / 2); c.fillText('Status', COL.label + COL.planned + COL.actual + 8, y0 + HEAD / 2);
  const months = monthTicks(p.min, p.max, p.ppd); c.font = `11px ${FONT}`; c.strokeStyle = '#94A3B8';
  for (const m of months) { const x = LEFT + m.left; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y0 + HEAD); c.stroke(); if (m.width > 40) { c.fillStyle = '#334155'; c.fillText(m.label, x + 4, y0 + HEAD / 2); } }
  /* rows */
  let y = y0 + HEAD; const todayX = LEFT + (dayNum(p.today) - dayNum(p.min)) * p.ppd + p.ppd / 2;
  for (const r of rows) {
    const h = RH[r.kind]; c.fillStyle = r.kind === 'project' ? '#D6E4F7' : r.kind === 'building' ? '#E8F0FB' : r.kind === 'stage' ? '#F1F5F9' : '#FFFFFF'; c.fillRect(0, y, p.width, h);
    c.strokeStyle = '#E2E8F0'; c.beginPath(); c.moveTo(0, y + h - .5); c.lineTo(p.width, y + h - .5); c.stroke();
    const my = y + h / 2; c.fillStyle = r.kind === 'project' || r.kind === 'building' ? '#0B2545' : '#1E293B'; c.font = `${r.kind === 'activity' || r.kind === 'sub' ? '' : 'bold '}${r.kind === 'activity' ? 12 : r.kind === 'sub' ? 11 : 13}px ${FONT}`;
    const ind = r.kind === 'project' || r.kind === 'building' ? 8 : r.kind === 'stage' ? 22 : r.kind === 'activity' ? 38 : 54; let label = r.label + (r.custom ? ' (custom)' : ''); while (label.length > 3 && c.measureText(label).width > COL.label - ind - 6) label = label.slice(0, -2);
    c.fillText(label === r.label + (r.custom ? ' (custom)' : '') ? label : label + '…', ind, my);
    c.font = `11px ${FONT}`; c.fillStyle = '#475569'; c.fillText(range2(r.planned_start, r.planned_end), COL.label + 8, my); c.fillText(range2(r.actual_start, r.actual_end, r.actual_start ? 'in progress' : undefined), COL.label + COL.planned + 8, my);
    c.fillStyle = r.late ? '#B91C1C' : '#475569'; c.fillText(r.kind === 'activity' || r.kind === 'sub' ? `${r.status}${r.late && r.status !== 'Completed late' && r.status !== 'Delayed' ? '' : ''}` : r.status + (r.late ? `, ${r.late} late` : ''), COL.label + COL.planned + COL.actual + 8, my);
    const pb = barBox(r.planned_start, r.planned_end, p.min, p.ppd);
    if (pb) { c.fillStyle = r.kind === 'project' || r.kind === 'building' ? '#0B4F8A' : r.kind === 'stage' ? '#64748B' : '#7DD3FC'; c.strokeStyle = '#0EA5E9'; const bh = r.kind === 'activity' ? 8 : r.kind === 'sub' ? 6 : 6; const by = y + (r.kind === 'activity' ? 4 : r.kind === 'sub' ? 3 : 5); c.fillRect(LEFT + pb.left, by, pb.width, bh); if (r.kind === 'activity' || r.kind === 'sub') c.strokeRect(LEFT + pb.left + .5, by + .5, pb.width - 1, bh - 1); }
    const ab = barBox(r.actual_start, r.actual_end ?? (r.actual_start ? p.today : null), p.min, p.ppd);
    if (ab) { const over = !!r.late; c.fillStyle = over ? '#EF4444' : '#22C55E'; c.strokeStyle = over ? '#B91C1C' : '#15803D'; const by = y + (r.kind === 'activity' ? 14 : r.kind === 'sub' ? 12 : r.kind === 'building' ? 16 : 14); const bh = r.kind === 'activity' ? 8 : 6; c.fillRect(LEFT + ab.left, by, ab.width, bh); if (r.kind === 'activity' || r.kind === 'sub') c.strokeRect(LEFT + ab.left + .5, by + .5, ab.width - 1, bh - 1); }
    y += h;
  }
  /* month lines + today line over the rows, column separators */
  c.strokeStyle = '#E2E8F0'; for (const m of months) { c.beginPath(); c.moveTo(LEFT + m.left + .5, y0 + HEAD); c.lineTo(LEFT + m.left + .5, y); c.stroke(); }
  c.strokeStyle = '#CBD5E1'; for (const x of [COL.label, COL.label + COL.planned, COL.label + COL.planned + COL.actual, LEFT]) { c.beginPath(); c.moveTo(x + .5, y0); c.lineTo(x + .5, y); c.stroke(); }
  c.strokeStyle = '#EF4444'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(todayX, y0 + HEAD); c.lineTo(todayX, y); c.stroke();
  return cv;
}
const toBlob = (cv: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the file. Choose fewer buildings or a lower detail level.'))), type, q));

/** PNG of the whole chart. Very long charts are drawn at normal size (a browser cannot make a bigger picture); use PDF for those. */
export async function schedulePng(p: Plan): Promise<Blob> {
  const h = TOP + HEAD + rowsHeight(p.rows) + 8; const scale = h * 2 <= 15000 && p.width * 2 <= 15000 ? 2 : 1;
  if (h > 15000 || p.width > 15000) throw new Error('The chart is too long for one image. Choose fewer buildings or a lower detail level, or export a PDF (it uses several pages).');
  return toBlob(draw(p, 0, p.rows.length, scale), 'image/png');
}
/** PDF, A3 landscape, as many pages as needed. Rows are never cut: each page repeats the title and the month header. */
export async function schedulePdf(p: Plan): Promise<Blob> {
  const { jsPDF } = await import('jspdf'); const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a3' }); const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(); const M = 24;
  const k = (PW - 2 * M) / p.width; const maxH = (PH - 2 * M) / k - TOP - HEAD - 8;   /* chart pixels available for rows on one page */
  const pages: [number, number][] = []; let from = 0, acc = 0;
  for (let i = 0; i < p.rows.length; i++) { const h = RH[p.rows[i].kind]; if (acc + h > maxH && i > from) { pages.push([from, i]); from = i; acc = 0; } acc += h; } pages.push([from, p.rows.length]);
  pages.forEach(([a, b], i) => { if (i) doc.addPage('a3', 'landscape'); const cv = draw(p, a, b, 2, pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : undefined); doc.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', M, M, p.width * k, (cv.height / 2) * k); });
  return doc.output('blob');
}
