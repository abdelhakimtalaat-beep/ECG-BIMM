'use client';
import { useState } from 'react';
import { Modal, useToast } from '@/components/ui';
import { api } from '@/lib/client';
import { PROJECT_MAIL_CC, PROJECT_MAIL_TO } from '@/lib/projectInfoMail';
import type { Project } from '@/lib/types';

/** Administrator only: e-mail the project information and photo to the BIM distribution lists. */
export function ProjectMailModal({ project, onClose }: { project: Project | null; onClose: () => void }) {
  const toast = useToast(); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!project) return; setBusy(true);
    try { const r: any = await api(`/api/projects/${project.id}/email`, { body: { note: note.trim() || undefined } }); toast(`E-mail sent${r.photo ? ' with the project photo' : ' (the project has no photo)'}`); setNote(''); onClose(); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };
  const who = (a: string[]) => a.map((x) => x.replace(/</g, '‹').replace(/>/g, '›'));
  return (
    <Modal open={!!project} onClose={onClose} title="E-mail project information" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send e-mail'}</button></>}>
      {project && <div className="space-y-3 text-sm">
        <p><b>{[project.project_no, project.name].filter(Boolean).join(' · ')}</b>: the project information and its photo {project.photo_id ? '' : <span className="text-amber-700">(this project has no photo yet, so none is sent) </span>}will be e-mailed to:</p>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed"><div><b>To:</b> {who(PROJECT_MAIL_TO).join('; ')}</div><div className="mt-1"><b>Cc:</b> {who(PROJECT_MAIL_CC).join('; ')}</div></div>
        <label className="block"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Message (optional)</span>
          <textarea className="input min-h-[90px] w-full" maxLength={1500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a short note that appears above the project information" /></label>
      </div>}
    </Modal>
  );
}
