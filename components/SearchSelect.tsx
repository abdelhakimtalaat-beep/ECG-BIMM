'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { filterOptions, type SearchOption } from '@/lib/searchSelect';

/**
 * A drop-down you can type in: click it (or tab to it), type part of the project number or name, press Enter or click the one you want.
 * The chosen value stays until another one is chosen. `emptyLabel` adds a first entry with the empty value (for example "All projects").
 */
export function SearchSelect({ options, value, onChange, placeholder = 'Type the project number or name', emptyLabel, className = '', disabled, ariaLabel }: {
  options: SearchOption[]; value: string; onChange: (v: string) => void; placeholder?: string; emptyLabel?: string; className?: string; disabled?: boolean; ariaLabel?: string;
}) {
  const cur = options.find((o) => o.value === value); const [text, setText] = useState(''); const [editing, setEditing] = useState(false); const [open, setOpen] = useState(false); const [hi, setHi] = useState(0);
  const listRef = useRef<HTMLUListElement>(null); const found = useMemo(() => filterOptions(options, editing ? text : ''), [options, text, editing]);
  const rows: SearchOption[] = useMemo(() => (emptyLabel !== undefined && !(editing && text.trim()) ? [{ value: '', label: emptyLabel }, ...found] : found), [emptyLabel, found, editing, text]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [hi, open]);
  const choose = (o: SearchOption) => { onChange(o.value); setEditing(false); setOpen(false); setText(''); };
  const shown = editing ? text : cur ? cur.label : '';
  const idx = Math.min(hi, Math.max(0, rows.length - 1));
  return (<div className={clsx('relative', className)}>
    <input className="input pr-8" role="combobox" aria-expanded={open} aria-autocomplete="list" aria-label={ariaLabel} disabled={disabled} autoComplete="off" spellCheck={false}
      placeholder={emptyLabel && !cur ? emptyLabel : placeholder} value={shown} title={cur?.label}
      onFocus={(e) => { setOpen(true); setHi(Math.max(0, rows.findIndex((r) => r.value === value))); e.currentTarget.select(); }}
      onChange={(e) => { setText(e.target.value); setEditing(true); setOpen(true); setHi(0); }}
      onBlur={() => { setOpen(false); setEditing(false); setText(''); }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(Math.min(rows.length - 1, idx + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(0, idx - 1)); }
        else if (e.key === 'Enter') { if (open && rows[idx]) { e.preventDefault(); choose(rows[idx]); } }
        else if (e.key === 'Escape') { setOpen(false); setEditing(false); setText(''); } }} />
    <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
    {open && !disabled && <ul ref={listRef} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full min-w-[16rem] overflow-y-auto rounded-lg border border-slate-200 bg-white text-sm shadow-lg">
      {rows.map((o, i) => <li key={o.value || '_empty'} role="option" aria-selected={i === idx}><button type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); choose(o); }} onMouseEnter={() => setHi(i)}
        className={clsx('block w-full px-3 py-1.5 text-left', i === idx ? 'bg-brand-50 text-brand-900' : 'text-slate-700', o.value === value && 'font-semibold')}>{o.label}</button></li>)}
      {!rows.length && <li className="px-3 py-2 text-xs text-slate-500">No match. Clear some of the text.</li>}
    </ul>}
  </div>);
}
