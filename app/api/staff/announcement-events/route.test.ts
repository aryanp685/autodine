import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  staff: null as unknown,
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff),
  KITCHEN_ROLES: ['owner', 'manager', 'kitchen'],
}));

import { GET } from './route';

function makeQuery(result: { data: unknown; error: unknown }) {
  const q: Record<string, unknown> = {
    select: () => q,
    eq: () => q,
    neq: () => q,
    gte: () => q,
    in: () => q,
    order: () => Promise.resolve(result),
    then: (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return q;
}

function makeSupabase(handlers: {
  orders?: unknown[];
  waiterCalls?: unknown[];
  waiterErrorOnRingColumns?: boolean;
}) {
  return {
    from: (table: string) => {
      if (table === 'orders') {
        return makeQuery({ data: handlers.orders ?? [], error: null });
      }
      if (table === 'table_waiter_calls') {
        return {
          select: (cols: string) => {
            if (handlers.waiterErrorOnRingColumns && cols.includes('ring_count')) {
              return makeQuery({ data: null, error: { code: '42703', message: 'column ring_count does not exist' } });
            }
            return makeQuery({ data: handlers.waiterCalls ?? [], error: null });
          },
        };
      }
      return makeQuery({ data: [], error: null });
    },
  };
}

describe('GET /api/staff/announcement-events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows waiter role and exposes role-accurate claim capabilities', async () => {
    const freshIso = new Date(Date.now() - 10_000).toISOString();
    const staleIso = new Date(Date.now() - 20 * 60_000).toISOString();
    mocks.staff = {
      ok: true,
      context: {
        restaurantId: 'rest-1',
        role: 'waiter',
        supabase: makeSupabase({
          waiterCalls: [
            {
              id: 'call-fresh',
              table_label_snapshot: 'T1',
              created_at: freshIso,
              announcement_status: 'pending',
              announcement_claimed_at: null,
              ring_count: 2,
              last_called_at: freshIso,
            },
            {
              id: 'call-stale',
              table_label_snapshot: 'T2',
              created_at: staleIso,
              announcement_status: 'pending',
              announcement_claimed_at: null,
              ring_count: 1,
              last_called_at: staleIso,
            },
            {
              id: 'call-already-announced',
              table_label_snapshot: 'T3',
              created_at: freshIso,
              announcement_status: 'announced',
              announcement_claimed_at: null,
              ring_count: 1,
              last_called_at: freshIso,
            },
          ],
        }),
      },
    };

    const res = await GET(new NextRequest('http://localhost/api/staff/announcement-events'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe('waiter');
    expect(body.capabilities).toEqual({ canClaimOrders: false, canClaimWaiterCalls: true });
    // Stale >15m call excluded from both openWaiterCallIds and events
    expect(body.openWaiterCallIds).toEqual(['call-fresh', 'call-already-announced']);
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({
      kind: 'waiter',
      callId: 'call-fresh',
      table: 'T1',
      ringCount: 2,
    });
  });

  it('gracefully falls back when ring_count / last_called_at columns are not yet migrated', async () => {
    const freshIso = new Date(Date.now() - 5_000).toISOString();
    mocks.staff = {
      ok: true,
      context: {
        restaurantId: 'rest-1',
        role: 'owner',
        supabase: makeSupabase({
          waiterErrorOnRingColumns: true,
          waiterCalls: [
            {
              id: 'call-legacy',
              table_label_snapshot: 'T5',
              created_at: freshIso,
              announcement_status: 'pending',
              announcement_claimed_at: null,
            },
          ],
        }),
      },
    };

    const res = await GET(new NextRequest('http://localhost/api/staff/announcement-events'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.capabilities).toEqual({ canClaimOrders: true, canClaimWaiterCalls: true });
    expect(body.events[0]).toMatchObject({
      kind: 'waiter',
      callId: 'call-legacy',
      table: 'T5',
      ringCount: 1,
    });
  });
});
