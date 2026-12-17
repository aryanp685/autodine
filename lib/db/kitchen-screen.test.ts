import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The chainable supabase client is mocked rather than the network.
 *
 * These tests cover the mapping from database rows to board tickets, which is
 * where the money unit, the table join and the age maths can go wrong. They
 * deliberately do NOT cover SQL semantics -- the cancelled filter and the time
 * window are enforced by Postgres and can only be verified against a real
 * database, which this sandbox does not have.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  orderWindowFilters: [] as string[],
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
  // Mirrors the database: orders_staff_update names these three roles. The
  // loader reads it to decide whether to offer the move buttons.
  KITCHEN_ROLES: ['owner', 'manager', 'kitchen'],
}));

import { getKitchenScreenData } from './kitchen-screen';

type Row = Record<string, unknown>;

/**
 * A thenable chain: every builder method returns the same object and awaiting
 * it yields the rows registered for that table. Close enough to supabase-js's
 * PostgrestFilterBuilder for the shapes these queries use.
 */
function fakeSupabase(rows: Record<string, Row[]>, writable: boolean | 'error' = true) {
  const from = (table: string) => {
    let data = rows[table] ?? [];
    // Not annotated as PromiseLike on purpose: the real client's generics
    // cannot be satisfied by a hand-rolled mock, and the object is returned
    // as `never` anyway. `await` and Promise.all only need .then to exist.
    const chain = {
      select: () => chain,
      eq: (field: string, value: string) => {
        if (table === 'orders' && field === 'prep_status' && value === 'cancelled') data = rows.cancellations ?? [];
        return chain;
      },
      neq: () => chain,
      gte: () => chain,
      or: (filter: string) => {
        if (table === 'orders') mocks.orderWindowFilters.push(filter);
        return chain;
      },
      in: () => chain,
      order: () => chain,
      range: (from: number, to: number) => { data = data.slice(from, to + 1); return chain; },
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
  // restaurant_can_write is the other half of the update policy. True by
  // default; a test passes false for a read-only plan, or 'error' to simulate
  // the read itself failing.
  const rpc = () =>
    writable === 'error'
      ? Promise.resolve({ data: null, error: { message: 'network' } })
      : Promise.resolve({ data: writable, error: null });

  return { from, rpc } as never;
}

function signedIn(supabase: unknown, role = 'kitchen') {
  return {
    ok: true as const,
    context: { supabase, restaurantId: 'r-1', restaurantName: 'Saffron & Smoke', role },
  };
}

const NOW = Date.now();
const iso = (minsAgo: number) => new Date(NOW - minsAgo * 60_000).toISOString();

beforeEach(() => {
  mocks.staff.result = null;
  mocks.orderWindowFilters.length = 0;
});

describe('getKitchenScreenData', () => {
  it('returns null when Supabase is unconfigured, so the screen uses demo data', async () => {
    mocks.staff.result = { ok: false, reason: 'unconfigured' };
    expect(await getKitchenScreenData()).toBeNull();
  });

  it('returns an EMPTY board when signed out — never the demo tickets', async () => {
    // The regression this guards: falling back to demo data for a logged-out
    // user makes six fictional tickets look like the restaurant's real board.
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    const data = await getKitchenScreenData();
    expect(data).not.toBeNull();
    expect(data?.tickets).toEqual([]);
  });

  it('returns an empty board when the user belongs to no restaurant', async () => {
    mocks.staff.result = { ok: false, reason: 'no-membership' };
    expect((await getKitchenScreenData())?.tickets).toEqual([]);
  });

  it('reports WHY it is blocked, so the screen can prompt instead of looking empty', async () => {
    // A blank board reads as "quiet service". These two states must be
    // distinguishable or a signed-out cook waits for orders that cannot come.
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    expect((await getKitchenScreenData())?.blocked).toBe('signed-out');

    mocks.staff.result = { ok: false, reason: 'no-membership' };
    expect((await getKitchenScreenData())?.blocked).toBe('no-membership');
  });

  it('leaves blocked unset when a real board loads, even an empty one', async () => {
    mocks.staff.result = signedIn(fakeSupabase({ orders: [], order_items: [] }));
    const data = await getKitchenScreenData();
    expect(data?.tickets).toEqual([]);
    expect(data?.blocked).toBeUndefined();
  });

  it('does not return order amounts or payment state to the kitchen projection', async () => {
    // Include restricted values in the mock row to prove the mapper never
    // forwards them, independently of the database column grants.
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-1',
            code: 'A-1042',
            table_id: null,
            customer_note: null,
            prep_status: 'new',
            payment_status: 'pending',
            total_paise: 77_600,
            placed_at: iso(4),
          },
        ],
        order_items: [],
      })
    );

    const ticket = (await getKitchenScreenData())?.tickets[0];
    expect(ticket).toBeTruthy();
    expect(ticket).not.toHaveProperty('payment');
    expect(ticket).not.toHaveProperty('total');
  });

  it('joins the table label and falls back to Takeaway', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-1',
            code: 'A-1',
            table_id: 't-7',
            customer_note: null,
            prep_status: 'new',
            payment_status: 'paid',
            total_paise: 100,
            placed_at: iso(1),
          },
          {
            id: 'o-2',
            code: 'A-2',
            table_id: null,
            customer_note: null,
            prep_status: 'new',
            payment_status: 'paid',
            total_paise: 100,
            placed_at: iso(1),
          },
        ],
        order_items: [],
        dining_tables: [{ id: 't-7', label: 'T7' }],
      })
    );

    const tickets = (await getKitchenScreenData())?.tickets ?? [];
    expect(tickets.find((t) => t.code === 'A-1')?.table).toBe('T7');
    expect(tickets.find((t) => t.code === 'A-2')?.table).toBe('Takeaway');
  });

  it('computes age in minutes from placed_at', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-1',
            code: 'A-1',
            table_id: null,
            customer_note: null,
            prep_status: 'new',
            payment_status: 'paid',
            total_paise: 100,
            placed_at: iso(23),
          },
        ],
        order_items: [],
      })
    );

    // 23 minutes is past the 20-minute "late" threshold the board colours by.
    expect((await getKitchenScreenData())?.tickets[0].ageMin).toBe(23);
  });

  it('keeps old active tickets on the kitchen board while bounding served history', async () => {
    const oldActiveOrder = {
      id: 'o-old',
      code: 'A-OLD',
      table_id: null,
      customer_note: null,
      prep_status: 'preparing',
      placed_at: iso(10 * 60),
    };
    mocks.staff.result = signedIn(fakeSupabase({ orders: [oldActiveOrder], order_items: [] }));

    const data = await getKitchenScreenData();

    expect(data?.tickets.map((ticket) => ticket.code)).toContain('A-OLD');
    expect(mocks.orderWindowFilters[0]).toContain('prep_status.neq.served,placed_at.gte.');
  });

  it('uses order-time item details instead of a mutable menu pronunciation', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-1',
            code: 'A-1',
            table_id: null,
            customer_note: null,
            prep_status: 'new',
            payment_status: 'paid',
            total_paise: 100,
            placed_at: iso(1),
          },
        ],
        order_items: [
          {
            order_id: 'o-1',
            item_id: 'item-1',
            qty: 2,
            name_snapshot: 'Butter Naan',
            variant_snapshot: 'Regular',
            addons_snapshot: ['Butter', 'Garlic'],
            is_veg: true,
            sort_order: 0,
          },
        ],
        // A later menu edit must not rewrite this persisted order's wording.
        items: [{ id: 'item-1', spoken_name: 'changed menu pronunciation' }],
      })
    );

    const items = (await getKitchenScreenData())?.tickets[0].items ?? [];
    expect(items[0]).toEqual({
      qty: 2,
      name: 'Butter Naan',
      // `detail` is what the voice reads: portion first, then every add-on.
      detail: 'Regular · Butter · Garlic',
      // The same facts, split for the ticket card: the portion qualifies the
      // dish, the add-ons are tags pinned to it.
      portion: 'Regular',
      addons: ['Butter', 'Garlic'],
      veg: true,
    });
  });

  it('omits detail entirely when there is no variant or addons', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-1',
            code: 'A-1',
            table_id: null,
            customer_note: null,
            prep_status: 'new',
            payment_status: 'paid',
            total_paise: 100,
            placed_at: iso(1),
          },
        ],
        order_items: [
          {
            order_id: 'o-1',
            qty: 1,
            name_snapshot: 'Mango Lassi',
            variant_snapshot: null,
            addons_snapshot: [],
            is_veg: true,
            sort_order: 0,
          },
        ],
      })
    );

    const items = (await getKitchenScreenData())?.tickets[0].items ?? [];
    // undefined, not '' — an empty string would render a dangling ' · '.
    expect(items[0].detail).toBeUndefined();
  });

  it('keeps held-table summaries free of per-order amounts', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-1',
            code: 'A-1',
            table_id: 't-1',
            table_session_id: 'ts-1',
            customer_note: null,
            prep_status: 'new',
            payment_status: 'pending',
            total_paise: 100,
            hold_required: true,
            confirmed_at: null,
            placed_at: iso(1),
          },
        ],
        order_items: [],
        dining_tables: [{ id: 't-1', label: 'T1' }],
      })
    );

    const heldOrder = (await getKitchenScreenData())?.held?.[0]?.orders[0];
    expect(heldOrder).toEqual({ id: 'o-1', code: 'A-1' });
    expect(heldOrder).not.toHaveProperty('total');
  });

  it('keeps the order UUID so the advance button can target it', async () => {
    mocks.staff.result = signedIn(
      fakeSupabase({
        orders: [
          {
            id: 'o-99',
            code: 'A-1',
            table_id: null,
            customer_note: 'Ring the bell',
            prep_status: 'new',
            payment_status: 'paid',
            total_paise: 100,
            placed_at: iso(1),
          },
        ],
        order_items: [],
      })
    );

    const ticket = (await getKitchenScreenData())?.tickets[0];
    expect(ticket?.id).toBe('o-99');
    expect(ticket?.note).toBe('Ring the bell');
  });

  it('draws one card when the same order row is read twice', async () => {
    // Offset paging over a changing table can hand the same row back on two
    // pages. Two cards for one order make every action on it ambiguous, and
    // the live board showed exactly that.
    const order = {
      id: 'o-dup',
      code: 'PU-DUP1',
      table_id: null,
      customer_note: null,
      prep_status: 'new',
      placed_at: iso(1),
    };
    mocks.staff.result = signedIn(
      fakeSupabase({ orders: [order, { ...order }], order_items: [] })
    );

    const tickets = (await getKitchenScreenData())?.tickets ?? [];
    expect(tickets).toHaveLength(1);
    expect(tickets[0]?.id).toBe('o-dup');
  });

  /* --------------------------------------------------------- who may write
     The board must not offer a button the database will refuse, and it must
     explain the refusal in words the person reading the screen can act on.
     These three cases are the whole permission story. */

  it('lets owner, manager and kitchen move tickets', async () => {
    for (const role of ['owner', 'manager', 'kitchen'] as const) {
      mocks.staff.result = signedIn(fakeSupabase({ orders: [], order_items: [] }), role);
      const data = await getKitchenScreenData();
      expect(data?.canAdvance, role).toBe(true);
      expect(data?.cannotAdvance, role).toBeUndefined();
    }
  });

  it('lets a cashier watch the board but not move tickets', async () => {
    mocks.staff.result = signedIn(fakeSupabase({ orders: [], order_items: [] }), 'cashier');
    const data = await getKitchenScreenData();
    expect(data?.canAdvance).toBe(false);
    expect(data?.cannotAdvance).toBe('role');
    expect(data?.role).toBe('cashier');
    // Still a real board: the tickets are visible, only the controls are gone.
    expect(data?.tickets).toEqual([]);
    expect(data?.blocked).toBeUndefined();
  });

  it('turns the board read-only when the restaurant cannot write', async () => {
    // A trial that ended with no plan fails the second half of the update
    // policy. The role is fine, the plan is not, and the two need different
    // sentences on screen.
    mocks.staff.result = signedIn(fakeSupabase({ orders: [], order_items: [] }, false), 'owner');
    const data = await getKitchenScreenData();
    expect(data?.canAdvance).toBe(false);
    expect(data?.cannotAdvance).toBe('plan');
  });

  it('does not hide the controls because the write check itself failed', async () => {
    // A transient error reading the write state must not make a working board
    // look read-only: the write path reports what the database actually says.
    mocks.staff.result = signedIn(fakeSupabase({ orders: [], order_items: [] }, 'error'), 'owner');
    expect((await getKitchenScreenData())?.canAdvance).toBe(true);
  });
});

