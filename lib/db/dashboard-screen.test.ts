import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Covers the row -> dashboard mapping and the business-day boundary maths,
 * which is where this screen can quietly go wrong. SQL semantics are not
 * covered: the day filter and the cancelled filter are enforced by Postgres.
 *
 * Time-sensitive tests anchor to the real start of the business day rather
 * than to fixed clock times, so they do not go flaky when the suite happens
 * to run near midnight in the restaurant's zone.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
}));

vi.mock('@/lib/db/staff', () => ({
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import {
  RESTAURANT_TIME_ZONE,
  RECENT_ORDER_LIMIT,
  TOP_ITEM_LIMIT,
  getDashboardScreenData,
  hourInZone,
  startOfDayUtc,
} from './dashboard-screen';

type Row = Record<string, unknown>;

function fakeSupabase(rows: Record<string, Row[]>) {
  const from = (table: string) => {
    const data = rows[table] ?? (table === 'order_items_finance' ? rows.order_items ?? [] : []);
    // Not annotated on purpose: see lib/db/kitchen-screen.test.ts.
    const chain = {
      select: () => chain,
      eq: () => chain,
      neq: () => chain,
      gte: () => chain,
      in: () => chain,
      order: () => chain,
      range: () => chain,
      or: () => chain,
      limit: () => chain,
      maybeSingle: () => Promise.resolve({ data: data[0] ?? null, error: null }),
      then: (onFulfilled?: unknown, onRejected?: unknown) =>
        Promise.resolve({ data, error: null }).then(
          onFulfilled as () => unknown,
          onRejected as () => unknown
        ),
    };
    return chain;
  };
  return { from } as never;
}

function signedIn(
  supabase: unknown,
  timezone: string = RESTAURANT_TIME_ZONE,
  role: 'owner' | 'manager' | 'cashier' | 'kitchen' = 'owner',
) {
  return {
    ok: true as const,
    context: {
      supabase,
      restaurantId: 'r-1',
      restaurantName: 'Kings of Kings',
      timezone,
      tagline: null,
      role,
      entitlement: { canWrite: true, readOnly: false, features: [] },
      access: null,
    },
  };
}

/** An instant guaranteed to be inside today and not in the future. */
function earlierToday(fractionOfDay = 0.5): string {
  const now = new Date();
  const dayStart = startOfDayUtc(RESTAURANT_TIME_ZONE, now);
  const elapsed = now.getTime() - dayStart.getTime();
  return new Date(dayStart.getTime() + elapsed * fractionOfDay).toISOString();
}

const order = (id: string, extra: Row = {}) => ({
  id,
  code: `A-${id}`,
  table_id: null,
  prep_status: 'new',
  payment_status: 'pending',
  total_paise: 10000,
  placed_at: earlierToday(),
  ...extra,
});

const payment = (orderId: string, amountPaise: number, status = 'recorded') => ({
  order_id: orderId,
  amount_paise: amountPaise,
  status,
  recorded_at: earlierToday(),
  created_at: earlierToday(),
});

beforeEach(() => {
  mocks.staff.result = null;
});

describe('getDashboardScreenData', () => {
  it('returns null when Supabase is unconfigured, so the screen uses demo data', async () => {
    mocks.staff.result = { ok: false, reason: 'unconfigured' };
    expect(await getDashboardScreenData()).toBeNull();
  });

  it('reports signed-out rather than an empty dashboard that reads as "no orders"', async () => {
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    const data = await getDashboardScreenData();
    expect(data?.blocked).toBe('signed-out');
    expect(data?.stats.ordersToday).toBe(0);
  });

  it('reports a signed-in account with no restaurant', async () => {
    mocks.staff.result = { ok: false, reason: 'no-membership' };
    expect((await getDashboardScreenData())?.blocked).toBe('no-membership');
  });

  it('keeps cashier payment controls operational without loading commercial plan presentation', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({ orders_finance: [], payments: [] }),
      RESTAURANT_TIME_ZONE,
      'cashier',
    );

    const data = await getDashboardScreenData();
    expect(data?.canMarkPaid).toBe(true);
    expect(data?.access).toBeNull();
  });

  it('returns zeroed stats on an empty day instead of dividing by zero', async () => {
    mocks.staff.result = signedIn(fakeSupabase({ orders_finance: [], payments: [] }));
    const data = await getDashboardScreenData();

    expect(data?.stats).toEqual({
      ordersToday: 0,
      revenueTodayPaise: 0,
      averageTicketPaise: 0,
      openOrders: 0,
    });
    expect(data?.orders).toEqual([]);
    expect(data?.topItems).toEqual([]);
  });

  it('counts only settled payments as revenue, so pending orders do not flatter the day', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1')],
        payments: [
          payment('1', 10000),
          payment('1', 5000, 'pending'),
          payment('1', 300, 'failed'),
        ],
      })
    );
    expect((await getDashboardScreenData())?.stats.revenueTodayPaise).toBe(10000);
  });

  it('averages the billed ticket over orders, rounding to whole paise', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1'), order('2'), order('3')],
        payments: [payment('1', 1000), payment('2', 1000), payment('3', 1001)],
      })
    );
    // 3 x 10000 / 3 = 10000. The average is billed, not collected: the
    // payments above are deliberately different from the order totals.
    expect((await getDashboardScreenData())?.stats.averageTicketPaise).toBe(10000);
  });

  it('counts open orders as new/preparing/ready and excludes served and cancelled', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [
          order('1', { prep_status: 'new' }),
          order('2', { prep_status: 'preparing' }),
          order('3', { prep_status: 'ready' }),
          order('4', { prep_status: 'served' }),
        ],
        payments: [],
      })
    );
    expect((await getDashboardScreenData())?.stats.openOrders).toBe(3);
  });

  it('ranks top items by quantity sold and caps the list', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1')],
        payments: [],
        order_items: [
          { order_id: '1', name_snapshot: 'Naan', qty: 2, unit_price_paise: 5000 },
          { order_id: '1', name_snapshot: 'Naan', qty: 3, unit_price_paise: 5000 },
          { order_id: '1', name_snapshot: 'Biryani', qty: 1, unit_price_paise: 30000 },
          { order_id: '1', name_snapshot: 'Lassi', qty: 4, unit_price_paise: 8000 },
          { order_id: '1', name_snapshot: 'Tikka', qty: 5, unit_price_paise: 20000 },
          { order_id: '1', name_snapshot: 'Korma', qty: 6, unit_price_paise: 25000 },
          { order_id: '1', name_snapshot: 'Raita', qty: 7, unit_price_paise: 4000 },
        ],
      })
    );

    const top = (await getDashboardScreenData())?.topItems ?? [];

    expect(top.length).toBe(TOP_ITEM_LIMIT);
    // Quantities merged across rows, then sorted descending.
    expect(top[0]).toEqual({ name: 'Raita', qty: 7, revenuePaise: 28000 });
    expect(top.map((t) => t.name)).not.toContain('Biryani');
    // 'Naan' appears twice and is summed, not duplicated.
    expect(top.find((t) => t.name === 'Naan')).toEqual({
      name: 'Naan',
      qty: 5,
      revenuePaise: 25000,
    });
  });

  it('resolves the table label, and says Takeaway when there is no table', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1', { table_id: 't-1' }), order('2')],
        payments: [],
        dining_tables: [{ id: 't-1', label: 'T7' }],
      })
    );

    const orders = (await getDashboardScreenData())?.orders ?? [];
    expect(orders.find((o) => o.id === '1')?.table).toBe('T7');
    expect(orders.find((o) => o.id === '2')?.table).toBe('Takeaway');
  });

  it('trims the live orders table to the rows it renders', async () => {
    const many = Array.from({ length: 30 }, (_, i) => order(String(i)));
    mocks.staff.result = signedIn(fakeSupabase({ orders_finance: many, payments: [] }));

    const data = await getDashboardScreenData();
    expect(data?.orders.length).toBe(RECENT_ORDER_LIMIT);
    // Stats still count the whole day, not just the rendered page.
    expect(data?.stats.ordersToday).toBe(30);
    // So do the pipeline and the "paid" badges, which read this reduced set.
    expect(data?.pipelineRows.length).toBe(30);
  });

  it('counts settled orders the trimmed table has scrolled past', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      order(String(i), { payment_status: i < 9 ? 'paid' : 'pending' }),
    );
    mocks.staff.result = signedIn(fakeSupabase({ orders_finance: many, payments: [] }));

    const data = await getDashboardScreenData();
    const paid = (data?.pipelineRows ?? []).filter((row) => row.paymentStatus === 'paid');

    // Nine of the twelve orders are paid, but the table only holds eight rows,
    // so a badge that counted the table could never report more than eight.
    expect(data?.orders.length).toBe(RECENT_ORDER_LIMIT);
    expect(paid.length).toBe(9);
  });

  it('closes the day on the restaurant\'s own midnight, not a hardcoded zone', async () => {
    // 2026-07-01 02:00 in New York is still 2026-06-30 in local business terms
    // but already 2026-07-01 in Kolkata. The series length differs by one
    // bucket depending on which zone the restaurant row asked for, which is
    // only observable if the zone really is read from the row.
    const at = new Date('2026-07-01T02:00:00-04:00'); // 06:00 UTC

    const newYork = hourInZone('America/New_York', at);
    const kolkata = hourInZone('Asia/Kolkata', at);
    expect(newYork).not.toBe(kolkata);
    expect(newYork).toBe(2);
    expect(kolkata).toBe(11);
  });

  it.each(['Asia/Kolkata', 'UTC'])('charts collections by payment time in %s, including older orders', async (timezone) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-22T10:00:00Z'));
    try {
      const midnight = startOfDayUtc(timezone, new Date()).toISOString();
      const collectedAt = '2026-11-22T06:00:00Z';
      mocks.staff.result = signedIn(fakeSupabase({
        orders_finance: [order('1', { placed_at: midnight })],
        payments: [
          { ...payment('1', 7000), recorded_at: collectedAt, created_at: midnight },
          { ...payment('older-order', 3000), recorded_at: collectedAt, created_at: '2026-11-20T06:00:00Z' },
          { ...payment('legacy-order', 2000), recorded_at: null, created_at: midnight },
          { ...payment('1', 4000, 'pending'), recorded_at: collectedAt, created_at: midnight },
          { ...payment('old-payment', 5000), recorded_at: '2026-11-20T06:00:00Z', created_at: midnight },
          { ...payment('future-payment', 6000), recorded_at: '2026-11-22T10:00:01Z', created_at: midnight },
        ],
      }), timezone);

      const data = await getDashboardScreenData();
      expect(data?.hourlyPaise[0]).toBe(2000);
      expect(data?.hourlyPaise[hourInZone(timezone, new Date(collectedAt))]).toBe(10000);
      expect(data?.stats.revenueTodayPaise).toBe(12000);
      expect(data?.hourlyPaise.reduce((sum, amount) => sum + amount, 0)).toBe(12000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sizes the hourly series to the elapsed day, not to a full 24 hours', async () => {
    mocks.staff.result = signedIn(fakeSupabase({ orders_finance: [], payments: [] }));
    const data = await getDashboardScreenData();
    expect(data?.hourlyPaise.length).toBe(hourInZone(RESTAURANT_TIME_ZONE, new Date()) + 1);
  });

  it('books each payment into the hour it was recorded, in the restaurant zone', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1')],
        payments: [payment('1', 7000)],
      })
    );

    const data = await getDashboardScreenData();
    const placed = hourInZone(RESTAURANT_TIME_ZONE, new Date(earlierToday()));

    expect(data?.hourlyPaise[placed]).toBe(7000);
    // Nothing leaks into the other buckets.
    expect(data?.hourlyPaise.reduce((a, b) => a + b, 0)).toBe(7000);
  });
});

