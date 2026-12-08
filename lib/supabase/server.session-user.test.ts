import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The reported defect: the owner was signed in, opened a page, and was sent
 * back to /login without ever signing out. `auth.getUser()` with no argument
 * refreshes a token that is near expiry, which retires the old refresh token at
 * the auth server while the Server Component rendering the page cannot save the
 * new cookie. These tests pin the rule that makes that impossible: a render
 * presents the stored token, and only falls back to the refreshing call when
 * there is no usable token to present.
 */

const mocks = vi.hoisted(() => ({ cookies: vi.fn() }));

vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('./env', () => ({
  SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'publishable',
  isSupabaseConfigured: true,
}));
vi.mock('@supabase/ssr', () => ({ createServerClient: vi.fn() }));

import { getSessionUser, getValidStoredUser } from './server';

const KEY = 'sb-abcdefghijklmnop-auth-token';

function storedSession(expiresAt: number) {
  return JSON.stringify({ access_token: 'stored-token', expires_at: expiresAt });
}

function client() {
  const getUser = vi.fn(async (_token?: string) => ({ data: { user: { id: 'staff-1' } } }));
  return { getUser, supabase: { auth: { getUser } } as never };
}

beforeEach(() => {
  mocks.cookies.mockReset();
});

describe('getSessionUser', () => {
  it('presents the stored token instead of refreshing it', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: KEY, value: storedSession(expiresAt) }],
    });
    const { getUser, supabase } = client();

    const user = await getSessionUser(supabase);

    expect(user).toEqual({ id: 'staff-1' });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(getUser).toHaveBeenCalledWith('stored-token');
  });

  it('still accepts a token that is seconds from expiry', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 5;
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: KEY, value: storedSession(expiresAt) }],
    });
    const { getUser, supabase } = client();

    await getSessionUser(supabase);

    expect(getUser).toHaveBeenCalledWith('stored-token');
  });

  it('falls back to the ordinary call when the stored token has expired', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) - 10;
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: KEY, value: storedSession(expiresAt) }],
    });
    const { getUser, supabase } = client();

    await getSessionUser(supabase);

    expect(getUser).toHaveBeenCalledTimes(1);
    expect(getUser).toHaveBeenCalledWith();
  });

  it('takes the ordinary call when there is no session cookie at all', async () => {
    mocks.cookies.mockResolvedValue({ getAll: () => [] });
    const { getUser, supabase } = client();

    expect(await getSessionUser(supabase)).toEqual({ id: 'staff-1' });
    expect(getUser).toHaveBeenCalledWith();
  });

  it('reports a signed-out render when the auth server rejects the token', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: KEY, value: storedSession(expiresAt) }],
    });
    const getUser = vi.fn(async () => ({ data: { user: null } }));

    expect(await getSessionUser({ auth: { getUser } } as never)).toBeNull();
  });
});

describe('getValidStoredUser', () => {
  it('confirms an unexpired stored token without asking for a refresh', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: KEY, value: storedSession(expiresAt) }],
    });
    const { getUser, supabase } = client();

    expect(await getValidStoredUser(supabase)).toEqual({ id: 'staff-1' });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(getUser).toHaveBeenCalledWith('stored-token');
  });

  it('answers null for an expired token without touching the auth server', async () => {
    const expiresAt = Math.floor(Date.now() / 1000) - 10;
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: KEY, value: storedSession(expiresAt) }],
    });
    const { getUser, supabase } = client();

    expect(await getValidStoredUser(supabase)).toBeNull();
    expect(getUser).not.toHaveBeenCalled();
  });

  it('answers null when there is no session cookie at all', async () => {
    mocks.cookies.mockResolvedValue({ getAll: () => [] });
    const { getUser, supabase } = client();

    expect(await getValidStoredUser(supabase)).toBeNull();
    expect(getUser).not.toHaveBeenCalled();
  });
});
