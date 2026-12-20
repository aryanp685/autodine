/**
 * Session refresh and owner/staff route protection.
 *
 * Runs in the Next.js request proxy for every screen. Two jobs:
 *   1. Refresh the Supabase session cookie so it does not silently expire
 *      while someone is working.
 *   2. Send signed-out visitors to /login. Only the screens named in
 *      lib/route-policy.ts are reachable without a session; a screen added
 *      later is private by default.
 *
 * When Supabase is not configured, session refresh is skipped only for the
 * explicitly enabled local demo and the hermetic CI build. The server-side
 * runtime guard rejects an unconfigured production build, so this branch can
 * never turn a production deployment into an unauthenticated demo.
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/lib/supabase/env';
import { isUsableWithoutRefresh, readStoredSession, sessionCookieNames } from '@/lib/supabase/session';
import { needsAuthenticator } from '@/lib/supabase/assurance';
import { isAuthSessionMissingError, type User } from '@supabase/supabase-js';
import { buildCsp } from '@/lib/csp';
import { isProtectedAppPath } from '@/lib/route-policy';

export async function proxy(request: NextRequest) {
  // ---- Content Security Policy, on every document this app serves.
  //
  // The nonce rides on the request (x-nonce) so the root layout can tag the
  // motion script, and inside the CSP request header so Next.js nonces its
  // own inline runtime. The same policy is set on the response, which is
  // where the browser reads it. Staff-route session work below is untouched:
  // it still only runs where it ran before.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const requestId = crypto.randomUUID();
  request.headers.set('x-request-id', requestId);
  const csp = buildCsp({
    nonce,
    supabaseUrl: SUPABASE_URL,
    // No measurement-ID gate here on purpose. See lib/csp.ts: gating the
    // policy on a variable's visibility to this process produced a header that
    // refused gtag.js while the client bundle shipped it.
    dev: process.env.NODE_ENV !== 'production',
  });
  request.headers.set('x-nonce', nonce);
  request.headers.set('Content-Security-Policy', csp);

  // Every screen except the public ones (see lib/route-policy.ts): the login
  // page is the only way in, and a screen added tomorrow is private by default.
  const protectedPath = isProtectedAppPath(request.nextUrl.pathname);
  // The marketing landing page. An owner who closed the tab and opened the site
  // again is still signed in, and the sales pitch then reads as "you were
  // logged out"; they belong in the app.
  const landingPath = request.nextUrl.pathname === '/';

  const finish = (response: NextResponse): NextResponse => {
    response.headers.set('Content-Security-Policy', csp);
    response.headers.set('X-Request-ID', requestId);
    // These URLs can contain a QR, invite, order or receipt credential.
    if (/^\/(?:join|t|menu|receipt-share|account|login|reset-password)(?:\/|$)/.test(request.nextUrl.pathname)) {
      response.headers.set('Referrer-Policy', 'no-referrer');
      response.headers.set('Cache-Control', 'private, no-store');
    }
    return response;
  };

  // Explicit live mode never turns a missing database into a convincing demo.
  // Local/CI previews keep their existing no-secret demonstration contract.
  if (process.env.AUTODINE_MODE === 'live' && !isSupabaseConfigured &&
      (protectedPath || /^\/(menu|t|join)(\/|$)/.test(request.nextUrl.pathname))) {
    return finish(new NextResponse('Ordering is temporarily unavailable. Please contact restaurant staff.', {
      status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    }));
  }

  if (!isSupabaseConfigured || (!protectedPath && !landingPath)) {
    return finish(NextResponse.next({ request: { headers: request.headers } }));
  }

  // Where a signed-out visitor goes: the login page, carrying the screen and
  // its query so signing in lands them where they were going.
  const sendToLogin = () => {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    // pathname AND search: dropping the query sent an owner who opened
    // /dashboard/orders?range=7d&status=open back to today's bills after
    // signing in, so the link they clicked appeared not to work.
    url.searchParams.set('next', `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return finish(NextResponse.redirect(url));
  };

  // Capture the incoming names before the SDK can mutate the request jar.
  const incomingCookies = request.cookies.getAll();
  const storedAtEntry = readStoredSession(incomingCookies, SUPABASE_URL);

  // No session cookie at all: the ordinary first-time visitor. The landing page
  // is the sales pitch and is shown; every other screen answers with the login
  // page. Both without an auth round trip -- asking the auth server about a
  // visitor who holds no session logged a 400 "refresh failed" alert for every
  // one of them, including every scanner that probes a screen URL.
  if (!storedAtEntry) {
    if (landingPath) return finish(NextResponse.next({ request: { headers: request.headers } }));
    return sendToLogin();
  }

  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: request.headers } });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  // Touching the user refreshes the session cookie when it is near expiry.
  //
  // Not any more, and not by the SDK's own margin: `getUser()` with no argument
  // refreshes anything inside 90 seconds of expiry, and a refresh exchanges a
  // refresh token that every tab shares — two tabs arriving together retired
  // each other's token and both were sent to /login. The cookie is read here and
  // presented as-is while its token is still valid; the token is exchanged only
  // once it has really expired, and then once for all the requests that arrive
  // together on this instance.
  const stored = readStoredSession(request.cookies.getAll(), SUPABASE_URL);
  let user: User | null = null;
  let userError: unknown = null;

  if (stored && isUsableWithoutRefresh(stored)) {
    const verified = await supabase.auth.getUser(stored.accessToken);
    user = verified.data.user;
    userError = verified.error;
  } else {
    // Expired or unreadable: the SDK refreshes here, and its refresh is the one
    // that can write the rotated cookie on this response.
    const { data, error } = await supabase.auth.getUser();
    user = data.user;
    userError = error;
  }

  // GoTrue reports a revoked session as AuthSessionMissingError. Expire
  // stale credentials on the response that actually reaches the browser.
  // A temporary network or provider error must never erase a valid login.
  if (!user && isAuthSessionMissingError(userError)) {
    const signedOut = landingPath ? finish(response) : sendToLogin();
    for (const name of sessionCookieNames(incomingCookies, SUPABASE_URL)) signedOut.cookies.delete(name);
    signedOut.headers.set('Cache-Control', 'private, no-store');
    return signedOut;
  }

  if (userError) {
    console.warn(
      `[autodine:alert] ${JSON.stringify({
        event: 'session_refresh_failed',
        kind: 'session_refresh_failed',
        severity: 'error',
        status: (userError as { status?: number }).status ?? null,
      })}`,
    );
  }

  if (!user) {
    // A stale or unreadable cookie must never turn the landing page into a
    // sign-in demand: this visitor is simply not signed in.
    if (landingPath) return finish(response);

    return sendToLogin();
  }

  const current = readStoredSession(request.cookies.getAll(), SUPABASE_URL);
  const challenge = request.nextUrl.pathname !== '/account/security' &&
    needsAuthenticator(user, current?.accessToken);
  if (challenge || landingPath) {
    const url = request.nextUrl.clone();
    url.pathname = challenge ? '/account/security' : '/dashboard';
    url.search = '';
    if (challenge && protectedPath) url.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
    const redirect = NextResponse.redirect(url);
    // The same URL is the sales pitch for everyone else: a shared cache must
    // never hand this hop to a visitor who is not signed in.
    redirect.headers.set('Cache-Control', 'no-store');
    // Carry a session refreshed above onto the hop, options included, or the
    // browser keeps the retired token and the dashboard bounces back to /login.
    for (const cookie of response.headers.getSetCookie()) {
      redirect.headers.append('set-cookie', cookie);
    }
    return finish(redirect);
  }

  return finish(response);
}

export const config = {
  // Everything that renders HTML carries the CSP. /api is left out on
  // purpose: payment webhooks and JSON answers have no document to protect
  // and the proxy's session work must never sit in their path. Static
  // chunks and optimized images are documents to nobody.
  matcher: ['/((?!api|_next/static|_next/image).*)'],
};