describe('P5 kitchen announcements and waiter calls', () => {
  it('maps the persisted kitchen voice outcome without changing order state', async () => {
    mocks.staff.result = signedIn(fakeSupabase({
      orders: [{
        id: 'order-voice',
        code: 'A-1',
        table_id: null,
        customer_note: null,
        prep_status: 'new',
        payment_status: 'paid',
        total_paise: 100,
        placed_at: iso(1),
        kitchen_announcement_status: 'failed',
        kitchen_announcement_at: iso(1),
        kitchen_announcement_error: 'No Hindi voice is available',
      }],
      order_items: [],
    }));

    const ticket = (await getKitchenScreenData())?.tickets[0];
    expect(ticket).toMatchObject({
      state: 'new',
      announcementStatus: 'failed',
      announcementError: 'No Hindi voice is available',
    });
  });

  it('maps active service calls with their saved announcement outcome', async () => {
    mocks.staff.result = signedIn(fakeSupabase({
      orders: [],
      order_items: [],
      table_waiter_calls: [{
        id: 'call-1',
        table_label_snapshot: 'T4',
        created_at: iso(1),
        announcement_status: 'announced',
        announcement_error: null,
      }],
    }));

    expect((await getKitchenScreenData())?.waiterCalls).toEqual([{
      id: 'call-1',
      table: 'T4',
      createdAt: iso(1),
      announcementStatus: 'announced',
      announcementError: null,
    }]);
  });
});

