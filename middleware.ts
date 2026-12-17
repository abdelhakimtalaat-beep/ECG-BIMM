import { NextResponse, type NextRequest } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';

// Page-level gate. API routes do their own authentication and authorisation (lib/auth.ts, lib/perm.ts).
const PUBLIC = ['/login', '/setup'];
const PWA_FILES = ['/manifest.webmanifest', '/sw.js', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/ecg-bim-192.png', '/ecg-bim-512.png', '/ecg-bim-maskable-512.png', '/ecg-bim-apple-180.png']; // must load before sign-in so the phone can install the app
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/api') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    /* Cross-site request forgery guard: a browser always tells where a request came from. A change that comes from another website is refused (calls without an Origin header, e.g. from scripts, are not browser requests). */
    const origin = req.headers.get('origin');
    if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* malformed */ } if (!host || host !== (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host)) return NextResponse.json({ error: 'Request blocked: it does not come from this site' }, { status: 403 }); }
  }
  if (pathname.startsWith('/api')) { const h = new Headers(req.headers); h.set('x-ecg-path', pathname); h.set('x-ecg-method', req.method); return NextResponse.next({ request: { headers: h } }); }   /* lets the server limit general-access (guest) sessions per request */
  if (PUBLIC.some((p) => pathname === p) || pathname === '/ecg-logo.png' || pathname === '/favicon.ico' || PWA_FILES.includes(pathname)) return NextResponse.next();
  const token = req.cookies.get('ecg_session')?.value;
  let valid = false, uid: unknown, iat = 0;
  const key = process.env.SESSION_SECRET ? new TextEncoder().encode(process.env.SESSION_SECRET) : null;
  if (token && key) { try { const { payload } = await jwtVerify(token, key); valid = true; uid = payload.uid; iat = payload.iat ?? 0; } catch {} }
  if (!valid) { const url = req.nextUrl.clone(); const wanted = pathname + req.nextUrl.search; url.pathname = '/login'; url.search = ''; if (pathname !== '/') url.searchParams.set('next', wanted); return NextResponse.redirect(url); }   /* the e-mail links open the tab the e-mail is about, after sign-in */
  const res = NextResponse.next();
  /* Sliding session: while the person keeps working, the 10-hour session is renewed (at most once an hour), so it never ends in the middle of the work day. */
  if (key && typeof uid === 'string' && Date.now() / 1000 - iat > 3600) {
    const fresh = await new SignJWT({ uid }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('36000s').sign(key);
    res.cookies.set('ecg_session', fresh, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 36000 });
  }
  return res;
}
export const config = { matcher: ['/((?!_next/static|_next/image).*)'] };
