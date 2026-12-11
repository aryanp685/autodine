/**
 * Server-side KOT (Kitchen Order Ticket) loaders.
 *
 * Intentionally carries ZERO price, tax, or payment columns.
 * Excludes the `kitchen` role so `/kitchen` stays strictly screen-first.
 * A live database missing the KOT migration is reported as unavailable; it is
 * never represented as a healthy empty queue or printable ticket.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, MemberRole } from '@/lib/db/database';
import type { KitchenTicketItemRow, KitchenTicketRow } from '@/lib/db/types';
import { readAllRows, readRowsForIds } from '@/lib/db/paged-read';
import { getStaffContextDetailed } from '@/lib/db/staff';
import { loadRestaurantPrinterState, type PrinterSummary } from '@/lib/db/printers';
import { clockTimeInZone, localDateKey, RESTAURANT_TIME_ZONE } from '@/lib/db/time';
import {
  demoKotTickets,
  KOT_PENDING_AUTO_PRINT_BATCH_LIMIT,
  KOT_RECENT_TICKET_LIMIT,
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
  const itemsResult = await readRowsForIds(ids, (ticketIds, from, to) =>
    supabase
      .from('kitchen_ticket_items')
      .select(ITEM_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .in('ticket_id', ticketIds)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (itemsResult.error || !itemsResult.data) {
    throw new Error(`Could not load KOT items: ${itemsResult.error?.message ?? 'no row set returned'}`);
  }

  for (const item of itemsResult.data as KitchenTicketItemRow[]) {
    const list = byTicket.get(item.ticket_id) ?? [];
    list.push(item);
    byTicket.set(item.ticket_id, list);
  }

  const ticketWithoutItems = rows.find((row) => !byTicket.has(row.id));
  if (ticketWithoutItems) {
    throw new Error(`KOT ${ticketWithoutItems.kot_code} has no item lines.`);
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
    const { data, error } = await readRowsForIds([...orderIds], (ids, from, to) =>
      supabase
        .from('kitchen_tickets')
        .select('id, order_id, kot_code, station_key, ticket_type, print_count, auto_print_status, created_at')
        .eq('restaurant_id', restaurantId)
        .in('order_id', ids)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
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
  } catch {
    return new Map();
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
  if (opts?.ensure) {
    const { error } = await supabase.rpc('ensure_order_kots', { p_order_id: orderId });
    if (error) throw new Error(`Could not prepare KOT tickets: ${error.message}`);
  }
  const result = await readAllRows((from, to) =>
    supabase
      .from('kitchen_tickets')
      .select(TICKET_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })
      .order('kot_number', { ascending: true })
      .order('split_suffix', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (result.error || !result.data) {
    throw new Error(`Could not load KOT tickets: ${result.error?.message ?? 'no row set returned'}`);
  }
  return hydrateTicketItems(
    supabase,
    restaurantId,
    result.data as KitchenTicketRow[],
    timezone,
    restaurantName,
  );
}

/** Load recent pending auto-print KOTs (created in the last 15 minutes). */
export async function loadPendingAutoPrintKots(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
  timezone: string,
  restaurantName: string,
): Promise<KotTicketSummary[]> {
  const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const staleClaimIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('kitchen_tickets')
    .select(TICKET_COLUMNS)
    .eq('restaurant_id', restaurantId)
    .eq('print_count', 0)
    .gte('created_at', cutoffIso)
    .or(
      `auto_print_status.eq.pending,and(auto_print_status.eq.claimed,auto_print_claimed_at.is.null),and(auto_print_status.eq.claimed,auto_print_claimed_at.lt.${staleClaimIso})`,
    )
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    // This is a per-poll batch limit, not a queue cap. Filter live claims before
    // limiting so later polls can drain the rest without live jobs starving them.
    .limit(KOT_PENDING_AUTO_PRINT_BATCH_LIMIT);
  if (error || !data) {
    throw new Error(`Could not load pending KOTs: ${error?.message ?? 'no row set returned'}`);
  }
  return hydrateTicketItems(supabase, restaurantId, data as KitchenTicketRow[], timezone, restaurantName);
}

