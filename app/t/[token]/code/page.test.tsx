import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  loadTableAccess: vi.fn(),
  redirect: vi.fn(),
  verifyScreenProps: null as Record<string, unknown> | null,
}));

vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    mocks.redirect(path);
    throw new Error(`redirect:${path}`);
  },
}));

vi.mock('@/lib/supabase/env', () => ({ isSupabaseConfigured: true }));
vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ rpc: mocks.rpc }),
}));
vi.mock('@/lib/table-access', () => ({ loadTableAccess: mocks.loadTableAccess }));
vi.mock('@/components/screens/TableVerifyScreen', () => ({
  TableVerifyScreen: (props: Record<string, unknown>) => {
    mocks.verifyScreenProps = props;
    return null;
  },
}));

import TableVerifyCodePage from './page';

const TOKEN_A = 'a'.repeat(48);

function intro(overrides: Record<string, unknown> = {}) {
  return {
    restaurant_slug: 'maddi',
    restaurant_name: 'Maddi',
    table_label: 'T2',
    window_seconds: 600,
    guest_verification_mode: 'code',
    ...overrides,
  };
}

function render(token = TOKEN_A, query: { next?: string; e?: string; s?: string } = {}) {
  return TableVerifyCodePage({
    params: Promise.resolve({ token }),
    searchParams: Promise.resolve(query),
  });
}

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: [intro()], error: null });
  mocks.loadTableAccess.mockReset().mockResolvedValue({ status: 'none' });
  mocks.redirect.mockReset();
  mocks.verifyScreenProps = null;
});

describe('/t/<token>/code', () => {
  it('rejects a malformed card token before asking the database', async () => {
    await expect(render('<script>alert(1)</script>')).rejects.toThrow('redirect:/t/problem?r=unreadable');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns to the requested page when the verified session is for the scanned table', async () => {
    mocks.loadTableAccess.mockResolvedValue({
      status: 'verified',
      slug: 'maddi',
      tableLabel: 'T2',
      session: { token: 'x'.repeat(64), qrToken: TOKEN_A },
    });

    await expect(render(TOKEN_A, { next: '/menu/checkout?s=not-trusted' })).rejects.toThrow(
      'redirect:/menu/checkout?s=maddi',
    );
    expect(mocks.redirect).toHaveBeenCalledWith('/menu/checkout?s=maddi');
    expect(mocks.verifyScreenProps).toBeNull();
  });

  it('does not reuse a verified session for another table in the same restaurant', async () => {
    mocks.loadTableAccess.mockResolvedValue({
      status: 'verified',
      slug: 'maddi',
      tableLabel: 'T1',
      // Editable cookie metadata cannot make the database-confirmed T1 session
      // count as the scanned T2 card.
      session: { token: 'x'.repeat(64), qrToken: TOKEN_A },
    });

    const page = await render(TOKEN_A);

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(page).toMatchObject({ props: { token: TOKEN_A, tableLabel: 'T2' } });
  });

  it.each(['scan', 'scan_confirm'])('sends %s tables through the card scan, not the code form', async (mode) => {
    mocks.rpc.mockResolvedValue({ data: [intro({ guest_verification_mode: mode })], error: null });

    await expect(render(TOKEN_A, { next: '/menu/cart?s=maddi' })).rejects.toThrow(
      `redirect:/t/${TOKEN_A}?next=${encodeURIComponent('/menu/cart?s=maddi')}`,
    );
    expect(mocks.verifyScreenProps).toBeNull();
  });

  it('fails closed for an unreadable verification mode instead of asking for invented digits', async () => {
    mocks.rpc.mockResolvedValue({ data: [intro({ guest_verification_mode: null })], error: null });

    await expect(render()).rejects.toThrow('redirect:/t/problem?r=failed');
    expect(mocks.verifyScreenProps).toBeNull();
  });
});
