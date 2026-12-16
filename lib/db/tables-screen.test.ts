import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The chainable supabase client is mocked rather than the network. The four
 * reads (tables, live QR codes, order activity, verification code) and the
 * status mapping built on them are the logic under test here; the SQL filters
 * themselves (restaurant scoping, revoked_at) are enforced by Postgres and
 * covered by the database integration suite.
 */

type Row = Record<string, unknown>;

const mocks = vi.hoisted(() => ({
  staff: { value: null as unknown },
  qr: { svg: '<svg/>' as string | null },
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
}));

vi.mock('./staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.value),
}));

vi.mock('../qr', () => ({
  siteOrigin: () => Promise.resolve('https://new-alpha-five-43.vercel.app'),
  tableScanUrl: (origin: string, token: string) => `${origin}/join?t=${token}`,
  qrSvg: () => Promise.resolve(mocks.qr.svg),
}));

import { getTablesScreenData } from './tables-screen';

/** Minimal chainable builder for table reads, the saved mode, and activity RPCs. */
function fakeSupabase(rows: Record<string, Row[]>, rpc: Record<string, { data: unknown; error: unknown }>) {
  const respond = (key: string) => ({ data: rows[key] ?? [], error: null });
  return {
    from: (table: string) => {
      if (table === 'restaurants') {
        const query = {
          maybeSingle: () => Promise.resolve({
            data: rows.restaurants?.[0] ?? { guest_verification_mode: 'code' },
            error: null,
          }),
          eq: () => query,
          select: () => query,
        };
        return query;
      }
      return {
        select: () => {
          const query = {
            is: () => query,
            order: () => query,
            then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
              Promise.resolve(respond(table)).then(resolve, reject),
          };
          return { eq: () => query };
        },
      };
    },
    rpc: (fn: string, args: Record<string, unknown> = {}) => {
      mocks.rpcCalls.push({ fn, args });
      const key =
        fn === 'table_order_activity' && !('p_timezone' in args)
          ? 'table_order_activity_legacy'
          : fn;
      return Promise.resolve(rpc[key] ?? rpc[fn] ?? { data: null, error: null });
    },
  };
}

const staffOk = (supabase: unknown) => ({
  ok: true as const,
  context: {
    supabase,
    restaurantId: 'r-1',
    restaurantName: 'Saffron & Smoke',
    timezone: 'America/Los_Angeles',
  },
});

beforeEach(() => {
  mocks.staff.value = null;
  mocks.qr.svg = '<svg/>';
  mocks.rpcCalls = [];
});

