/**
 * GET /api/staff/kot-pending
 *
 * Returns recent (last 15 min) unprinted KOTs eligible for silent local
 * Print Bridge auto-print, plus the restaurant's configured thermal printers.
 *
 * - Tenant-isolated: restaurantId comes strictly from the staff session.
 * - Role-gated: owner, manager, cashier, waiter only (`kitchen` is excluded).
 * - Zero prices, taxes, or payment fields.
 */

import { NextResponse } from 'next/server';
import { getStaffContextDetailed } from '@/lib/db/staff';
import { canUseKot, loadPendingAutoPrintKots } from '@/lib/db/kot';
import { loadRestaurantPrinters } from '@/lib/db/printers';

export const dynamic = 'force-dynamic';

export async function GET() {
  const staff = await getStaffContextDetailed();
  if (!staff.ok) {
    if (staff.reason === 'unconfigured') {
      return NextResponse.json({ tickets: [], printers: [] }, { headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { context } = staff;
  if (!canUseKot(context.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const printers = await loadRestaurantPrinters(context.supabase, context.restaurantId);
  const autoPrinters = printers.filter(
    (p) => p.printerType === 'thermal' && p.autoPrintKot && p.connectionType !== 'browser_os',
  );
  if (autoPrinters.length === 0) {
    return NextResponse.json(
      { hasAutoPrinters: false, tickets: [], printers: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const tickets = await loadPendingAutoPrintKots(
    context.supabase,
    context.restaurantId,
    context.timezone,
    context.restaurantName,
  );

  return NextResponse.json(
    { hasAutoPrinters: true, tickets, printers: autoPrinters },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