export type KotScreenData = {
  live: boolean;
  restaurantName: string;
  timezone: string;
  serviceDate: string;
  tickets: KotTicketSummary[];
  printers: PrinterSummary[];
  /** Printer rows could not be read, so an empty list is not evidence of no setup. */
  printerUnavailable?: boolean;
  /** A ticket or item query failed: the board is unavailable, not empty. */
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
  const printerState = await loadRestaurantPrinterState(context.supabase, context.restaurantId);
  const printers = printerState.printers;
  const printerUnavailable = Boolean(printerState.unavailable);

  try {
    let rows: KitchenTicketRow[];
    if (params?.day === 'all') {
      const { data, error } = await context.supabase
        .from('kitchen_tickets')
        .select(TICKET_COLUMNS)
        .eq('restaurant_id', context.restaurantId)
        .order('created_at', { ascending: false })
        .order('kot_number', { ascending: false })
        .order('split_suffix', { ascending: true })
        .order('id', { ascending: true })
        // "Recent" is intentionally the latest bounded window; Today below is complete.
        .limit(KOT_RECENT_TICKET_LIMIT);
      if (error || !data) {
        throw new Error(`Could not load recent KOTs: ${error?.message ?? 'no row set returned'}`);
      }
      rows = data as KitchenTicketRow[];
    } else {
      // Today must include every ticket, not silently stop at 120. Daily KOT
      // numbers are immutable and monotonically assigned, so paging oldest-first
      // is stable while new tickets append; sort the complete result for display.
      const result = await readAllRows((from, to) =>
        context.supabase
          .from('kitchen_tickets')
          .select(TICKET_COLUMNS)
          .eq('restaurant_id', context.restaurantId)
          .eq('service_date', today)
          .order('kot_number', { ascending: true })
          .order('split_suffix', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );
      if (result.error || !result.data) {
        throw new Error(`Could not load today's KOTs: ${result.error?.message ?? 'no row set returned'}`);
      }
      rows = [...result.data].sort((a, b) => {
        const byNumber = b.kot_number - a.kot_number;
        if (byNumber !== 0) return byNumber;
        return (a.split_suffix ?? '').localeCompare(b.split_suffix ?? '');
      }) as KitchenTicketRow[];
    }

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
      ...(printerUnavailable ? { printerUnavailable: true } : {}),
    };
  } catch {
    return {
      live: true,
      restaurantName: context.restaurantName,
      timezone: context.timezone,
      serviceDate: today,
      tickets: [],
      printers,
      ...(printerUnavailable ? { printerUnavailable: true } : {}),
      failed: true,
    };
  }
}

export type KotPrintPageData = {
  live: boolean;
  tickets: KotTicketSummary[];
  printers: PrinterSummary[];
  /** Saved printer settings could not be read; do not infer an empty setup. */
  printerUnavailable?: string;
  /** A database or hydration read failed; do not present it as a missing ticket. */
  failed?: boolean;
  blocked?: 'signed-out' | 'no-membership' | 'forbidden';
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Data loader for `/kot/[id]` (either a single ticket UUID or `?scope=order` for an order UUID). */
export async function getKotPrintPageData(
  id: string,
  scope: 'ticket' | 'order',
  opts?: { ticketIds?: readonly string[] },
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

  const printerState = await loadRestaurantPrinterState(context.supabase, context.restaurantId);
  const printers = printerState.printers;
  const printerUnavailable = printerState.unavailable;
  const printerStateProps = printerUnavailable ? { printerUnavailable } : {};

  if (scope === 'order') {
    if (
      opts?.ticketIds &&
      (opts.ticketIds.length === 0 || opts.ticketIds.some((ticketId) => !UUID_RE.test(ticketId)))
    ) {
      return { live: true, tickets: [], printers, ...printerStateProps, failed: true };
    }
    try {
      const tickets = await loadOrderKots(
        context.supabase,
        context.restaurantId,
        id,
        context.timezone,
        context.restaurantName,
        { ensure: true },
      );
      if (!opts?.ticketIds) return { live: true, tickets, printers, ...printerStateProps };

      const requestedIds = new Set(opts.ticketIds);
      const selected = tickets.filter((ticket) => requestedIds.has(ticket.id));
      if (selected.length !== requestedIds.size) {
        return { live: true, tickets: [], printers, ...printerStateProps, failed: true };
      }
      return { live: true, tickets: selected, printers, ...printerStateProps };
    } catch {
      return { live: true, tickets: [], printers, ...printerStateProps, failed: true };
    }
  }

  try {
    const { data, error } = await context.supabase
      .from('kitchen_tickets')
      .select(TICKET_COLUMNS)
      .eq('restaurant_id', context.restaurantId)
      .eq('id', id)
      .maybeSingle();
    if (error) return { live: true, tickets: [], printers, ...printerStateProps, failed: true };
    if (!data) return { live: true, tickets: [], printers, ...printerStateProps };

    const tickets = await hydrateTicketItems(
      context.supabase,
      context.restaurantId,
      [data as KitchenTicketRow],
      context.timezone,
      context.restaurantName,
    );
    return { live: true, tickets, printers, ...printerStateProps };
  } catch {
    return { live: true, tickets: [], printers, ...printerStateProps, failed: true };
  }
}
