/**
 * Kitchen board actions.
 *
 * The only mutation is advancing a ticket's prep_status, and the NEXT state
 * IS NEVER TAKEN FROM THE CLIENT. The form posts an order id and nothing
 * else; the action reads the ticket's current state from the database and
 * derives the next one from PREP_TRANSITIONS.
 *
 * Why: if the browser could post 'served' directly, a single click could skip
 * a ticket from 'new' to 'served'. Nothing would crash and no policy would
 * fire -- the kitchen would simply never cook the food. That is exactly the
 * class of bug that is invisible in testing and expensive in a real service.
 *
 * Reverting is deliberately not offered. There is no 'served' -> 'ready'
 * transition, so a mis-tap cannot be silently undone and there is no way to
 * make a ticket disappear from the board without serving it.
 *
 * Authorisation is RLS plus an explicit membership check: the update is
 * filtered by the caller's restaurant through lib/db/staff.ts, so a forged
 * order id belonging to another restaurant affects zero rows.
 */

'use server';

import { revalidatePath } from 'next/cache';
import { getStaffContext, KITCHEN_ROLES } from '@/lib/db/staff';
import { getSoldOutMenu, type SoldOutMenu } from '@/lib/db/sold-out';
import { nextPrepState } from '@/lib/db/prep';
import type { KitchenPrepState } from '@/lib/db/kitchen-screen';
import { dispatchKotHandoffWebhook } from '@/lib/kot-handoff';
import { normalizeKotHandoffStatus, type KotHandoffStatus } from '@/lib/operating-mode';

const KITCHEN_PATH = '/kitchen';

export type AdvanceResult =
  | { ok: true; state: KitchenPrepState | null }
  | { ok: false; error: string };

/**
 * The answer to "I vouched for this table".
 *
 * `confirmed: 0` is a SUCCESS, not a failure: it means somebody else got there
 * first (a second tablet, a second tap, the same person twice). The board reads
 * it as "already done" and settles, instead of showing an error for something
 * that is already true. That distinction is the whole duplicate-confirmation
 * story, and it is decided by the database's own UPDATE predicate, not here.
 */
export type ConfirmResult =
  | { ok: true; confirmed: number }
  | { ok: false; error: string };

export type AnnouncementClaimResult =
  | { ok: true; claimed: boolean }
  | { ok: false; error: string };

/**
 * Elect one kitchen device to announce a newly arrived order. Web Locks only
 * coordinate tabs in one browser profile; the SECURITY DEFINER RPC arbitrates
 * across devices and verifies the caller's kitchen membership.
 */
export async function claimKitchenOrderAnnouncementAction(
  orderId: string,
): Promise<AnnouncementClaimResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return { ok: false, error: 'That order is no longer on the board.' };
  }

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Not signed in, or the database is not connected.' };
  }

  if (!KITCHEN_ROLES.includes(staff.role)) {
    return { ok: false, error: 'Only kitchen staff can claim an order announcement.' };
  }

  const { data, error } = await staff.supabase.rpc('claim_kitchen_order_announcement', {
    p_order_id: orderId,
  });

  if (error) {
    return { ok: false, error: error.code === '42501'
      ? 'Kitchen permission was not available for this announcement.'
      : error.message };
  }

  return { ok: true, claimed: data === true };
}

export async function recordKitchenAnnouncementResultAction(input: {
  orderId: string;
  status: 'announced' | 'failed';
  failureReason?: string;
}): Promise<{ ok: boolean }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.orderId)) return { ok: false };
  const staff = await getStaffContext();
  if (!staff || !KITCHEN_ROLES.includes(staff.role)) return { ok: false };
  const { data, error } = await staff.supabase.rpc('record_kitchen_announcement_result', {
    p_order_id: input.orderId,
    p_status: input.status,
    p_failure_reason: input.failureReason?.slice(0, 200) ?? null,
  });
  return { ok: !error && data === true };
}

