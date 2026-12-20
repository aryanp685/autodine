import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';

/**
 * A stand-in for the auth server that rotates refresh tokens the way Supabase
 * does, including reuse detection: presenting a refresh token that was already
 * exchanged is refused and the whole chain is revoked.
 *
 * The reported defect lives here. An owner signed in in one tab, opened a
 * second tab, and the second tab was asked to log in. Every tab shares one
 * cookie jar, so the only way that happens is that the shared session was
 * exchanged twice at the same moment and one of the two was refused.
 */

type Issued = { access: string; refresh: string; expiresAt: number };

let server: Server;
let base = '';
let family = 0;
let issued: Issued;
const exchanged = new Set<string>();
let exchanges = 0;
let revoked = false;
let enrolled = false;

function jwt(sub: string, expiresAt: number): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const claims = encode({
    aud: 'authenticated',
    sub,
    role: 'authenticated',
    exp: expiresAt,
    iat: expiresAt - 3600,
    session_id: 'session-1',
    aal: 'aal1',
  });
  return `${header}.${claims}.sig`;
}

function issue(secondsLeft: number): Issued {
  family += 1;
  const expiresAt = Math.floor(Date.now() / 1000) + secondsLeft;
  issued = { access: jwt('user-1', expiresAt), refresh: `refresh-${family}`, expiresAt };
  return issued;
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', base);
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (
      url.pathname === '/auth/v1/token' &&
      url.searchParams.get('grant_type') === 'refresh_token'
    ) {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        const presented = (JSON.parse(raw || '{}') as { refresh_token?: string }).refresh_token ?? '';
        exchanges += 1;
        if (revoked || exchanged.has(presented)) {
          revoked = true;
          json(400, {
            error: 'invalid_grant',
            error_code: 'refresh_token_already_used',
            error_description: 'Invalid Refresh Token: Already Used',
            msg: 'Invalid Refresh Token: Already Used',
            code: 'refresh_token_already_used',
          });
          return;
        }
        exchanged.add(presented);
        const next = issue(3600);
        json(200, {
          access_token: next.access,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: next.expiresAt,
          refresh_token: next.refresh,
          user: { id: 'user-1', aud: 'authenticated', email: 'owner@example.test' },
        });
      });
      return;
    }

    if (url.pathname === '/auth/v1/user') {
      const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (revoked || bearer !== issued.access) {
        json(401, revoked ? { error_code: 'session_not_found', msg: 'Session no longer exists' } : { error: 'invalid_jwt' });
        return;
      }
      json(200, { id: 'user-1', aud: 'authenticated', email: 'owner@example.test',
        factors: enrolled ? [{ id: 'phone', factor_type: 'totp', status: 'verified' }] : [],
      });
      return;
    }

    json(404, { error: 'not found' });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function reset(secondsLeft: number) {
  family = 0;
  exchanged.clear();
  exchanges = 0;
  revoked = false;
  issue(secondsLeft);
}

function sessionCookie(): string {
  return JSON.stringify({
    access_token: issued.access,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: issued.expiresAt,
    refresh_token: issued.refresh,
    user: { id: 'user-1', aud: 'authenticated', email: 'owner@example.test' },
  });
}

/** The one cookie jar every tab of a browser shares. */
type Jar = Map<string, string>;

async function send(path: string, jar: Jar): Promise<{ status: number; location: string | null }> {
  const { proxy } = await import('@/proxy');
  const { NextRequest } = await import('next/server');

  const request = new NextRequest(`http://localhost:3000${path}`, {
    headers: {
      cookie: [...jar].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; '),
    },
  });

  const response = await proxy(request);
  for (const line of response.headers.getSetCookie?.() ?? []) {
    const [pair] = line.split(';');
    const index = pair.indexOf('=');
    const name = pair.slice(0, index);
    const raw = pair.slice(index + 1);
    const value = raw === '' ? '' : decodeURIComponent(raw);
    if (value === '') jar.delete(name);
    else jar.set(name, value);
  }

  return { status: response.status, location: response.headers.get('location') };
}

