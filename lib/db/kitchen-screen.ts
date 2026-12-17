import { readAllRows, readRowsForIds } from '@/lib/db/paged-read';
/**
 * Load the kitchen board.
 *
 * Returns null when Supabase is not configured, and the screen then falls
 * back to its own demo rows -- the same contract as lib/db/tables-screen.ts,
 * so the locked markup never has to change shape.
 *
 * A real query error is thrown rather than swallowed. Silently swapping a
 * live kitchen's tickets for six fictional ones is the worst possible
 * failure here: a cook would start plating food nobody ordered.
 *
 * WHAT THE BOARD SHOWS
 *
 * Only open tickets, plus anything served inside BOARD_WINDOW_HOURS. A board
 * that keeps every order since the restaurant opened fills up until the
 * newest ticket scrolls off a screen nobody scrolls. The window is a query
 * bound, not a display filter -- we never fetch what we will not show.
 *
 * SCHEMA NOTES
 *
 * Kitchen receives operational fields only. Payment state and every order
 * amount belong to Owner, Manager and Cashier views; they are not returned by
 * this loader or shown on the board. Direct database column grants enforce the
 * same boundary even if a caller bypasses this projection.
 */

import { getStaffContextDetailed, KITCHEN_ROLES } from '@/lib/db/staff';
import {
  normalizeKotHandoffStatus,
  type KotHandoffStatus,
  type OperatingMode,
} from '@/lib/operating-mode';
import { clockTimeInZone } from './time';
import type { MemberRole } from './database';
import type { Order } from './types';

export type KitchenPrepState = 'new' | 'preparing' | 'ready' | 'served';

/** Mirrors the demo KitchenOrder shape so the locked markup is unchanged. */
type KitchenOrderRow = Pick<
  Order,
  'id' | 'code' | 'table_id' | 'customer_note' | 'prep_status' | 'placed_at'
> & {
  hold_required?: boolean;
  confirmed_at?: string | null;
  table_session_id?: string | null;
  kitchen_announcement_status?: Order['kitchen_announcement_status'];
  kitchen_announcement_at?: string | null;
  kitchen_announcement_error?: string | null;
  kot_handoff_status?: Order['kot_handoff_status'];
  kot_handoff_at?: string | null;
  kot_handoff_ref?: string | null;
};

export type KitchenTicket = {
  /**
   * Order UUID. Present only on live rows: the demo rows have no database
   * identity, and the screen renders advance buttons only when it is set, so
   * a fictional ticket can never be submitted as if it were real.
   */
  id?: string;
  /** Human-facing order code, e.g. 'A-1042'. This is what the pass calls out. */
  code: string;
  table: string;
  /** Formatted for the card. */
  placedAt: string;
  /**
   * The same instant, untouched. The board compares it against the moment the
   * screen was opened to tell "this ticket has been sitting here" from "this
   * arrived while nobody was watching", which a formatted clock time cannot
   * answer across midnight or a reload.
   */
  placedAtIso: string;
  ageMin: number;
  state: KitchenPrepState;
  note?: string;
  items: {
    qty: number;
    name: string;
    /**
     * Portion and add-ons together, as the voice reads them: "Half · Extra
     * cheese". Kept as one string because lib/announce turns it into Hindi by
     * splitting it again, and because every ticket printed before add-ons
     * existed already carries this shape.
     */
    detail?: string;
    /** The portion alone, for the ticket card. */
    portion?: string;
    /**
     * The add-ons alone, for the ticket card. Shown as tags attached to the
     * dish rather than as part of its name: a cook reads the dish first and
     * its instructions second, and "Half · Extra cheese" run together reads
     * as one long dish name.
     */
    addons?: string[];
    veg: boolean | null;
    /** The owner's written pronunciation, when there is one. */
    spoken?: string | null;
  }[];
  /** Last durable voice-delivery result, null until an attempt completes. */
  announcementStatus?: 'announced' | 'failed' | null;
  announcementAt?: string | null;
  announcementError?: string | null;
  /** Migration 20261121000400: Mode A KOT handoff to an existing POS. */
  kotHandoffStatus?: KotHandoffStatus;
  kotHandoffAt?: string | null;
  kotHandoffRef?: string | null;
};

export type KitchenWaiterCall = {
  id: string;
  table: string;
  createdAt: string;
  announcementStatus: 'pending' | 'claimed' | 'announced' | 'failed';
  announcementError: string | null;
};

