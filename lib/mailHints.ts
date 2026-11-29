// Turns an SMTP error into a plain-language cause and fix (used by Administration > E-mail test). Pure, no secrets.
export function mailHint(err: string): string {
  const e = err.toLowerCase();
  if (!e) return '';
  if (e.includes('5.2.1') || e.includes('mailbox cannot be accessed')) return e.includes('rcpt to') ? 'The server refused the RECIPIENT address (your portal e-mail). Check that your portal user e-mail is a real, working address.' : 'Sign-in worked, but Microsoft says the sending mailbox cannot be used. Ask IT to check that bimm_dep@ecgsa.com has an Exchange Online licence, is not blocked or hidden, and is a normal user mailbox (a shared mailbox without a licence cannot send this way).';
  if (e.includes('5.7.4') || e.includes('unrecognized authentication')) return 'The server does not accept this sign-in method. Update lib/mailer.ts (ecg-mail-login.zip) and redeploy.';
  if (e.includes('timeout')) return 'The mail server did not answer. Check SMTP_HOST and SMTP_PORT (Microsoft 365: smtp.office365.com and 587), and that the lib/mailer.ts update (ecg-mail-m365.zip) is deployed. Port 465 does not work with Microsoft 365.';
  if (e.includes('enotfound') || e.includes('getaddrinfo')) return 'The mail server name was not found. Check SMTP_HOST for typing mistakes.';
  if (e.includes('econnrefused') || e.includes('econnreset') || e.includes('etimedout')) return 'The connection was refused or cut. Check SMTP_HOST and SMTP_PORT.';
  if (e.includes('5.7.139') || e.includes('smtpclientauthentication') || e.includes('5.7.57') || e.includes('5.7.3')) return 'Microsoft refused the sign-in: Authenticated SMTP is switched off for this mailbox or for the whole tenant. Ask IT to tick Authenticated SMTP for the mailbox (Microsoft 365 admin center > Users > Mail > Manage email apps), and to enable it for the tenant if it is disabled.';
  if (e.includes('535') || e.includes('5.7.8') || e.includes('authentication unsuccessful') || e.includes('username and password')) return 'The user name or password was refused. Check SMTP_USER and SMTP_PASS. If the mailbox has multi-factor sign-in, IT must exempt it or give you an app password. A shared mailbox has no password of its own and cannot sign in directly.';
  if (e.includes('sendas') || e.includes('5.2.252') || e.includes('5.7.60') || e.includes('not allowed to send as')) return 'This account may not send as the From address. Either send as the account that signs in (leave SMTP_FROM_EMAIL empty), or ask IT to give it Send As rights on that mailbox.';
  if (e.includes('mail is not configured')) return 'SMTP_USER or SMTP_PASS is missing in Vercel, or the site was not redeployed after you added them.';
  if (e.includes('530') || e.includes('5.7.0')) return 'The server wants a secure sign-in first. Check that SMTP_PORT is 587 and the mailer update is deployed.';
  return 'Send the exact message above to IT or to the developer.';
}
