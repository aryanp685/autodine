/**
 * Accepting a staff invitation.
 *
 * ONE LINK, THREE PEOPLE
 *
 * The same URL has to work for somebody with an account, somebody without
 * one, and somebody who is signed out on the phone in their hand. So the page
 * asks the session what it is and renders accordingly -- rather than sending
 * everyone through a generic login screen and losing the invitation on the
 * way, which is the usual way these flows end with "the link didn't work".
 *
 * WHAT IT WILL NOT DO
 *
 *   - Reveal which restaurant a link belongs to before sign-in. The preview
 *     function requires a session; an anonymous visitor holding a guessed code
 *     learns nothing, not even that the code exists.
 *   - Say "joined" before the database says so. Every outcome here is a status
   * the database returned: ok, already_member, used, expired, revoked,
   * closed, not_found, or rate_limited.
 */

'use server';

import { redirect } from 'next/navigation';
import { passwordProblem } from '@/lib/password';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requestOrigin } from '@/lib/site-origin';
import { homeForRole } from '@/lib/db/team';
import { consumeStaffInviteIpBudget } from '@/lib/server/staff-invite-rate-limit';
import { isWellFormedInviteCode, joinPath, normaliseInviteCode } from '@/lib/team-invite';
import { cookies } from 'next/headers';
import { OUTLET_COOKIE } from '@/lib/outlets';
import { shouldUseSecureCookies } from '@/lib/cookie-security';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function back(code: string, key: 'error' | 'status', message: string): never {
  redirect(`${joinPath(code)}?${key}=${encodeURIComponent(message)}`);
}

/**
 * Redeem, and turn the database's status word into a destination.
 *
 * Shared by the "accept" button and by a brand-new account, because the second
 * half of signing up through an invitation is exactly the same step.
 */
async function resolveInviteAndLand(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  code: string,
  userId: string,
  existingOnly = false,
): Promise<never> {
  const budget = await consumeStaffInviteIpBudget('accept', code);
  if (!budget.allowed) {
    if (budget.reason === 'limited') back(code, 'status', 'rate_limited');
    back(code, 'error', 'Invitation checks are temporarily unavailable. Nothing was changed; please try again shortly.');
  }

  const { data, error } = await supabase.rpc(existingOnly ? 'preview_staff_invite' : 'redeem_staff_invite', { p_code: code });

  if (error) {
    console.warn('[join] invitation redemption failed', { code: error.code ?? 'unknown' });
    back(code, 'error', 'We could not accept this invitation right now. Please try again shortly.');
  }

  const row = data?.[0];

  if (!row) {
    back(code, 'error', 'That invitation could not be read. Please try the link again.');
  }

  if (row.status === 'rate_limited') {
    back(code, 'status', 'rate_limited');
  }

  if (existingOnly && row.status === 'ok') {
    back(code, 'error', 'Your team membership has changed. Check with the owner before joining.');
  }

  if (row.status === 'ok' || row.status === 'already_member') {
    // An existing membership survives redemption unchanged, even when the
    // invitation names a different role. Never infer access from the link.
    const outlet = row.restaurant_id;
    const unverified = 'We could not verify your access. Ask the owner to check your role in People.';
    if (!outlet) back(code, 'error', unverified);
    const { data: membership, error: readError } = await supabase
      .from('memberships')
      .select('role')
      .eq('restaurant_id', outlet)
      .eq('user_id', userId)
      .maybeSingle();
    const role = membership?.role;
    if (readError || !role || !['manager', 'cashier', 'kitchen', 'waiter', 'owner'].includes(role) ||
        (row.status === 'ok' && (role === 'owner' || role !== row.role))) {
      back(code, 'error', unverified);
    }

    // Match the outlet switcher. Staff context rechecks membership on every request.
    (await cookies()).set({
      name: OUTLET_COOKIE, value: outlet, path: '/', httpOnly: true,
      secure: shouldUseSecureCookies(), sameSite: 'lax', maxAge: 60 * 60 * 24 * 365,
    });
    redirect(homeForRole(role));
  }

  // Every other status is a real answer with its own sentence on the page.
  redirect(`${joinPath(code)}?status=${encodeURIComponent(row.status)}`);
}

