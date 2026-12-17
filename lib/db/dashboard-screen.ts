import { isSplitMethod, SPLIT_METHOD_LABEL, type SplitMethod } from '@/lib/payment-methods';
import { readAllRows, readRowsForIds } from '@/lib/db/paged-read';
/**
 * Load the owner-facing dashboard overview from the real database.
 *
 * WHY THE TIME ZONE MATH IS NOT `new Date().setHours(0,0,0,0)`
 *
 * "Revenue today" has to mean the restaurant's today, not the server's. Every
 * Vercel lambda runs in UTC, so a naive start-of-day would put an Indian
 * restaurant's business day boundary at 5:30 in the afternoon. For five and a
 * half hours every evening the dashboard would report a day that had not
 * finished, and then silently reset in the middle of dinner service.
 *
 * India has no daylight saving, so a fixed +05:30 would work here -- but this
 * product is meant to expand internationally, and half the countries it would
 * expand into do observe DST. So the boundary is derived from the IANA zone
 * through Intl rather than from a hardcoded offset, which stays correct in a
 * zone that shifts twice a year.
 *
 * WHAT IS DELIBERATELY MISSING
 *
 * The demo dashboard this replaces had an "Avg prep time" card. The orders
 * table has no served_at column, only placed_at and an updated_at that any
 * edit touches -- so there is nothing to compute an honest prep time from, and
 * a fake one would be worse than none. The fourth card is "Open orders"
 * instead, which is derivable and is what the owner actually acts on.
 */

import type { RestaurantAccess } from '@/lib/access';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database';
import { CASHIER_ROLES, getStaffContextDetailed } from './staff';
import { loadGstMode, type GstMode } from './gst-settings';
import { loadRestaurantPrinters, type PrinterSummary } from './printers';
import { summarizeOrderHealth, type OrderHealthSummary } from '@/lib/order-health';
import { hourInZone, RESTAURANT_TIME_ZONE, startOfDayUtc } from './time';


/** Payment rows in this state have actually moved money. */
const RECORDED = 'recorded';

/** Prep states that still need someone to do something. */
const OPEN_STATES = ['new', 'preparing', 'ready'];

export type DashboardOrder = {
  id: string;
  code: string;
  /** Table label, or 'Takeaway' when the order has no table. */
  table: string;
  /** ISO timestamp. The screen formats it; this layer does not guess a locale. */
  placedAt: string;
  paymentStatus: string;
  prepStatus: string;
  totalPaise: number;
  /** Total item quantity across line items on this order, when loaded. */
  itemCount?: number;
};

export type DashboardActiveSessionItem = {
  ticketCode: string;
  name: string;
  quantity: number;
  variant: string | null;
  addons: string[];
};

export type DashboardActiveSession = {
  id: string;
  table: string;
  openedAt: string;
  orderCount: number;
  orderCodes: string[];
  items: DashboardActiveSessionItem[];
  totalPaise: number;
  paidPaise: number;
  outstandingPaise: number;
  /** Only shown when no balance remains. */
  paidAt: string | null;
};

export type DashboardTopItem = {
  name: string;
  qty: number;
  revenuePaise: number;
};

/**
 * One order reduced to the two fields the summary panels count.
 *
 * WHY IT IS SEPARATE FROM `orders`
 *
 * `orders` is trimmed to what the table shows. Counting the pipeline and the
 * "paid" badges off those rows reported a forty-order lunch as eight tickets
 * and the eight most recent payments as the whole day's takings.
 */
export type DashboardPipelineRow = {
  prepStatus: string;
  paymentStatus: string;
};

export type DashboardStats = {
  ordersToday: number;
  revenueTodayPaise: number;
  /**
   * Zero when there are no orders rather than NaN. The screen renders it, so
   * it has to be a number the money formatter can take.
   */
  averageTicketPaise: number;
  openOrders: number;
};

