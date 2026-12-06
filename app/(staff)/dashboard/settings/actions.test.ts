import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The writes behind Settings → Tax and Settings → Promo codes.
 *
 * Two things matter here. A refusal must stay a refusal: a value the screen
 * cannot represent is answered with a sentence, never a stack trace and never
 * a write. And the money unit is the database's, not the form's: a percentage
 * is stored in basis points and a flat discount in paise.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  rpc: vi.fn(async () => ({ data: null, error: null })),
  update: vi.fn(),
  redirect: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    mocks.redirect(url);
    throw new Error(`redirect:${url}`);
  },
}));

vi.mock('next/cache', () => ({ revalidatePath: (path: string) => mocks.revalidate(path) }));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import { saveCouponAction, saveTaxAction } from './actions';

function signedIn(role = 'owner') {
  mocks.staff.result = {
    ok: true,
    context: { role, restaurantId: 'restaurant-1', supabase: { rpc: mocks.rpc, from: mocks.update } },
  };
}

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const coupon = (overrides: Record<string, string> = {}) =>
  form({
    code: 'DIWALI10',
    discountType: 'percent',
    discountValue: '10',
    minOrderRupees: '',
    maxDiscountRupees: '',
    maxUses: '',
    validUntil: '',
    description: '',
    ...overrides,
  });

function answeredWithError(fragment: string) {
  const url = String(mocks.redirect.mock.calls.at(-1)?.[0] ?? '');
  expect(url).toContain('error=');
  expect(decodeURIComponent(url)).toContain(fragment);
}

beforeEach(() => {
  vi.clearAllMocks();
  signedIn();
});

describe('saveCouponAction', () => {
  it('answers a malformed expiry date with a sentence instead of throwing', async () => {
    await expect(saveCouponAction(coupon({ validUntil: '2026-13-45' }))).rejects.toThrow('redirect:');
    answeredWithError('valid expiry date');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('stores a percentage in basis points', async () => {
    await expect(saveCouponAction(coupon({ discountValue: '10' }))).rejects.toThrow('redirect:');
    expect(mocks.rpc).toHaveBeenCalledWith(
      'upsert_restaurant_coupon',
      expect.objectContaining({ p_discount_type: 'percent', p_discount_value: 1000 }),
    );
  });

  it('stores a flat discount in paise and the expiry at the end of that Indian day', async () => {
    await expect(
      saveCouponAction(coupon({ discountType: 'flat', discountValue: '50', validUntil: '2026-12-31' })),
    ).rejects.toThrow('redirect:');
    expect(mocks.rpc).toHaveBeenCalledWith(
      'upsert_restaurant_coupon',
      expect.objectContaining({
        p_discount_type: 'flat',
        p_discount_value: 5000,
        // 23:59:59 IST is 18:29:59 UTC.
        p_valid_until: '2026-12-31T18:29:59.000Z',
      }),
    );
  });

  it('refuses more than 100 percent before writing anything', async () => {
    await expect(saveCouponAction(coupon({ discountValue: '101' }))).rejects.toThrow('redirect:');
    answeredWithError('cannot exceed 100%');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('saveTaxAction', () => {
  it('refuses a manager before touching the restaurant row', async () => {
    signedIn('manager');
    await expect(saveTaxAction(form({ taxRate: '5' }))).rejects.toThrow('redirect:');
    answeredWithError('Only the owner');
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
