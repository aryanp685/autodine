/**
 * Server-side KOT (Kitchen Order Ticket) loaders.
 *
 * Intentionally carries ZERO price, tax, or payment columns.
 * Excludes the `kitchen` role so `/kitchen` stays strictly screen-first.
 * Gracefully degrades to empty results if migration 20261208000100 has not yet
 * been applied against an older database.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, MemberRole } from '@/lib/db/database';
import type { KitchenTicketItemRow, KitchenTicketRow } from '@/lib/db/types';
import { getStaffContextDetailed } from '@/lib/db/staff';
import { loadRestaurantPrinters, type PrinterSummary } from '@/lib/db/printers';
import { clockTimeInZone, localDateKey, RESTAURANT_TIME_ZONE } from '@/lib/db/time';
import {
  demoKotTickets,
  normalizeKotStation,
  type KotCompactRef,
  type KotItemLine,
  type KotTicketSummary,
} from '@/lib/kot';

export const KOT_STAFF_ROLES: readonly MemberRole[] = ['owner', 'manager', 'cashier', 'waiter'];

export function canUseKot(role: MemberRole | null | undefined): boolean {
  return role != null && KOT_STAFF_ROLES.includes(role);
}

const TICKET_COLUMNS =
  'id, restaurant_id, order_id, order_session_id, service_date, kot_number, split_suffix, kot_code, station_key, ticket_type, order_code_snapshot, table_label_snapshot, order_channel_snapshot, customer_note_snapshot, print_count, last_printed_at, last_printed_by, last_printer_name, auto_print_status, auto_print_claimed_at, auto_print_claimed_by, auto_print_error, created_at, updated_at';

const ITEM_COLUMNS =
  'id, ticket_id, order_id, restaurant_id, order_item_id, line_key, station_key, name_snapshot, variant_snapshot, addons_snapshot, is_veg, qty_delta, sort_order, created_at';

function toTicketSummary(
  row: KitchenTicketRow,
  items: KitchenTicketItemRow[],
  timezone: string,
  restaurantName: string,
): KotTicketSummary {
  const mappedItems: KotItemLine[] = items.map((it) => ({
    id: it.id,
    name: it.name_snapshot,
    variant: it.variant_snapshot ?? null,
    addons: Array.isArray(it.addons_snapshot) ? it.addons_snapshot : [],
    isVeg: it.is_veg ?? null,
    qtyDelta: it.qty_delta,
  }));

  return {
    id: row.id,
    orderId: row.order_id,
    kotNumber: row.kot_number,
    splitSuffix: row.split_suffix ?? '',
    kotCode: row.kot_code,
    stationKey: normalizeKotStation(row.station_key),
    ticketType: row.ticket_type,
    orderCode: row.order_code_snapshot,
    tableLabel: row.table_label_snapshot,
    orderChannel: row.order_channel_snapshot ?? 'dine_in',
    customerNote: row.customer_note_snapshot ?? null,
    printCount: row.print_count ?? 0,
    lastPrintedAt: row.last_printed_at ?? null,
    lastPrinterName: row.last_printer_name ?? null,
    autoPrintStatus: row.auto_print_status ?? 'pending',
    autoPrintError: row.auto_print_error ?? null,
    createdAt: row.created_at,
    createdAtLabel: clockTimeInZone(timezone, row.created_at),
    restaurantName,
    items: mappedItems,
  };
}

async function hydrateTicketItems(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
  rows: KitchenTicketRow[],
  timezone: string,
  restaurantName: string,
): Promise<KotTicketSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const byTicket = new Map<string, KitchenTicketItemRow[]>();

  for (let offset = 0; offset < ids.length; offset += 100) {
    const chunk = ids.slice(offset, offset + 100);
    const { data, error } = await supabase
      .from('kitchen_ticket_items')
      .select(ITEM_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .in('ticket_id', chunk)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error || !data) continue;
    for (const item of data as KitchenTicketItemRow[]) {
      const list = byTicket.get(item.ticket_id) ?? [];
      list.push(item);
      byTicket.set(item.ticket_id, list);
    }
  }

  return rows.map((row) =>
    toTicketSummary(row, byTicket.get(row.id) ?? [], timezone, restaurantName),
  );
}

/** Load compact KOT refs indexed by `order_id` for ledger & counter screens. */
export async function loadKotRefsForOrders(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
  orderIds: readonly string[],
): Promise<Map<string, KotCompactRef[]>> {
  const out = new Map<string, KotCompactRef[]>();
  if (orderIds.length === 0) return out;
  try {
    for (let offset = 0; offset < orderIds.length; offset += 100) {
      const chunk = orderIds.slice(offset, offset + 100);
      const { data, error } = await supabase
        .from('kitchen_tickets')
        .select('id, order_id, kot_code, station_key, ticket_type, print_count, auto_print_status, created_at')
        .eq('restaurant_id', restaurantId)
        .in('order_id', chunk)
        .order('created_at', { ascending: true });
      if (error || !data) return out;
      for (const row of data as Array<
        Pick<
          KitchenTicketRow,
          'id' | 'order_id' | 'kot_code' | 'station_key' | 'ticket_type' | 'print_count' | 'auto_print_status'
        >
      >) {
        const list = out.get(row.order_id) ?? [];
        list.push({
          id: row.id,
          kotCode: row.kot_code,
          stationKey: normalizeKotStation(row.station_key),
          ticketType: row.ticket_type,
          printCount: row.print_count ?? 0,
          autoPrintStatus: row.auto_print_status ?? 'pending',
        });
        out.set(row.order_id, list);
      }
    }
  } catch {
    return out;
  }
  return out;
}