export async function claimTableWaiterCallAnnouncementAction(callId: string): Promise<AnnouncementClaimResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(callId)) return { ok: false, error: 'That waiter call is no longer active.' };
  const staff = await getStaffContext();
  if (!staff) return { ok: false, error: 'Not signed in, or the database is not connected.' };
  if (!['owner', 'manager', 'kitchen', 'cashier', 'waiter'].includes(staff.role)) {
    return { ok: false, error: 'You cannot announce waiter calls for this restaurant.' };
  }
  const { data, error } = await staff.supabase.rpc('claim_table_waiter_call_announcement', { p_call_id: callId });
  if (error) return { ok: false, error: error.code === '42501' ? 'Waiter-call permission was not available.' : error.message };
  return { ok: true, claimed: data === true };
}

export async function recordTableWaiterCallAnnouncementAction(input: {
  callId: string;
  status: 'announced' | 'failed';
  failureReason?: string;
}): Promise<{ ok: boolean }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.callId)) return { ok: false };
  const staff = await getStaffContext();
  if (!staff || !['owner', 'manager', 'kitchen', 'cashier', 'waiter'].includes(staff.role)) return { ok: false };
  const { data, error } = await staff.supabase.rpc('record_table_waiter_call_announcement', {
    p_call_id: input.callId,
    p_status: input.status,
    p_failure_reason: input.failureReason?.slice(0, 200) ?? null,
  });
  return { ok: !error && data === true };
}

export async function resolveTableWaiterCallAction(callId: string): Promise<{ ok: boolean; error?: string }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(callId)) return { ok: false, error: 'That waiter call is no longer active.' };
  const staff = await getStaffContext();
  if (!staff) return { ok: false, error: 'Not signed in, or the database is not connected.' };
  if (!['owner', 'manager', 'kitchen', 'cashier', 'waiter'].includes(staff.role)) {
    return { ok: false, error: 'You cannot clear waiter calls for this restaurant.' };
  }
  const { data, error } = await staff.supabase.rpc('resolve_table_waiter_call', { p_call_id: callId });
  if (error) return { ok: false, error: error.code === '42501' ? 'Waiter-call permission was not available.' : error.message };
  if (data) revalidatePath(KITCHEN_PATH);
  return data ? { ok: true } : { ok: false, error: 'This waiter call was already cleared on another screen.' };
}

/**
 * Advance one ticket to the next prep state.
 *
 * Returns a result rather than redirecting, because the kitchen board is a
 * client component that keeps an optimistic copy: it needs to know whether to
 * commit the optimistic move or roll it back. Redirecting here would throw
 * away the board's scroll position and audio state on every tap.
 */
