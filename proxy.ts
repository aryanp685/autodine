/**
 * Session refresh and owner/staff route protection.
 *
 * Runs in the Next.js request proxy for owner and staff application routes. Two jobs:
 *   1. Refresh the Supabase session cookie so it does not silently expire
 *      while someone is working.
 *   2. Send signed-out visitors to /login.
 *
 * When Supabase is not configured, session refresh is skipped only for the
 * explicitly enabled local demo and the hermetic CI build. The server-side
 * runtime guard rejects an unconfigured production build, so this branch can
 * never turn a production deployment into an unauthenticated demo.
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from '@/lib/supabase/env';
import { isUsableWithoutRefresh, readStoredSession } from '@/lib/supabase/session';
import { buildCsp } from '@/lib/csp';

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

  const staffPath = /^\/(dashboard|kitchen|cashier|bill|kot)(\/|$)/.test(request.nextUrl.pathname);
  // The marketing landing page. An owner who closed the tab and opened the site
  // again is still signed in, and the sales pitch then reads as "you were
  // logged out"; they belong in the app.
  const landingPath = request.nextUrl.pathname === '/';

  const finish = (response: NextResponse): NextResponse => {
    response.headers.set('Content-Security-Policy', csp);
    response.headers.set('X-Request-ID', requestId);
    return response;
  };

  // Explicit live mode never turns a missing database into a convincing demo.
  // Local/CI previews keep their existing no-secret demonstration contract.
  if (process.env.AUTODINE_MODE === 'live' && !isSupabaseConfigured &&
      (staffPath || /^\/(menu|t|bill|invoice|join)(\/|$)/.test(request.nextUrl.pathname))) {
    return finish(new NextResponse('Ordering is temporarily unavailable. Please contact restaurant staff.', {
      status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' },
    }));
  }

  if (!isSupabaseConfigured || (!staffPath && !landingPath)) {
    return finish(NextResponse.next({ request: { headers: request.headers } }));
  }

  // No session cookie at all: the ordinary first-time visitor, who wants the
  // landing page. Answer without an auth round trip.
  if (landingPath && !readStoredSession(request.cookies.getAll(), SUPABASE_URL)) {
    return finish(NextResponse.next({ request: { headers: request.headers } }));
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
  let user: { id: string } | null = null;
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

  // A refresh that fails for a reason other than "not signed in" is the
  // signal operators need: auth errors are the normal flow (expired token,
  // signed out elsewhere), while an unexpected error means the edge cannot
  // reach the auth server at all and every owner is about to be logged out.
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

    const url = request.nextUrl.clone();
    url.pathname = '/login';
    // pathname AND search: dropping the query sent an owner who opened
    // /dashboard/orders?range=7d&status=open back to today's bills after
    // signing in, so the link they clicked appeared not to work.
    url.searchParams.set('next', `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return finish(NextResponse.redirect(url));
  }

  if (landingPath) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    url.search = '';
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
