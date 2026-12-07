/**
 * Google sign-in and the second half of Google signup.
 *
 * Supabase Auth owns the OAuth exchange; this app's job is only to start it
 * with a callback URL it can trust for the host the owner is actually on, and
 * to finish the workspace afterwards. Nothing here trusts a client-supplied
 * user id: the identity always comes from the session cookie Supabase set.
 *
 * Google signup deliberately keeps the Auth user when workspace creation
 * fails -- the owner has just proved they own the mailbox, and deleting the
 * identity would make them start over at Google's consent screen. Email
 * signup rolls back instead, because there the user was created by us.
 */

'use server';

import { redirect } from 'next/navigation';

import { getStaffContextDetailed } from '@/lib/db/staff';
import { homeForRole } from '@/lib/db/team';
import { authActionLimitedMessage } from '@/lib/auth-action-budget';
import { googleCallbackRedirectTo } from '@/lib/google-auth';
import { consumeAuthActionBudgetForCaller, reportAuthActionBudgetUnavailable } from '@/lib/server/auth-action-rate-limit';
import { formatIncidentLogLine } from '@/lib/monitoring-incidents';
import { operationalIncidents } from '@/lib/incident-registry';
import { createOwnerWorkspace } from '@/lib/owner-workspace';
import { safeLocalPath } from '@/lib/safe-next-path';
import { requestOrigin } from '@/lib/site-origin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const GOOGLE_UNAVAILABLE =
  'Google sign-in is not available yet. Use your email and password, or try again in a minute.';
const GOOGLE_NOT_STARTED =
  'We could not open Google. Please try again, or sign in with your email and password.';

function fail(path: string, message: string, next?: string): never {
  const query = new URLSearchParams({ error: message });
  const destination = safeLocalPath(next ?? '', '');
  if (destination) query.set('next', destination);
  redirect(`${path}?${query.toString()}`);
}

function text(value: FormDataEntryValue | null, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Hand the browser to Google. The button posts this form, so the same action
 * serves the sign-in and sign-up pages and knows which one to return to when
 * something goes wrong.
 */
export async function signInWithGoogleAction(formData: FormData): Promise<void> {
  const mode = formData.get('mode') === 'signup' ? 'signup' : 'signin';
  const backPath = mode === 'signup' ? '/signup' : '/login';
  const next = safeLocalPath(String(formData.get('next') ?? ''), '');

  const supabase = await createSupabaseServerClient({
    preservePkceVerifierCookiesOnAuthError: true,
  });
  if (!supabase) fail(backPath, 'Google sign-in is not available yet: the database is not connected.');

  // The PKCE verifier is a cookie on this host, so the callback must be this
  // host. lib/google-auth.ts refuses an origin it cannot vouch for rather than
  // sending the browser somewhere the verifier will not be found.
  const redirectTo = googleCallbackRedirectTo(await requestOrigin(), next);
  if (!redirectTo) {
    fail(backPath, 'Google sign-in is not available from this address. Open AutoDine on its usual domain and try again.');
  }

  let url: string | null = null;

  // One click is one request to Supabase Auth and one redirect to Google. It is
  // charged per caller so a page stuck in a loop, or a script filling the form,
  // cannot spend the project's Auth quota. A limiter that cannot answer lets
  // the attempt through and tells operators instead of blocking sign-in.
  const budget = await consumeAuthActionBudgetForCaller('googleStart');
  if (!budget.allowed) {
    if (budget.reason === 'limited') {
      fail(backPath, authActionLimitedMessage('googleStart', budget.retryAfterSeconds));
    }
    reportAuthActionBudgetUnavailable('googleStart');
  }

  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        // The action does the redirect, so the response is not a 302 the
        // browser would follow before the cookies land.
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) {
      console.error('[autodine] google sign-in could not start', { status: (error as { status?: number }).status ?? null });
      try {
        const { record, outcome } = operationalIncidents.report({
          key: 'google_sign_in_unavailable',
          kind: 'google_sign_in_unavailable',
          severity: 'warning',
          summary: 'Google sign-in could not start; the provider may not be configured',
        });
        console.warn(formatIncidentLogLine(outcome, record));
      } catch {
        // Reporting must never change what the visitor sees.
      }
    } else {
      url = data?.url ?? null;
    }
  } catch (error) {
    console.error('[autodine] google sign-in transport failed', { name: (error as Error)?.name ?? 'Error' });
    fail(backPath, GOOGLE_NOT_STARTED);
  }

  if (!url) fail(backPath, GOOGLE_UNAVAILABLE);
  redirect(url);
}

/**
 * Create the workspace a brand-new Google owner has no restaurant for.
 *
 * Reached only from /signup/complete, only with a live session, and never for
 * an owner who already has one: a double submit or a back button finds the
 * membership and lands on their dashboard instead of creating a second
 * account.
 */
export async function completeGoogleSignupAction(formData: FormData): Promise<void> {
  const backPath = '/signup/complete';
  const fullName = text(formData.get('fullName'), 120);
  const restaurantName = text(formData.get('restaurantName'), 120);
  const phone = text(formData.get('phone'), 32);
  const agreed = formData.get('agree') === 'on';

  if (!fullName || !restaurantName) {
    fail(backPath, 'Please enter your name and your restaurant name.');
  }
  if (!agreed) {
    fail(backPath, 'Please confirm the terms and privacy notice to continue.');
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) fail(backPath, 'Sign-up is not available yet: the database is not connected.');

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login?error=Sign%20in%20with%20Google%20again%20to%20finish%20setting%20up%20your%20restaurant.');
  }

  const staff = await getStaffContextDetailed();
  if (staff.ok) redirect(homeForRole(staff.context.role));
  if (staff.reason !== 'no-membership') {
    fail(backPath, 'We could not confirm your account. Please try again in a minute.');
  }

  const workspace = await createOwnerWorkspace({
    userId: user.id,
    // The form is the source of truth for the name, so the profile carries
    // what the owner typed rather than whatever Google happened to have.
    fullName,
    phone,
    restaurantName,
  });

  if (!workspace.ok) {
    console.error('[autodine] google signup workspace creation failed', {
      name: (workspace.error as { name?: string })?.name ?? 'Error',
    });
    try {
      const { record, outcome } = operationalIncidents.report({
        key: 'google_signup_workspace_creation_failed',
        kind: 'google_signup_workspace_creation_failed',
        severity: 'warning',
        summary: 'Google signup workspace creation failed after Auth sign-in',
      });
      console.warn(formatIncidentLogLine(outcome, record));
    } catch {
      // Reporting must never change what the visitor sees.
    }
    fail(backPath, 'We could not finish setting up your restaurant. Please try again.');
  }

  redirect('/dashboard');
}