export async function advanceOrderAction(
  orderId: string
): Promise<AdvanceResult> {
  if (!orderId) return { ok: false, error: 'Missing order.' };

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Not signed in, or the database is not connected.' };
  }

  const { supabase, restaurantId, role } = staff;

  // The board hides these buttons for a role that cannot write, but hiding a
  // button is not a permission check: a request can be replayed by hand. The
  // database refuses this anyway (orders_staff_update names owner, manager and
  // kitchen); returning a sentence here means the operator reads a reason
  // instead of a Postgres policy error.
  if (!KITCHEN_ROLES.includes(role)) {
    return {
      ok: false,
      error: `A ${role} can see the kitchen board but cannot move tickets. Ask an owner, a manager or kitchen staff.`,
    };
  }

  // Read the current state. restaurant_id is bound explicitly even though RLS
  // already scopes it, so the query doubles as an existence check this caller
  // is allowed to see.
  const { data: order, error: readError } = await supabase
    .from('orders')
    .select('id, prep_status')
    .eq('id', orderId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (readError) {
    return { ok: false, error: `Could not read the ticket: ${readError.message}` };
  }
  if (!order) {
    // Either it does not exist or it belongs to another restaurant. Same
    // answer either way: never confirm which.
    return { ok: false, error: 'That ticket is no longer on the board.' };
  }

  // Derived from the value in the DATABASE, never from the request. See
  // lib/db/prep.ts for why this single definition is shared.
  const next = nextPrepState(order.prep_status);
  if (!next) {
    // Already served or cancelled. Treat as success with no change, so the
    // board settles instead of showing a scary error for a double-tap.
    return { ok: true, state: (order.prep_status as KitchenPrepState) ?? null };
  }

  /**
   * `.select()` IS THE POINT, not a convenience.
   *
   * Without it, a write that RLS filters out -- a read-only restaurant, a role
   * that lost permission between the read and the write -- returns
   * `{ error: null }` and zero rows. The board would accept that as success,
   * move the ticket optimistically, and then quietly put it back on the next
   * refresh, while the kitchen believed it had been marked ready. Asking for
   * the updated row turns "nothing happened" into something this action can
   * see and report.
   *
   * THE THIRD `.eq` IS A COMPARE-AND-SET, and it is not housekeeping.
   *
   * Two screens work this board at once: a wall tablet and a phone on the
   * pass. Both read `new`, so both compute `preparing` -- harmless, the same
   * value twice. The dangerous interleaving is slower: tablet A reads `new`,
   * the cook taps on B, B reads `preparing` and writes `ready`, and only then
   * does A's write land. Without the predicate below that write is
   * unconditional, so a ticket that is in the pass goes BACK to `preparing`:
   * food already cooked, on a board that now says it is not. Matching the
   * state we read makes the loser update zero rows, which the caller reports
   * as "moved on another screen -- the board will catch up".
   */
  const { data: updated, error: updateError } = await supabase
    .from('orders')
    .update({ prep_status: next })
    .eq('id', orderId)
    .eq('restaurant_id', restaurantId)
    .eq('prep_status', order.prep_status)
    .select('id, prep_status');

  if (updateError) {
    // 42501 is "permission denied", which here means the second half of the
    // update policy failed: the restaurant is read-only. Naming that is more
    // useful than repeating the Postgres text to a cook.
    if (updateError.code === '42501') {
      return {
        ok: false,
        error: 'This restaurant is read-only right now, so tickets cannot be moved. The account can view orders, menus and reports until a plan is active.',
      };
    }
    return { ok: false, error: `Could not update the ticket: ${updateError.message}` };
  }

  if (!updated || updated.length === 0) {
    return {
      ok: false,
      error: 'The ticket did not change. It may have been moved or cancelled on another screen — the board will catch up on the next refresh.',
    };
  }

  revalidatePath(KITCHEN_PATH);
  return { ok: true, state: next as KitchenPrepState };
}

/**
 * Accept every held ticket in one table sitting.
 *
 * The client sends a SESSION id, never a list of orders, a count, or a role.
 * confirm_table_orders reads the session's restaurant from the database,
 * checks the caller's membership and role itself, and updates only rows that
 * are still held and still unconfirmed in one statement. So:
 *
 *   - a forged session id from another restaurant matches zero rows and is
 *     refused by the membership check before that;
 *   - a replayed tap cannot confirm anything twice;
 *   - a race between two tablets has exactly one winner, decided by
 *     `confirmed_at is null` inside the UPDATE.
 *
 * Nothing here is trusted from the request, which is why the function can be
 * called with nothing but an id.
 */
