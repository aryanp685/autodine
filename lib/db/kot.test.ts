import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import {
  getKotPrintPageData,
  getKotScreenData,
  loadOrderKots,
  loadPendingAutoPrintKots,
} from './kot';
import { KOT_PENDING_AUTO_PRINT_BATCH_LIMIT } from '@/lib/kot';

type Row = Record<string, unknown>;
type DbResponse = { data: Row[] | null; error: { code?: string; message: string } | null };

const RESTAURANT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORDER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function id(n: number): string {
  return `10000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

function ticketRow(n: number, orderId = ORDER_ID): Row {
  return {
    id: id(n),
    restaurant_id: RESTAURANT_ID,
    order_id: orderId,
    order_session_id: null,
    service_date: '2026-12-04',
    kot_number: n,
    split_suffix: '',
    kot_code: `KOT-${String(n).padStart(3, '0')}`,
    station_key: 'kitchen',
    ticket_type: 'new',
    order_code_snapshot: `ORD-${n}`,
    table_label_snapshot: 'T1',
    order_channel_snapshot: 'dine_in',
    customer_note_snapshot: null,
    print_count: 0,
    last_printed_at: null,
    last_printed_by: null,
    last_printer_name: null,
    auto_print_status: 'pending',
    auto_print_claimed_at: null,
    auto_print_claimed_by: null,
    auto_print_error: null,
    created_at: new Date(Date.UTC(2026, 11, 4, 12, 0, n)).toISOString(),
    updated_at: new Date(Date.UTC(2026, 11, 4, 12, 0, n)).toISOString(),
  };
}

function itemRow(n: number): Row {
  return {
    id: `30000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`,
    ticket_id: id(n),
    order_id: ORDER_ID,
    restaurant_id: RESTAURANT_ID,
    order_item_id: null,
    line_key: `line-${n}`,
    station_key: 'kitchen',
    name_snapshot: `Dish ${n}`,
    variant_snapshot: null,
    addons_snapshot: [],
    is_veg: true,
    qty_delta: 1,
    sort_order: n,
    created_at: new Date(Date.UTC(2026, 11, 4, 12, 0, n)).toISOString(),
  };
}

function fakeSupabase(
  responses: Record<string, DbResponse>,
  rpcResponse: { data: unknown; error: { code?: string; message: string } | null } = {
    data: { created: 0 },
    error: null,
  },
) {
  const calls: string[] = [];
  const filters: string[] = [];
  const limits: number[] = [];
  const from = (table: string) => {
    calls.push(table);
    const response = responses[table] ?? { data: [], error: null };
    let range: [number, number] | null = null;
    let limit: number | null = null;
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.in = () => chain;
    chain.gte = () => chain;
    chain.or = (filter: string) => {
      filters.push(filter);
      return chain;
    };
    chain.order = () => chain;
    chain.limit = (size: number) => {
      limit = size;
      limits.push(size);
      return chain;
    };
    chain.range = (fromIndex: number, toIndex: number) => {
      range = [fromIndex, toIndex];
      return chain;
    };
    chain.maybeSingle = () => Promise.resolve({
      data: response.data?.[0] ?? null,
      error: response.error,
    });
    chain.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
      const rows = response.data ?? [];
      const start = range?.[0] ?? 0;
      const end = range?.[1] ?? rows.length - 1;
      const sliced = rows.slice(start, end + 1);
      return Promise.resolve({
        data: response.error ? null : limit == null ? sliced : sliced.slice(0, limit),
        error: response.error,
      }).then(resolve, reject);
    };
    return chain;
  };
  const rpc = () => Promise.resolve(rpcResponse);
  return { from, rpc, calls, filters, limits } as never as {
    from: typeof from;
    rpc: typeof rpc;
    calls: string[];
    filters: string[];
    limits: number[];
  };
}

function signedIn(supabase: unknown, role = 'owner') {
  return {
    ok: true as const,
    context: {
      supabase,
      restaurantId: RESTAURANT_ID,
      restaurantName: 'Saffron & Smoke',
      timezone: 'Asia/Kolkata',
      role,
    },
  };
}

beforeEach(() => {
  mocks.staff.result = null;
});

describe('KOT data reads', () => {
  it('fails the board closed when ticket-item hydration fails', async () => {
    const supabase = fakeSupabase({
      restaurant_printers: { data: [], error: null },
      kitchen_tickets: { data: [ticketRow(1)], error: null },
      kitchen_ticket_items: {
        data: null,
        error: { code: '08006', message: 'connection reset' },
      },
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getKotScreenData();

    expect(data.failed).toBe(true);
    expect(data.tickets).toEqual([]);
  });

  it('treats a ticket header with no immutable item lines as an incomplete read', async () => {
    const supabase = fakeSupabase({
      restaurant_printers: { data: [], error: null },
      kitchen_tickets: { data: [ticketRow(1)], error: null },
      kitchen_ticket_items: { data: [], error: null },
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getKotScreenData();

    expect(data.failed).toBe(true);
    expect(data.tickets).toEqual([]);
  });

  it('filters active print claims before applying the bounded 25-ticket auto-print page', async () => {
    const rowCount = KOT_PENDING_AUTO_PRINT_BATCH_LIMIT + 1;
    const headers = Array.from({ length: rowCount }, (_, index) => ticketRow(index + 1));
    const items = Array.from({ length: rowCount }, (_, index) => itemRow(index + 1));
    const supabase = fakeSupabase({
      kitchen_tickets: { data: headers, error: null },
      kitchen_ticket_items: { data: items, error: null },
    });

    const tickets = await loadPendingAutoPrintKots(
      supabase as never,
      RESTAURANT_ID,
      'Asia/Kolkata',
      'Saffron & Smoke',
    );

    expect(tickets).toHaveLength(KOT_PENDING_AUTO_PRINT_BATCH_LIMIT);
    expect(supabase.limits).toContain(KOT_PENDING_AUTO_PRINT_BATCH_LIMIT);
    expect(supabase.filters[0]).toContain('auto_print_status.eq.pending');
    expect(supabase.filters[0]).toContain('auto_print_claimed_at.lt.');
  });

  it('surfaces a failed pending-ticket read so auto-print polling can pause', async () => {
    const supabase = fakeSupabase({
      kitchen_tickets: { data: null, error: { code: '08006', message: 'connection reset' } },
    });

    await expect(
      loadPendingAutoPrintKots(
        supabase as never,
        RESTAURANT_ID,
        'Asia/Kolkata',
        'Saffron & Smoke',
      ),
    ).rejects.toThrow(/could not load pending kots/i);
  });

  it('loads every ticket for today instead of silently stopping at 120', async () => {
    const headers = Array.from({ length: 121 }, (_, index) => ticketRow(index + 1));
    const items = Array.from({ length: 121 }, (_, index) => itemRow(index + 1));
    const supabase = fakeSupabase({
      restaurant_printers: { data: [], error: null },
      kitchen_tickets: { data: headers, error: null },
      kitchen_ticket_items: { data: items, error: null },
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getKotScreenData({ day: 'today' });

    expect(data.failed).toBeUndefined();
    expect(data.tickets).toHaveLength(121);
    expect(data.tickets[0]?.kotCode).toBe('KOT-121');
    expect(data.tickets.at(-1)?.kotCode).toBe('KOT-001');
    expect(supabase.calls.filter((table) => table === 'kitchen_tickets')).toHaveLength(1);
  });

  it('does not call a failed ensure RPC a healthy empty KOT result', async () => {
    const supabase = fakeSupabase(
      {
        kitchen_tickets: { data: [], error: null },
        kitchen_ticket_items: { data: [], error: null },
      },
      { data: null, error: { code: '08006', message: 'database unavailable' } },
    );

    await expect(
      loadOrderKots(
        supabase as never,
        RESTAURANT_ID,
        ORDER_ID,
        'Asia/Kolkata',
        'Saffron & Smoke',
        { ensure: true },
      ),
    ).rejects.toThrow(/could not prepare kot tickets/i);
    expect(supabase.calls).not.toContain('kitchen_tickets');
  });

  it('limits an order browser fallback to the requested ticket IDs', async () => {
    const supabase = fakeSupabase({
      restaurant_printers: { data: [], error: null },
      kitchen_tickets: {
        data: [ticketRow(1), ticketRow(2)],
        error: null,
      },
      kitchen_ticket_items: {
        data: [itemRow(1), itemRow(2)],
        error: null,
      },
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getKotPrintPageData(ORDER_ID, 'order', { ticketIds: [id(2)] });

    expect(data.failed).toBeUndefined();
    expect(data.tickets.map((ticket) => ticket.id)).toEqual([id(2)]);
  });

  it('marks a failed item-hydration read on a single slip as unavailable', async () => {
    const supabase = fakeSupabase({
      restaurant_printers: { data: [], error: null },
      kitchen_tickets: { data: [ticketRow(1)], error: null },
      kitchen_ticket_items: {
        data: null,
        error: { code: '08006', message: 'connection reset' },
      },
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getKotPrintPageData(id(1), 'ticket');

    expect(data.failed).toBe(true);
    expect(data.tickets).toEqual([]);
  });

  it('marks an ensure failure on the slip route as unavailable, not not-found', async () => {
    const supabase = fakeSupabase(
      { restaurant_printers: { data: [], error: null } },
      { data: null, error: { code: '08006', message: 'database unavailable' } },
    );
    mocks.staff.result = signedIn(supabase);

    const data = await getKotPrintPageData(ORDER_ID, 'order');

    expect(data.failed).toBe(true);
    expect(data.tickets).toEqual([]);
  });

  it('does not claim there are no paired printers when that read failed', async () => {
    const supabase = fakeSupabase({
      restaurant_printers: { data: null, error: { code: '08006', message: 'connection reset' } },
      kitchen_tickets: { data: [], error: null },
      kitchen_ticket_items: { data: [], error: null },
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getKotScreenData();

    expect(data.printers).toEqual([]);
    expect(data.printerUnavailable).toBe(true);
  });
});
