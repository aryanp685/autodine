/**
 * Cancelling a ticket from the staff side.
 *
 * Guest and staff cancellation are the same database function --
 * public.cancel_order() -- because the rules about money and about served food
 * must not exist in two places. What differs is who the caller is and what
 * they are allowed to do:
 *
 *   guest   the guest token, ten minutes, only while the kitchen has not
 *           started
 *   staff   Owner, Manager or Cashier membership in this restaurant
 *
 * Kitchen is deliberately excluded from ordinary cancellation because the
 * refusal depends on payment state; that action would otherwise disclose
 * whether a ticket was paid. Kitchen can still reject an unconfirmed held
 * table through its separate, nonfinancial action. A paid order needs the
 * audited refund workflow; cancellation must never stand in for a refund.
 *
 * Nothing here trusts the browser for identity. The restaurant comes from the
 * signed-in session, the order is checked against it before the call, and the
 * function re-checks the membership itself.
 */

'use server';

import { revalidatePath } from 'next/cache';
import { CASHIER_ROLES, getStaffContext } from '@/lib/db/staff';

export type CancelTicketResult = { ok: true; message: string } | { ok: false; error: string };

/** Every screen that shows a ticket, so none of them keeps a dead one. */
const SCREENS = ['/kitchen', '/cashier', '/dashboard/orders', '/dashboard'];

const ORDER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CANCELLATION_UNCONFIRMED =
  'We could not confirm the cancellation. Refresh the board and check the order status before retrying.';

function revalidateOrderScreens() {
  for (const path of SCREENS) revalidatePath(path);
}

export async function cancelStaffOrderAction(input: {
  orderId: string;
  reason?: string;
}): Promise<CancelTicketResult> {
  const orderId = typeof input?.orderId === 'string' ? input.orderId.trim() : '';
  if (!ORDER_ID_RE.test(orderId)) {
    return { ok: false, error: 'This order reference is not valid. Refresh the board and try again.' };
  }

  const reason = typeof input?.reason === 'string' && input.reason.trim()
    ? input.reason.trim().slice(0, 120)
    : 'staff';

  try {
    const staff = await getStaffContext();
    if (!staff) {
      return { ok: false, error: 'Not signed in, or the database is not connected.' };
    }

    const { supabase, restaurantId, role } = staff;
    if (!CASHIER_ROLES.includes(role)) {
      return { ok: false, error: 'Only an owner, manager or cashier can cancel an order.' };
    }

    // The database-backed finance projection is independently role-scoped.
    // It lets this action return useful cashier feedback without opening
    // payment_status to the Kitchen role through the base table.
    const { data: order, error: readError } = await supabase
      .from('orders_finance')
      .select('id, prep_status, payment_status')
      .eq('id', orderId)
      .eq('restaurant_id', restaurantId)
      .maybeSingle();

    if (readError) {
      console.error('[cancelStaffOrderAction] status read failed', readError);
      return { ok: false, error: 'Could not check this ticket. Refresh the board and try again.' };
    }
    if (!order) return { ok: false, error: 'That ticket is no longer on the board.' };

    if (order.prep_status === 'cancelled') {
      revalidateOrderScreens();
      return { ok: true, message: 'This order was already cancelled.' };
    }
    if (order.payment_status !== 'pending') {
      return {
        ok: false,
        error: 'This order has already been paid. Use the audited refund workflow if money must be returned.',
      };
    }
    if (order.prep_status === 'served') {
      return { ok: false, error: 'This order has already been served.' };
    }

    const { data, error } = await supabase.rpc('cancel_order', {
      p_order_id: orderId,
      p_reason: reason,
    });

    if (error) {
      if (error.code === 'P0001' || error.code === '42501' || error.code === 'P0002') {
        return { ok: false, error: error.message };
      }
      console.error('[cancelStaffOrderAction] unexpected failure', error);
      return { ok: false, error: CANCELLATION_UNCONFIRMED };
    }

    const payload = data && typeof data === 'object' && !Array.isArray(data)
      ? data as Record<string, unknown>
      : null;
    if (payload?.status !== 'cancelled') {
      return { ok: false, error: CANCELLATION_UNCONFIRMED };
    }

    revalidateOrderScreens();
    return {
      ok: true,
      message: payload.already === true
        ? 'This order was already cancelled.'
        : 'Order cancelled. The kitchen has been told.',
    };
  } catch (error) {
    console.error('[cancelStaffOrderAction] unexpected failure', error);
    return { ok: false, error: CANCELLATION_UNCONFIRMED };
  }
}

export type KotHandoffActionResult =
  | { ok: true; status: 'pending' | 'entered_in_pos'; message: string }
  | { ok: false; error: string };

/** Record a manual POS handoff and return a result the staff member can see. */
export async function toggleOrderKotHandoffAction(input: {
  orderId: string;
  nextStatus: 'pending' | 'entered_in_pos';
}): Promise<KotHandoffActionResult> {
  const orderId = String(input?.orderId ?? '').trim();
  const next = input?.nextStatus;
  if (!ORDER_ID_RE.test(orderId)) return { ok: false, error: 'This order reference is not valid. Refresh the ledger and try again.' };
  if (next !== 'pending' && next !== 'entered_in_pos') {
    return { ok: false, error: 'Choose a valid POS handoff status.' };
  }

  const staff = await getStaffContext();
  if (!staff) {
    return { ok: false, error: 'Sign in to update the POS handoff status.' };
  }

  const { data, error } = await staff.supabase.rpc('record_order_kot_handoff', {
    p_order_id: orderId,
    p_status: next,
    p_pos_ref: null,
  });

  if (error) {
    if (error.code === '42501' || error.code === 'P0002' || error.code === '22023') {
      return { ok: false, error: error.message };
    }
    console.error('[toggleOrderKotHandoffAction] unexpected failure', error);
    return { ok: false, error: 'The POS handoff could not be saved. Refresh the ledger and check the current status before retrying.' };
  }

  const payload = data && typeof data === 'object' && !Array.isArray(data)
    ? data as Record<string, unknown>
    : null;
  if (payload?.kot_handoff_status !== next) {
    return { ok: false, error: 'The POS handoff update could not be confirmed. Refresh the ledger and check the current status before retrying.' };
  }

  revalidatePath('/dashboard/orders');
  revalidatePath('/kitchen');

  return {
    ok: true,
    status: next,
    message: next === 'entered_in_pos'
      ? 'Marked as entered in the POS.'
      : 'POS handoff reset to Awaiting POS entry.',
  };
}
