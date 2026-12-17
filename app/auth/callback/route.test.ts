import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * WHAT THIS GUARDS
 *
 * /auth/callback is the only place a Google session is created, and it sits
 * between two failure modes that both look like "the button does nothing":
 * bouncing a brand-new owner back to /login (they have an identity but no
 * restaurant yet), and dropping the destination they were headed to.
 *
 * The order of checks is the contract read from the owner's side:
 *   refused consent -> /login with a notice they can act on
 *   code exchange failed -> /login with the fix ("expired, try again")
 *   membership exists -> their page
 *   no membership -> /signup/complete
 */

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  getStaffContextDetailed: vi.fn(),
  createSupabaseServerClient: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: mocks.getStaffContextDetailed,
}));

import { GET } from './route';

function request(query: string) {
  return new NextRequest(`https://autodine.app/auth/callback${query}`);
}

function redirectOf(response: Response): URL {
  return new URL(response.headers.get('location') ?? '');
}

describe('GET /auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createSupabaseServerClient.mockResolvedValue({
      auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
    });
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    mocks.getStaffContextDetailed.mockResolvedValue({
      ok: true,
      context: { restaurantId: 'r1', role: 'owner' },
    });
  });

  it('verifies enrolled Google users before reading staff records', async () => {
    mocks.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { factors: [{ factor_type: 'totp', status: 'verified' }] } },
      error: null,
    });
    const location = redirectOf(await GET(request('?code=sample&next=/cashier')));
    expect(location.pathname).toBe('/account/security');
    expect(location.searchParams.get('next')).toBe('/cashier');
    expect(mocks.getStaffContextDetailed).not.toHaveBeenCalled();
  });

  it('treats a refused Google consent as a notice, not a crash', async () => {
    const response = await GET(request('?error=access_denied'));

    expect(response.status).toBe(303);
    const location = redirectOf(response);
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('notice')).toContain('cancelled');
    expect(mocks.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('asks for a retry when the code is missing or already spent', async () => {
    const missing = await GET(request(''));
    expect(redirectOf(missing).searchParams.get('error')).toContain('did not finish');

    mocks.exchangeCodeForSession.mockResolvedValue({
      error: { status: 400, code: 'invalid_grant' },
    });
    const spent = await GET(request('?code=used-once'));
    expect(spent.status).toBe(303);
    expect(redirectOf(spent).searchParams.get('error')).toContain('expired');
  });

  it("sends a returning owner to the page they asked for", async () => {
    const response = await GET(request('?code=ok&next=%2Fdashboard%2Freports'));

    expect(response.status).toBe(303);
    expect(redirectOf(response).pathname).toBe('/dashboard/reports');
  });

  it('ignores an off-site destination and uses the role home instead', async () => {
    const response = await GET(request('?code=ok&next=https%3A%2F%2Fevil.example%2Fpay'));

    expect(redirectOf(response).pathname).toBe('/dashboard');
  });

  it('sends a kitchen login to the kitchen, not the owner dashboard', async () => {
    mocks.getStaffContextDetailed.mockResolvedValue({
      ok: true,
      context: { restaurantId: 'r1', role: 'kitchen' },
    });

    expect(redirectOf(await GET(request('?code=ok'))).pathname).toBe('/kitchen');
  });

  it('sends a brand-new Google owner to the one screen that can create their workspace', async () => {
    mocks.getStaffContextDetailed.mockResolvedValue({ ok: false, reason: 'no-membership' });

    const response = await GET(request('?code=ok&next=%2Fdashboard'));

    // A destination is not honoured here: /dashboard cannot render without a
    // membership, so it would bounce again.
    expect(redirectOf(response).pathname).toBe('/signup/complete');
  });

  it('says the session could not be confirmed rather than looping', async () => {
    mocks.getStaffContextDetailed.mockResolvedValue({ ok: false, reason: 'signed-out' });

    const response = await GET(request('?code=ok'));

    expect(redirectOf(response).searchParams.get('error')).toContain('could not confirm');
  });

  it('fails closed with no database configured', async () => {
    mocks.createSupabaseServerClient.mockResolvedValue(null);

    const response = await GET(request('?code=ok'));

    expect(redirectOf(response).searchParams.get('error')).toContain('database is not connected');
  });
});
