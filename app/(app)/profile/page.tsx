'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ImagePlus, Trash2 } from 'lucide-react';
import { ImageCropper } from '@/components/ImageCropper';
import { useApp } from '@/components/store';
import { useProfile } from '@/components/profile';
import { Field, PageHeader, Spinner, useToast } from '@/components/ui';
import { api } from '@/lib/client';
import { BRANCHES, BUSINESS_UNIT_LIST, cleanProfile, departmentsOf, validateProfile } from '@/lib/profile';

type Form = { full_name: string; business_unit: string; branch: string; department: string; ext: string; mobile: string; serial_no: string; position: string; graduation_year: string };

export default function ProfilePage() {
  const { refresh } = useApp(); const { state, reload } = useProfile(); const toast = useToast(); const router = useRouter();
  const [f, setF] = useState<Form | null>(null); const [busy, setBusy] = useState(false);
  const [crop, setCrop] = useState<File | null>(null); const pick = useRef<HTMLInputElement>(null); const [pbusy, setPbusy] = useState(false);
  useEffect(() => { if (state && !f) { const p = state.profile; setF({ full_name: p.full_name ?? '', business_unit: p.business_unit, branch: p.branch, department: p.department, ext: p.ext, mobile: p.mobile ?? '', serial_no: p.serial_no, position: p.position, graduation_year: p.graduation_year ? String(p.graduation_year) : '' }); } }, [state, f]);
  if (!f) return <div><PageHeader title="My profile" /><Spinner label="Loading" /></div>;

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const setBu = (e: { target: { value: string } }) => { const bu = e.target.value; setF({ ...f, business_unit: bu, department: departmentsOf(bu).includes(f.department) ? f.department : '' }); };   /* the Department list follows the Business Unit */
  const photo = state?.profile.photo_id ? `/api/profile/photo?v=${state.profile.photo_id}` : null; const initial = (f.full_name || 'U').trim()[0]?.toUpperCase();
  const sendPhoto = async (b: Blob) => { setPbusy(true); try { await api('/api/profile/photo', { raw: b, headers: { 'Content-Type': 'image/jpeg' } }); toast('Photo saved'); await reload(); refresh(); } catch (e: any) { toast(e.message, 'err'); } finally { setPbusy(false); } };
  const removePhoto = async () => { setPbusy(true); try { await api('/api/profile/photo', { method: 'DELETE' }); toast('Photo removed'); await reload(); refresh(); } catch (e: any) { toast(e.message, 'err'); } finally { setPbusy(false); } };
  const locked = new Set<string>(state?.locked ?? []); const lock = (k: string) => locked.has(k);   /* fields that come from the org-chart record */
  const lab = (k: string, text: string) => (lock(k) ? `${text.replace(/ \*$/, '')} (from Org Chart)` : text); const ro = 'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-80';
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
    <section className="card flex flex-wrap items-center gap-4 p-5" aria-label="Profile photo">
      {photo ? <img src={photo} alt="Your photo" className="h-24 w-24 rounded-full object-cover ring-2 ring-slate-200" /> : <span className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-600 text-3xl font-semibold text-white" aria-hidden>{initial}</span>}
      <div><p className="text-sm font-semibold text-brand-900">Photo <span className="font-normal text-slate-500">(optional)</span></p><p className="mb-2 text-xs text-slate-500">You can move and zoom the photo to crop it. PNG, JPEG or WebP.</p>
        <div className="flex flex-wrap gap-2"><input ref={pick} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) setCrop(x); }} />
          <button type="button" className="btn-secondary btn-sm" disabled={pbusy} onClick={() => pick.current?.click()}><ImagePlus size={14} />{photo ? 'Change photo' : 'Upload photo'}</button>
          {photo && <button type="button" className="btn-ghost btn-sm" disabled={pbusy} onClick={removePhoto}><Trash2 size={14} />Remove</button>}</div></div>
    </section>
    {!!locked.size && <p className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-900">Your details are filled in from your Org Chart record. To change a greyed field, open the Org Chart tab and use <b>Edit my information</b>.<Link href="/org" className="btn-secondary btn-sm">Open Org Chart</Link></p>}
    {crop && <ImageCropper file={crop} title="Crop your photo" outWidth={400} aspects={[{ label: 'Square', value: 1 }]} onCancel={() => setCrop(null)} onDone={async (b) => { setCrop(null); await sendPhoto(b); }} />}
    <form className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!bad && !busy) save(); }}>
      <div className="sm:col-span-2"><Field label={lab('full_name', 'Name *')}><input className={`input ${ro}`} disabled={lock('full_name')} maxLength={120} value={f.full_name} onChange={set('full_name')} autoComplete="name" placeholder="Your full name" /></Field></div>
      <Field label="Business Unit *"><select className="input" value={f.business_unit} onChange={setBu}><option value="">— select the Business Unit —</option>{BUSINESS_UNIT_LIST.map((b) => <option key={b}>{b}</option>)}</select></Field>
      <Field label="Department *"><select className="input disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70" value={f.department} onChange={set('department')} disabled={!f.business_unit}><option value="">{f.business_unit ? '— select the Department —' : 'Select the Business Unit first'}</option>{departmentsOf(f.business_unit).map((d) => <option key={d}>{d}</option>)}</select></Field>
      <Field label={lab('branch', 'Branch *')}><select className={`input ${ro}`} disabled={lock('branch')} value={f.branch} onChange={set('branch')}><option value="">— select the Branch —</option>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select></Field>
      <Field label={lab('position', 'Position *')}><input className={`input ${ro}`} disabled={lock('position')} maxLength={100} value={f.position} onChange={set('position')} placeholder="e.g. Senior Architect" /></Field>
      <Field label={lab('ext', 'Ext. Number *')}><input className={`input ${ro}`} disabled={lock('ext')} inputMode="numeric" maxLength={20} value={f.ext} onChange={set('ext')} placeholder="e.g. 1234" /></Field>
      <Field label={lab('mobile', 'Mobile No. (optional)')}><input className={`input ${ro}`} disabled={lock('mobile')} inputMode="tel" maxLength={25} value={f.mobile} onChange={set('mobile')} placeholder="e.g. 0100 000 0000" autoComplete="tel" /></Field>
      <Field label={lab('serial_no', 'Serial No. *')}><input className={`input ${ro}`} disabled={lock('serial_no')} maxLength={30} value={f.serial_no} onChange={set('serial_no')} placeholder="Your employee serial number" /></Field>
      <Field label={lab('graduation_year', 'Graduation year *')}><input className={`input ${ro}`} disabled={lock('graduation_year')} inputMode="numeric" maxLength={4} value={f.graduation_year} onChange={(e) => setF({ ...f, graduation_year: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={`e.g. ${year - 5}`} /></Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><button type="submit" className="btn-primary" disabled={!!bad || busy} title={bad ?? undefined}>{busy ? 'Saving…' : 'Save profile'}</button>{bad && <span className="text-xs text-slate-500">{bad}</span>}</div>
    </form>
  </div>);
}