export type DashboardScreenData = {
  restaurantName: string;
  /** Public menu slug for linking directly to the restaurant's live guest menu. */
  restaurantSlug?: string;
  /** IANA zone of the restaurant, so a placed-at time is its time, not UTC's. */
  timezone: string;
  /** Null when the owner never filled it in. Never substitute sample copy. */
  tagline: string | null;
  stats: DashboardStats;
  /** Most recent first, already trimmed to what the table renders. */
  orders: DashboardOrder[];
  /**
   * Every order placed today in the restaurant's zone, including the ones the
   * table above leaves out. Summary panels count this, never `orders`.
   */
  pipelineRows: DashboardPipelineRow[];
  /** Empty when there is nothing to rank -- never padded with sample rows. */
  topItems: DashboardTopItem[];
  /** Live, open table sittings. Demo data never invents billable sessions. */
  activeSessions: DashboardActiveSession[];
  /** The signed-in role can mark sessions paid only while write access is live. */
  canMarkPaid: boolean;
  /**
   * Billing mode for this outlet's final documents. Regular mode lets the
   * checkout capture optional B2B buyer details on the tax invoice.
   */
  gstMode: GstMode;
  printers?: PrinterSummary[];
  /** Order reliability & delay summary for open/active today orders. */
  orderHealth?: OrderHealthSummary;
  /**
   * Revenue per elapsed hour of the business day. Length is
   * hours elapsed + 1, not 24: a chart that ran to midnight every morning
   * would be mostly a flat line of a future that has not happened.
   */
  hourlyPaise: number[];
  collections?: Array<{ method: string; count: number; amountPaise: number }>;
  /** Set when the database answered but this caller has no restaurant. */
  blocked?: 'signed-out' | 'no-membership';
  /**
   * Plan and trial state. Read from the database on every load, never from a
   * cookie: the line above the figures has to agree with the gate that refuses
   * writes. Null in demo mode and when the read failed.
   */
  access?: RestaurantAccess | null;
};

/** How many rows the Live orders table shows. */
export const RECENT_ORDER_LIMIT = 8;

/** How many rows the Top items list shows. */
export const TOP_ITEM_LIMIT = 5;

/**
 * Time helpers live in ./time so that the dashboard and the reports screen
 * cannot disagree about where a day starts. Re-exported here because this
 * module was their only home until reports arrived, and every caller and test
 * already imports them from this path.
 */
export {
  RESTAURANT_TIME_ZONE,
  hourInZone,
  startOfDayUtc,
  timeZoneOffsetMs,
} from './time';