describe('two tabs, one session', () => {
  beforeAll(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', base);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    vi.stubEnv('AUTODINE_MODE', 'live');
    vi.resetModules();
  });

  it.each(['/join/code', '/menu/order?t=sample', '/receipt-share/sample', '/t/sample'])(
    'prevents referrer and cache disclosure on %s', async (path) => {
      const { proxy } = await import('@/proxy');
      const { NextRequest } = await import('next/server');
      const response = await proxy(new NextRequest('http://localhost:3000' + path));
      expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(response.headers.get('Cache-Control')).toContain('no-store');
    },
  );

  it('routes enrolled password-only sessions to verification without looping', async () => {
    reset(3600);
    const { sessionStorageKey } = await import('@/lib/supabase/session');
    const jar: Jar = new Map([[sessionStorageKey(base), sessionCookie()]]);
    enrolled = true;
    try {
      const result = await send('/dashboard/settings', jar);
      expect(result.status).toBe(307);
      expect(result.location).toContain('/account/security?next=%2Fdashboard%2Fsettings');
      expect((await send('/account/security', jar)).status).toBe(200);
    } finally { enrolled = false; }
  });

  it('expires revoked session chunks on the login redirect without deleting guest cookies', async () => {
    reset(3600);
    const { sessionStorageKey } = await import('@/lib/supabase/session');
    const key = sessionStorageKey(base);
    const value = sessionCookie();
    const jar: Jar = new Map([[key + '.0', value.slice(0, 80)], [key + '.1', value.slice(80)], ['cart', 'kept']]);
    revoked = true;
    try {
      expect((await send('/dashboard/settings', jar)).location).toContain('/login');
      expect([...jar]).toEqual([['cart', 'kept']]);
    } finally { revoked = false; }
  });

  it('does not rotate a session whose token is still valid', async () => {
    // Still valid, but inside the SDK's 90-second margin: the state in which
    // both tabs used to refresh at the same moment.
    reset(30);
    const { sessionStorageKey } = await import('@/lib/supabase/session');
    const jar: Jar = new Map([[sessionStorageKey(base), sessionCookie()]]);

    const [first, second] = await Promise.all([send('/dashboard', jar), send('/dashboard', jar)]);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(exchanges).toBe(0);
  });

  it('sends a visitor with no session at all to the login page', async () => {
    reset(-5);
    const jar: Jar = new Map();

    const result = await send('/dashboard', jar);

    expect(result.status).toBe(307);
    expect(result.location).toContain('/login');
  });
});

describe('every screen needs a session', () => {
  beforeAll(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', base);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    vi.stubEnv('AUTODINE_MODE', 'live');
    vi.resetModules();
  });

  it.each([
    '/onboarding',
    '/choose-plan',
    '/signup/complete',
    '/admin/renew-trial',
    '/invoice/an-invoice',
    '/dashboard/menus',
    '/dashboard/display',
    '/kitchen',
    '/cashier',
    '/kot/any',
    '/bill/any',
  ])('sends a signed-out visitor at %s to the login page, remembering the address', async (path) => {
    reset(-5);
    const jar: Jar = new Map();

    const result = await send(path, jar);

    expect(result.status).toBe(307);
    expect(result.location).toContain('/login');
    expect(result.location).toContain(encodeURIComponent(path));
  });

  it.each(['/pricing', '/terms', '/privacy', '/cookies', '/t/abc123/problem', '/receipt-share/abc123'])(
    'leaves the public screen %s open',
    async (path) => {
      reset(-5);
      const jar: Jar = new Map();

      const result = await send(path, jar);

      expect(result.status).toBe(200);
      expect(result.location).toBeNull();
    },
  );

  it('answers a visitor with no cookie without an auth round trip, so no alert is logged', async () => {
    reset(-5);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await send('/onboarding', new Map());

    expect(result.status).toBe(307);
    expect(
      warn.mock.calls.some(([line]) => String(line).includes('session_refresh_failed')),
    ).toBe(false);
    warn.mockRestore();
  });

  it('lets a signed-in owner open a screen that the old prefix list missed', async () => {
    reset(3600);
    const { sessionStorageKey } = await import('@/lib/supabase/session');
    const jar: Jar = new Map([[sessionStorageKey(base), sessionCookie()]]);

    const result = await send('/onboarding', jar);

    expect(result.status).toBe(200);
    expect(result.location).toBeNull();
  });
});

describe('the landing page for a signed-in visitor', () => {
  beforeAll(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', base);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    vi.stubEnv('AUTODINE_MODE', 'live');
    vi.resetModules();
  });

  it('sends an owner who never signed out straight into the app', async () => {
    reset(3600);
    const { sessionStorageKey } = await import('@/lib/supabase/session');
    const key = sessionStorageKey(base);
    const stored = sessionCookie();
    const jar: Jar = new Map([[key, stored]]);

    const result = await send('/', jar);

    expect(result.status).toBe(307);
    expect(result.location).toContain('/dashboard');
    // The visitor's own token is the one the hop carries: nothing was retired
    // on the way, so the dashboard opens instead of asking to sign in.
    expect(jar.get(key)).toBe(stored);
  });

  it('renders the sales pitch to a visitor with no session', async () => {
    reset(3600);
    const jar: Jar = new Map();

    const result = await send('/', jar);

    expect(result.status).toBe(200);
    expect(result.location).toBeNull();
  });

  it('still lands on the app when the stored token has expired, carrying the rotated one', async () => {
    reset(-5);
    const { sessionStorageKey } = await import('@/lib/supabase/session');
    const key = sessionStorageKey(base);
    const expired = sessionCookie();
    const jar: Jar = new Map([[key, expired]]);

    const hop = await send('/', jar);

    expect(hop.status).toBe(307);
    expect(hop.location).toContain('/dashboard');
    // The hop wrote the rotated token onto the jar, options included: the
    // dashboard then accepts it instead of bouncing back to /login.
    expect(jar.get(key)).not.toBe(expired);
    expect((await send('/dashboard', jar)).status).toBe(200);
  });
});
