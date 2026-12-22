'use client';
// The signed-in person's profile, shared by the whole portal: the reminder bar, the "please complete your profile" window,
// and the BIM Ticket form (which fills the profile fields automatically). The server checks the same rules (lib/profileServer.ts).
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserRound } from 'lucide-react';
import { api } from '@/lib/client';
import { INCOMPLETE_MESSAGE, type Profile } from '@/lib/profile';
import { Modal } from './ui';

export interface ProfileState { profile: Profile & { saved: boolean; photo_id?: string | null }; complete: boolean; required: boolean; missing: string[]; locked?: (keyof Profile)[]; linked?: boolean }
interface Ctx { state: ProfileState | null; reload: () => Promise<void>; ask: () => boolean }
const C = createContext<Ctx>({ state: null, reload: async () => {}, ask: () => true });
export const useProfile = () => useContext(C);

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ProfileState | null>(null); const [show, setShow] = useState(false); const router = useRouter();
  const reload = useCallback(async () => { try { setState(await api<ProfileState>('/api/profile')); } catch { /* not reachable yet (e.g. migration 057 not run): the server still checks */ } }, []);
  useEffect(() => { reload(); }, [reload]);
  /** Call before sending a ticket, an idea or a message: true = go ahead; false = the "complete your profile" window is shown instead. */
  const ask = useCallback(() => { if (state && state.required && !state.complete) { setShow(true); return false; } return true; }, [state]);
  return (<C.Provider value={{ state, reload, ask }}>{children}
    <Modal open={show} onClose={() => setShow(false)} title="Complete your profile first" footer={<><button className="btn-secondary" onClick={() => setShow(false)}>Later</button><button className="btn-primary" onClick={() => { setShow(false); router.push(`/profile?back=${encodeURIComponent(location.pathname)}`); }}>Open my profile</button></>}>
      <p className="text-sm text-slate-700">{INCOMPLETE_MESSAGE.replace(' (My profile, in the menu at the top right)', '')}</p>
      {!!state?.missing.length && <><p className="mt-3 text-sm font-medium text-slate-700">Still missing:</p><ul className="mt-1 list-disc pl-5 text-sm text-slate-600">{state.missing.map((m) => <li key={m}>{m}</li>)}</ul></>}
    </Modal>
  </C.Provider>);
}

/** The yellow bar at the top of every page while a required profile is incomplete. */
export function ProfileReminder({ path }: { path: string }) {
  const { state } = useProfile();
  if (!state || !state.required || state.complete || path === '/profile') return null;
  return (<div role="status" className="no-print mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
    <UserRound size={18} className="shrink-0" /><span className="min-w-[14rem] flex-1">Please complete your profile. You need it before you can send a ticket, an idea or a message.</span>
    <Link href={`/profile?back=${encodeURIComponent(path)}`} className="btn-primary btn-sm">Complete my profile</Link></div>);
}
