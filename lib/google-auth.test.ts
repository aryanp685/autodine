import { describe, expect, it } from 'vitest';

import { GOOGLE_CALLBACK_PATH, googleAccountName, googleCallbackRedirectTo } from './google-auth';

/**
 * WHAT THIS GUARDS
 *
 * The `redirectTo` Supabase is given decides which host finishes the PKCE
 * exchange. Build it from the wrong origin and the verifier cookie is on
 * another host, so every Google sign-in silently ends on "we could not confirm
 * your session". Let anyone supply that origin and the callback becomes a
 * way to bounce an owner (and their new session) to a stranger's domain.
 *
 * So: https, or http on loopback, nothing else; and `next` is always a
 * same-origin path, never an absolute URL.
 */

describe('googleCallbackRedirectTo', () => {
  it('returns to the host the flow started on, with the destination', () => {
    expect(googleCallbackRedirectTo('https://autodine.app', '/dashboard/reports')).toBe(
      'https://autodine.app/auth/callback?next=%2Fdashboard%2Freports',
    );
    expect(googleCallbackRedirectTo('https://new-abc.vercel.app', null)).toBe(
      'https://new-abc.vercel.app/auth/callback',
    );
  });

  it('accepts loopback http for local development only', () => {
    expect(googleCallbackRedirectTo('http://localhost:3000', '/dashboard')).toBe(
      'http://localhost:3000/auth/callback?next=%2Fdashboard',
    );
    expect(googleCallbackRedirectTo('http://127.0.0.1:3001', null)).toBe(
      'http://127.0.0.1:3001/auth/callback',
    );
    // Plain http on a public host would hand the session cookie to the network.
    expect(googleCallbackRedirectTo('http://autodine.app', null)).toBeNull();
  });

  it('refuses an origin it cannot vouch for', () => {
    expect(googleCallbackRedirectTo('', null)).toBeNull();
    expect(googleCallbackRedirectTo(null, null)).toBeNull();
    expect(googleCallbackRedirectTo('not a url', null)).toBeNull();
    expect(googleCallbackRedirectTo('https://user:pass@autodine.app', null)).toBeNull();
    expect(googleCallbackRedirectTo('https://autodine.app/some/path', null)).toBeNull();
    expect(googleCallbackRedirectTo('https://autodine.app?x=1', null)).toBeNull();
    expect(googleCallbackRedirectTo('javascript:alert(1)', null)).toBeNull();
  });

  it('keeps the destination on this origin and drops anything else', () => {
    expect(googleCallbackRedirectTo('https://autodine.app', 'https://evil.example/pay')).toBe(
      'https://autodine.app/auth/callback',
    );
    expect(googleCallbackRedirectTo('https://autodine.app', '//evil.example/pay')).toBe(
      'https://autodine.app/auth/callback',
    );
    expect(googleCallbackRedirectTo('https://autodine.app', '/dashboard')).toContain(
      `${GOOGLE_CALLBACK_PATH}?next=`,
    );
  });
});

describe('googleAccountName', () => {
  it('reads the name Google actually sends, under either key', () => {
    expect(googleAccountName({ full_name: 'Aryan  Patel' })).toBe('Aryan Patel');
    expect(googleAccountName({ name: ' Aryan Patel ' })).toBe('Aryan Patel');
  });

  it('never invents one', () => {
    expect(googleAccountName({})).toBe('');
    expect(googleAccountName(null)).toBe('');
    expect(googleAccountName({ full_name: 42 })).toBe('');
  });
});
