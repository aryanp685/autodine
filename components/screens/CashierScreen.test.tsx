import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Cashier } from './CashierScreen';

/* The counter is a client screen: it uses the router to re-read the queue
   after a write. Nothing here asserts navigation, so the router is stubbed. */
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

/* The server actions reach lib/supabase/admin.ts through the action module.
   These tests render markup; they never call one. */
vi.mock('@/app/(staff)/cashier/actions', () => ({
  recordPaymentAction: async () => ({ ok: true }),
  createCounterOrderAction: async () => ({ ok: true }),
  applyBillingAdjustmentAction: async () => ({ ok: true }),
  recordSplitPaymentAction: async () => ({ ok: true }),
  recordRefundAction: async () => ({ ok: true }),
}));
vi.mock('@/app/orders/actions', () => ({ cancelStaffOrderAction: async () => ({ ok: true }) }));

/**
 * The counter's three real defects, pinned so they cannot come back.
 *
 * 1. It had no navigation at all -- no bar, no sign-out, no way back.
 * 2. The queue could only ever settle its first row, because the detail panel
 *    was hard-wired to `visible[0]`. Every row is a button now.
 * 3. In demo mode the settle button was disabled with no explanation, so a
 *    preview queue could never be cleared. The button is live again and the
 *    copy says what it did (nothing).
 *
 * Plus the loader's `blocked` flag, which used to be returned and ignored, so
 * a signed-out visitor saw an empty counter and no reason for it.
 */

const nav = <header className="appBar">bar</header>;

describe('Cashier', () => {
  it('renders the bar it is handed by the server page', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} />);
    expect(html).toContain('appBar');
  });

  it('makes every ticket in the queue a real button', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} />);
    const rows = html.match(/data-counter-ticket="true"/g) ?? [];
    // The demo queue holds three counter tickets.
    expect(rows.length).toBe(3);
  });

  it('marks the oldest ticket as selected and no other', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} />);
    const pressed = html.match(/<button[^>]*data-counter-ticket[^>]*aria-pressed="true"/g) ?? [];
    expect(pressed.length).toBe(1);
    expect(html).toContain('A-1041');
  });

  it('leaves the preview settle button pressable', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} />);
    const cta = html.match(/<button[^>]*data-counter-cta[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
    expect(cta).toContain('Record cash ₹1,247');
    // `disabled:` also appears as a Tailwind variant in the class list, so the
    // attribute is what has to be absent -- not the word.
    expect(cta).not.toMatch(/\sdisabled=""/);
  });

  it('says the preview records nothing', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} />);
    expect(html).toContain('nothing is persisted');
  });

  it('explains a signed-out visitor instead of showing a quiet counter', () => {
    const html = renderToStaticMarkup(
      <Cashier nav={nav} data={{ restaurantName: '', queue: [], blocked: 'signed-out' }} />,
    );
    expect(html).toContain('Sign in to see this screen.');
    expect(html).not.toContain('data-counter-queue');
    expect(html).not.toContain('outstanding');
  });

  it('tells a member with no restaurant what is missing', () => {
    const html = renderToStaticMarkup(
      <Cashier nav={nav} data={{ restaurantName: '', queue: [], blocked: 'no-membership' }} />,
    );
    expect(html).toContain('No restaurant on this account yet.');
  });

  it('shows an empty live queue as empty rather than as sample data', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} data={{ restaurantName: 'Kabir', queue: [] }} />);
    expect(html).toContain('Queue clear');
    expect(html).toContain('Recent queue · last 24 hours');
    expect(html).toContain('href="/dashboard/orders?range=30d"');
    expect(html).toContain('No recent orders are waiting for payment.');
    expect(html).not.toContain('A-1041');
  });

  it('opens on the bill the ledger handed over', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} focus="A-1038" />);
    const pressed = [...html.matchAll(/<button[^>]*data-counter-ticket[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes('aria-pressed="true"'));
    expect(pressed).toHaveLength(1);
    // A-1038 is the second ticket in the sample queue, so the selection moved.
    expect(pressed[0]).toContain('A-1038');
  });

  it('does not expose a fallback payment action for a missing requested ticket', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} focus="A-9999" />);

    expect(html).toContain('This order is not waiting in the counter queue.');
    expect(html).toContain('Continue with oldest ticket');
    expect(html).not.toContain('data-counter-cta');
  });

  it('shows a missing-ticket warning even when the live queue is empty', () => {
    const html = renderToStaticMarkup(
      <Cashier
        nav={nav}
        data={{ restaurantName: 'Saffron & Smoke', role: 'cashier', queue: [] }}
        focus="missing-order"
      />,
    );

    expect(html).toContain('This order is not waiting in the counter queue.');
    expect(html).toContain('No recent orders are waiting for payment.');
  });

  it('says nothing about a bill it was never handed', () => {
    const html = renderToStaticMarkup(<Cashier nav={nav} />);
    expect(html).not.toContain('not waiting any more');
  });
});

