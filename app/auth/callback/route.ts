/**
 * Where Google sends the owner back.
 *
 * GET only: Supabase appends `code` (and, when consent was refused, `error`).
 * The exchange writes the session cookies, so this handler must run on the
 * server and must not be cached.
 *
 * Three outcomes, and each one is a different sentence to the owner:
 *   - a membership exists            -> their role's home, or the page they
 *                                       were headed to before signing in
 *   - signed in but no membership    -> /signup/complete, the one screen that
 *                                       can create the account + outlet
 *   - anything else                  -> /login with a message they can act on
 */

import { hasAuthenticator } from '@/lib/supabase/assurance';
import { NextResponse, type NextRequest } from 'next/server';

import { getStaffContextDetailed } from '@/lib/db/staff';
import { homeForRole } from '@/lib/db/team';
import { safeLocalPath } from '@/lib/safe-next-path';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function back(request: NextRequest, path: string, key: 'error' | 'notice', message: string) {
  const url = new URL(path, request.url);
  url.searchParams.set(key, message);
  return NextResponse.redirect(url, 303);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeLocalPath(params.get('next'), '');

  // Refused consent and provider errors both arrive here as `error`. Neither
  // is a crash: the owner can try again or use their password.
  if (params.get('error')) {
    return back(
      request,
      '/login',
      'notice',
      'Google sign-in was cancelled. You can try again, or sign in with your email and password.',
    );
  }

  const code = params.get('code');
  if (!code) {
    return back(
      request,
      '/login',
      'error',
      'Google sign-in did not finish. Please try again, or sign in with your email and password.',
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return back(request, '/login', 'error', 'Sign-in is not available yet: the database is not connected.');
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    // A code is single-use and short-lived; an expired tab is the usual cause,
    // so the message names the fix rather than the status.
    console.error('[autodine] google sign-in exchange failed', {
      status: (error as { status?: number }).status ?? null,
      code: (error as { code?: string }).code ?? '',
    });
    return back(request, '/login', 'error', 'That Google sign-in link has expired. Please try again.');
  }

  if (hasAuthenticator(data?.user)) {
    const challenge = new URL('/account/security', request.url);
    if (next) challenge.searchParams.set('next', next);
    return NextResponse.redirect(challenge, 303);
  }
  const staff = await getStaffContextDetailed();
  if (staff.ok) {
    return NextResponse.redirect(new URL(next || homeForRole(staff.context.role), request.url), 303);
  }
  if (staff.reason === 'no-membership') {
    return NextResponse.redirect(new URL('/signup/complete', request.url), 303);
  }
  if (staff.reason === 'unconfigured') {
    return back(request, '/login', 'error', 'Sign-in is not available yet: the database is not connected.');
  }

  // 'signed-out' after a successful exchange means the session cookies did not
  // reach this request -- the PKCE verifier was on another host. Say so plainly
  // instead of bouncing back to the login form with no explanation.
  return back(
    request,
    '/login',
    'error',
    'We could not confirm your Google session. Open AutoDine on its usual domain and try again.',
  );
}
