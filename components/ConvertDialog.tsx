'use client';
import { useState } from 'react';
import { Modal } from '@/components/ui';

/** Administrator: choose the type the ticket gets in the other ticket system, then confirm. The caller does the request. */
export function ConvertDialog({ title, intro, warning, label, options, confirmLabel, onClose, onConfirm }: { title: string; intro: string; warning: string; label: string; options: readonly string[]; confirmLabel: string; onClose: () => void; onConfirm: (option: string) => Promise<void> }) {
  const [opt, setOpt] = useState(''); const [busy, setBusy] = useState(false);
  return (<Modal open onClose={busy ? () => {} : onClose} title={title} footer={<><button className="btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="btn-primary ml-auto" disabled={busy || !opt} onClick={async () => { setBusy(true); try { await onConfirm(opt); } finally { setBusy(false); } }}>{busy ? 'Converting…' : confirmLabel}</button></>}>
    <p className="text-sm text-slate-700">{intro}</p>
    <label className="mt-3 block text-sm font-medium text-slate-700">{label}
      <select className="input mt-1 w-full" value={opt} onChange={(e) => setOpt(e.target.value)} autoFocus><option value="">Select</option>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
    <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">{warning}</p>
  </Modal>);
}
