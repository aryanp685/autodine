import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staffResult: null as unknown,
  getBillingProvider: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/site-origin', () => ({ siteOrigin: async () => 'https://new-alpha-five-43.vercel.app' }));
vi.mock('@/lib/db/staff', () => ({ getStaffContextDetailed: () => Promise.resolve(mocks.staffResult) }));
vi.mock('./provider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./provider')>();
  return { ...actual, getBillingProvider: mocks.getBillingProvider };
});

import {
  choosePlanAction,
  requestCancellationAction,
  retryPaymentAction,
  withdrawCancellationAction,
} from './actions';

function signedIn(
  role: 'owner' | 'manager' | 'cashier' | 'kitchen',
  access: { plan: string; status: string; canWrite: boolean } | null = null,
) {
  const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  return {
    value: { ok: true, context: { role, restaurantId: 'restaurant-1', slug: 'restaurant-one', access, supabase: { rpc } } },
    rpc,
  };
}

beforeEach(() => {
  mocks.staffResult = null;
  mocks.getBillingProvider.mockReset().mockReturnValue(null);
  mocks.rpc.mockReset();
});

describe('subscription Server Action authorization', () => {
  it.each(['manager', 'cashier', 'kitchen'] as const)('%s cannot call owner-only subscription actions', async (role) => {
    const staff = signedIn(role);
    mocks.staffResult = staff.value;

    const [choose, retry, request, withdraw] = await Promise.all([
      choosePlanAction('professional'),
      retryPaymentAction(),
      requestCancellationAction(),
      withdrawCancellationAction(),
    ]);

    expect(choose).toEqual({ ok: false, message: 'Only an owner of this account can change the plan.' });
    for (const result of [retry, request, withdraw]) {
      expect(result).toEqual({ ok: false, message: 'Only an owner of this account can manage the subscription.' });
    }
    expect(staff.rpc).not.toHaveBeenCalled();
    expect(mocks.getBillingProvider).not.toHaveBeenCalled();
  });

  it('keeps owner actions on the existing fail-closed provider path', async () => {
    const staff = signedIn('owner');
    mocks.staffResult = staff.value;

    const result = await choosePlanAction('professional');

    expect(result.ok).toBe(false);
    expect(result.providerUnavailable).toBe(true);
    expect(mocks.getBillingProvider).toHaveBeenCalledOnce();
    expect(staff.rpc).not.toHaveBeenCalled();
  });

  it('fails closed if the tenant slug needed by webhook routing is missing', async () => {
    const staff = signedIn('owner');
    staff.value.context.slug = '';
    mocks.staffResult = staff.value;

    const result = await choosePlanAction('professional');

    expect(result).toEqual({
      ok: false,
      providerUnavailable: true,
      message: 'Checkout could not identify this account. Contact support before trying again.',
    });
    expect(mocks.getBillingProvider).not.toHaveBeenCalled();
  });

  it('returns the buyer with an exact checkout reference that matches the provider request', async () => {
    const staff = signedIn('owner');
    mocks.staffResult = staff.value;
    const createCheckoutSession = vi
      .fn()
      .mockResolvedValue({ url: 'https://payments.cashfree.com/order/#session_1', reference: 'ad_1' });
    mocks.getBillingProvider.mockReturnValue({ name: 'cashfree', mode: 'live', createCheckoutSession });

    const result = await choosePlanAction('professional');

    expect(result).toMatchObject({ ok: true, checkoutUrl: 'https://payments.cashfree.com/order/#session_1' });
    const checkoutRequest = createCheckoutSession.mock.calls[0][0];
    expect(checkoutRequest).toMatchObject({
      accountId: 'restaurant-one',
      plan: 'professional',
      months: 1,
      amountPaise: 199900,
    });
    expect(checkoutRequest.checkoutReference).toMatch(/^ad_[a-f0-9]{32}$/);
    const returnedUrl = new URL(checkoutRequest.returnPath, 'https://autodine.test');
    expect(returnedUrl.pathname).toBe('/dashboard/subscription/welcome/professional');
    expect(returnedUrl.searchParams.get('checkout_reference')).toBe(checkoutRequest.checkoutReference);
  });

  it('opens a new one-time checkout for an owner whose paid plan is past due', async () => {
    const staff = signedIn('owner', { plan: 'professional', status: 'past_due', canWrite: true });
    mocks.staffResult = staff.value;
    const createCheckoutSession = vi.fn().mockResolvedValue({
      url: 'https://payments.cashfree.com/order/#retry_1',
      reference: 'ad_retry_1',
    });
    mocks.getBillingProvider.mockReturnValue({ name: 'cashfree', mode: 'live', createCheckoutSession });

    const result = await retryPaymentAction();

    expect(result).toMatchObject({ ok: true, checkoutUrl: 'https://payments.cashfree.com/order/#retry_1' });
    expect(createCheckoutSession).toHaveBeenCalledWith(expect.objectContaining({
      plan: 'professional',
      amountPaise: 199900,
      months: 1,
    }));
    expect(result.message).toMatch(/one-time checkout/i);
  });

  it('does not start a retry checkout when the account is not past due', async () => {
    const staff = signedIn('owner', { plan: 'professional', status: 'active', canWrite: true });
    mocks.staffResult = staff.value;

    const result = await retryPaymentAction();

    expect(result).toEqual({ ok: false, message: 'There is no failed paid-period payment to try again.' });
    expect(mocks.getBillingProvider).not.toHaveBeenCalled();
  });
});

describe('requesting a cancellation', () => {
  it('turns each database refusal into a sentence the owner can act on', async () => {
    const staff = signedIn('owner');
    mocks.staffResult = staff.value;

    staff.rpc.mockResolvedValueOnce({ data: null, error: { message: 'nothing_to_cancel' } });
    expect(await requestCancellationAction()).toEqual({
      ok: false,
      message:
        'This subscription has already ended, so there is nothing left to cancel. Choose a plan to start again.',
    });

    staff.rpc.mockResolvedValueOnce({ data: null, error: { message: 'not_found' } });
    expect(await requestCancellationAction()).toEqual({
      ok: false,
      message: 'Only an owner of this account can cancel the subscription.',
    });
  });

  it('answers a repeated request with the date already recorded instead of a second one', async () => {
    const staff = signedIn('owner');
    mocks.staffResult = staff.value;

    staff.rpc
      .mockResolvedValueOnce({ data: { status: 'requested', effective_at: '2026-12-01T12:00:00Z' }, error: null })
      .mockResolvedValueOnce({ data: { status: 'already_requested', effective_at: '2026-12-01T12:00:00Z' }, error: null });

    const first = await requestCancellationAction();
    const second = await requestCancellationAction();

    expect(first).toMatchObject({ ok: true, message: 'Cancellation requested. Every outlet and every row of data stays readable until 1 December 2026.' });
    expect(second).toMatchObject({
      ok: true,
      message: 'This subscription is already set to end on 1 December 2026. Nothing else to do.',
    });
  });
});