/**
 * The counter after the 2026-10-24 pass.
 *
 * Two things were wrong here that a screenshot alone would not have caught:
 * the content column was offset by 232px against a rail that had become 244px
 * wide, so twelve pixels sat underneath it; and the button the whole screen
 * exists for was painted the same ink as a secondary action.
 */
describe('Counter, the redesign', () => {
  const html = () => renderToStaticMarkup(<Cashier nav={nav} />);

  it('clears the rail by its actual width', () => {
    // The foundation widened the rail to 244px. This screen writes its own
    // offset because its bar is rendered on the server, so it has to be pinned.
    expect(html()).toContain('lg:pl-[244px]');
    expect(html()).not.toContain('lg:pl-[232px]');
  });

  it('paints the settle action with the accent, because it is the reason the screen exists', () => {
    const doc = html();
    const at = doc.indexOf('data-counter-cta');
    const tag = doc.slice(doc.lastIndexOf('<button', at), doc.indexOf('>', at) + 1);

    expect(tag).toContain('bg-[var(--p-accent)]');
    expect(tag).not.toContain('bg-gink');
  });

  it('labels the queue row status with the same tag every other status uses', () => {
    const doc = html();
    const tile = doc.slice(doc.indexOf('data-counter-ticket'), doc.indexOf('</button>', doc.indexOf('data-counter-ticket')));

    expect(tile).toContain('rounded-full');
    expect(tile).toContain('Preparing');
  });

  it('says why the settle button is disabled on a ticket that cannot be paid', () => {
    const doc = renderToStaticMarkup(
      <Cashier
        nav={nav}
        data={{
          restaurantName: 'Kabir',
          queue: [
            // A live row with no id: the one case where the CTA is disabled
            // and the cashier cannot work out why.
            {
              code: 'K-1',
              table: 'T1',
              at: '8:00 pm',
              state: 'Ready',
              total: 100,
              outstanding: 100,
              paid: 0,
              items: '1 × Chai',
            } as never,
          ],
        }}
      />,
    );

    const at = doc.indexOf('data-counter-cta');
    const tag = doc.slice(doc.lastIndexOf('<button', at), doc.indexOf('>', at) + 1);
    expect(tag).toContain('disabled=""');
    expect(doc).toContain('arrived without an id');
  });

  it('draws its notices as the same strip the rest of the product uses', () => {
    const doc = renderToStaticMarkup(<Cashier nav={nav} focus="A-9999" />);

    const text = doc.indexOf('This order is not waiting in the counter queue.');
    const at = doc.lastIndexOf('role="status"', text);
    const from = doc.lastIndexOf('<div', at);
    const opening = doc.slice(from, doc.indexOf('>', from) + 1);
    expect(opening).toContain('rounded-[var(--p-r-block)]');
    expect(opening).not.toContain('rounded-full');
  });

  it('shows counter order entry, bill adjustments, split pay, and role-gated refunds in live mode', () => {
    const liveData = {
      restaurantName: 'Kabir',
      role: 'manager' as const,
      tables: [{ id: 't-1', label: 'T1' }],
      menuItems: [{ id: 'i-1', name: 'Masala Chai', pricePaise: 4000, variants: [] }],
      refundablePayments: [
        {
          paymentId: 'p-1',
          orderId: 'o-0',
          orderCode: 'KA-10001',
          table: 'T2',
          method: 'cash',
          amountPaise: 12000,
          refundedPaise: 0,
          refundablePaise: 12000,
          at: '7:30 pm',
        },
      ],
      queue: [
        {
          id: 'o-1',
          code: 'KA-10002',
          table: 'T1',
          at: '8:00 pm',
          state: 'Ready',
          total: 250,
          outstanding: 250,
          paid: 0,
          items: '2 × Paneer Tikka',
          pendingOnline: false,
          subtotalPaise: 25000,
          serviceChargePaise: 1250,
        },
      ],
    };

    const managerHtml = renderToStaticMarkup(<Cashier nav={nav} data={liveData} />);
    expect(managerHtml).toContain('+ New counter order');
    expect(managerHtml).toContain('Discount / charges / complimentary');
    expect(managerHtml).toContain('Split / partial pay');
    expect(managerHtml).toContain('Refunds (owner / manager)');

    const cashierHtml = renderToStaticMarkup(
      <Cashier nav={nav} data={{ ...liveData, role: 'cashier' }} />,
    );
    expect(cashierHtml).not.toContain('Refunds (owner / manager)');
    expect(cashierHtml).toContain('Apply coupon');

    const waiterHtml = renderToStaticMarkup(
      <Cashier nav={nav} data={{ ...liveData, role: 'waiter' }} />,
    );
    expect(waiterHtml).toContain('+ New counter order');
    expect(waiterHtml).toContain('Waiter view');
    expect(waiterHtml).toContain('Active tickets');
    expect(waiterHtml).not.toContain('Bill total');
    expect(waiterHtml).not.toContain('To collect');
    expect(waiterHtml).not.toContain('₹250');
    expect(waiterHtml).not.toContain('Apply coupon');
    expect(waiterHtml).not.toContain('Record CASH');
    expect(waiterHtml).not.toContain('Refunds (owner / manager)');
  });

  it('shows promo chips, split bill action, and settled B2B invoice closing panel', () => {
    const html = renderToStaticMarkup(
      <Cashier
        nav={nav}
        data={{
          restaurantName: 'Kabir',
          role: 'cashier',
          gstMode: 'regular',
          coupons: [
            {
              code: 'WELCOME10',
              description: '10% off',
              discountType: 'percent',
              discountValue: 1000,
              minOrderPaise: 10000,
            },
          ],
          settledSessions: [
            {
              sessionId: '00000000-0000-4000-8000-000000000001',
              label: 'T3',
              orderCount: 1,
              totalPaise: 32000,
            },
          ],
          queue: [
            {
              id: 'o-1',
              sessionId: '00000000-0000-4000-8000-000000000002',
              sessionOrderCount: 2,
              code: 'KA-10002',
              table: 'T1',
              at: '8:00 pm',
              state: 'Ready',
              total: 320,
              outstanding: 320,
              paid: 0,
              items: '2 × Paneer Tikka',
              lineItems: [{ id: 'li-1', name: 'Paneer Tikka', qty: 2 }],
              pendingOnline: false,
              subtotalPaise: 32000,
            },
          ],
        }}
      />,
    );
    expect(html).toContain('WELCOME10');
    expect(html).toContain('Split bill into separate invoice');
    expect(html).toContain('Ready to close &amp; issue invoice');
    expect(html).toContain('Business buyer? Add GSTIN');
  });

  /* The till summary is money on screen: it must add up the queue it is
     actually showing, never a stored total or a sample figure. */
  it('sums the till from the tickets on screen', () => {
    const html = renderToStaticMarkup(
      <Cashier
        nav={nav}
        data={{
          restaurantName: 'Kabir',
          queue: [
            {
              id: 'k1',
              code: 'KA-1',
              table: 'T1',
              at: '8:00 pm',
              state: 'Ready',
              total: 900,
              outstanding: 400,
              paid: 500,
              items: '2 × Paneer Tikka',
              pendingOnline: false,
            },
            {
              id: 'k2',
              code: 'KA-2',
              table: 'T4',
              at: '8:10 pm',
              state: 'Preparing',
              total: 750,
              outstanding: 750,
              paid: 0,
              items: '3 × Dal Makhani',
              pendingOnline: false,
            },
          ],
        }}
      />,
    );
    const collect = html.match(/To collect[\s\S]*?<strong[^>]*>([^<]+)<\/strong>/)?.[1] ?? '';
    expect(collect).toContain('1,150');
    expect(html).toMatch(/Awaiting payment[\s\S]*?<strong[^>]*>2<\/strong>/);
  });

  it('marks a ticket that has already paid part of its bill', () => {
    const html = renderToStaticMarkup(
      <Cashier
        nav={nav}
        data={{
          restaurantName: 'Kabir',
          queue: [
            {
              id: 'k1',
              code: 'KA-1',
              table: 'T1',
              at: '8:00 pm',
              state: 'Ready',
              total: 900,
              outstanding: 400,
              paid: 500,
              items: '2 × Paneer Tikka',
              pendingOnline: false,
            },
          ],
        }}
      />,
    );
    expect(html).toContain('Part paid');
    expect(html).toContain('of ₹900');
  });
});

it('keeps fractional balances exact on the settlement button and in the queue total', () => {
  const queue = [34950, 51].map((amount, i) => ({
    id: 'fraction-' + i, code: 'F-' + i, table: 'T1', at: '10:00', state: 'Ready',
    total: i ? 0.51 : 349.50, outstanding: i ? 0.51 : 349.50, paid: 0,
    totalPaise: amount, outstandingPaise: amount, items: 'Tea', pendingOnline: false,
  }));
  const html = renderToStaticMarkup(<Cashier data={{ restaurantName: 'Cafe', queue }} />);
  expect(html).toContain('Record cash ₹349.50');
  expect(html).toContain('₹350.01 outstanding');
  expect(html).toContain('₹0.51 outstanding');
});
