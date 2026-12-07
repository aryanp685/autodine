import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * Settings → Outlets → "Add another outlet".
 *
 * The route is the only door to a second outlet, and the insert itself lives in
 * `create_outlet()` because there is no INSERT policy on restaurants. These
 * tests pin the door: cross-site POSTs are refused, a bad name never reaches
 * the database, and every database refusal becomes the sentence an owner can
 * act on instead of a Postgres exception.
 */

const mocks = vi.hoisted(() => ({
  staff: null as unknown,
  rpc: vi.fn(async (): Promise<{ data: unknown; error: { message: string; code?: string } | null }> => ({
    data: 'outlet-2',
    error: null,
  })),
  storefront: vi.fn(async () => ({ data: null, error: null })),
  blockedReason: vi.fn(() => 'Starter includes one outlet. Professional opens five.'),
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff),
}));

vi.mock('@/lib/db/public-restaurant', () => ({
  readPublicRestaurant: () => mocks.storefront(),
}));

vi.mock('@/lib/access', () => ({
  outletBlockedReason: () => mocks.blockedReason(),
}));

import { POST } from './route';

function request(fields: Record<string, string>, headers: Record<string, string> = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return new NextRequest('http://localhost/dashboard/outlet/new', {
    method: 'POST',
    headers: { origin: 'http://localhost', host: 'localhost', ...headers },
    body,
  });
}

function signedIn(role = 'owner') {
  mocks.staff = {
    ok: true,
    context: { role, restaurantId: 'restaurant-1', access: {}, supabase: { rpc: mocks.rpc } },
  };
}

function refusedWith(response: Response, fragment: string) {
  const url = decodeURIComponent(String(response.headers.get('location') ?? '')).replace(/\+/g, ' ');
  expect(response.status, url).toBe(303);
  expect(url).toContain('error=');
  expect(url, url).toContain(fragment);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: 'outlet-2', error: null });
  mocks.storefront.mockResolvedValue({ data: null, error: null });
  signedIn();
});

describe('POST /dashboard/outlet/new', () => {
  it('refuses a cross-site POST before reading the session', async () => {
    const response = await POST(request({ name: 'Wing Two' }, { origin: 'https://evil.example' }));
    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses a name that cannot become an outlet, without calling the database', async () => {
    const response = await POST(request({ name: 'A' }));
    refusedWith(response, 'at least two characters');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('sends a signed-out caller to the login page', async () => {
    mocks.staff = { ok: false, reason: 'signed-out' };
    const response = await POST(request({ name: 'Wing Two' }));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('/login');
  });

  it('says the outlet cap is the plan, not a broken restaurant', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'outlet_limit' } });
    const response = await POST(request({ name: 'Wing Two' }));
    refusedWith(response, 'Starter includes one outlet');
    expect(mocks.blockedReason).toHaveBeenCalled();
  });

  it('turns a lost slug race into the sentence about the address being taken', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'duplicate key', code: '23505' } });
    const response = await POST(request({ name: 'Wing Two' }));
    refusedWith(response, 'already uses that web address');
  });

  it('never shows a raw Postgres message', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'permission denied for table restaurants' } });
    const response = await POST(request({ name: 'Wing Two' }));
    refusedWith(response, 'could not be created. Please try again.');
  });

  it('creates the outlet, lands in it and says what to do next', async () => {
    const response = await POST(request({ name: 'Wing Two' }));
    expect(response.status).toBe(303);
    const url = decodeURIComponent(String(response.headers.get('location') ?? ''));
    expect(url).toContain('/dashboard/settings?notice=');
    expect(url).toContain('Wing Two is open');
    expect(mocks.rpc).toHaveBeenCalledWith('create_outlet', { p_name: 'Wing Two', p_slug: 'wing-two' });
    expect(response.cookies.get('ad_outlet')?.value).toBe('outlet-2');
  });
});
