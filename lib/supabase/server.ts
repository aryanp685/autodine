/**
 * Server Supabase client. Runs in Server Components, Route Handlers and
 * Server Actions. Reads the session from cookies so RLS sees the signed-in
 * user.
 */

import { needsAuthenticator } from './assurance';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Database } from '@/lib/db/database';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, isSupabaseConfigured } from './env';
import { isUsableWithoutRefresh, readStoredSession } from './session';

type SupabaseServerClientOptions = {
  /**
   * Keep the just-created PKCE verifier cookies when a resend Auth call fails.
   * The public resend endpoint must return the same account-neutral result for
   * sent, throttled, and provider-error outcomes; suppressing only these cookie
   * deletions avoids an HttpOnly-cookie presence side channel. The SDK's
   * bounded PKCE flow ring evicts old slots on later flow starts.
   */
  preservePkceVerifierCookiesOnAuthError?: boolean;
};

const PKCE_VERIFIER_COOKIE = /-(?:flow-[A-Za-z0-9_-]{8,64}-code-verifier|flows-code-verifier|code-verifier)$/;

export async function createSupabaseServerClient(
  clientOptions: SupabaseServerClientOptions = {},
) {
  if (!isSupabaseConfigured) return null;

  // Next 15: cookies() is async.
  const cookieStore = await cookies();

  return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      experimental: { appendPkceFlowIdToRedirects: true },
    },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) {
            const isPkceDeletion = value === '' && options?.maxAge === 0 && PKCE_VERIFIER_COOKIE.test(name);
            if (clientOptions.preservePkceVerifierCookiesOnAuthError && isPkceDeletion) continue;
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies. Route Handlers and Server
          // Actions can, and this same client is used there. Swallowing the
          // error is the documented pattern from Supabase, not an oversight.
        }
      },
    },
  });
}

/**
 * The signed-in user, without letting a page render rotate the session.
 *
 * A token that is still valid is presented as-is, so nothing is refreshed in a
 * context that cannot save the rotated cookie. The proxy refreshes ahead of
 * every owner and staff render and can save it, so the stored token there is
 * always current. An expired token falls back to the ordinary call, which is
 * what route handlers and actions need.
 */
export async function getSessionUser(
  supabase: SupabaseClient<Database>,
): Promise<User | null> {
  const cookieStore = await cookies();
  const stored = readStoredSession(cookieStore.getAll(), SUPABASE_URL);

  if (isUsableWithoutRefresh(stored)) {
    const { data } = await supabase.auth.getUser(stored.accessToken);
    return data.user && !needsAuthenticator(data.user, stored.accessToken) ? data.user : null;
  }

  const { data } = await supabase.auth.getUser();
  const refreshed = readStoredSession(cookieStore.getAll(), SUPABASE_URL);
  return data.user && !needsAuthenticator(data.user, refreshed?.accessToken) ? data.user : null;
}

/**
 * The signed-in user only when the stored token is still valid, confirmed by
 * the auth server. Never refreshes.
 *
 * The login screen uses this to send a visitor who is already signed in back
 * into the app instead of showing them the sign-in form again. A refresh there
 * would rotate a token this render cannot save — the exact failure that logs a
 * signed-in owner out. An expired token returns null, so the proxy (which can
 * save the rotated cookie) stays the only place a session is renewed.
 */
export async function getValidStoredUser(
  supabase: SupabaseClient<Database>,
): Promise<User | null> {
  const cookieStore = await cookies();
  const stored = readStoredSession(cookieStore.getAll(), SUPABASE_URL);

  if (!isUsableWithoutRefresh(stored)) return null;

  const { data } = await supabase.auth.getUser(stored.accessToken);
  return data.user ?? null;
}