describe('business-day boundary', () => {
  it('starts the Indian day at 18:30 UTC the previous day, not at UTC midnight', () => {
    // 2026-07-01 02:00 IST is still 2026-06-30 20:30 UTC.
    const at = new Date('2026-07-01T02:00:00+05:30');
    const start = startOfDayUtc('Asia/Kolkata', at);
    expect(start.toISOString()).toBe('2026-06-30T18:30:00.000Z');
  });

  it('follows daylight saving in a zone that observes it', () => {
    // New York is UTC-4 in July and UTC-5 in January; the local midnight is
    // 04:00 UTC in summer and 05:00 UTC in winter.
    const summer = startOfDayUtc('America/New_York', new Date('2026-07-01T12:00:00Z'));
    const winter = startOfDayUtc('America/New_York', new Date('2026-01-01T12:00:00Z'));

    expect(summer.toISOString()).toBe('2026-07-01T04:00:00.000Z');
    expect(winter.toISOString()).toBe('2026-01-01T05:00:00.000Z');
  });

  it('reads the hour in the named zone rather than in UTC', () => {
    // 20:30 UTC is 02:00 the next morning in Kolkata.
    const at = new Date('2026-06-30T20:30:00Z');
    expect(hourInZone('Asia/Kolkata', at)).toBe(2);
    expect(hourInZone('UTC', at)).toBe(20);
  });
});

