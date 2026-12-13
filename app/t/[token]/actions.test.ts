import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  redirect: vi.fn(),
  saveTableSession: vi.fn(),
  ipHash: vi.fn(),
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
vi.mock('@/lib/table-session', () => ({
  isQrToken: (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value),
  saveTableSession: mocks.saveTableSession,
}));
vi.mock('@/lib/ip-hash', () => ({ ipHash: mocks.ipHash }));

import { verifyTableCodeAction } from './actions';

const TOKEN = '618d77118ea89cbfb12c4a70d9267858cf06d34dc0f6db49';

function form(next = '/menu/checkout?s=maddi') {
  const data = new FormData();
  data.set('token', TOKEN);
  data.set('code', '482916');
  data.set('next', next);
  return data;
}

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: [], error: null });
  mocks.redirect.mockReset();
  mocks.saveTableSession.mockReset();
  mocks.ipHash.mockReset().mockResolvedValue('a'.repeat(64));
});

describe('verifyTableCodeAction saved-mode enforcement', () => {
  it('routes a scan-mode response through a fresh card scan without saving a session', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ status: 'scan_mode', restaurant_slug: 'maddi', table_label: 'T3' }],
      error: null,
    });

    await expect(verifyTableCodeAction(form())).rejects.toThrow(
      `redirect:/t/${TOKEN}?next=${encodeURIComponent('/menu/checkout?s=maddi')}`,
    );

    expect(mocks.rpc).toHaveBeenCalledWith('verify_table_qr_with_code', expect.any(Object));
    expect(mocks.saveTableSession).not.toHaveBeenCalled();
  });

  it('fails closed on an unknown saved mode response', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ status: 'unknown_mode' }],
      error: null,
    });

    await expect(verifyTableCodeAction(form())).rejects.toThrow('redirect:/t/problem?r=failed');
    expect(mocks.saveTableSession).not.toHaveBeenCalled();
  });
});
