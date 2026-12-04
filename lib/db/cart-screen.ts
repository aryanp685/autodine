/**
 * Prices for the cart and checkout screens.
 *
 * Separate from lib/db/menu-screen.ts because that one adapts rows into
 * display shapes with rupee amounts, and money that has been turned into a
 * rupee float and back is money that has been through a rounding step it did
 * not need. These screens need paise, so they read paise.
 *
 * Returns null when Supabase is not configured, which is the demo signal the
 * other screens use, and when there is no active restaurant at the slug.
 */

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import type { MenuItemPrice } from '@/lib/cart-pricing';
import type { GstQuote } from '@/lib/pricing';
import { readPublicGstQuote, readPublicRestaurant } from '@/lib/db/public-restaurant';
import { publicAssetUrl } from '@/lib/storage/assets';

const ADDON_PRICING_READ_ERROR = 'Could not load add-on pricing. Please try again.';

export type CartScreenData = {
  slug: string;
  restaurantName: string;
  restaurantLogoUrl?: string | null;
  restaurantTagline?: string | null;
  /**
   * The approved GST mode and its rate, as the order RPC will charge them.
   * Never a demo fallback: off mode carries the restaurant's explicit rate,
   * regular carries the closed profile's rate, composition carries none.
   */
  gst: GstQuote;
  /**
   * The published brand state (migration 20261103000100). Absent when the
   * restaurant has no brand profile — the screens then paint the product's
   * own style through lib/branding/guest-theme.ts.
   */
  brandState?: { brandThemeEnabled?: boolean | null; brandTheme?: unknown | null } | null;
  /** Only items a diner can actually order right now. */
  items: MenuItemPrice[];
};

