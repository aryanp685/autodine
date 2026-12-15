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
  rpc: vi.fn(async () => ({ data: null as unknown, error: null as { code?: string; message: string } | null })),
  redirect: vi.fn(),
  revalidate: vi.fn(),
  state: {
    currentRow: null as unknown,
    patches: [] as unknown[],
    reads: 0,
    updateErrors: [] as Array<{ code: string; message: string }>,
  },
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
  saveOperatingModeAction,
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
  builder.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
    const error = mocks.state.updateErrors.shift() ?? null;
    return Promise.resolve({ data: error ? null : [{ id: 'restaurant-1' }], error }).then(resolve, reject);
  };
  return builder;
}

function signedIn(role = 'owner', timezone = 'Asia/Kolkata') {
  mocks.staff.result = {
    ok: true,
    context: { role, restaurantId: 'restaurant-1', timezone, supabase: { rpc: mocks.rpc, from: () => table() } },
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
    validFrom: '',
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
  mocks.state.updateErrors.length = 0;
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
      expect.objectContaining({ p_discount_type: 'percent', p_discount_value: 1000, p_valid_from: null }),
    );
  });

  it('stores flat discount, minimum and cap in exact paise from decimal rupee inputs', async () => {
    await expect(
      saveCouponAction(
        coupon({ discountType: 'flat', discountValue: '1.01', minOrderRupees: '3.07', maxDiscountRupees: '0.29' }),
      ),
    ).rejects.toThrow('redirect:');

    expect(mocks.rpc).toHaveBeenCalledWith(
      'upsert_restaurant_coupon',
      expect.objectContaining({
        p_discount_type: 'flat',
        p_discount_value: 101,
        p_min_order_paise: 307,
        p_max_discount_paise: 29,
      }),
    );
  });

  it('reports the database read-only gate as a refusal instead of a saved coupon', async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'P0001',
        message: 'This restaurant is in read-only mode. Restore access before managing promo codes.',
      },
    });

    await expect(saveCouponAction(coupon())).rejects.toThrow('redirect:');

    answeredWithError('read-only mode');
    expect(mocks.revalidate).not.toHaveBeenCalled();
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).not.toContain('notice=');
  });

  it('rejects an unknown discount type rather than silently saving a percentage', async () => {
    await expect(saveCouponAction(coupon({ discountType: 'bogus' }))).rejects.toThrow('redirect:');
    answeredWithError('Choose percentage or flat discount');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects values with sub-paise precision rather than silently rounding them', async () => {
    await expect(saveCouponAction(coupon({ discountType: 'flat', discountValue: '1.005' }))).rejects.toThrow('redirect:');
    answeredWithError('no more than two decimal places');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('stores the expiry at the end of the configured restaurant-local day', async () => {
    await expect(
      saveCouponAction(coupon({ discountType: 'flat', discountValue: '50', validUntil: '2026-12-31' })),
    ).rejects.toThrow('redirect:');
    expect(mocks.rpc).toHaveBeenCalledWith(
      'upsert_restaurant_coupon',
      expect.objectContaining({
        p_discount_type: 'flat',
        p_discount_value: 5000,
        // 23:59:59.999 IST is 18:29:59.999 UTC.
        p_valid_until: '2026-12-31T18:29:59.999Z',
      }),
    );
  });

  it('stores the start at midnight in the configured restaurant-local timezone', async () => {
    await expect(saveCouponAction(coupon({ validFrom: '2026-12-31' }))).rejects.toThrow('redirect:');
    expect(mocks.rpc).toHaveBeenCalledWith(
      'upsert_restaurant_coupon',
      expect.objectContaining({ p_valid_from: '2026-12-30T18:30:00.000Z' }),
    );
  });

  it('uses the configured zone through a daylight-saving transition', async () => {
    signedIn('owner', 'America/New_York');
    await expect(
      saveCouponAction(coupon({ validFrom: '2026-11-01', validUntil: '2026-11-01' })),
    ).rejects.toThrow('redirect:');
    expect(mocks.rpc).toHaveBeenCalledWith(
      'upsert_restaurant_coupon',
      expect.objectContaining({
        p_valid_from: '2026-11-01T04:00:00.000Z',
        p_valid_until: '2026-11-02T04:59:59.999Z',
      }),
    );
  });

  it('refuses an expiry before the start date without writing', async () => {
    await expect(
      saveCouponAction(coupon({ validFrom: '2026-12-31', validUntil: '2026-12-30' })),
    ).rejects.toThrow('redirect:');
    answeredWithError('Start date must be on or before the expiry date');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses impossible dates rather than letting JavaScript roll them into another month', async () => {
    await expect(saveCouponAction(coupon({ validUntil: '2026-02-30' }))).rejects.toThrow('redirect:');
    answeredWithError('valid expiry date');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses an impossible start date before writing', async () => {
    await expect(saveCouponAction(coupon({ validFrom: '2026-02-30' }))).rejects.toThrow('redirect:');
    answeredWithError('valid start date');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses more than 100 percent before writing anything', async () => {
    await expect(saveCouponAction(coupon({ discountValue: '101' }))).rejects.toThrow('redirect:');
    answeredWithError('cannot exceed 100%');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('saveOperatingModeAction', () => {
  it('lets a manager save the selected mode with restaurant scope from the session', async () => {
    signedIn('manager');
    await expect(
      saveOperatingModeAction(
        form({
          operatingMode: 'mode_a',
          posIntegrationName: 'Petpooja',
          webhookUrl: 'https://pos.example.com/kot',
          webhookSecret: 'signing-secret',
        }),
      ),
    ).rejects.toThrow('redirect:');

    expect(mocks.rpc).toHaveBeenCalledWith('save_restaurant_operating_mode', {
      p_restaurant_id: 'restaurant-1',
      p_operating_mode: 'mode_a',
      p_pos_integration_name: 'Petpooja',
      p_webhook_url: 'https://pos.example.com/kot',
      p_webhook_secret: 'signing-secret',
    });
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('Saved Mode A');
  });

  it('refuses a cashier before calling the operating-mode RPC', async () => {
    signedIn('cashier');
    await expect(
      saveOperatingModeAction(form({ operatingMode: 'mode_b', posIntegrationName: '', webhookUrl: '', webhookSecret: '' })),
    ).rejects.toThrow('redirect:');
    answeredWithError('Only the owner or a manager');
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('saveDetailsAction', () => {
  it('saves the exact manual review destination including query parameters', async () => {
    mocks.state.currentRow = { gstin: '', slug: 'spice-route' };
    const link = 'https://maps.app.goo.gl/A1bcDe9Fg?g_st=ic&source=share';
    await expect(saveDetailsAction(details({ googleReviewUrl: link }))).rejects.toThrow('redirect:');
    expect(mocks.state.patches).toEqual([expect.objectContaining({ google_review_url: link })]);
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('Saved.');
  });

  it('refuses a partial save when a requested extended field needs a missing migration', async () => {
    mocks.state.currentRow = { gstin: '', slug: 'spice-route' };
    mocks.state.updateErrors.push({ code: '42703', message: 'column fssai_number does not exist' });

    await expect(saveDetailsAction(details({ fssaiNumber: '12345678901234' }))).rejects.toThrow('redirect:');

    answeredWithError('FSSAI, bill-footer, or Google review fields need a database update');
    expect(mocks.state.patches).toHaveLength(1);
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('Nothing was changed.');
  });

  it('keeps the legacy details fallback when no unsupported fields were submitted', async () => {
    mocks.state.currentRow = { gstin: '', slug: 'spice-route' };
    mocks.state.updateErrors.push({ code: '42703', message: 'column fssai_number does not exist' });

    await expect(saveDetailsAction(details())).rejects.toThrow('redirect:');

    expect(mocks.state.patches).toHaveLength(2);
    expect(mocks.state.patches[1]).toEqual(
      expect.objectContaining({ name: 'Spice Route', address: '12 Main Road, Indore' }),
    );
    expect(mocks.state.patches[1]).not.toHaveProperty('fssai_number');
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain('Saved.');
  });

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

  it('writes one of the three offered modes and refreshes QR-dependent screens', async () => {
    await expect(saveGuestVerificationAction(form({ guestVerificationMode: 'scan' }))).rejects.toThrow(
      'redirect:',
    );
    expect(mocks.state.patches).toEqual([{ guest_verification_mode: 'scan' }]);
    expect(mocks.revalidate.mock.calls.map(([path]) => path)).toEqual(
      expect.arrayContaining(['/dashboard/tables', '/dashboard/display']),
    );
  });

  it('explains that returning to code mode closes earlier scan sessions', async () => {
    await expect(saveGuestVerificationAction(form({ guestVerificationMode: 'code' }))).rejects.toThrow(
      'redirect:',
    );
    expect(decodeURIComponent(String(mocks.redirect.mock.calls.at(-1)?.[0]))).toContain(
      'earlier table session must scan and enter the current six digits',
    );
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
