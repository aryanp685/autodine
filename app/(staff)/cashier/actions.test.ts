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

import { recordPaymentAction } from './actions';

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
