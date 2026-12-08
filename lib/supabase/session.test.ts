import { describe, expect, it } from 'vitest';
import {
  isUsableWithoutRefresh,
  readStoredSession,
  sessionStorageKey,
} from './session';

const URL = 'https://abcdefghijklmnop.supabase.co';
const KEY = sessionStorageKey(URL);

function session(accessToken: string, expiresAt: number): string {
  return JSON.stringify({
    access_token: accessToken,
    refresh_token: 'refresh-token',
    token_type: 'bearer',
    expires_at: expiresAt,
    expires_in: 3600,
    user: { id: 'user-1' },
  });
}

describe('sessionStorageKey', () => {
  it('uses the project ref, the way @supabase/ssr names the cookie', () => {
    expect(KEY).toBe('sb-abcdefghijklmnop-auth-token');
  });
});

describe('readStoredSession', () => {
  it('reads an unchunked cookie', () => {
    const payload = session('access-1', 1_800_000_000);
    expect(readStoredSession([{ name: KEY, value: payload }], URL)).toEqual({
      accessToken: 'access-1',
      expiresAt: 1_800_000_000,
    });
  });

  it('joins chunked cookies regardless of their order', () => {
    const payload = session('access-2', 1_800_000_100);
    const middle = Math.ceil(payload.length / 3);
    const cookies = [
      { name: `${KEY}.2`, value: payload.slice(middle * 2) },
      { name: `${KEY}.0`, value: payload.slice(0, middle) },
      { name: `${KEY}.1`, value: payload.slice(middle, middle * 2) },
    ];
    expect(readStoredSession(cookies, URL)).toEqual({
      accessToken: 'access-2',
      expiresAt: 1_800_000_100,
    });
  });

  it('decodes the base64- storage form', () => {
    const encoded = `base64-${Buffer.from(session('access-3', 1_800_000_200)).toString('base64')}`;
    expect(readStoredSession([{ name: KEY, value: encoded }], URL)).toEqual({
      accessToken: 'access-3',
      expiresAt: 1_800_000_200,
    });
  });

  it('ignores another project and unrelated cookies', () => {
    const foreign = {
      name: 'sb-otherproject-auth-token',
      value: session('access-4', 1_800_000_300),
    };
    expect(
      readStoredSession([foreign, { name: 'theme', value: 'dark' }], URL),
    ).toBeNull();
  });

  it('refuses a chunk set with a gap instead of guessing', () => {
    const payload = session('access-5', 1_800_000_400);
    const cookies = [
      { name: `${KEY}.0`, value: payload.slice(0, 20) },
      { name: `${KEY}.2`, value: payload.slice(40) },
    ];
    expect(readStoredSession(cookies, URL)).toBeNull();
  });

  it('returns null for an unreadable cookie', () => {
    expect(readStoredSession([{ name: KEY, value: 'not json' }], URL)).toBeNull();
    expect(
      readStoredSession([{ name: `${KEY}.0`, value: 'base64-%%%' }], URL),
    ).toBeNull();
  });

  it('returns null when the session carries no usable token', () => {
    const noToken = JSON.stringify({ expires_at: 1_800_000_500 });
    const noExpiry = JSON.stringify({ access_token: 'access-6' });
    expect(readStoredSession([{ name: KEY, value: noToken }], URL)).toBeNull();
    expect(readStoredSession([{ name: KEY, value: noExpiry }], URL)).toBeNull();
    expect(readStoredSession([], URL)).toBeNull();
  });
});

describe('isUsableWithoutRefresh', () => {
  it('accepts a token that has not expired, including one about to expire', () => {
    const now = 1_800_000_000_000;
    expect(isUsableWithoutRefresh({ accessToken: 'a', expiresAt: 1_800_000_100 }, now)).toBe(true);
    expect(isUsableWithoutRefresh({ accessToken: 'a', expiresAt: 1_800_000_001 }, now)).toBe(true);
  });

  it('rejects an expired token and a missing one', () => {
    const now = 1_800_000_000_000;
    expect(isUsableWithoutRefresh({ accessToken: 'a', expiresAt: 1_799_999_999 }, now)).toBe(false);
    expect(isUsableWithoutRefresh(null, now)).toBe(false);
  });
});
