/**
 * GET /api/staff/announcement-events
 *
 * Global announcement event feed for the staff application.
 * Returns recent order and waiter-call events for the caller's restaurant.
 *
 * - Tenant-isolated: restaurantId comes from staff session, never from query params
 * - Role-gated: owner, manager, kitchen, cashier, and waiter may all receive
 *   (they are the staff who serve guests across screens)
 * - Minimal projection: only fields needed for voice + written notification
 * - No Realtime: simple polling, works everywhere, preserves read-boundary rules
 */

import { NextRequest, NextResponse } from 'next/server';
import { getStaffContextDetailed, KITCHEN_ROLES } from '@/lib/db/staff';
import type { AnnouncementEvent } from '@/lib/announcements/types';
import { CLAIM_RECOVERY_MS, WAITER_CALL_STALE_MS } from '@/lib/announcements/types';
import type { MemberRole } from '@/lib/db/database';

export const dynamic = 'force-dynamic';

/** How far back to look for recent orders that may still need announcing */
const RECENT_WINDOW_HOURS = 1;

const ALLOWED_ROLES: MemberRole[] = ['owner', 'manager', 'kitchen', 'cashier', 'waiter'];

type OrderRow = {
  id: string;
  code: string;
  table_id: string | null;
  customer_note: string | null;
  prep_status: string;
  placed_at: string;
  hold_required?: boolean;
  confirmed_at?: string | null;
  kitchen_announcement_status?: 'announced' | 'failed' | null;
};

type WaiterCallRow = {
  id: string;
  table_label_snapshot: string;
  created_at: string;
  announcement_status: string;
  announcement_claimed_at: string | null;
  ring_count?: number | null;
  last_called_at?: string | null;
};