async function loadActiveSessions(
  supabase: SupabaseClient<Database>,
  restaurantId: string,
): Promise<DashboardActiveSession[]> {
  const sessionsResult = await supabase
    .from('order_sessions')
    .select('id, table_id, opened_at, paid_at')
    .eq('restaurant_id', restaurantId)
    .eq('status', 'open')
    .order('opened_at', { ascending: false });

  if (sessionsResult.error) {
    throw new Error(`Could not load active table sessions: ${sessionsResult.error.message}`);
  }

  const sessions = sessionsResult.data ?? [];
  if (sessions.length === 0) return [];

  const sessionIds = sessions.map((session) => session.id);
  const { data: orders, error: ordersError } = await supabase
    .from('orders_finance')
    .select('id, code, order_session_id, table_id, total_paise, prep_status')
    .eq('restaurant_id', restaurantId)
    .in('order_session_id', sessionIds)
    .neq('prep_status', 'cancelled');

  if (ordersError) {
    throw new Error(`Could not load session tickets: ${ordersError.message}`);
  }

  const orderRows = orders ?? [];
  if (orderRows.length === 0) return [];

  const orderIds = orderRows.map((order) => order.id);
  const tableIds = [...new Set(sessions.map((session) => session.table_id).filter((id): id is string => Boolean(id)))];
  const [paymentsResult, tablesResult, itemsResult] = await Promise.all([
    supabase
      .from('payments')
      .select('order_id, amount_paise, status, created_at')
      .in('order_id', orderIds),
    tableIds.length
      ? supabase.from('dining_tables').select('id, label').in('id', tableIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('order_items')
      .select('id, order_id, name_snapshot, qty, variant_snapshot, addons_snapshot, sort_order')
      .in('order_id', orderIds)
      .order('sort_order', { ascending: true }),
  ]);

  if (paymentsResult.error) {
    throw new Error(`Could not load session payments: ${paymentsResult.error.message}`);
  }
  if (tablesResult.error) {
    throw new Error(`Could not load session tables: ${tablesResult.error.message}`);
  }
  if (itemsResult.error) {
    throw new Error(`Could not load session ticket items: ${itemsResult.error.message}`);
  }

  const paidByOrder = new Map<string, number>();
  const latestPaymentByOrder = new Map<string, string>();
  for (const payment of paymentsResult.data ?? []) {
    if (payment.status !== RECORDED) continue;
    paidByOrder.set(
      payment.order_id,
      (paidByOrder.get(payment.order_id) ?? 0) + Number(payment.amount_paise ?? 0),
    );
    const previous = latestPaymentByOrder.get(payment.order_id);
    if (typeof payment.created_at === 'string' && (!previous || payment.created_at > previous)) {
      latestPaymentByOrder.set(payment.order_id, payment.created_at);
    }
  }

  const ordersBySession = new Map<string, typeof orderRows>();
  for (const order of orderRows) {
    if (!order.order_session_id) continue;
    const rows = ordersBySession.get(order.order_session_id) ?? [];
    rows.push(order);
    ordersBySession.set(order.order_session_id, rows);
  }

  const labelByTable = new Map<string, string>();
  for (const table of tablesResult.data ?? []) labelByTable.set(table.id, table.label);

  const ticketCodeByOrder = new Map(orderRows.map((order) => [order.id, order.code]));
  const itemsBySession = new Map<string, DashboardActiveSessionItem[]>();
  const sessionByOrder = new Map(orderRows.map((order) => [order.id, order.order_session_id]));
  for (const item of itemsResult.data ?? []) {
    const sessionId = sessionByOrder.get(item.order_id);
    const ticketCode = ticketCodeByOrder.get(item.order_id);
    if (!sessionId || !ticketCode) continue;
    const sessionItems = itemsBySession.get(sessionId) ?? [];
    sessionItems.push({
      ticketCode,
      name: item.name_snapshot,
      quantity: item.qty,
      variant: item.variant_snapshot,
      addons: item.addons_snapshot ?? [],
    });
    itemsBySession.set(sessionId, sessionItems);
  }

  return sessions.flatMap((session) => {
    const tickets = ordersBySession.get(session.id) ?? [];
    if (tickets.length === 0) return [];

    let totalPaise = 0;
    let paidPaise = 0;
    let outstandingPaise = 0;
    let latestRecordedAt: string | null = null;

    for (const order of tickets) {
      const total = Number(order.total_paise ?? 0);
      const recorded = paidByOrder.get(order.id) ?? 0;
      totalPaise += total;
      paidPaise += Math.min(recorded, total);
      outstandingPaise += Math.max(total - recorded, 0);
      const paidAt = latestPaymentByOrder.get(order.id);
      if (paidAt && (!latestRecordedAt || paidAt > latestRecordedAt)) latestRecordedAt = paidAt;
    }

    return [{
      id: session.id,
      table: (session.table_id ? labelByTable.get(session.table_id) : null) ?? 'Counter',
      openedAt: session.opened_at,
      orderCount: tickets.length,
      orderCodes: tickets.map((order) => order.code),
      items: itemsBySession.get(session.id) ?? [],
      totalPaise,
      paidPaise,
      outstandingPaise,
      paidAt:
        outstandingPaise === 0
          ? session.paid_at ?? latestRecordedAt
          : null,
    }];
  });
}

export async function getDashboardScreenData(): Promise<DashboardScreenData | null> {
  const staff = await getStaffContextDetailed();

  // Nested rather than a compound condition: a narrowed && does not carry into
  // the next if, so the union would stay wide and `blocked` would not typecheck.
  if (!staff.ok) {
    // Unconfigured: the screen falls back to its demo rows, as it always has.
    if (staff.reason === 'unconfigured') return null;
    // Remaining failure reasons still return the empty board below.
    return {
      restaurantName: '',
      timezone: RESTAURANT_TIME_ZONE,
      tagline: null,
      stats: { ordersToday: 0, revenueTodayPaise: 0, averageTicketPaise: 0, openOrders: 0 },
      orders: [],
      pipelineRows: [],
      topItems: [],
      activeSessions: [],
      canMarkPaid: false,
      gstMode: 'off',
      hourlyPaise: [],
      blocked: staff.reason,
      access: null,
    };
  }

  const { supabase, restaurantId, restaurantName, timezone, role, entitlement } = staff.context;
  const canMarkPaid = CASHIER_ROLES.includes(role) && Boolean(entitlement?.canWrite);

  const now = new Date();
  const dayStart = startOfDayUtc(timezone, now);
  const dayStartIso = dayStart.toISOString();

  const gstMode = await loadGstMode(supabase, restaurantId).catch(() => 'off' as GstMode);
  const [ordersResult, paymentsResult, activeSessions] = await Promise.all([
    readAllRows((from, to) => supabase
      .from('orders_finance')
      .select('id, code, table_id, prep_status, payment_status, total_paise, placed_at, updated_at, hold_required, confirmed_at, kitchen_announcement_status')
      .eq('restaurant_id', restaurantId)
      .neq('prep_status', 'cancelled')
      .gte('placed_at', dayStartIso)
      .order('placed_at', { ascending: false }).order('id').range(from, to)),
    readAllRows((from, to) => supabase
      .from('payments')
      .select('id, order_id, method, amount_paise, status, recorded_at, created_at')
      .eq('restaurant_id', restaurantId)
      .or(`recorded_at.gte.${dayStartIso},and(recorded_at.is.null,created_at.gte.${dayStartIso})`).order('id').range(from, to)),
    loadActiveSessions(supabase, restaurantId),
  ]);

  if (ordersResult.error) {
    throw new Error(`Could not load orders: ${ordersResult.error.message}`);
  }
  if (paymentsResult.error) {
    throw new Error(`Could not load payments: ${paymentsResult.error.message}`);
  }

  const rows = [...new Map((ordersResult.data ?? []).map(row => [row.id, row])).values()];

  const hourlyPaise = Array.from({ length: hourInZone(timezone, now) + 1 }, () => 0);
  let revenueTodayPaise = 0;
  const byMethod = new Map<SplitMethod, { method: string; count: number; amountPaise: number }>();
  const counted = new Set<string>();
  for (const payment of paymentsResult.data ?? []) {
    if (payment.status !== RECORDED) continue;
    const collected = new Date(payment.recorded_at ?? payment.created_at);
    if (Number.isNaN(collected.getTime()) || collected < dayStart || collected > now) continue;
    const bucket = hourInZone(timezone, collected);
    if (bucket >= hourlyPaise.length) continue;
    const amount = Number(payment.amount_paise ?? 0);
    // Split tenders count separately. Ignore duplicate rows at page boundaries.
    if (payment.id && counted.has(payment.id)) continue;
    if (payment.id) counted.add(payment.id);
    const method = isSplitMethod(payment.method) ? payment.method : 'other';
    const group = byMethod.get(method) ?? { method: SPLIT_METHOD_LABEL[method], count: 0, amountPaise: 0 };
    group.count += 1;
    group.amountPaise += amount;
    byMethod.set(method, group);
    revenueTodayPaise += amount;
    hourlyPaise[bucket] += amount;
  }

  const collections = [...byMethod.values()].sort((a, b) => b.amountPaise - a.amountPaise);
  const ordersToday = rows.length;
  const openOrders = rows.filter((row) => OPEN_STATES.includes(row.prep_status)).length;
  // Average TICKET is billed ÷ orders, not collected ÷ orders. The old
  // calculation divided money that arrived today (which can include a payment
  // for yesterday's bill) by orders placed today, so it was neither the
  // average bill nor the average collection.
  const billedTodayPaise = rows.reduce((sum, row) => sum + Number(row.total_paise ?? 0), 0);
  const averageTicketPaise = ordersToday > 0 ? Math.round(billedTodayPaise / ordersToday) : 0;

  // Empty day: skip the follow-up queries entirely rather than firing an
  // .in() with an empty id list and a join that can only return nothing.
  if (rows.length === 0) {
    return {
      restaurantName,
      ...(staff.context.slug ? { restaurantSlug: staff.context.slug } : {}),
      timezone,
      tagline: staff.context.tagline,
      stats: { ordersToday: 0, revenueTodayPaise, averageTicketPaise: 0, openOrders: 0 },
      orders: [],
      pipelineRows: [],
      topItems: [],
      activeSessions,
      canMarkPaid,
      gstMode,
      hourlyPaise,
      collections,
      access: staff.context.access,
    };
  }

  const orderIds = rows.map((row) => row.id);
  const tableIds = [...new Set(rows.map((row) => row.table_id).filter(Boolean))] as string[];
  const openOrderIds = rows
    .filter((row) => OPEN_STATES.includes(row.prep_status))
    .map((row) => row.id);

  // Separate queries rather than embedded selects: lib/db/database.ts is
  // hand-written and does not declare every relationship, so an embed such as
  // dining_tables(label) resolves to a SelectQueryError and will not compile.
  const [itemsResult, tablesResult, printers, handoffRowsResult] = await Promise.all([
    readRowsForIds(orderIds, (ids, from, to) => supabase
      .from('order_items_finance')
      .select('order_id, name_snapshot, qty, unit_price_paise')
      .in('order_id', ids).order('id').range(from, to)),
    tableIds.length
      ? supabase.from('dining_tables').select('id, label').in('id', tableIds)
      : Promise.resolve({ data: [], error: null }),
    loadRestaurantPrinters(supabase, restaurantId),
    staff.context.operatingMode === 'mode_a' && openOrderIds.length > 0
      ? supabase
          .from('orders')
          .select('id, kot_handoff_status')
          .eq('restaurant_id', restaurantId)
          .in('id', openOrderIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (itemsResult.error) {
    throw new Error(`Could not load order items: ${itemsResult.error.message}`);
  }
  if (tablesResult.error) {
    throw new Error(`Could not load tables: ${tablesResult.error.message}`);
  }

  const labelById = new Map<string, string>();
  for (const table of tablesResult.data ?? []) {
    labelById.set(table.id, table.label);
  }
  const handoffById = new Map<string, string>();
  for (const h of handoffRowsResult.error ? [] : (handoffRowsResult.data ?? [])) {
    if (h.kot_handoff_status) handoffById.set(h.id, h.kot_handoff_status);
  }

  const orderHealth = summarizeOrderHealth(
    rows.map((row) => ({
      id: row.id,
      code: row.code,
      tableLabel: row.table_id ? (labelById.get(row.table_id) ?? null) : null,
      placedAt: row.placed_at,
      updatedAt: row.updated_at,
      prepStatus: row.prep_status,
      holdRequired: row.hold_required,
      confirmedAt: row.confirmed_at,
      kitchenAnnouncementStatus: row.kitchen_announcement_status,
      kotHandoffStatus: handoffById.get(row.id) ?? null,
    })),
    { now, operatingMode: staff.context.operatingMode },
  );

  const topItems = new Map<string, DashboardTopItem>();
  const itemCountByOrder = new Map<string, number>();
  for (const item of itemsResult.data ?? []) {
    const name = item.name_snapshot;
    const qty = Number(item.qty ?? 0);
    const revenue = qty * Number(item.unit_price_paise ?? 0);

    if (item.order_id && qty > 0) {
      itemCountByOrder.set(item.order_id, (itemCountByOrder.get(item.order_id) ?? 0) + qty);
    }

    const existing = topItems.get(name);
    if (existing) {
      existing.qty += qty;
      existing.revenuePaise += revenue;
    } else {
      topItems.set(name, { name, qty, revenuePaise: revenue });
    }
  }

  return {
    restaurantName,
    ...(staff.context.slug ? { restaurantSlug: staff.context.slug } : {}),
    timezone,
    tagline: staff.context.tagline,
    stats: { ordersToday, revenueTodayPaise, averageTicketPaise, openOrders },
    orders: rows.slice(0, RECENT_ORDER_LIMIT).map((row) => {
      const count = itemCountByOrder.get(row.id);
      return {
        id: row.id,
        code: row.code,
        table: row.table_id ? (labelById.get(row.table_id) ?? '—') : 'Takeaway',
        placedAt: row.placed_at,
        paymentStatus: row.payment_status,
        prepStatus: row.prep_status,
        totalPaise: Number(row.total_paise ?? 0),
        ...(count !== undefined ? { itemCount: count } : {}),
      };
    }),
    pipelineRows: rows.map((row) => ({
      prepStatus: row.prep_status,
      paymentStatus: row.payment_status,
    })),
    topItems: [...topItems.values()]
      .sort((a, b) => b.qty - a.qty || b.revenuePaise - a.revenuePaise)
      .slice(0, TOP_ITEM_LIMIT),
    activeSessions,
    canMarkPaid,
    gstMode,
    printers,
    orderHealth,
    hourlyPaise,
    collections,
    access: staff.context.access,
  };
}
