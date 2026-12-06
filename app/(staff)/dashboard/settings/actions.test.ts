import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The writes behind Settings → Restaurant details, Tax, Promo codes, bill
 * charges and guest verification.
 *
 * A refusal must stay a refusal: a value the screen cannot represent is
 * answered with a sentence, never a stack trace and never a write. And the
 * money unit is the database's, not the form's: a percentage is stored in
 * basis points and a flat discount in paise.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  rpc: vi.fn(async () => ({ data: null, error: null })),
  redirect: vi.fn(),
  revalidate: vi.fn(),
  state: { currentRow: null as unknown, patches: [] as unknown[], reads: 0 },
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

import {
  saveBillingDefaultsAction,
  saveCouponAction,
  saveDetailsAction,
  saveGuestVerificationAction,
  saveTaxAction,
} from './actions';

/** One chainable builder for the restaurants table: read via maybeSingle, write via await. */
function table() {
  const builder: Record<string, unknown> = {};
  builder.update = (patch: unknown) => {
    mocks.state.patches.push(patch);
    return builder;
  };
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.neq = () => builder;
  builder.maybeSingle = async () => {
    const row = mocks.state.reads === 0 ? mocks.state.currentRow : null;
    mocks.state.reads += 1;
    return { data: row, error: null };
  };
  builder.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
    Promise.resolve({ data: [{ id: 'restaurant-1' }], error: null }).then(resolve, reject);
  return builder;
}

function signedIn(role = 'owner') {
  mocks.staff.result = {
    ok: true,
    context: { role, restaurantId: 'restaurant-1', supabase: { rpc: mocks.rpc, from: () => table() } },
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

const details = (overrides: Record<string, string> = {}) =>
  form({
    name: 'Spice Route',
    tagline: '',
    address: '12 Main Road, Indore',
    phone: '9876543210',
    gstin: '',
    fssaiNumber: '',
    billFooterNote: '',
    googleReviewUrl: '',
    slug: 'spice-route',
    ...overrides,
  });

function answeredWithError(fragment: string) {
  const url = String(mocks.redirect.mock.calls.at(-1)?.[0] ?? '');
  expect(url).toContain('error=');
  expect(decodeURIComponent(url)).toContain(fragment);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.currentRow = null;
  mocks.state.patches.length = 0;
  mocks.state.reads = 0;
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

describe('saveDetailsAction', () => {
  it('refuses a manager who posts a different GSTIN, before any write', async () => {
    signedIn('manager');
    mocks.state.currentRow = { gstin: '27AAAAA0000A1Z5', slug: 'spice-route' };
    await expect(saveDetailsAction(details({ gstin: '27BBBBB1111B1Z6' }))).rejects.toThrow('redirect:');
    answeredWithError('Only the owner can change billing or tax configuration.');
    expect(mocks.state.patches).toHaveLength(0);
  });

  it('refuses a public address change without the typed confirmation', async () => {
    mocks.state.currentRow = { gstin: '', slug: 'spice-route' };
    await expect(saveDetailsAction(details({ slug: 'spice-route-2' }))).rejects.toThrow('redirect:');
    answeredWithError('Tick the box to confirm');
    expect(mocks.state.patches).toHaveLength(0);
  });

  it('saves a confirmed slug change and says the old links stop working', async () => {
    mocks.state.currentRow = { gstin: '', slug: 'spice-route' };
    await expect(
      saveDetailsAction(details({ slug: 'spice-route-2', slugConfirm: 'on' })),
    ).rejects.toThrow('redirect:');
    expect(mocks.state.patches).toEqual([
      expect.objectContaining({ name: 'Spice Route', slug: 'spice-route-2' }),
    ]);
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain(
      'old one no longer work',
    );
  });
});

describe('saveGuestVerificationAction', () => {
  it('refuses a mode outside the three the product offers', async () => {
    await expect(saveGuestVerificationAction(form({ guestVerificationMode: 'telepathy' }))).rejects.toThrow(
      'redirect:',
    );
    answeredWithError('not a verification mode');
    expect(mocks.state.patches).toHaveLength(0);
  });

  it('writes one of the three offered modes', async () => {
    await expect(saveGuestVerificationAction(form({ guestVerificationMode: 'scan' }))).rejects.toThrow(
      'redirect:',
    );
    expect(mocks.state.patches).toEqual([{ guest_verification_mode: 'scan' }]);
  });
});

describe('billing writes stay with the owner', () => {
  it('refuses a manager changing the default bill charges', async () => {
    signedIn('manager');
    await expect(
      saveBillingDefaultsAction(
        form({ serviceChargePercent: '5', packagingChargeRupees: '', deliveryChargeRupees: '', roundOffEnabled: '' }),
      ),
    ).rejects.toThrow('redirect:');
    answeredWithError('Only the owner');
    expect(mocks.state.patches).toHaveLength(0);
  });

  it('refuses a manager before touching the restaurant row on the tax rate', async () => {
    signedIn('manager');
    await expect(saveTaxAction(form({ taxRate: '5' }))).rejects.toThrow('redirect:');
    answeredWithError('Only the owner');
    expect(mocks.state.patches).toHaveLength(0);
  });
});