export async function GET(_request: NextRequest) {
  const requestAt = new Date().toISOString();

  // Authentication & authorization
  const staff = await getStaffContextDetailed();
  if (!staff.ok) {
    const status = staff.reason === 'unconfigured' ? 503 : staff.reason === 'signed-out' ? 401 : 403;
    return NextResponse.json(
      { error: staff.reason === 'signed-out' ? 'Sign in to access announcements' : 'Access denied for announcement feed' },
      { status, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  // All floor & kitchen staff roles may receive announcements
  if (!ALLOWED_ROLES.includes(staff.context.role)) {
    return NextResponse.json({ error: 'Your role cannot access announcements' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }

  const { supabase, restaurantId, role } = staff.context;
  const nowMs = Date.now();
  const cutoff = new Date(nowMs - RECENT_WINDOW_HOURS * 60 * 60 * 1000).toISOString();

  try {
    const readRecentOrders = async (): Promise<OrderRow[]> => {
      // Fetch recent non-cancelled orders with durable announcement status for
      // first-load dedupe and cross-device completion handling.
      const { data: orders, error: ordersError } = await supabase
        .from('orders')
        .select('id, code, table_id, customer_note, prep_status, placed_at, hold_required, confirmed_at, kitchen_announcement_status')
        .eq('restaurant_id', restaurantId)
        .neq('prep_status', 'cancelled')
        .gte('placed_at', cutoff)
        .order('placed_at', { ascending: true });

      if (!ordersError && orders) return orders as OrderRow[];

      // Graceful fallback if an older database schema lacks optional columns.
      const fallback = await supabase
        .from('orders')
        .select('id, code, table_id, customer_note, prep_status, placed_at, hold_required, confirmed_at')
        .eq('restaurant_id', restaurantId)
        .neq('prep_status', 'cancelled')
        .gte('placed_at', cutoff)
        .order('placed_at', { ascending: true });
      if (!fallback.error && fallback.data) return fallback.data as OrderRow[];

      const minimal = await supabase
        .from('orders')
        .select('id, code, table_id, customer_note, prep_status, placed_at')
        .eq('restaurant_id', restaurantId)
        .neq('prep_status', 'cancelled')
        .gte('placed_at', cutoff)
        .order('placed_at', { ascending: true });
      return !minimal.error && minimal.data ? minimal.data as OrderRow[] : [];
    };

    const readWaiterCalls = async (): Promise<WaiterCallRow[]> => {
      // Keep this query concurrent with the order feed: a waiter call should
      // not wait behind order-item and pronunciation lookups.
      const { data: waiterCalls, error: waiterError } = await supabase
        .from('table_waiter_calls')
        .select('id, table_label_snapshot, created_at, announcement_status, announcement_claimed_at, ring_count, last_called_at')
        .eq('restaurant_id', restaurantId)
        .eq('status', 'open')
        .order('created_at', { ascending: true });

      if (!waiterError) return (waiterCalls ?? []) as WaiterCallRow[];

      const fallback = await supabase
        .from('table_waiter_calls')
        .select('id, table_label_snapshot, created_at, announcement_status, announcement_claimed_at')
        .eq('restaurant_id', restaurantId)
        .eq('status', 'open')
        .order('created_at', { ascending: true });
      return !fallback.error && fallback.data ? fallback.data as WaiterCallRow[] : [];
    };

    const [orderRows, waiterRows] = await Promise.all([readRecentOrders(), readWaiterCalls()]);
    const events: AnnouncementEvent[] = [];

    if (orderRows.length > 0) {
      const tableIds = [...new Set(orderRows.map((r) => r.table_id).filter(Boolean) as string[])];
      const orderIds = orderRows.map((r) => r.id);

      // These two reads are independent once the order ids are known. Run them
      // together so voice/text delivery does not wait on serial database trips.
      const [tablesResult, orderItemsResult] = await Promise.all([
        tableIds.length > 0
          ? supabase.from('dining_tables').select('id, label').in('id', tableIds)
          : Promise.resolve({ data: [] as { id: string; label: string }[] }),
        supabase
          .from('order_items')
          .select('order_id, qty, name_snapshot, variant_snapshot, addons_snapshot, is_veg, item_id')
          .in('order_id', orderIds)
          .order('sort_order', { ascending: true }),
      ]);

      const tableLabelById = new Map<string, string>();
      for (const table of (tablesResult.data ?? []) as { id: string; label: string }[]) {
        tableLabelById.set(table.id, table.label);
      }

      const orderItems = (orderItemsResult.data ?? []) as {
        order_id: string;
        qty: number;
        name_snapshot: string;
        variant_snapshot: string | null;
        addons_snapshot: unknown;
        item_id: string | null;
      }[];
      const itemIds = Array.from(new Set(orderItems.map((row) => row.item_id).filter(Boolean) as string[]));
      const spokenRows = itemIds.length > 0
        ? (await supabase.from('items').select('id, spoken_name').in('id', itemIds)).data
        : [];
      const spokenByItemId = new Map<string, string>();
      for (const row of (spokenRows as { id: string; spoken_name: string | null }[] | null) ?? []) {
        if (row.spoken_name) spokenByItemId.set(row.id, row.spoken_name);
      }

      const itemsByOrderId = new Map<string, { qty: number; name: string; detail?: string; spoken?: string | null }[]>();
      for (const item of orderItems) {
        const list = itemsByOrderId.get(item.order_id) ?? [];
        const variant = item.variant_snapshot?.trim() || '';
        const addons = Array.isArray(item.addons_snapshot) ? (item.addons_snapshot as unknown[]) : [];
        const detailParts: string[] = [];
        if (variant) detailParts.push(variant);
        for (const addon of addons) {
          if (typeof addon === 'string') detailParts.push(addon);
          else if (addon && typeof addon === 'object' && 'name' in addon) {
            detailParts.push(String((addon as { name: string }).name));
          }
        }
        const detail = detailParts.length > 0 ? detailParts.join(' · ') : undefined;
        list.push({
          qty: item.qty,
          name: item.name_snapshot || 'Item',
          detail,
          spoken: item.item_id ? (spokenByItemId.get(item.item_id) ?? null) : null,
        });
        itemsByOrderId.set(item.order_id, list);
      }

      for (const row of orderRows) {
        // Skip unconfirmed holds — not yet a real order
        if (row.hold_required && !row.confirmed_at) continue;

        const table = row.table_id ? tableLabelById.get(row.table_id) ?? 'Takeaway' : 'Takeaway';
        const items = itemsByOrderId.get(row.id) ?? [{ qty: 1, name: 'Order', detail: undefined }];

        events.push({
          kind: 'order',
          orderId: row.id,
          code: row.code || row.id.slice(0, 8),
          table,
          placedAt: row.placed_at,
          items,
          note: row.customer_note ?? null,
          announcementStatus: row.kitchen_announcement_status ?? null,
          eventAt: row.placed_at,
        });
      }
    }

    const openWaiterCallIds: string[] = [];

    for (const call of waiterRows) {
      const effectiveAt = call.last_called_at ?? call.created_at;
      const effectiveMs = Date.parse(effectiveAt);
      // Ignore stale open calls older than 15 minutes (auto-closed on next guest call)
      if (!Number.isNaN(effectiveMs) && nowMs - effectiveMs > WAITER_CALL_STALE_MS) {
        continue;
      }

      openWaiterCallIds.push(call.id);

      const ringCount =
        typeof call.ring_count === 'number' && Number.isFinite(call.ring_count) && call.ring_count >= 1
          ? Math.floor(call.ring_count)
          : 1;

      if (call.announcement_status === 'pending') {
        events.push({
          kind: 'waiter',
          callId: call.id,
          table: call.table_label_snapshot,
          createdAt: call.created_at,
          ringCount,
          lastCalledAt: effectiveAt,
          eventAt: effectiveAt,
        });
      } else if (call.announcement_status === 'claimed') {
        const claimedMs = call.announcement_claimed_at ? Date.parse(call.announcement_claimed_at) : NaN;
        if (!Number.isNaN(claimedMs) && nowMs - claimedMs > CLAIM_RECOVERY_MS) {
          events.push({
            kind: 'waiter',
            callId: call.id,
            table: call.table_label_snapshot,
            createdAt: call.created_at,
            ringCount,
            lastCalledAt: effectiveAt,
            eventAt: effectiveAt,
          });
        }
      }
    }

    // Capture the response clock after feed reads so clients can estimate
    // their offset from the server while measuring event-to-audio latency.
    const serverTime = new Date().toISOString();
    return NextResponse.json(
      {
        restaurantId,
        role,
        capabilities: {
          canClaimOrders: KITCHEN_ROLES.includes(role),
          canClaimWaiterCalls: true,
        },
        openWaiterCallIds,
        events,
        serverTime,
        requestAt,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Announcement-Count': String(events.length),
        },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load announcements';
    return NextResponse.json({ error: message }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
