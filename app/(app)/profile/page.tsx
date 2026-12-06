'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { useApp } from '@/components/store';
import { useProfile } from '@/components/profile';
import { Field, PageHeader, Spinner, useToast } from '@/components/ui';
import { api } from '@/lib/client';
import { BRANCHES, BUSINESS_UNIT_LIST, cleanProfile, departmentsOf, validateProfile } from '@/lib/profile';

type Form = { full_name: string; business_unit: string; branch: string; department: string; ext: string; mobile: string; serial_no: string; position: string; graduation_year: string };

export default function ProfilePage() {
  const { refresh } = useApp(); const { state, reload } = useProfile(); const toast = useToast(); const router = useRouter();
  const [f, setF] = useState<Form | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (state && !f) { const p = state.profile; setF({ full_name: p.full_name ?? '', business_unit: p.business_unit, branch: p.branch, department: p.department, ext: p.ext, mobile: p.mobile ?? '', serial_no: p.serial_no, position: p.position, graduation_year: p.graduation_year ? String(p.graduation_year) : '' }); } }, [state, f]);
  if (!f) return <div><PageHeader title="My profile" /><Spinner label="Loading" /></div>;

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const setBu = (e: { target: { value: string } }) => { const bu = e.target.value; setF({ ...f, business_unit: bu, department: departmentsOf(bu).includes(f.department) ? f.department : '' }); };   /* the Department list follows the Business Unit */
  const bad = validateProfile(cleanProfile(f)); const year = new Date().getFullYear();
  const save = async () => {
    setBusy(true);
    try { await api('/api/profile', { method: 'PUT', body: f }); toast('Profile saved. You can now send tickets, ideas and messages'); reload(); refresh(); const back = new URLSearchParams(location.search).get('back'); if (back && /^\/(?!\/)[\w\-/]*$/.test(back) && back !== '/profile') router.push(back); }   /* back to the page that asked for it (e.g. BIM Ticket); only a page of this portal */
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  return (<div className="max-w-3xl space-y-4">
    <PageHeader title="My profile" subtitle="Your details are added to every ticket you send. All fields are required except the mobile number." />
    {state?.complete ? <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800"><CheckCircle2 size={16} />Your profile is complete.</p>
      : state?.required ? <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">Please fill in your profile. You need it before you can send a ticket, an idea or a message.</p> : null}
    <form className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!bad && !busy) save(); }}>
      <div className="sm:col-span-2"><Field label="Name *"><input className="input" maxLength={120} value={f.full_name} onChange={set('full_name')} autoComplete="name" placeholder="Your full name" /></Field></div>
      <Field label="Business Unit *"><select className="input" value={f.business_unit} onChange={setBu}><option value="">— select the Business Unit —</option>{BUSINESS_UNIT_LIST.map((b) => <option key={b}>{b}</option>)}</select></Field>
      <Field label="Department *"><select className="input disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70" value={f.department} onChange={set('department')} disabled={!f.business_unit}><option value="">{f.business_unit ? '— select the Department —' : 'Select the Business Unit first'}</option>{departmentsOf(f.business_unit).map((d) => <option key={d}>{d}</option>)}</select></Field>
      <Field label="Branch *"><select className="input" value={f.branch} onChange={set('branch')}><option value="">— select the Branch —</option>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select></Field>
      <Field label="Position *"><input className="input" maxLength={100} value={f.position} onChange={set('position')} placeholder="e.g. Senior Architect" /></Field>
      <Field label="Ext. Number *"><input className="input" inputMode="numeric" maxLength={20} value={f.ext} onChange={set('ext')} placeholder="e.g. 1234" /></Field>
      <Field label="Mobile No. (optional)"><input className="input" inputMode="tel" maxLength={25} value={f.mobile} onChange={set('mobile')} placeholder="e.g. 0100 000 0000" autoComplete="tel" /></Field>
      <Field label="Serial No. *"><input className="input" maxLength={30} value={f.serial_no} onChange={set('serial_no')} placeholder="Your employee serial number" /></Field>
      <Field label="Graduation year *"><input className="input" inputMode="numeric" maxLength={4} value={f.graduation_year} onChange={(e) => setF({ ...f, graduation_year: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={`e.g. ${year - 5}`} /></Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><button type="submit" className="btn-primary" disabled={!!bad || busy} title={bad ?? undefined}>{busy ? 'Saving…' : 'Save profile'}</button>{bad && <span className="text-xs text-slate-500">{bad}</span>}</div>
    </form>
  </div>);
}
