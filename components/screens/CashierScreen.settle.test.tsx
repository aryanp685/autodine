// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/**
 * A settled counter ticket must leave the queue *without a manual reload*.
 *
 * The queue is drawn by the server. `recordPayment` used to drop the ticket
 * off the in-flight list the moment the write succeeded and never ask the
 * server for a fresh queue, so the row came back for one render with its old
 * balance and a live "Record cash" button -- the counter offered the same bill
 * a second time. The database refuses that write, but the cashier should never
 * be asked to take money twice.
 */

const refresh = vi.fn();
const refund = vi.fn();
const cancel = vi.fn();
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: () => {}, replace: () => {} }),
}));

const recordPaymentAction = vi.fn(async () => ({
  ok: true as const,
  message: 'Recorded ₹349 in cash.',
  paymentReceiptUrl: null,
}));

vi.mock('@/app/(staff)/cashier/actions', () => ({
  recordPaymentAction: (...args: unknown[]) => recordPaymentAction(...(args as [])),
  createCounterOrderAction: async () => ({ ok: true }),
  applyBillingAdjustmentAction: async () => ({ ok: true }),
  recordSplitPaymentAction: async () => ({ ok: true }),
  recordRefundAction: (...args: unknown[]) => refund(...args),
  applyCouponAction: async () => ({ ok: true }),
  splitBillAction: async () => ({ ok: true }),
}));
vi.mock('@/app/orders/actions', () => ({ cancelStaffOrderAction: () => cancel() }));

import { Cashier } from './CashierScreen';
import type { CashierScreenData } from '@/lib/db/cashier-screen';

const data: CashierScreenData = {
  restaurantId: 'r1',
  restaurantName: 'Saffron & Smoke',
  role: 'cashier',
  queue: [
    {
      id: 'o1',
      code: 'A-1041',
      table: 'T3',
      at: '',
      state: 'new',
      total: 349,
      outstanding: 349,
      paid: 0,
      items: '1 × Chicken Biryani',
      pendingOnline: false,
      subtotalPaise: 34900,
      totalPaise: 34900,
      paidPaise: 0,
      outstandingPaise: 34900,
    },
  ],
};

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  refresh.mockReset();
  recordPaymentAction.mockClear();
});

function render(screenData: CashierScreenData = data): HTMLDivElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Cashier data={screenData} />));
  return host;
}

function buttonWithText(scope: HTMLElement, text: string): HTMLButtonElement {
  const match = Array.from(scope.querySelectorAll('button')).find((b) =>
    (b.textContent ?? '').includes(text),
  );
  if (!match) throw new Error(`No button labelled ${text}`);
  return match;
}

