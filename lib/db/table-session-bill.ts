/**
 * What the sitting has already ordered, for the cart that is about to add to it.
 *
 * A guest who orders again places a new ticket in the same sitting; the tickets
 * are deliberately never merged. The cart in the browser only knows the new
 * items, so without this read the total on screen is short by everything that
 * has already gone to the kitchen. `public.get_table_session_bill` answers with
 * the guest's own session token and nothing else.
 *
 * Money stays in integer paise here. Turning paise into a rupee string is the
 * screen's job, exactly as it is for the cart's own lines.
 */

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/env';

export type SessionBillLine = {
  orderCode: string | null;
  name: string;
  qty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  isVeg: boolean | null;
  variant: string | null;
  addons: string | null;
};

export type TableSessionBill = {
  lines: SessionBillLine[];
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
};

type BillRow = {
  order_code: string | null;
  name: string | null;
  qty: number | string | null;
  unit_price_paise: number | string | null;
  line_total_paise: number | string | null;
  is_veg: boolean | null;
  variant: string | null;
  addons: unknown;
};

/** The add-on snapshot is a list of names on the menu; the bill says them as one phrase. */
export function addonsToText(addons: unknown): string | null {
  if (Array.isArray(addons)) {
    const names = addons
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object' && 'name' in entry) {
          const name = (entry as { name?: unknown }).name;
          return typeof name === 'string' ? name : null;
        }
        return null;
      })
      .filter((name): name is string => Boolean(name));
    return names.length > 0 ? names.join(', ') : null;
  }
  if (typeof addons === 'string' && addons.trim()) return addons.trim();
  return null;
}

function toPaise(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

/**
 * Null means "no sitting to show": no database, no token, or a token the
 * database no longer accepts. A screen renders nothing rather than a wrong bill.
 */
export async function getTableSessionBill(
  slug?: string | null,
  sessionToken?: string | null,
): Promise<TableSessionBill | null> {
  if (!isSupabaseConfigured) return null;
  if (!slug?.trim() || !sessionToken?.trim()) return null;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc('get_table_session_bill', {
    p_slug: slug,
    p_session_token: sessionToken,
  });

  if (error) throw new Error(`Could not load the sitting's bill: ${error.message}`);
  if (!data || typeof data !== 'object') return null;

  const bill = data as {
    lines?: BillRow[];
    subtotal_paise?: unknown;
    tax_paise?: unknown;
    total_paise?: unknown;
  };

  const lines: SessionBillLine[] = (bill.lines ?? [])
    .filter((row: BillRow) => typeof row.name === 'string')
    .map((row: BillRow) => ({
      orderCode: row.order_code ?? null,
      name: row.name as string,
      qty: toPaise(row.qty),
      unitPricePaise: toPaise(row.unit_price_paise),
      lineTotalPaise: toPaise(row.line_total_paise),
      isVeg: row.is_veg,
      variant: row.variant,
      addons: addonsToText(row.addons),
    }));

  if (lines.length === 0) return null;

  return {
    lines,
    subtotalPaise: toPaise(bill.subtotal_paise),
    taxPaise: toPaise(bill.tax_paise),
    totalPaise: toPaise(bill.total_paise),
  };
}
