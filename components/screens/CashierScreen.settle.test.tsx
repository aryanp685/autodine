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
  recordRefundAction: async () => ({ ok: true }),
  applyCouponAction: async () => ({ ok: true }),
  splitBillAction: async () => ({ ok: true }),
}));
vi.mock('@/app/orders/actions', () => ({ cancelStaffOrderAction: async () => ({ ok: true }) }));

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

function render(): HTMLDivElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Cashier data={data} />));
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
});