describe('Cashier — a settled ticket leaves the queue', () => {
  it('asks the server for a fresh queue and keeps the paid row hidden', async () => {
    const scope = render();
    expect(scope.querySelectorAll('[data-counter-ticket="true"]')).toHaveLength(1);

    const cta = buttonWithText(scope, 'Record cash ₹349');
    await act(async () => {
      cta.click();
      // The write is a server action behind a transition: let its promise and
      // the follow-up render settle before asserting.
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(recordPaymentAction).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);

    // The paid ticket is not offered again while the refreshed queue is on its
    // way -- and the CTA for ₹349 is gone with it.
    expect(scope.querySelectorAll('[data-counter-ticket="true"]')).toHaveLength(0);
    expect(scope.textContent).not.toContain('Record cash ₹349');
    expect(scope.textContent).toContain('Recorded ₹349 in cash.');
  });

  it('allows an UPI payment with the reference left blank', async () => {
    const scope = render();
    const method = scope.querySelector('[role="group"][aria-label="Payment method"]');
    expect(method).not.toBeNull();

    await act(async () => {
      buttonWithText(method as HTMLElement, 'UPI').click();
    });

    const reference = scope.querySelector<HTMLInputElement>(
      'input[aria-label="UPI transaction reference (optional)"]',
    );
    expect(reference).not.toBeNull();
    expect(reference?.value).toBe('');
    const cta = buttonWithText(scope, 'Record UPI ₹349');
    expect(cta.disabled).toBe(false);

    await act(async () => {
      cta.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(recordPaymentAction).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o1', method: 'upi', upiRef: undefined }),
    );
    expect(scope.querySelectorAll('[data-counter-ticket="true"]')).toHaveLength(0);
  });

  it('never reuses a UPI reference after switching to a different ticket', async () => {
    const twoOrders: CashierScreenData = {
      ...data,
      queue: [
        data.queue[0],
        {
          ...data.queue[0],
          id: 'o2',
          code: 'A-1042',
          table: 'T4',
          total: 200,
          outstanding: 200,
          subtotalPaise: 20_000,
          totalPaise: 20_000,
          outstandingPaise: 20_000,
        },
      ],
    };
    const scope = render(twoOrders);
    await act(async () => buttonWithText(scope, 'UPI').click());
    const reference = scope.querySelector<HTMLInputElement>(
      'input[aria-label="UPI transaction reference (optional)"]',
    );
    expect(reference).not.toBeNull();
    await act(async () => {
      reference!.value = 'TRN-FOR-1041';
      reference!.dispatchEvent(new Event('input', { bubbles: true }));
      reference!.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const second = Array.from(scope.querySelectorAll<HTMLButtonElement>('[data-counter-ticket]'))
      .find((button) => button.getAttribute('aria-label')?.startsWith('Select A-1042'));
    expect(second).toBeDefined();
    await act(async () => second!.click());

    const nextReference = scope.querySelector<HTMLInputElement>(
      'input[aria-label="UPI transaction reference (optional)"]',
    );
    expect(nextReference?.value).toBe('');
    expect(buttonWithText(scope, 'Record UPI ₹200').disabled).toBe(false);
  });

  it('restores the ticket and reports a retry-safe error if the action rejects', async () => {
    const scope = render();
    recordPaymentAction.mockRejectedValueOnce(new Error('offline'));

    await act(async () => {
      buttonWithText(scope, 'Record cash ₹349').click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(scope.querySelectorAll('[data-counter-ticket="true"]')).toHaveLength(1);
    expect(scope.textContent).toContain('same attempt key prevents a duplicate');
    expect(buttonWithText(scope, 'Record cash ₹349').disabled).toBe(false);
  });
});

it('releases the refund form after a lost response and reuses the attempt on retry', async () => {
  refund.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true, message: 'Refund recorded' });
  const scope = render({
    ...data, role: 'manager', queue: [],
    refundablePayments: [{
      paymentId: 'pay1', orderId: 'o1', orderCode: 'A-1041', table: 'T3', method: 'cash',
      amountPaise: 34900, refundedPaise: 0, refundablePaise: 34900, at: '',
    }],
  });
  for (const [placeholder, value] of [['e.g. 120', '25'], ['Item out of stock / customer dispute', 'Missing side']]) {
    const input = scope.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const button = buttonWithText(scope, 'Record audited refund');
  await act(async () => { button.click(); button.click(); });
  expect(refund).toHaveBeenCalledTimes(1);
  expect(scope.textContent).toContain('Refund status unknown');
  expect(button.disabled).toBe(false);
  await act(async () => button.click());
  expect(refund).toHaveBeenCalledTimes(2);
  expect(refund.mock.calls[0][0]).toMatchObject({ amountRupees: '25', reason: 'Missing side', idempotencyKey: expect.any(String) });
  expect(refund.mock.calls[1]).toEqual(refund.mock.calls[0]);
  expect(scope.textContent).not.toContain('Refund status unknown');
});

it('keeps the ticket visible and refreshes when cancellation is unconfirmed', async () => {
  cancel.mockRejectedValueOnce(new Error('offline'));
  const scope = render();
  await act(async () => buttonWithText(scope, 'Cancel this order').click());
  await act(async () => buttonWithText(scope, 'Yes, cancel it').click());
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(scope.textContent).toContain('Change not confirmed');
  expect(buttonWithText(scope, 'Cancel this order').disabled).toBe(false);
  expect(scope.querySelectorAll('[data-counter-ticket="true"]')).toHaveLength(1);
});

function changeField(scope: HTMLElement, label: string, value: string) {
  const input = scope.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const pair = { ...data, queue: [data.queue[0], { ...data.queue[0], id: 'o2', code: 'A-1042', table: 'T4' }] };

it('keeps split drafts through refresh but never copies them to a different ticket', () => {
  const scope = render(pair);
  act(() => buttonWithText(scope, 'Split / partial pay').click());
  changeField(scope, 'Payment 1 amount in rupees', '134.50');
  changeField(scope, 'Payment 1 label', 'First guest');
  act(() => root!.render(<Cashier data={{ ...pair }} />));
  expect(scope.querySelector<HTMLInputElement>('[aria-label="Payment 1 label"]')?.value).toBe('First guest');
  act(() => buttonWithText(scope, 'A-1042').click());
  act(() => buttonWithText(scope, 'Split / partial pay').click());
  expect(scope.querySelector<HTMLInputElement>('[aria-label="Payment 1 label"]')?.value).toBe('');
  expect(scope.querySelector<HTMLInputElement>('[aria-label="Payment 1 amount in rupees"]')?.value).toBe('');
  expect(recordPaymentAction).not.toHaveBeenCalled();
});

it('combines table and dish search without silently switching a selected payment', () => {
  const scope = render(pair);
  act(() => buttonWithText(scope, 'A-1041').click());
  changeField(scope, 'Search counter tickets', 'biryani   T4');
  expect(scope.querySelectorAll('[data-counter-ticket]')).toHaveLength(1);
  expect(scope.textContent).toContain('Select a matching ticket');
  expect(scope.textContent).not.toContain('Record cash');
  act(() => buttonWithText(scope, 'Clear search').click());
  expect(scope.querySelector('[data-counter-ticket][aria-pressed="true"]')?.textContent).toContain('A-1041');
});