export async function confirmTableAction(tableSessionId: string): Promise<ConfirmResult> {
  if (!tableSessionId) return { ok: false, error: 'That table is no longer on the board.' };

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Not signed in, or the database is not connected.' };
  }

  if (!KITCHEN_ROLES.includes(staff.role) && staff.role !== 'waiter') {
    return {
      ok: false,
      error: `A ${staff.role} can see the board but cannot confirm a table. Ask an owner, a manager, kitchen, or waiter staff.`,
    };
  }

  const { supabase } = staff;

  const { data, error } = await supabase.rpc('confirm_table_orders', {
    p_table_session_id: tableSessionId,
  });

  if (error) {
    if (error.code === '42501') {
      return {
        ok: false,
        error: 'This restaurant is read-only right now, so tables cannot be confirmed.',
      };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath(KITCHEN_PATH);

  // Postgres returns the row count of the UPDATE. 0 is "already confirmed".
  const confirmed = typeof data === 'number' ? data : 0;
  return { ok: true, confirmed };
}

/**
 * "Not our table."
 *
 * Cancels only held, unconfirmed, still-open tickets in that sitting. A ticket
 * somebody already vouched for is not touched -- undoing that is cancel_order's
 * job, with its own rules about money and timing.
 *
 * The reason is optional and is appended to the guest-visible note, because a
 * guest whose order vanished deserves a sentence rather than silence.
 */
export async function rejectTableAction(
  tableSessionId: string,
  reason?: string,
): Promise<ConfirmResult> {
  if (!tableSessionId) return { ok: false, error: 'That table is no longer on the board.' };

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Not signed in, or the database is not connected.' };
  }

  if (!KITCHEN_ROLES.includes(staff.role)) {
    return {
      ok: false,
      error: `A ${staff.role} can see the board but cannot reject a table. Ask an owner, a manager or kitchen staff.`,
    };
  }

  const { supabase } = staff;

  const { data, error } = await supabase.rpc('reject_table_orders', {
    p_table_session_id: tableSessionId,
    p_reason: (reason ?? '').trim() || null,
  });

  if (error) {
    if (error.code === '42501') {
      return {
        ok: false,
        error: 'This restaurant is read-only right now, so tables cannot be rejected.',
      };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath(KITCHEN_PATH);
  return { ok: true, confirmed: typeof data === 'number' ? data : 0 };
}

export type KotHandoffResult =
  | { ok: true; status: KotHandoffStatus; posRef?: string | null }
  | { ok: false; error: string };

/**
 * Mark an order as handed off to the restaurant's existing POS (or reset to pending).
 * Accessible to owner, manager, cashier, waiter, and kitchen staff so the ticket
 * is never punched twice between AutoDine KDS and the billing terminal.
 */
export async function recordOrderKotHandoffAction(
  orderId: string,
  status: 'pending' | 'entered_in_pos',
  posRef?: string | null,
): Promise<KotHandoffResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return { ok: false, error: 'That order is no longer on the board.' };
  }

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Not signed in, or the database is not connected.' };
  }

  const normalized = normalizeKotHandoffStatus(status);
  if (normalized !== 'pending' && normalized !== 'entered_in_pos') {
    return { ok: false, error: 'Invalid KOT handoff status.' };
  }

  const { data, error } = await staff.supabase.rpc('record_order_kot_handoff', {
    p_order_id: orderId,
    p_status: normalized,
    p_pos_ref: (posRef ?? '').trim().slice(0, 60) || null,
  });

  if (error) {
    return {
      ok: false,
      error:
        error.code === '42501'
          ? 'You do not have permission to update KOT handoff status.'
          : error.message,
    };
  }

  revalidatePath(KITCHEN_PATH);
  revalidatePath('/dashboard/orders');
  const payload = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    ok: true,
    status: normalizeKotHandoffStatus(payload.kot_handoff_status),
    posRef: typeof payload.kot_handoff_ref === 'string' ? payload.kot_handoff_ref : null,
  };
}

/**
 * Dispatch an optional signed HTTPS KOT handoff webhook to the outlet's existing POS.
 * Only owner or manager can read `restaurant_pos_integrations` (webhook credentials).
 */