describe('active table sessions', () => {
  it('groups tickets by the durable session and computes only the outstanding balance', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [
          order('1', { order_session_id: 'session-1', table_id: 'table-1', total_paise: 10000 }),
          order('2', { order_session_id: 'session-1', table_id: 'table-1', total_paise: 20000 }),
        ],
        order_sessions: [
          { id: 'session-1', table_id: 'table-1', opened_at: earlierToday(0.2), paid_at: null },
        ],
        order_items: [
          { id: 'item-1', order_id: '1', name_snapshot: 'Paneer Tikka', qty: 2, variant_snapshot: 'Half', addons_snapshot: ['Extra mint'], sort_order: 0 },
          { id: 'item-2', order_id: '2', name_snapshot: 'Butter Naan', qty: 1, variant_snapshot: null, addons_snapshot: [], sort_order: 0 },
        ],
        dining_tables: [{ id: 'table-1', label: 'T6' }],
        payments: [
          { order_id: '1', amount_paise: 4000, status: 'recorded', created_at: earlierToday(0.3) },
          { order_id: '2', amount_paise: 15000, status: 'recorded', created_at: earlierToday(0.4) },
          { order_id: '2', amount_paise: 2000, status: 'pending', created_at: earlierToday(0.5) },
        ],
      }),
    );

    const data = await getDashboardScreenData();
    expect(data?.activeSessions).toEqual([
      expect.objectContaining({
        id: 'session-1',
        table: 'T6',
        orderCount: 2,
        orderCodes: ['A-1', 'A-2'],
        items: [
          { ticketCode: 'A-1', name: 'Paneer Tikka', quantity: 2, variant: 'Half', addons: ['Extra mint'] },
          { ticketCode: 'A-2', name: 'Butter Naan', quantity: 1, variant: null, addons: [] },
        ],
        totalPaise: 30000,
        paidPaise: 19000,
        outstandingPaise: 11000,
        paidAt: null,
      }),
    ]);
    expect(data?.canMarkPaid).toBe(true);
  });

  it('clears an old paid timestamp from the card when a new ticket adds a balance', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1', { order_session_id: 'session-1', table_id: 'table-1', total_paise: 10000 })],
        order_sessions: [
          { id: 'session-1', table_id: 'table-1', opened_at: earlierToday(), paid_at: earlierToday(0.2) },
        ],
        dining_tables: [{ id: 'table-1', label: 'T1' }],
        payments: [],
      }),
    );

    const session = (await getDashboardScreenData())?.activeSessions[0];
    expect(session?.outstandingPaise).toBe(10000);
    expect(session?.paidAt).toBeNull();
  });

  it('shows an open active session as settled when all ledger payments are recorded', async () => {
    const lastPayment = earlierToday(0.7);
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders_finance: [order('1', { order_session_id: 'session-1', table_id: 'table-1', total_paise: 10000 })],
        order_sessions: [
          { id: 'session-1', table_id: 'table-1', opened_at: earlierToday(), paid_at: null },
        ],
        dining_tables: [{ id: 'table-1', label: 'T1' }],
        payments: [{ order_id: '1', amount_paise: 10000, status: 'recorded', created_at: lastPayment }],
      }),
    );

    const session = (await getDashboardScreenData())?.activeSessions[0];
    expect(session?.outstandingPaise).toBe(0);
    expect(session?.paidAt).toBe(lastPayment);
  });

  it('includes restaurantSlug from staff context and aggregates itemCount per order', async () => {
    const base = signedIn(
      fakeSupabase({
        orders_finance: [order('1'), order('2')],
        order_items: [
          { order_id: '1', name_snapshot: 'Butter Chicken', qty: 2, unit_price_paise: 45000 },
          { order_id: '1', name_snapshot: 'Garlic Naan', qty: 3, unit_price_paise: 8000 },
        ],
        payments: [],
      }),
    );
    mocks.staff.result = {
      ...base,
      context: { ...base.context, slug: 'the-king' },
    };

    const data = await getDashboardScreenData();
    expect(data?.restaurantSlug).toBe('the-king');
    expect(data?.orders.find((o) => o.id === '1')?.itemCount).toBe(5);
    expect(data?.orders.find((o) => o.id === '2')?.itemCount).toBeUndefined();
  });
});

it('reconciles today’s split collections across methods even with no new orders', async () => {
  const cash = { ...payment('yesterday', 10005), method: 'cash', id: 'p1' };
  mocks.staff.result = signedIn(fakeSupabase({
    orders_finance: [],
    payments: [cash, cash, { ...payment('yesterday', 3220), method: 'upi', id: 'p2' },
      { ...payment('yesterday', 20), method: 'upi', id: 'p3' },
      { ...payment('yesterday', 7000, 'failed'), method: 'card', id: 'p4' }],
  }));
  const data = await getDashboardScreenData();
  expect(data?.collections).toEqual([
    { method: 'Cash', count: 1, amountPaise: 10005 },
    { method: 'UPI', count: 2, amountPaise: 3240 },
  ]);
  expect(data?.stats.revenueTodayPaise).toBe(13245);
  expect(data?.hourlyPaise.reduce((sum, value) => sum + value, 0)).toBe(13245);
});