/** Load hydrated KOT tickets for a single order (optionally calling `ensure_order_kots` first). */
export async function loadOrderKots(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
  orderId: string,
  timezone: string,
  restaurantName: string,
  opts?: { ensure?: boolean },
): Promise<KotTicketSummary[]> {
  try {
    if (opts?.ensure) {
      await supabase.rpc('ensure_order_kots', { p_order_id: orderId });
    }
    const { data, error } = await supabase
      .from('kitchen_tickets')
      .select(TICKET_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })
      .order('split_suffix', { ascending: true });
    if (error || !data) return [];
    return hydrateTicketItems(
      supabase,
      restaurantId,
      data as KitchenTicketRow[],
      timezone,
      restaurantName,
    );
  } catch {
    return [];
  }
}

/** Load recent pending auto-print KOTs (created in the last 15 minutes). */
export async function loadPendingAutoPrintKots(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
  timezone: string,
  restaurantName: string,
): Promise<KotTicketSummary[]> {
  try {
    const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const staleClaimIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('kitchen_tickets')
      .select(TICKET_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .eq('print_count', 0)
      .in('auto_print_status', ['pending', 'claimed'])
      .gte('created_at', cutoffIso)
      .order('created_at', { ascending: true })
      .limit(25);
    if (error || !data) return [];
    const eligible = (data as KitchenTicketRow[]).filter(
      (row) =>
        row.auto_print_status === 'pending' ||
        !row.auto_print_claimed_at ||
        row.auto_print_claimed_at < staleClaimIso,
    );
    return hydrateTicketItems(supabase, restaurantId, eligible, timezone, restaurantName);
  } catch {
    return [];
  }
}

export type KotScreenData = {
  live: boolean;
  restaurantName: string;
  timezone: string;
  serviceDate: string;
  tickets: KotTicketSummary[];
  printers: PrinterSummary[];
  /** The ticket query failed: the board is incomplete, not empty. */
  failed?: boolean;
  blocked?: 'signed-out' | 'no-membership' | 'forbidden';
};

/** Data loader for `/dashboard/kot`. */
export async function getKotScreenData(
  params?: { day?: 'today' | 'all' },
): Promise<KotScreenData> {
  const staff = await getStaffContextDetailed();
  if (!staff.ok) {
    if (staff.reason === 'unconfigured') {
      return {
        live: false,
        restaurantName: 'The Urban Table',
        timezone: RESTAURANT_TIME_ZONE,
        serviceDate: localDateKey(RESTAURANT_TIME_ZONE, new Date()),
        tickets: demoKotTickets(),
        printers: [],
      };
    }
    return {
      live: true,
      restaurantName: 'AutoDine',
      timezone: RESTAURANT_TIME_ZONE,
      serviceDate: localDateKey(RESTAURANT_TIME_ZONE, new Date()),
      tickets: [],
      printers: [],
      blocked: staff.reason,
    };
  }

  const { context } = staff;
  if (!canUseKot(context.role)) {
    return {
      live: true,
      restaurantName: context.restaurantName,
      timezone: context.timezone,
      serviceDate: localDateKey(context.timezone, new Date()),
      tickets: [],
      printers: [],
      blocked: 'forbidden',
    };
  }

  const today = localDateKey(context.timezone, new Date());
  const printers = await loadRestaurantPrinters(context.supabase, context.restaurantId);

  try {
    let query = context.supabase
      .from('kitchen_tickets')
      .select(TICKET_COLUMNS)
      .eq('restaurant_id', context.restaurantId)
      .order('created_at', { ascending: false })
      .order('split_suffix', { ascending: true })
      .limit(120);

    if (params?.day !== 'all') {
      query = query.eq('service_date', today);
    }

    const { data, error } = await query;
    const rows = error || !data ? [] : (data as KitchenTicketRow[]);
    const tickets = await hydrateTicketItems(
      context.supabase,
      context.restaurantId,
      rows,
      context.timezone,
      context.restaurantName,
    );

    return {
      live: true,
      restaurantName: context.restaurantName,
      timezone: context.timezone,
      serviceDate: today,
      tickets,
      printers,
      ...(error || !data ? { failed: true } : {}),
    };
  } catch {
    return {
      live: true,
      restaurantName: context.restaurantName,
      timezone: context.timezone,
      serviceDate: today,
      tickets: [],
      printers,
      failed: true,
    };
  }
}

export type KotPrintPageData = {
  live: boolean;
  tickets: KotTicketSummary[];
  printers: PrinterSummary[];
  blocked?: 'signed-out' | 'no-membership' | 'forbidden';
};

/** Data loader for `/kot/[id]` (either a single ticket UUID or `?scope=order` for an order UUID). */
export async function getKotPrintPageData(
  id: string,
  scope: 'ticket' | 'order',
): Promise<KotPrintPageData> {
  const staff = await getStaffContextDetailed();
  if (!staff.ok) {
    if (staff.reason === 'unconfigured') {
      const demo = demoKotTickets();
      const matched =
        scope === 'order'
          ? demo.filter((t) => t.orderId === id || t.orderCode === id)
          : demo.filter((t) => t.id === id);
      return {
        live: false,
        tickets: matched.length > 0 ? matched : demo.slice(0, 1),
        printers: [],
      };
    }
    return { live: true, tickets: [], printers: [], blocked: staff.reason };
  }

  const { context } = staff;
  if (!canUseKot(context.role)) {
    return { live: true, tickets: [], printers: [], blocked: 'forbidden' };
  }

  const printers = await loadRestaurantPrinters(context.supabase, context.restaurantId);

  if (scope === 'order') {
    const tickets = await loadOrderKots(
      context.supabase,
      context.restaurantId,
      id,
      context.timezone,
      context.restaurantName,
      { ensure: true },
    );
    return { live: true, tickets, printers };
  }

  try {
    const { data, error } = await context.supabase
      .from('kitchen_tickets')
      .select(TICKET_COLUMNS)
      .eq('restaurant_id', context.restaurantId)
      .eq('id', id)
      .maybeSingle();
    if (error || !data) {
      return { live: true, tickets: [], printers };
    }
    const tickets = await hydrateTicketItems(
      context.supabase,
      context.restaurantId,
      [data as KitchenTicketRow],
      context.timezone,
      context.restaurantName,
    );
    return { live: true, tickets, printers };
  } catch {
    return { live: true, tickets: [], printers };
  }
}
