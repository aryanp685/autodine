import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  rpc: vi.fn(),
  from: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: (path: string) => mocks.revalidate(path) }));
vi.mock('@/lib/db/staff', () => ({
  getStaffContext: () => Promise.resolve(mocks.staff.result),
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
}));

import { cancelStaffOrderAction, toggleOrderKotHandoffAction } from './actions';

const ORDER_ID = '00000000-0000-4000-8000-000000000123';
const WAITING_ORDER = { id: ORDER_ID, prep_status: 'preparing', payment_status: 'pending' };

function signedIn(role = 'cashier') {
  mocks.staff.result = {
    supabase: { rpc: mocks.rpc, from: mocks.from },
    restaurantId: 'restaurant-1',
    role,
  };
}

function stubOrderRead(result: { data: unknown; error: unknown }) {
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
  };
  mocks.from.mockReturnValue(chain);
  return chain;
}

beforeEach(() => {
  mocks.staff.result = null;
  mocks.rpc.mockReset();
  mocks.from.mockReset();
  mocks.revalidate.mockReset();
});

describe('cancelStaffOrderAction', () => {
  it('validates the order reference before querying or mutating data', async () => {
    signedIn();

    const result = await cancelStaffOrderAction({ orderId: 'not-a-uuid' });

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/reference is not valid/i) });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('requires a cashier-capable role before the finance projection is read', async () => {
    signedIn('waiter');

    const result = await cancelStaffOrderAction({ orderId: ORDER_ID });

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/owner, manager or cashier/i) });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('returns a safe failure when the order status cannot be read', async () => {
    signedIn();
    stubOrderRead({ data: null, error: { code: '08006', message: 'internal connection details' } });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const result = await cancelStaffOrderAction({ orderId: ORDER_ID });

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/could not check/i) });
    expect(result).not.toHaveProperty('error', expect.stringContaining('internal connection details'));
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });

  it('does not turn payment into cancellation and points staff to the audited refund flow', async () => {
    signedIn();
    stubOrderRead({ data: { ...WAITING_ORDER, payment_status: 'paid' }, error: null });

    const result = await cancelStaffOrderAction({ orderId: ORDER_ID });

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/audited refund workflow/i) });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('revalidates all order surfaces for an already-cancelled ticket without a second mutation', async () => {
    signedIn();
    stubOrderRead({ data: { ...WAITING_ORDER, prep_status: 'cancelled' }, error: null });

    const result = await cancelStaffOrderAction({ orderId: ORDER_ID });

    expect(result).toEqual({ ok: true, message: 'This order was already cancelled.' });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate.mock.calls).toEqual([
      ['/kitchen'],
      ['/cashier'],
      ['/dashboard/orders'],
      ['/dashboard'],
    ]);
  });

  it('shows a safe database refusal and does not claim the order was cancelled', async () => {
    signedIn();
    stubOrderRead({ data: WAITING_ORDER, error: null });
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'This order has already been served.' } });

    const result = await cancelStaffOrderAction({ orderId: ORDER_ID, reason: '   guest request   ' });

    expect(result).toEqual({ ok: false, error: 'This order has already been served.' });
    expect(mocks.rpc).toHaveBeenCalledWith('cancel_order', {
      p_order_id: ORDER_ID,
      p_reason: 'guest request',
    });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('only reports success and revalidates after the database confirms cancellation', async () => {
    signedIn();
    stubOrderRead({ data: WAITING_ORDER, error: null });
    mocks.rpc.mockResolvedValue({ data: { status: 'cancelled', already: false }, error: null });

    const result = await cancelStaffOrderAction({ orderId: ORDER_ID });

    expect(result).toEqual({ ok: true, message: 'Order cancelled. The kitchen has been told.' });
    expect(mocks.revalidate.mock.calls).toEqual([
      ['/kitchen'],
      ['/cashier'],
      ['/dashboard/orders'],
      ['/dashboard'],
    ]);
  });

  it('does not claim success for an unexpected payload or a thrown request', async () => {
    signedIn();
    stubOrderRead({ data: WAITING_ORDER, error: null });
    mocks.rpc.mockResolvedValue({ data: { status: 'pending' }, error: null });

    const unexpected = await cancelStaffOrderAction({ orderId: ORDER_ID });
    expect(unexpected).toMatchObject({ ok: false, error: expect.stringMatching(/could not confirm/i) });
    expect(mocks.revalidate).not.toHaveBeenCalled();

    mocks.rpc.mockRejectedValueOnce(new Error('connection dropped'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const thrown = await cancelStaffOrderAction({ orderId: ORDER_ID });

    expect(thrown).toMatchObject({ ok: false, error: expect.stringMatching(/could not confirm/i) });
    expect(mocks.revalidate).not.toHaveBeenCalled();
    errorLog.mockRestore();
  });
});

describe('toggleOrderKotHandoffAction', () => {
  it('validates the order id and target before calling the database', async () => {
    signedIn();

    const invalidId = await toggleOrderKotHandoffAction({
      orderId: 'not-a-uuid',
      nextStatus: 'entered_in_pos',
    });
    const invalidStatus = await toggleOrderKotHandoffAction({
      orderId: ORDER_ID,
      nextStatus: 'webhook_sent' as never,
    });

    expect(invalidId).toMatchObject({ ok: false });
    expect(invalidStatus).toMatchObject({ ok: false });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('reports a missing staff session instead of returning as if the action worked', async () => {
    const result = await toggleOrderKotHandoffAction({
      orderId: ORDER_ID,
      nextStatus: 'entered_in_pos',
    });

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/sign in/i) });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('surfaces the database authorization or validation failure without revalidating', async () => {
    signedIn();
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'You do not have permission to record KOT handoff.' },
    });

    const result = await toggleOrderKotHandoffAction({
      orderId: ORDER_ID,
      nextStatus: 'entered_in_pos',
    });

    expect(result).toEqual({ ok: false, error: 'You do not have permission to record KOT handoff.' });
    expect(mocks.rpc).toHaveBeenCalledWith('record_order_kot_handoff', {
      p_order_id: ORDER_ID,
      p_status: 'entered_in_pos',
      p_pos_ref: null,
    });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('does not claim success if the RPC returns an unexpected payload', async () => {
    signedIn();
    mocks.rpc.mockResolvedValue({ data: { kot_handoff_status: 'pending' }, error: null });

    const result = await toggleOrderKotHandoffAction({
      orderId: ORDER_ID,
      nextStatus: 'entered_in_pos',
    });

    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/could not be confirmed/i) });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it('returns a confirmed status and refreshes both order-management surfaces', async () => {
    signedIn();
    mocks.rpc.mockResolvedValue({
      data: { order_id: ORDER_ID, kot_handoff_status: 'entered_in_pos' },
      error: null,
    });

    const result = await toggleOrderKotHandoffAction({
      orderId: ORDER_ID,
      nextStatus: 'entered_in_pos',
    });

    expect(result).toEqual({ ok: true, status: 'entered_in_pos', message: 'Marked as entered in the POS.' });
    expect(mocks.revalidate.mock.calls).toEqual([
      ['/dashboard/orders'],
      ['/kitchen'],
    ]);
  });
});