/**
 * A ticket cancelled recently, so the board can say so out loud.
 *
 * The board cannot work this out by comparing payloads: a ticket that leaves
 * the list may have been cancelled at the counter, cancelled by the guest, or
 * served from a phone. Announcing the wrong one of those is worse than saying
 * nothing, so the query names cancellations explicitly.
 */
export type CancelledTicket = {
  id: string;
  table: string;
  /** ISO instant of the cancellation. */
  at: string;
};

/**
 * One table sitting's worth of tickets that nobody has vouched for yet.
 *
 * Grouped by table session, not by order: a party that ordered in two rounds
 * before anyone reached the board has two held orders and still needs exactly
 * one tap, because the confirmation is about the TABLE, not about each ticket.
 * See migration 20261028000900.
 *
 * `sessionId` is null only if an order was stamped `hold_required` without a
 * session -- which should be impossible, and is therefore shown rather than
 * hidden: the card explains itself and the button is disabled instead of
 * pretending to work.
 */
export type HeldTable = {
  sessionId: string | null;
  table: string;
  placedAt: string;
  placedAtIso: string;
  ageMin: number;
  latest: string;
  note?: string;
  orders: { id: string; code: string }[];
  itemCount: number;
  items: KitchenTicket['items'];
};

export type KitchenScreenData = {
  restaurantName: string;
  /**
   * Namespaces Kitchen's local seen/missed-ticket state and single-speaker
   * coordination to this restaurant. Null on demo data.
   */
  restaurantId: string | null;
  tickets: KitchenTicket[];
  /** Active guest requests for staff to visit a table. */
  waiterCalls?: KitchenWaiterCall[];
  /**
   * Cancelled in the last fifteen minutes. The board announces new entries
   * once each -- a cook who has a pan on needs to hear a stop, not notice that
   * a card quietly vanished.
   */
  cancelled: CancelledTicket[];
  /**
   * Waiting for a human to say the party is really at that table. Empty in a
   * restaurant on the rotating code, because nothing is ever held there.
   */
  held?: HeldTable[];
  /**
   * Set when the database answered but this caller has no restaurant to show.
   * Distinct from a genuinely empty board: an empty board is good news, a
   * blocked one needs the user to do something. See lib/db/staff.ts.
   */
  blocked?: 'signed-out' | 'no-membership';
  /** The caller's role, so the board can explain itself in their words. */
  role: MemberRole | null;
  /**
   * Whether this caller may move tickets. False for two unrelated reasons --
   * the role, or the restaurant being read-only -- and `cannotAdvance` says
   * which, because "ask an owner" and "the plan has ended" are different
   * instructions.
   *
   * The database is still the authority: this only decides whether to show a
   * button that would be refused.
   */
  canAdvance: boolean;
  /** Staff who may clear table-service calls, subject to the write gate. */
  canResolveWaiterCalls?: boolean;
  cannotAdvance?: 'role' | 'plan';
  operatingMode?: OperatingMode;
  posIntegrationName?: string | null;
};

/**
 * How far back the board looks. Six hours covers a full dinner service
 * including the tail of it, and bounds the query regardless of how long the
 * restaurant has been using AutoDine.
 */
export const BOARD_WINDOW_HOURS = 6;

/** How long a cancellation stays worth announcing. Minutes. */
export const CANCELLED_WINDOW_MIN = 15;

/** Table label shown when an order has no table (takeaway, delivery). */
const NO_TABLE = 'Takeaway';

function minutesSince(iso: string, now: number): number {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((now - then) / 60_000));
}