export async function sendKotHandoffWebhookAction(orderId: string): Promise<KotHandoffResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
    return { ok: false, error: 'That order is no longer on the board.' };
  }

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Not signed in, or the database is not connected.' };
  }

  if (staff.role !== 'owner' && staff.role !== 'manager') {
    return { ok: false, error: 'Only an owner or manager can dispatch a POS webhook.' };
  }

  const { data: order, error: orderErr } = await staff.supabase
    .from('orders')
    .select('id, code, table_id, customer_note, placed_at')
    .eq('id', orderId)
    .eq('restaurant_id', staff.restaurantId)
    .maybeSingle();

  if (orderErr || !order) {
    return { ok: false, error: 'Order not found for this outlet.' };
  }

  const [itemsRes, tableRes] = await Promise.all([
    staff.supabase
      .from('order_items')
      .select('name_snapshot, qty, variant_snapshot, addons_snapshot')
      .eq('order_id', order.id)
      .order('sort_order', { ascending: true }),
    order.table_id
      ? staff.supabase
          .from('dining_tables')
          .select('label')
          .eq('id', order.table_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const dispatch = await dispatchKotHandoffWebhook({
    supabase: staff.supabase,
    restaurantId: staff.restaurantId,
    payload: {
      event: 'kot.handoff',
      restaurantId: staff.restaurantId,
      orderId: order.id,
      code: order.code,
      table: tableRes.data?.label ?? 'Takeaway',
      placedAt: order.placed_at,
      note: order.customer_note ?? null,
      items: (itemsRes.data ?? []).map((item) => ({
        name: item.name_snapshot,
        qty: item.qty,
        detail: [item.variant_snapshot, ...(item.addons_snapshot ?? [])].filter(Boolean).join(' · ') || null,
      })),
    },
  });

  if (dispatch.skipped) {
    return { ok: false, error: dispatch.error ?? 'No POS webhook configured.' };
  }

  const nextStatus: KotHandoffStatus = dispatch.ok ? 'webhook_sent' : 'webhook_failed';
  await staff.supabase.rpc('record_order_kot_handoff', {
    p_order_id: order.id,
    p_status: nextStatus,
    p_pos_ref: dispatch.ok ? 'webhook' : null,
  });

  revalidatePath(KITCHEN_PATH);
  revalidatePath('/dashboard/orders');

  if (!dispatch.ok) {
    return { ok: false, error: dispatch.error ?? 'POS webhook failed.' };
  }
  return { ok: true, status: 'webhook_sent', posRef: 'webhook' };
}

/**
 * The sold-out switch on the pass.
 *
 * The list is read when the panel opens rather than shipped with the board:
 * the board can sit open for a whole service, and a stale sold-out list is
 * worse than none -- a cook would 86 a dish that came back an hour ago.
 *
 * The write itself is `set_item_sold_out` (migration 20261207000100), the one
 * item column a kitchen member may change. It re-checks the role and the
 * account's write gate in the database, so the checks here only decide which
 * sentence to show; they never stand in for the check that enforces.
 */
export type SoldOutMenuResult =
  | { ok: true; menu: SoldOutMenu }
  | { ok: false; error: string };

export type SoldOutResult =
  | { ok: true; name: string; available: boolean }
  | { ok: false; error: string };

const SOLD_OUT_ROLES = ['owner', 'manager', 'kitchen'];

export async function loadSoldOutMenuAction(): Promise<SoldOutMenuResult> {
  const staff = await getStaffContext();
  if (!staff) return { ok: false, error: 'Not signed in, or the database is not connected.' };
  if (!KITCHEN_ROLES.includes(staff.role)) {
    return { ok: false, error: 'Only kitchen staff can take a dish off the menu.' };
  }

  try {
    const menu = await getSoldOutMenu();
    if (!menu) return { ok: false, error: 'Not signed in, or the database is not connected.' };
    return { ok: true, menu };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not load the menu.',
    };
  }
}

export async function setItemSoldOutAction(
  itemId: string,
  soldOut: boolean
): Promise<SoldOutResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(itemId)) {
    return { ok: false, error: 'That dish is no longer on the menu.' };
  }

  const staff = await getStaffContext();
  if (!staff) return { ok: false, error: 'Not signed in, or the database is not connected.' };
  if (!SOLD_OUT_ROLES.includes(staff.role)) {
    return { ok: false, error: 'Only an owner, a manager or kitchen staff can mark a dish sold out.' };
  }

  const { data, error } = await staff.supabase.rpc('set_item_sold_out', {
    p_item: itemId,
    p_sold_out: soldOut,
  });

  if (error) return { ok: false, error: error.message };

  const payload = (data ?? {}) as { name?: string; available?: boolean };

  // The owner's editor shows the same boolean, so it must not keep serving the
  // state from before this tap.
  revalidatePath('/dashboard/menus');
  revalidatePath(KITCHEN_PATH);

  return {
    ok: true,
    name: payload.name ?? 'Dish',
    available: payload.available ?? !soldOut,
  };
}
