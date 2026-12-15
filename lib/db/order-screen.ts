/**
 * One order, for the confirmation screen and for the guest's own controls.
 *
 * HOW A GUEST PROVES AN ORDER IS THEIRS
 *
 * Not by its code. A code like "MA-K3F9Q" is short, printed on the screen, and
 * read out at the counter -- it is a reference, not a secret. Until migration
 * 00600 an anonymous visitor could not read public.orders at all (the only
 * policies on it are for signed-in staff), which is why every guest used to
 * see "Order not found" on their own order.
 *
 * So the order carries an unguessable guest_token, issued once in the link the
 * guest is redirected to after placing. The token is the credential, and the
 * read goes through public.get_public_order(), a SECURITY DEFINER function
 * that returns nothing unless slug, code and token all match.
 *
 * A guest who loses the link cannot see the order here. That is a real cost
 * and it is the honest one: the alternative is a page that shows somebody
 * else's bill to anyone who guesses five characters.
 */

import { normalizeGoogleReviewInput } from '@/lib/settings-input';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { readPublicRestaurant } from '@/lib/db/public-restaurant';
import { isOrderToken } from '@/lib/db/order-status';
import { publicAssetUrl } from '@/lib/storage/assets';

/**
 * How long after placing an order a guest may still change or cancel it.
 *
 * Mirrors k_guest_window inside public.cancel_order(). The database is the one
 * that decides -- this only stops the buttons being drawn on an order the
 * database would refuse, so the screen and the rule cannot tell different
 * stories.
 */
export const GUEST_CHANGE_WINDOW_MS = 10 * 60 * 1000;

export type OrderLine = {
  /** order_items.id. Needed to change the quantity of this line. */
  id: string;
  name: string;
  qty: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  isVeg: boolean | null;
  /** Which portion, as it was when the order was placed. */
  variantName: string | null;
  /** Add-ons as they were charged, e.g. ["Extra cheese"]. */
  addons: string[];
};

export type OrderScreenData = {
  id: string;
  code: string;
  restaurantName: string;
  restaurantLogoUrl?: string | null;
  restaurantTagline?: string | null;
  /** Published brand state; absent = the product's own guest style. */
  brandState?: { brandThemeEnabled?: boolean | null; brandTheme?: unknown | null } | null;
  /**
   * Which table the order is going to, or null for a counter order.
   *
   * This is the line the guest checks first: not a reference number, but
   * whether the kitchen knows where to bring the food. Null is a real answer
   * for a takeaway, and the screen says so rather than showing a blank.
   */
  tableLabel: string | null;
  prepStatus: string;
  paymentStatus: string;
  /**
   * Migration 20261124040000. Where the review invitation opens once this
   * order is paid. Null = the restaurant has not set a destination, and the
   * screen draws nothing — never a generic "search us on Google" link,
   * because a guest sent searching is a guest whose review is lost.
   */
  googleReviewUrl: string | null;
  /**
   * Migration 20261028000900. The order arrived in a scan-mode restaurant and
   * no human has vouched for the table yet, so it is NOT in the kitchen queue.
   * The screen must say that rather than letting "order placed" imply cooking
   * has started.
   */
  awaitingConfirmation: boolean;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  customerNote: string | null;
  placedAt: string;
  /**
   * Whether the guest may still change quantities or cancel, right now.
   *
   * Three things have to be true: the kitchen has not started (prep 'new'),
   * nothing has been paid, and the order is inside the ten minute window.
   */
  canGuestChange: boolean;
  lines: OrderLine[];
};

/** The jsonb shape returned by public.get_public_order(). */
type PublicOrderPayload = {
  id?: unknown;
  code?: unknown;
  prep_status?: unknown;
  payment_status?: unknown;
  subtotal_paise?: unknown;
  tax_paise?: unknown;
  total_paise?: unknown;
  customer_note?: unknown;
  placed_at?: unknown;
  table_label?: unknown;
  hold_required?: unknown;
  confirmed_at?: unknown;
  lines?: unknown;
};

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function line(value: unknown): OrderLine | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id);
  if (!id) return null;

  const unit = num(row.unit_price_paise);
  const qty = num(row.qty);

  return {
    id,
    name: text(row.name),
    qty,
    unitPricePaise: unit,
    lineTotalPaise: unit * qty,
    isVeg: row.is_veg === true ? true : row.is_veg === false ? false : null,
    variantName: text(row.variant) || null,
    addons: Array.isArray(row.addons) ? row.addons.filter((a): a is string => typeof a === 'string') : [],
  };
}

export async function getOrderScreenData(
  slug?: string,
  code?: string,
  token?: string
): Promise<OrderScreenData | null> {
  if (!isSupabaseConfigured) return null;
  if (!slug?.trim() || !code?.trim() || !token?.trim() || !isOrderToken(token.trim())) return null;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const [restaurantResult, orderResult] = await Promise.all([
    // Deliberately no is_active filter: this page is how a guest sees an order
    // already placed. A closed storefront blocks NEW orders at
    // place_public_order; hiding a placed order's status and payment behind
    // the owner's close would punish the guest for it.
    readPublicRestaurant(supabase, slug),
    supabase.rpc('get_public_order', {
      p_slug: slug.trim(),
      p_code: code.trim(),
      p_token: token.trim(),
    }),
  ]);

  if (restaurantResult.error) {
    throw new Error(`Could not load restaurant: ${restaurantResult.error.message}`);
  }
  if (orderResult.error) {
    throw new Error(`Could not load the order: ${orderResult.error.message}`);
  }

  if (!orderResult.data) return null;

  const order = orderResult.data as PublicOrderPayload;
  const id = text(order.id);
  if (!id) return null;

  const prepStatus = text(order.prep_status);
  const paymentStatus = text(order.payment_status);
  const placedAt = text(order.placed_at);

  const placedMs = new Date(placedAt).getTime();
  const insideWindow =
    !Number.isNaN(placedMs) && Date.now() - placedMs <= GUEST_CHANGE_WINDOW_MS;

  return {
    id,
    code: text(order.code),
    restaurantName: text(restaurantResult.data?.name as unknown) || 'Your table',
    restaurantLogoUrl: publicAssetUrl(
      text((restaurantResult.data as Record<string, unknown> | null)?.logo_path) || null,
    ),
    restaurantTagline:
      text((restaurantResult.data as Record<string, unknown> | null)?.tagline) || null,
    brandState: {
      brandThemeEnabled: (restaurantResult.data as Record<string, unknown> | null)?.brand_theme_enabled === true,
      brandTheme: (restaurantResult.data as Record<string, unknown> | null)?.brand_theme ?? null,
    },
    // Revalidate stored links too, including rows written outside Settings.
    googleReviewUrl: normalizeGoogleReviewInput(restaurantResult.data?.google_review_url) || null,
    tableLabel: text(order.table_label) || null,
    prepStatus,
    paymentStatus,
    awaitingConfirmation: order.hold_required === true && !order.confirmed_at,
    subtotalPaise: num(order.subtotal_paise),
    taxPaise: num(order.tax_paise),
    totalPaise: num(order.total_paise),
    customerNote: text(order.customer_note) || null,
    placedAt,
    canGuestChange:
      prepStatus === 'new' && paymentStatus === 'pending' && insideWindow,
    lines: (Array.isArray(order.lines) ? order.lines : [])
      .map(line)
      .filter((row): row is OrderLine => row !== null),
  };
}

