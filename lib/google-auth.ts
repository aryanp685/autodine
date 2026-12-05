/**
 * The one place that decides where Google sign-in is allowed to send a guest
 * back to.
 *
 * Supabase Auth performs the OAuth dance; this app only hands it a
 * `redirectTo`. That value is built from the origin the request actually
 * arrived on (lib/site-origin.ts), never from a constant, because the same
 * build is served from production, previews and a custom domain -- and the
 * PKCE verifier that finishes the exchange is a cookie on the host that
 * started it. A fixed production URL would break every preview, quietly.
 *
 * The `next` destination rides in the query string of the callback and is
 * re-checked there with safeLocalPath, so this function only has to refuse an
 * origin it cannot vouch for.
 */

import { safeLocalPath } from '@/lib/safe-next-path';

/** Where Supabase sends the browser back after Google consent. */
export const GOOGLE_CALLBACK_PATH = '/auth/callback';

/**
 * https, or http on a loopback host for local development. Anything else
 * (a credentials-bearing URL, a path, a query) is not an origin we started
 * the flow from, so it cannot be one we return to.
 */
function trustedOrigin(origin: string | null | undefined): string | null {
  if (!origin) return null;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }

  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (
    (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== '/' ||
    parsed.search ||
    parsed.hash
  ) {
    return null;
  }

  return parsed.origin;
}

/** The `redirectTo` handed to Supabase for Google sign-in, or null if the origin is unusable. */
export function googleCallbackRedirectTo(
  origin: string | null | undefined,
  next: string | null | undefined,
): string | null {
  const trusted = trustedOrigin(origin);
  if (!trusted) return null;

  const callback = new URL(GOOGLE_CALLBACK_PATH, trusted);
  const destination = safeLocalPath(next, '');
  // Absent rather than empty: the callback treats "no next" as "use the role's
  // own home", and `next=` would read as a destination that failed to parse.
  if (destination) callback.searchParams.set('next', destination);
  return callback.toString();
}

/**
 * The name Google already knows, offered as a prefill -- never as a decision.
 * Google sends `full_name` for older scopes and `name` for newer ones, so both
 * are read and the owner confirms the value on the finish-setup screen.
 */
export function googleAccountName(metadata: unknown): string {
  const source = (metadata ?? {}) as Record<string, unknown>;
  const raw =
    typeof source.full_name === 'string'
      ? source.full_name
      : typeof source.name === 'string'
        ? source.name
        : '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 120);
}
