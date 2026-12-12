import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  from: vi.fn(),
}));

vi.mock('@/lib/db/staff', () => ({
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import { getBillData } from './bill';

beforeEach(() => {
  mocks.from.mockReset();
  mocks.staff.result = {
    ok: true,
    context: {
      supabase: { from: mocks.from },
      restaurantId: 'restaurant-1',
      restaurantName: 'Saffron & Smoke',
      timezone: 'Asia/Kolkata',
      role: 'waiter',
    },
  };
});

describe('getBillData role boundary', () => {
  it('returns the same not-found result for a role that cannot read financial bills', async () => {
    const result = await getBillData('00000000-0000-4000-8000-000000000123');

    expect(result).toEqual({ ok: false, reason: 'not-found' });
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