/** The Accept button, for somebody who already has an account. */
export async function acceptInviteAction(formData: FormData): Promise<void> {
  const code = normaliseInviteCode(String(formData.get('code') ?? ''));
  if (!isWellFormedInviteCode(code)) {
    redirect('/join?error=That%20invitation%20link%20is%20incomplete.%20Ask%20the%20owner%20to%20send%20it%20again.');
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    back(code, 'error', 'The database is not connected, so this invitation cannot be accepted yet.');
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(joinPath(code))}`);
  }

  await resolveInviteAndLand(supabase, code, user.id, formData.get('intent') === 'open-existing');
}

/**
 * Sign up and join in one step.
 *
 * Deliberately NOT the /signup action: that one creates a restaurant, a menu
 * and an owner membership, which is the opposite of what a cook following an
 * invitation wants. This creates an account, a profile row, and then redeems
 * the link -- nothing else.
 *
 * With email confirmation switched on there is no session yet. Saying "check
 * your email, then open the link again" is the honest version; silently
 * sending them to a dashboard they cannot enter would not be.
 */
export async function joinSignUpAction(formData: FormData): Promise<void> {
  const code = normaliseInviteCode(String(formData.get('code') ?? ''));
  const fullName = String(formData.get('fullName') ?? '').trim();
  const email = String(formData.get('email') ?? '')
    .trim()
    .toLowerCase();
  const password = String(formData.get('password') ?? '');

  if (!isWellFormedInviteCode(code)) {
    redirect('/join?error=That%20invitation%20link%20is%20incomplete.%20Ask%20the%20owner%20to%20send%20it%20again.');
  }

  if (!fullName) back(code, 'error', 'Please enter your name so the owner knows who joined.');
  if (!EMAIL.test(email)) back(code, 'error', 'Please enter a valid email address.');
  const passwordIssue = passwordProblem(password);
  if (passwordIssue) back(code, 'error', passwordIssue);

  const supabase = await createSupabaseServerClient();
  if (!supabase) back(code, 'error', 'Sign-up is not available yet: the database is not connected.');

  const admin = getSupabaseAdmin();
  if (!admin) back(code, 'error', 'Sign-up is temporarily unavailable. Please try again shortly.');

  const budget = await consumeStaffInviteIpBudget('signup', code, admin);
  if (!budget.allowed) {
    if (budget.reason === 'limited') {
      back(code, 'error', 'Too many account attempts from this network. Please wait a while and try again.');
    }
    back(code, 'error', 'Invitation checks are temporarily unavailable. Nothing was changed; please try again shortly.');
  }

  const origin = await requestOrigin();

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      // The confirmation mail must come back to THIS invitation, so accepting
      // it is one more tap rather than a hunt through the inbox.
      ...(origin ? { emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(joinPath(code))}` } : {}),
    },
  });

  if (authError) back(code, 'error', 'We could not create your account. Please try again.');

  const userId = authData.user?.id;
  if (!userId) back(code, 'error', 'We could not create your account. Please try again.');

  // An existing address, with enumeration protection on, returns a user with
  // no identities. Sending them to sign in is the only truthful answer.
  if (authData.user?.identities?.length === 0) {
    redirect(
      `/login?next=${encodeURIComponent(joinPath(code))}&notice=${encodeURIComponent(
        'An account already uses that email. Sign in to accept the invitation.',
      )}`,
    );
  }

  const { error: profileError } = await admin
    .from('profiles')
    .upsert({ id: userId, full_name: fullName }, { onConflict: 'id' });

  if (profileError) {
    // The account exists but has no profile. The redeem function creates one
    // if needed, so this is not fatal; log it and continue rather than
    // stranding somebody who has just set a password.
    console.error('[autodine] invitation profile write failed:', profileError);
  }

  if (!authData.session) {
    redirect(
      `/login?next=${encodeURIComponent(joinPath(code))}&notice=${encodeURIComponent(
        'Check your email to confirm your address, then sign in to finish joining.',
      )}`,
    );
  }

  await resolveInviteAndLand(supabase, code, userId);
}
