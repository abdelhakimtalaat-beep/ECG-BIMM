import { later } from './notify';
import { sendMail } from './mailer';
import { portalLink } from './links';

/** Tells the requester that his ticket moved to the other ticket system (the number changes). Background, never blocks the conversion. */
export function mailConverted(to: { email: string; name: string }, o: { fromNo: string; toNo: string; toLabel: string; title: string; path: string; by: string }) {
  const link = portalLink(o.path);
  return later(() => sendMail({
    to: to.email, subject: `[${o.toNo}] Your request ${o.fromNo} was moved to ${o.toLabel}: ${o.title}`,
    text: [`Dear ${to.name || 'colleague'},`, '', `${o.by} moved your request ${o.fromNo} to ${o.toLabel}. Its new number is ${o.toNo}.`, `Title: ${o.title}`, 'Nothing else changes for you: you can follow it in the portal.', ...(link ? ['', `Open it in the portal: ${link}`] : []), '', 'ECG BIM Management Department'].join('\n'),
  }));
}