export async function getCartScreenData(slug?: string): Promise<CartScreenData | null> {
  if (!isSupabaseConfigured) return null;
  if (!slug?.trim()) return null;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data: restaurant, error: restaurantError } = await readPublicRestaurant(supabase, slug);

  if (restaurantError) throw new Error(`Could not load restaurant: ${restaurantError.message}`);
  if (!restaurant || !restaurant.is_active) return null;

  /**
   * Only dishes on a PUBLISHED menu are priced here.
   *
   * A cart can be filled from any of the restaurant's live menus, so this
   * cannot be scoped to one menu the way the guest menu screen is -- but it
   * must be scoped to the published ones. A dish the owner moved to a draft
   * menu is not orderable, and pricing it on the cart screen would promise a
   * total that checkout then refuses.
   *
   * Three reads rather than an embedded filter: lib/db/database.ts is
   * hand-written and does not describe the categories->menus relationship well
   * enough to compile an embed.
   */
  const { data: menuRows, error: menusError } = await supabase
    .from('menus')
    .select('id')
    .eq('restaurant_id', restaurant.id)
    .eq('is_published', true);

  if (menusError) throw new Error(`Could not load the menus: ${menusError.message}`);

  const menuIds = (menuRows ?? []).map((row) => row.id as string);

  const { data: categoryRows, error: categoriesError } = menuIds.length
    ? await supabase
        .from('categories')
        .select('id')
        .eq('restaurant_id', restaurant.id)
        .in('menu_id', menuIds)
    : { data: [], error: null };

  if (categoriesError) throw new Error(`Could not load the menus: ${categoriesError.message}`);

  const categoryIds = (categoryRows ?? []).map((row) => row.id as string);

  // Sold-out items are left out entirely. A dish a diner cannot order should
  // not be priced on a bill they are about to be asked to pay.
  //
  // Portions come along with each item, in the same query. They have to: a
  // cart line names a portion, and a bill that cannot resolve it falls back
  // to the menu price -- which is exactly the undercharge this change exists
  // to stop. Fetching them separately would leave a window where the item is
  // known and its portions are not.
  const { data: rows, error } = categoryIds.length
    ? await supabase
        .from('items')
        .select('id, name, price_paise, is_veg, is_available, image_url, item_variants(id, name, price_paise, sort_order)')
        .in('category_id', categoryIds)
        .eq('is_available', true)
        .order('sort_order', { ascending: true })
    : { data: [], error: null };

  if (error) throw new Error(`Could not load the menu: ${error.message}`);

  /**
   * Add-ons, with their prices and their group limits.
   *
   * They have to be here, not only on the dish sheet: a cart line names the
   * add-ons it was built with, and a bill that cannot resolve them would
   * quietly drop them from the total -- the same undercharge the portions
   * join above exists to stop. The group's max_select is carried too, because
   * lib/cart-pricing applies it and the bill must agree with the till.
   */
  const itemIds = (rows ?? []).map((r) => r.id as string);

  const { data: groupRows, error: groupsError } = itemIds.length
    ? await supabase
        .from('item_addon_groups')
        .select('id, item_id, max_select')
        .in('item_id', itemIds)
    : { data: [], error: null };

  if (groupsError) {
    // Returning base dish prices here would silently omit selected add-ons from
    // the cart quote. The database will still price them on placement, so fail
    // closed rather than show a total that can rise at the final tap.
    console.error('[cart] add-on pricing read failed', { code: groupsError.code ?? 'unknown' });
    throw new Error(ADDON_PRICING_READ_ERROR);
  }

  const groupIds = (groupRows ?? []).map((g) => g.id as string);

  const { data: addonRows, error: addonsError } = groupIds.length
    ? await supabase
        .from('item_addons')
        .select('id, group_id, name, price_paise, is_available, sort_order')
        .in('group_id', groupIds)
        .eq('is_available', true)
        .order('sort_order', { ascending: true })
    : { data: [], error: null };

  if (addonsError) {
    // Same invariant as the group read above: a partial quote is not a safe
    // reason to let checkout continue.
    console.error('[cart] add-on pricing read failed', { code: addonsError.code ?? 'unknown' });
    throw new Error(ADDON_PRICING_READ_ERROR);
  }

  const groupById = new Map(
    (groupRows ?? []).map((g) => [
      g.id as string,
      { itemId: g.item_id as string, maxSelect: Number(g.max_select ?? 1) },
    ])
  );

  const addonsByItem = new Map<
    string,
    { id: string; name: string; pricePaise: number; groupId: string; maxSelect: number }[]
  >();
  for (const row of addonRows ?? []) {
    const group = groupById.get(row.group_id as string);
    if (!group) continue;
    const list = addonsByItem.get(group.itemId) ?? [];
    list.push({
      id: row.id as string,
      name: (row.name as string) ?? '',
      pricePaise: Number(row.price_paise ?? 0),
      groupId: row.group_id as string,
      maxSelect: group.maxSelect,
    });
    addonsByItem.set(group.itemId, list);
  }

  /**
   * item_variants arrives either as an array, as a single object, or as null,
   * depending on how PostgREST infers the relationship for this hand-written
   * Database type. All three are normalised here so the screens never have to
   * care which shape came back.
   */
  function variantsOf(raw: unknown): { id: string; name: string; pricePaise: number }[] {
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return list
      .map((v) => {
        const row = v as Record<string, unknown>;
        return {
          id: String(row.id ?? ''),
          name: String(row.name ?? ''),
          pricePaise: Number(row.price_paise ?? 0),
          sortOrder: Number(row.sort_order ?? 0),
        };
      })
      .filter((v) => v.id && v.name)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ id, name, pricePaise }) => ({ id, name, pricePaise }));
  }

  const gst = await readPublicGstQuote(supabase, restaurant.slug as string, restaurant.tax_rate_bps);

  return {
    slug: restaurant.slug as string,
    restaurantName: (restaurant.name as string) ?? 'Your table',
    restaurantLogoUrl: publicAssetUrl((restaurant as { logo_path?: string | null }).logo_path),
    restaurantTagline: (restaurant as { tagline?: string | null }).tagline ?? null,
    gst,
    brandState: {
      brandThemeEnabled: restaurant.brand_theme_enabled === true,
      brandTheme: (restaurant as Record<string, unknown>).brand_theme ?? null,
    },
    items: (rows ?? []).map((r) => {
      const variants = variantsOf((r as Record<string, unknown>).item_variants);
      const addons = addonsByItem.get(r.id as string) ?? [];
      const img = (r as Record<string, unknown>).image_url;
      return {
        id: r.id as string,
        name: (r.name as string) ?? '',
        ...(typeof img === 'string' && img ? { img } : {}),
        pricePaise: Number(r.price_paise ?? 0),
        isVeg: r.is_veg === true ? true : r.is_veg === false ? false : null,
        isAvailable: Boolean(r.is_available),
        ...(variants.length ? { variants } : {}),
        ...(addons.length ? { addons } : {}),
      };
    }),
  };
}

/**
 * Just the venue's name.
 *
 * The Orders tab needs a name in its header and nothing else, and it used to
 * call getCartScreenData() for it -- which loads every published menu, every
 * category, every dish, their portions and every add-on, six round trips, to
 * print four words. On restaurant wifi that is the difference between a tab
 * that opens and a tab that thinks.
 *
 * Returns null when there is nothing to name, which is the same "no
 * restaurant" answer the heavier read gives.
 */
export async function getRestaurantName(slug?: string | null): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  if (!slug?.trim()) return null;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await readPublicRestaurant(supabase, slug);

  if (error) throw new Error(`Could not load restaurant: ${error.message}`);
  if (!data || !data.is_active) return null;

  const name = (data as { name?: string | null }).name;
  return typeof name === 'string' && name.trim() ? name : null;
}
