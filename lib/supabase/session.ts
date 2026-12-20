/**
 * The session exactly as the browser stored it, read straight from the cookies.
 *
 * WHY THIS EXISTS
 *
 * `auth.getUser()` with no argument goes through `__loadSession()`, which
 * refreshes whenever the access token is inside the SDK's 90-second expiry
 * margin. Every refresh rotates the refresh token and retires the old one at
 * the auth server. A Server Component cannot write the new cookie, so the
 * browser keeps the retired one: the next request it makes is refused as
 * `refresh_token_already_used` and the owner is thrown back to /login having
 * never signed out. Reading the stored token here keeps a render from rotating
 * a session that cannot be saved; the request proxy, which can save it, stays
 * the one place that refreshes.
 */

export type SessionCookie = { name: string; value: string };

export type StoredSession = { accessToken: string; expiresAt: number };

const CHUNK_SUFFIX = /^\.(\d+)$/;
const BASE64_PREFIX = 'base64-';

/** `sb-<project-ref>-auth-token`, the key `@supabase/ssr` writes. */
export function sessionStorageKey(supabaseUrl: string): string {
  const host = new URL(supabaseUrl).hostname;
  return `sb-${host.split('.')[0]}-auth-token`;
}

function decodeValue(value: string): string {
  if (!value.startsWith(BASE64_PREFIX)) return value;
  return Buffer.from(value.slice(BASE64_PREFIX.length), 'base64').toString('utf8');
}

/** Includes only this project's session, leaving PKCE and other apps alone. */
export function sessionCookieNames(cookies: readonly SessionCookie[], supabaseUrl: string) {
  const key = sessionStorageKey(supabaseUrl);
  return cookies.map(cookie => cookie.name).filter(name =>
    name === key || (name.startsWith(key) && CHUNK_SUFFIX.test(name.slice(key.length))),
  );
}

function combineChunks(chunks: Array<{ index: number; value: string }>): string | null {
  const ordered = [...chunks].sort((a, b) => a.index - b.index);
  for (let i = 0; i < ordered.length; i += 1) {
    if (ordered[i].index !== i) return null;
  }
  return ordered.map((chunk) => chunk.value).join('');
}

/**
 * The stored access token and its expiry, or null when the cookie is missing,
 * chunked with a gap, or not a session this app can use.
 */
export function readStoredSession(
  cookies: readonly SessionCookie[],
  supabaseUrl: string,
): StoredSession | null {
  const parsed = readPayload(cookies, supabaseUrl);
  if (!parsed) return null;

  const accessToken = typeof parsed.access_token === 'string' ? parsed.access_token : '';
  const expiresAt = typeof parsed.expires_at === 'number' ? parsed.expires_at : Number.NaN;
  if (!accessToken || !Number.isFinite(expiresAt)) return null;
  return { accessToken, expiresAt };
}

/**
 * The refresh token beside that access token, or null. The request proxy keys
 * one refresh at a time on it, so two requests that arrive with the same
 * cookie share a single exchange instead of retiring each other's token.
 */
export function readStoredRefreshToken(
  cookies: readonly SessionCookie[],
  supabaseUrl: string,
): string | null {
  const parsed = readPayload(cookies, supabaseUrl);
  const refreshToken = parsed && typeof parsed.refresh_token === 'string' ? parsed.refresh_token : '';
  return refreshToken || null;
}

function readPayload(
  cookies: readonly SessionCookie[],
  supabaseUrl: string,
): { access_token?: unknown; expires_at?: unknown; refresh_token?: unknown } | null {
  const key = sessionStorageKey(supabaseUrl);
  let whole: string | null = null;
  const chunks: Array<{ index: number; value: string }> = [];

  for (const cookie of cookies) {
    if (cookie.name === key) {
      whole = cookie.value;
      continue;
    }
    if (!cookie.name.startsWith(key)) continue;
    const match = CHUNK_SUFFIX.exec(cookie.name.slice(key.length));
    if (match) chunks.push({ index: Number(match[1]), value: cookie.value });
  }

  const payload = whole ?? (chunks.length > 0 ? combineChunks(chunks) : null);
  if (!payload) return null;

  try {
    return JSON.parse(decodeValue(payload)) as {
      access_token?: unknown;
      expires_at?: unknown;
      refresh_token?: unknown;
    };
  } catch {
    return null;
  }
}

/**
 * True when the stored token can be presented as-is. Deliberately strict: a
 * token one second from expiry is still accepted, because the auth server is
 * the authority on expiry and presenting it costs nothing, while refreshing it
 * here is what loses the session.
 */
export function isUsableWithoutRefresh(
  session: StoredSession | null,
  now: number = Date.now(),
): session is StoredSession {
  return session !== null && session.expiresAt * 1000 > now;
}
