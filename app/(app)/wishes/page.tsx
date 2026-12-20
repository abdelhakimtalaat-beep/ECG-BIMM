'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** The Wish List is now part of BIM Tickets > New Idea. Any bookmarked link lands on the new tab. */
export default function WishesRedirect() {
  const r = useRouter();
  useEffect(() => { r.replace('/ai-tickets'); }, [r]);
  return <div className="p-8 text-sm text-slate-600">The Wish List moved into <b>BIM Tickets → New Idea</b>. Opening it now…</div>;
}