describe('getTablesScreenData', () => {
  it('returns null when Supabase is unconfigured', async () => {
    mocks.staff.value = { ok: false, reason: 'unconfigured' };
    await expect(getTablesScreenData()).resolves.toBeNull();
  });

  it('reports signed-out and no-membership as blocked, not as an error', async () => {
    mocks.staff.value = { ok: false, reason: 'signed-out' };
    await expect(getTablesScreenData()).resolves.toMatchObject({ blocked: 'signed-out' });
    mocks.staff.value = { ok: false, reason: 'no-membership' };
    await expect(getTablesScreenData()).resolves.toMatchObject({ blocked: 'no-membership' });
  });

  it('maps a live-code table to active and a switched-off table to disabled', async () => {
    const supabase = fakeSupabase(
      {
        dining_tables: [
          { id: 't-1', label: 'T1', seats: 4, is_active: true },
          { id: 't-2', label: 'T2', seats: 2, is_active: false },
        ],
        table_qr_codes: [{ id: 'q-1', table_id: 't-1', public_token: 'abc123', created_at: '2026-11-01T00:00:00Z' }],
      },
      {
        table_order_activity: { data: [{ table_id: 't-1', order_count: 3, last_order_at: '2026-11-22T10:00:00Z' }], error: null },
      },
    );
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();
    expect(data?.restaurantName).toBe('Saffron & Smoke');
    expect(data?.timezone).toBe('America/Los_Angeles');
    expect(data?.guestVerificationMode).toBe('code');
    const [t1, t2] = data?.tables ?? [];
    expect(t1?.qr).toBe('active');
    expect(t1?.token).toBe('abc123');
    expect(t1?.scanUrl).toBe('https://new-alpha-five-43.vercel.app/join?t=abc123');
    expect(t1?.ordersToday).toBe(3);
    expect(t1?.lastOrder).not.toBe('—');
    expect(mocks.rpcCalls).toContainEqual({
      fn: 'table_order_activity',
      args: { p_restaurant_id: 'r-1', p_timezone: 'America/Los_Angeles' },
    });
    expect(t1?.qrSvg).toBe('<svg/>');
    expect(t2?.qr).toBe('disabled');
    expect(t2?.token ?? null).toBeNull();
  });

  it('loads table QR management when only the legacy activity RPC is installed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const supabase = fakeSupabase(
      {
        dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
        table_qr_codes: [{ id: 'q-1', table_id: 't-1', public_token: 'tok', created_at: null }],
      },
      {
        table_order_activity: {
          data: null,
          error: {
            code: 'PGRST202',
            message: 'Could not find the function public.table_order_activity(p_restaurant_id, p_timezone) in the schema cache',
          },
        },
        table_order_activity_legacy: {
          data: [{ table_id: 't-1', order_count: 87, last_order_at: '2026-11-22T10:00:00Z' }],
          error: null,
        },
      },
    );
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();

    expect(data?.tables).toHaveLength(1);
    expect(data?.tables[0]).toMatchObject({
      qr: 'active',
      token: 'tok',
      ordersToday: null,
    });
    expect(data?.tables[0]?.lastOrder).not.toBe('—');
    expect(data?.activityWarning).toMatch(/order totals are unavailable/i);
    expect(mocks.rpcCalls).toEqual([
      {
        fn: 'table_order_activity',
        args: { p_restaurant_id: 'r-1', p_timezone: 'America/Los_Angeles' },
      },
      {
        fn: 'table_order_activity',
        args: { p_restaurant_id: 'r-1' },
      },
      {
        fn: 'current_verification_code',
        args: { p_restaurant_id: 'r-1' },
      },
    ]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('keeps unexpected activity errors fatal rather than hiding a real failure', async () => {
    const supabase = fakeSupabase(
      {
        dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
        table_qr_codes: [],
      },
      {
        table_order_activity: {
          data: null,
          error: { code: '42501', message: 'permission denied' },
        },
      },
    );
    mocks.staff.value = staffOk(supabase);

    await expect(getTablesScreenData()).rejects.toThrow('Could not load orders: permission denied');
    expect(mocks.rpcCalls.filter(({ fn }) => fn === 'table_order_activity')).toHaveLength(1);
  });

  it('still renders the floor when neither activity RPC is available', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const supabase = fakeSupabase(
      {
        dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
        table_qr_codes: [{ id: 'q-1', table_id: 't-1', public_token: 'tok', created_at: null }],
      },
      {
        table_order_activity: {
          data: null,
          error: { code: 'PGRST202', message: 'Could not find the function table_order_activity in the schema cache' },
        },
      },
    );
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();

    expect(data?.tables[0]?.qr).toBe('active');
    expect(data?.tables[0]?.ordersToday).toBeNull();
    expect(data?.activityWarning).toBeTruthy();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('does not fetch or show a six-digit code in scan mode', async () => {
    const supabase = fakeSupabase(
      {
        restaurants: [{ guest_verification_mode: 'scan' }],
        dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
        table_qr_codes: [{ id: 'q-1', table_id: 't-1', public_token: 'tok', created_at: null }],
      },
      {
        table_order_activity: { data: [], error: null },
        current_verification_code: { data: { code: '123456' }, error: null },
      },
    );
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();

    expect(data?.guestVerificationMode).toBe('scan');
    expect(data?.verification ?? null).toBeNull();
    expect(mocks.rpcCalls.map(({ fn }) => fn)).not.toContain('current_verification_code');
  });

  it('labels an active table with no live code as no-code, not revoked', async () => {
    const supabase = fakeSupabase(
      {
        dining_tables: [{ id: 't-9', label: 'T9', seats: 6, is_active: true }],
        table_qr_codes: [],
      },
      {},
    );
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();
    expect(data?.tables[0]?.qr).toBe('no-code');
    expect(data?.tables[0]?.ordersToday).toBe(0);
  });

  it('still loads the floor when the database has no sort_order column yet', async () => {
    // The hosted build once selected sort_order before its migration was
    // applied, and the whole screen 500'd. A missing column must fall back to
    // the label order, not take the page down.
    const rows: Record<string, Row[]> = {
      dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
      table_qr_codes: [],
    };
    const supabase = {
      from: (table: string) => {
        if (table === 'restaurants') {
          const query = {
            maybeSingle: () => Promise.resolve({ data: { guest_verification_mode: 'code' }, error: null }),
            eq: () => query,
            select: () => query,
          };
          return query;
        }
        return {
          select: (columns: string) => {
            const missingColumn = table === 'dining_tables' && columns.includes('sort_order');
            const result = missingColumn
              ? { data: null, error: { code: '42703', message: 'column dining_tables.sort_order does not exist' } }
              : { data: rows[table] ?? [], error: null };
            const chain = {
              order: () => chain,
              is: () => chain,
              then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
                Promise.resolve(result).then(resolve, reject),
            };
            return { eq: () => chain };
          },
        };
      },
      rpc: () => Promise.resolve({ data: null, error: null }),
    };
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();
    expect(data?.tables.map((t) => t.code)).toEqual(['T1']);
  });

  it('still shows the floor plan when only the verification-code read fails', async () => {
    const supabase = fakeSupabase(
      {
        dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
        table_qr_codes: [{ id: 'q-1', table_id: 't-1', public_token: 'tok', created_at: null }],
      },
      {
        table_order_activity: { data: [], error: null },
        current_verification_code: { data: null, error: { message: 'permission denied' } },
      },
    );
    mocks.staff.value = staffOk(supabase);

    const data = await getTablesScreenData();
    expect(data?.tables).toHaveLength(1);
    expect(data?.verification ?? null).toBeNull();
    expect(data?.verificationError).toBeTruthy();
  });

  it('throws on a real tables read failure instead of rendering an empty room', async () => {
    const supabase = {
      from: (table: string) => {
        if (table === 'restaurants') {
          const query = {
            maybeSingle: () => Promise.resolve({ data: { guest_verification_mode: 'code' }, error: null }),
            eq: () => query,
            select: () => query,
          };
          return query;
        }
        return {
          select: () => {
            const result = table === 'dining_tables'
              ? { data: [], error: { message: 'connection reset' } }
              : { data: [], error: null };
            const query = {
              is: () => query,
              order: () => query,
              then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
                Promise.resolve(result).then(resolve, reject),
            };
            return { eq: () => query };
          },
        };
      },
      rpc: () => Promise.resolve({ data: null, error: null }),
    };
    mocks.staff.value = staffOk(supabase);
    await expect(getTablesScreenData()).rejects.toThrow('Could not load tables: connection reset');
  });

  it('renders nothing when the QR encoder fails for a token', async () => {
    mocks.qr.svg = null;
    const supabase = fakeSupabase(
      {
        dining_tables: [{ id: 't-1', label: 'T1', seats: 4, is_active: true }],
        table_qr_codes: [{ id: 'q-1', table_id: 't-1', public_token: 'tok', created_at: null }],
      },
      {},
    );
    mocks.staff.value = staffOk(supabase);
    const data = await getTablesScreenData();
    expect(data?.tables[0]?.qrSvg ?? null).toBeNull();
    expect(data?.tables[0]?.scanUrl).toBeTruthy();
  });
});
