'use server';

import { revalidatePath } from 'next/cache';
import { getStaffContextDetailed } from '@/lib/db/staff';
import { canUseKot, loadOrderKots } from '@/lib/db/kot';
import { loadRestaurantPrinterState, type PrinterSummary } from '@/lib/db/printers';
import type { KotPrintChannel, KotTicketSummary } from '@/lib/kot';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OrderKotsResult =
  | {
      ok: true;
      tickets: KotTicketSummary[];
      printers: PrinterSummary[];
      printerUnavailable?: string;
    }
  | { ok: false; error: string };

export async function getOrderKotsForPrintAction(orderId: string): Promise<OrderKotsResult> {
  if (!UUID_RE.test(String(orderId ?? '').trim())) {
    return { ok: false, error: 'Invalid order.' };
  }
  const staff = await getStaffContextDetailed();
  if (!staff.ok) return { ok: false, error: 'Sign in required.' };
  if (!canUseKot(staff.context.role)) {
    return { ok: false, error: 'Not allowed.' };
  }

  try {
    const [tickets, printerState] = await Promise.all([
      loadOrderKots(
        staff.context.supabase,
        staff.context.restaurantId,
        orderId,
        staff.context.timezone,
        staff.context.restaurantName,
        { ensure: true },
      ),
      loadRestaurantPrinterState(staff.context.supabase, staff.context.restaurantId),
    ]);

    if (tickets.length === 0) {
      return { ok: false, error: 'No KOT ready for this order.' };
    }
    return {
      ok: true,
      tickets,
      printers: printerState.printers,
      ...(printerState.unavailable ? { printerUnavailable: printerState.unavailable } : {}),
    };
  } catch {
    return { ok: false, error: 'KOT tickets could not be prepared. Refresh and try again.' };
  }
}

export type ClaimKotResult =
  | { ok: true; claimed: boolean; copyNumber?: number; reason?: string }
  | { ok: false; error: string };

export async function claimKotAutoPrintAction(ticketId: string): Promise<ClaimKotResult> {
  if (!UUID_RE.test(String(ticketId ?? '').trim())) {
    return { ok: false, error: 'Invalid KOT.' };
  }
  const staff = await getStaffContextDetailed();
  if (!staff.ok) return { ok: false, error: 'Sign in required.' };
  if (!canUseKot(staff.context.role)) return { ok: false, error: 'Not allowed.' };

  const { data, error } = await staff.context.supabase.rpc('claim_kot_auto_print', {
    p_ticket_id: ticketId,
  });
  if (error) return { ok: false, error: error.message };

  const payload = (data ?? {}) as { claimed?: boolean; copy_number?: number; reason?: string };
  return {
    ok: true,
    claimed: Boolean(payload.claimed),
    copyNumber: typeof payload.copy_number === 'number' ? payload.copy_number : undefined,
    reason: typeof payload.reason === 'string' ? payload.reason : undefined,
  };
}

export type RecordKotPrintResult =
  | { ok: true; printCount: number; isReprint: boolean; autoPrintStatus: string }
  | { ok: false; error: string };

export async function recordKotPrintAction(input: {
  ticketId: string;
  channel: KotPrintChannel;
  ok: boolean;
  printerId?: string | null;
  printerName?: string | null;
  error?: string | null;
}): Promise<RecordKotPrintResult> {
  if (!UUID_RE.test(String(input.ticketId ?? '').trim())) {
    return { ok: false, error: 'Invalid KOT.' };
  }
  if (
    input.channel !== 'bridge_auto' &&
    input.channel !== 'bridge_manual' &&
    input.channel !== 'browser'
  ) {
    return { ok: false, error: 'Invalid print channel.' };
  }

  const staff = await getStaffContextDetailed();
  if (!staff.ok) return { ok: false, error: 'Sign in required.' };
  if (!canUseKot(staff.context.role)) return { ok: false, error: 'Not allowed.' };

  const { data, error } = await staff.context.supabase.rpc('record_kot_print', {
    p_ticket_id: input.ticketId,
    p_channel: input.channel,
    p_ok: Boolean(input.ok),
    p_printer_id: input.printerId && UUID_RE.test(input.printerId) ? input.printerId : null,
    p_printer_name: input.printerName ?? null,
    p_error: input.error ?? null,
  });

  if (error) return { ok: false, error: error.message };

  const payload = (data ?? {}) as {
    print_count?: number;
    is_reprint?: boolean;
    auto_print_status?: string;
  };

  revalidatePath('/dashboard/kot');
  revalidatePath('/dashboard/orders');
  revalidatePath('/cashier');

  return {
    ok: true,
    printCount: typeof payload.print_count === 'number' ? payload.print_count : 0,
    isReprint: Boolean(payload.is_reprint),
    autoPrintStatus: String(payload.auto_print_status ?? 'printed'),
  };
}