it('removes a ticket cancelled between reads even when the cancellation is on the second page', async () => {
  const cancellations = Array.from({ length: 501 }, (_, i) => ({
    id: String(i), updated_at: iso(1), table_id: null,
  }));
  mocks.staff.result = signedIn(fakeSupabase({
    orders: [{ id: '500', code: 'A500', prep_status: 'new', placed_at: iso(5), table_id: null }],
    cancellations: [...cancellations, cancellations[500]],
  }));
  const board = await getKitchenScreenData();
  expect(board?.tickets).toHaveLength(0);
  expect(board?.cancelled).toHaveLength(501);
  expect(board?.cancelled.at(-1)?.id).toBe('500');
});

it('starts independent outlet reads while the write check is still pending', async () => {
  const client = fakeSupabase({}) as { from: (table: string) => unknown; rpc: () => unknown };
  const from = vi.spyOn(client, 'from');
  let finish!: () => void;
  client.rpc = () => new Promise(resolve => {
    finish = () => resolve({ data: true, error: null });
  });
  mocks.staff.result = signedIn(client);
  const pending = getKitchenScreenData();
  await Promise.resolve();
  const started = from.mock.calls.map(([table]) => table);
  finish();
  await pending;
  expect(started.filter(table => table === 'orders')).toHaveLength(2);
  expect(started).toContain('table_waiter_calls');
});
