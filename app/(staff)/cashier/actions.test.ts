import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  staff: { result: null as unknown },
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/db/staff', () => ({
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
  getStaffContext: () => Promise.resolve(mocks.staff.result),
}));

import { recordPaymentAction, recordSplitPaymentAction, recordRefundAction } from './actions';

const ORDER_ID = 'd220f1e4-f155-49b3-a56b-96b59ced7f50';
const PAYMENT_ID = 'ee1bdc77-e632-40a2-b5f7-4c17139d6d85';
const KEY = 'b2451148-b21e-40be-b9c7-1f3c86ec8a70';

function signedIn() {
  const from = (table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: () =>
        Promise.resolve({
          data:
            table === 'orders_finance'
              ? {
                  id: ORDER_ID,
                  code: 'AD-00123',
                  total_paise: 34_900,
                  payment_status: 'pending',
                  prep_status: 'ready',
                }
              : null,
          error: null,
        }),
      then: (resolve?: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return chain;
  };
  return {
    supabase: { from, rpc: mocks.rpc },
    restaurantId: 'restaurant-1',
    slug: 'saffron-smoke',
    role: 'cashier',
  };
}

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.staff.result = signedIn();
  mocks.rpc.mockResolvedValue({ data: PAYMENT_ID, error: null });
});

describe('recordPaymentAction — optional UPI reference', () => {
  it.each([undefined, '', '   ', ' \t\n '])('records UPI when the reference is %s', async (upiRef) => {
    const result = await recordPaymentAction({
      orderId: ORDER_ID,
      method: 'upi',
      idempotencyKey: KEY,
      upiRef,
    });

    expect(result.ok).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith('record_counter_payment', {
      p_restaurant_slug: 'saffron-smoke',
      p_order_id: ORDER_ID,
      p_method: 'upi',
      p_amount_paise: 34_900,
      p_idempotency_key: KEY,
      p_upi_ref: null,
    });
  });

  it('trims a supplied UPI reference before persisting it', async () => {
    await recordPaymentAction({
      orderId: ORDER_ID,
      method: 'upi',
      idempotencyKey: KEY,
      upiRef: '  402215883271  ',
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      'record_counter_payment',
      expect.objectContaining({ p_method: 'upi', p_upi_ref: '402215883271' }),
    );
  });

  it('never forwards a reference for cash or card', async () => {
    await recordPaymentAction({
      orderId: ORDER_ID,
      method: 'cash',
      idempotencyKey: KEY,
      upiRef: 'stale-reference',
    });

    expect(mocks.rpc).toHaveBeenCalledWith(
      'record_counter_payment',
      expect.objectContaining({ p_method: 'cash', p_upi_ref: null }),
    );
  });
});

describe('split payment confirmation', () => {
  const submit = () => recordSplitPaymentAction({
    orderId: ORDER_ID,
    idempotencyKey: KEY,
    splits: [{ method: 'cash', amountRupees: '100' }],
  });
  const receipt = { order_id: ORDER_ID, payment_ids: [PAYMENT_ID], payment_status: 'paid', outstanding_paise: 0 };

  it.each([null, {}, { ...receipt, outstanding_paise: -1 }, { ...receipt, outstanding_paise: 1 },
    { ...receipt, order_id: KEY }, { ...receipt, payment_ids: [] }])('does not claim settlement for an unconfirmed result %j', async (data) => {
    mocks.rpc.mockResolvedValue({ data, error: null });
    expect(await submit()).toMatchObject({ ok: false, error: expect.stringMatching(/check.*balance/i) });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it('distinguishes partial receipts from a confirmed zero balance', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ...receipt, payment_status: 'pending', outstanding_paise: 1250 }, error: null });
    expect(await submit()).toMatchObject({ ok: true, message: expect.stringContaining('still due') });
    mocks.rpc.mockResolvedValueOnce({ data: receipt, error: null });
    expect(await submit()).toMatchObject({ ok: true, message: expect.stringContaining('bill settled') });
  });
});

it('requires a payment reference before confirming collection', async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  expect(await recordPaymentAction({ orderId: ORDER_ID, method: 'cash', idempotencyKey: KEY }))
    .toMatchObject({ ok: false, error: expect.stringContaining('Missing payment reference') });
});

it('confirms only a matching audited refund', async () => {
  mocks.staff.result = { ...signedIn(), role: 'manager' };
  const refund = () => recordRefundAction({ paymentId: PAYMENT_ID, amountRupees: '12.50', reason: 'Returned dish', idempotencyKey: KEY });
  mocks.rpc.mockResolvedValueOnce({ data: { refund_id: KEY, amount_paise: 125 }, error: null });
  expect(await refund()).toMatchObject({ ok: false });
  mocks.rpc.mockResolvedValueOnce({ data: { refund_id: KEY, amount_paise: 1250 }, error: null });
  expect(await refund()).toMatchObject({ ok: true });
});