export async function getKitchenScreenData(): Promise<KitchenScreenData | null> {
  const staff = await getStaffContextDetailed();

  // Nested rather than `!staff.ok && reason === ...` above, because a
  // narrowed && does not carry into the next if and the union stays wide.
  if (!staff.ok) {
    // Unconfigured: the screen falls back to its demo board.
    if (staff.reason === 'unconfigured') return null;
    // Configured but this caller has no restaurant: say which, so the screen
    // can prompt instead of showing a blank board that reads as "no orders".
    return {
      restaurantName: '',
      restaurantId: null,
      tickets: [],
      waiterCalls: [],
      cancelled: [],
      role: null,
      canAdvance: false,
      canResolveWaiterCalls: false,
      cannotAdvance: 'role',
      blocked: staff.reason,
    };
  }

  const { supabase, restaurantId, restaurantName, role, timezone, operatingMode, posIntegrationName } =
    staff.context;

  /**
   * Two independent gates, checked in the order the operator can act on them.
   *
   * A cashier cannot move tickets because the update policy on orders names
   * owner, manager and kitchen only -- not because the board feels like
   * restricting them. A read-only restaurant (trial ended, no plan) fails the
   * second half of the same policy.
   *
   * restaurant_can_write is a read; a transient failure here must not hide the
   * buttons, so the call is treated as "allowed" and the write path reports
   * whatever the database says.
   */
  let canAdvance = KITCHEN_ROLES.includes(role);
  let canResolveWaiterCalls = ['owner', 'manager', 'kitchen', 'cashier'].includes(role);
  let cannotAdvance: 'role' | 'plan' | undefined = canAdvance ? undefined : 'role';

  const now = Date.now();
  const cutoff = new Date(now - BOARD_WINDOW_HOURS * 3_600_000).toISOString();

  const cancelledCutoff = new Date(
    now - CANCELLED_WINDOW_MIN * 60_000
  ).toISOString();

  /**
   * Deployments may precede additive migrations. Fall back in two steps: first
   * retain the table-confirmation columns if only P5 announcement columns are
   * absent; only then fall back to the pre-confirmation schema. This avoids
   * making an unconfirmed table look ready just because voice status is new.
   */
  const orderColumnsWithHandoff =
    'id, code, table_id, customer_note, prep_status, placed_at, hold_required, confirmed_at, table_session_id, kitchen_announcement_status, kitchen_announcement_at, kitchen_announcement_error, kot_handoff_status, kot_handoff_at, kot_handoff_ref';
  const orderColumnsFull =
    'id, code, table_id, customer_note, prep_status, placed_at, hold_required, confirmed_at, table_session_id, kitchen_announcement_status, kitchen_announcement_at, kitchen_announcement_error';
  const orderColumnsWithHolds =
    'id, code, table_id, customer_note, prep_status, placed_at, hold_required, confirmed_at, table_session_id';
  const orderColumnsLegacy =
    'id, code, table_id, customer_note, prep_status, placed_at';
  const queryOrders = (columns: string) => readAllRows((from, to) => supabase
    .from('orders')
    .select(columns)
    .eq('restaurant_id', restaurantId)
    .neq('prep_status', 'cancelled')
    // Never drop an unfinished ticket because it aged past the history window.
    // Served rows are history, so only those are cutoff at BOARD_WINDOW_HOURS.
    .or(`prep_status.neq.served,placed_at.gte.${cutoff}`)
    .order('placed_at', { ascending: true }).order('id', { ascending: true }).range(from, to));

  // These reads depend only on the authenticated outlet. Start them together
  // on each poll, before fetching the dishes for the resulting ticket IDs.
  const [handoffAttempt, cancelledResult, writeCheck, waiterCallsResult] = await Promise.all([
    queryOrders(orderColumnsWithHandoff),
    readAllRows((from, to) => supabase
      .from('orders')
      .select('id, table_id, updated_at, placed_at')
      .eq('restaurant_id', restaurantId)
      .eq('prep_status', 'cancelled')
      .gte('updated_at', cancelledCutoff)
      .order('updated_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
    canAdvance || canResolveWaiterCalls
      ? supabase.rpc('restaurant_can_write', { p_restaurant_id: restaurantId })
      : null,
    readAllRows((from, to) => supabase
      .from('table_waiter_calls')
      .select('id, table_label_snapshot, created_at, announcement_status, announcement_error')
      .eq('restaurant_id', restaurantId)
      .eq('status', 'open')
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, to)),
  ]);

  if (writeCheck) {
    const { data: writable, error: writeCheckError } = writeCheck;
    if (writeCheckError) {
      console.error(`[kitchen] could not read the write state: ${writeCheckError.message}`);
    } else if (writable === false) {
      canAdvance = false;
      canResolveWaiterCalls = false;
      cannotAdvance = 'plan';
    }
  }
  const fullOrdersAttempt = handoffAttempt.error?.code === '42703'
    ? await queryOrders(orderColumnsFull)
    : null;
  const ordersWithHolds = fullOrdersAttempt?.error?.code === '42703'
    ? await queryOrders(orderColumnsWithHolds)
    : null;
  const ordersLegacy = ordersWithHolds?.error?.code === '42703'
    ? await queryOrders(orderColumnsLegacy)
    : null;
  const selectedOrdersAttempt = ordersLegacy ?? ordersWithHolds ?? fullOrdersAttempt ?? handoffAttempt;
  const noHoldColumns = Boolean(ordersLegacy);
  const noAnnouncementColumns = Boolean(ordersWithHolds || ordersLegacy);
  const noHandoffColumns = Boolean(fullOrdersAttempt || ordersWithHolds || ordersLegacy);
  const selectedRows = (selectedOrdersAttempt.data ?? []) as unknown as KitchenOrderRow[];

  const ordersResult = {
    data: selectedRows.map((row) => ({
      ...row,
      ...(noHoldColumns ? { hold_required: false, confirmed_at: null, table_session_id: null } : {}),
      ...(noAnnouncementColumns ? {
        kitchen_announcement_status: null,
        kitchen_announcement_at: null,
        kitchen_announcement_error: null,
      } : {}),
      ...(noHandoffColumns ? {
        kot_handoff_status: 'pending' as const,
        kot_handoff_at: null,
        kot_handoff_ref: null,
      } : {}),
    })),
    error: selectedOrdersAttempt.error,
  };

  if (ordersResult.error) {
    throw new Error(`Could not load orders: ${ordersResult.error.message}`);
  }
  if (cancelledResult.error) {
    throw new Error(`Could not load cancellations: ${cancelledResult.error.message}`);
  }

  /* One card per order, whatever the read returned.
   *
   * The read is offset-paged over a table that changes while it is being
   * paged: an order that leaves the filter between two pages (cancelled, or
   * older than the cutoff) shifts every later row up, so a row can land on two
   * pages and appear twice. The board then draws one order as two cards and
   * every action on it becomes ambiguous. Deduplicating by id keeps the
   * invariant the screen relies on -- one order, one card. */
  // A cancellation can land between the two reads. Never show a ticket
  // for cooking and cancellation in the same snapshot.
  const cancellations = new Map((cancelledResult.data ?? []).map(row => [row.id, row]));
  const cancelledRows = [...cancellations.values()];
  const rows = [...new Map(ordersResult.data.map(row => [row.id, row])).values()]
    .filter(row => !cancellations.has(row.id));

  const orderIds = rows.map((row) => row.id);
  const tableIds = [
    ...new Set(
      [...rows, ...cancelledRows].map((r) => r.table_id).filter(Boolean),
    ),
  ] as string[];

  // Separate queries rather than embedded selects: lib/db/database.ts is
  // hand-written and only declares the orders -> order_items relationship, so
  // an embed like dining_tables(label) resolves to SelectQueryError and will
  // not compile. Joining in JS also lets us order items by sort_order, which
  // is the sequence the kitchen wants them plated in.
  const [itemsResult, tablesResult] = await Promise.all([
    // An empty .in() list is a wasted round trip on a board that refreshes
    // every five seconds, so it is skipped rather than sent.
    orderIds.length
      ? readRowsForIds(orderIds, (ids, from, to) => supabase
          .from('order_items')
          .select(
            'order_id, item_id, qty, name_snapshot, variant_snapshot, addons_snapshot, is_veg, sort_order'
          )
          .in('order_id', ids)
          .order('sort_order', { ascending: true }).order('id', { ascending: true }).range(from, to))
      : Promise.resolve({ data: [], error: null }),
    readRowsForIds(tableIds, (ids, from, to) => supabase.from('dining_tables')
      .select('id, label').in('id', ids).order('id').range(from, to)),
  ]);

  if (itemsResult.error) {
    throw new Error(`Could not load order items: ${itemsResult.error.message}`);
  }
  if (tablesResult.error) {
    throw new Error(`Could not load tables: ${tablesResult.error.message}`);
  }
  const waiterCallsUnavailable = waiterCallsResult.error?.code === '42P01'
    || waiterCallsResult.error?.code === 'PGRST205';
  if (waiterCallsResult.error && !waiterCallsUnavailable) {
    throw new Error(`Could not load waiter calls: ${waiterCallsResult.error.message}`);
  }

  // Announcements use the order-time name/variant/add-on snapshots above. The
  // live menu pronunciation can change after an order is placed, so it is not
  // substituted into historical tickets; a future schema proposal may snapshot
  // that preference at order creation.

  const itemsByOrder = new Map<string, typeof itemsResult.data>();
  for (const item of itemsResult.data ?? []) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrder.set(item.order_id, list);
  }

  const labelByTable = new Map<string, string>();
  for (const table of tablesResult.data ?? []) {
    labelByTable.set(table.id, table.label);
  }

  const cancelled: CancelledTicket[] = cancelledRows.map((row) => ({
    id: row.id,
    table: (row.table_id && labelByTable.get(row.table_id)) || NO_TABLE,
    at: row.updated_at,
  }));

  /**
   * Held rows are NOT tickets.
   *
   * The cook's columns must never contain a ticket the floor has not accepted;
   * that is the whole point of the confirmation. They are pulled out here, in
   * one place, so no screen can accidentally render them as work to start.
   */
  const heldRows = rows.filter((row) => row.hold_required && !row.confirmed_at);
  const cookRows = rows.filter((row) => !(row.hold_required && !row.confirmed_at));

  const heldBySession = new Map<string, typeof heldRows>();
  for (const row of heldRows) {
    const key = row.table_session_id ?? `order:${row.id}`;
    const list = heldBySession.get(key) ?? [];
    list.push(row);
    heldBySession.set(key, list);
  }

  const held: HeldTable[] = [...heldBySession.entries()]
    .map(([, group]) => {
      const first = group[0]!;
      const items = group.flatMap((row) =>
        (itemsByOrder.get(row.id) ?? []).map((item) => {
          const portion = item.variant_snapshot?.trim() || undefined;
          const addons = (item.addons_snapshot ?? [])
            .map((name) => name?.trim())
            .filter((name): name is string => Boolean(name));
          return {
            qty: item.qty,
            name: item.name_snapshot,
            detail: [portion, ...addons].filter(Boolean).join(' · ') || undefined,
            ...(portion ? { portion } : {}),
            ...(addons.length ? { addons } : {}),
            veg: item.is_veg,
            spoken: undefined,
          };
        }),
      );
      const newest = group[group.length - 1]!;
      return {
        sessionId: first.table_session_id ?? null,
        table: (first.table_id && labelByTable.get(first.table_id)) || NO_TABLE,
        placedAt: clockTimeInZone(timezone, first.placed_at),
        placedAtIso: first.placed_at,
        ageMin: minutesSince(first.placed_at, now),
        latest: clockTimeInZone(timezone, newest.placed_at),
        note: group.map((row) => row.customer_note?.trim()).filter(Boolean).join(' · ') || undefined,
        orders: group.map((row) => ({
          id: row.id,
          code: row.code,
        })),
        itemCount: items.reduce((total, item) => total + item.qty, 0),
        items,
      };
    })
    .sort((a, b) => a.placedAtIso.localeCompare(b.placedAtIso));

  const tickets: KitchenTicket[] = cookRows.map((row) => {
    const items = (itemsByOrder.get(row.id) ?? []).map((item) => {
      const portion = item.variant_snapshot?.trim() || undefined;
      const addons = (item.addons_snapshot ?? [])
        .map((name) => name?.trim())
        .filter((name): name is string => Boolean(name));

      return {
        qty: item.qty,
        name: item.name_snapshot,
        detail: [portion, ...addons].filter(Boolean).join(' · ') || undefined,
        ...(portion ? { portion } : {}),
        ...(addons.length ? { addons } : {}),
        veg: item.is_veg,
        spoken: undefined,
      };
    });

    return {
      id: row.id,
      code: row.code,
      table: (row.table_id && labelByTable.get(row.table_id)) || NO_TABLE,
      placedAt: clockTimeInZone(timezone, row.placed_at),
      placedAtIso: row.placed_at,
      ageMin: minutesSince(row.placed_at, now),
      state: row.prep_status as KitchenPrepState,
      note: row.customer_note?.trim() || undefined,
      items,
      announcementStatus: row.kitchen_announcement_status ?? null,
      announcementAt: row.kitchen_announcement_at ?? null,
      announcementError: row.kitchen_announcement_error ?? null,
      kotHandoffStatus: normalizeKotHandoffStatus(row.kot_handoff_status),
      kotHandoffAt: row.kot_handoff_at ?? null,
      kotHandoffRef: row.kot_handoff_ref ?? null,
    };
  });

  const waiterCalls: KitchenWaiterCall[] = waiterCallsUnavailable
    ? []
    : (waiterCallsResult.data ?? []).map((row) => ({
        id: row.id,
        table: row.table_label_snapshot,
        createdAt: row.created_at,
        announcementStatus: row.announcement_status,
        announcementError: row.announcement_error,
      }));

  return {
    restaurantName,
    restaurantId,
    tickets,
    waiterCalls,
    cancelled,
    held,
    role,
    canAdvance,
    canResolveWaiterCalls,
    ...(cannotAdvance ? { cannotAdvance } : {}),
    operatingMode,
    posIntegrationName,
  };
}
