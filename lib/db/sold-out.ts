import { getStaffContextDetailed } from '@/lib/db/staff';
import type { RestaurantEntitlement } from '@/lib/access';

/**
 * The kitchen's sold-out list: every dish on the live menu, grouped by the
 * category a cook would look under, each with the one switch they may flip.
 *
 * Scope is the LIVE menu on purpose. A dish on a draft menu cannot be ordered
 * by a guest either (place_public_order walks items -> categories -> published
 * menus), so 86-ing it would hide nothing from anybody, and listing drafts
 * would bury the four dishes the pass actually ran out of.
 */

export type SoldOutDish = {
  id: string;
  name: string;
  /** Category the dish is filed under; '' when it is on no live menu at all. */
  category: string;
  available: boolean;
};

export type SoldOutMenu = {
  /** Live-menu dishes, in the order the categories and dishes are listed. */
  dishes: SoldOutDish[];
  /**
   * Why this caller cannot flip a dish, or null when they can.
   *
   * Mirrors `set_item_sold_out` (migration 20261207000100): owner, manager or
   * kitchen, and a writable account. The database still decides; this only
   * decides what the panel offers and which sentence it shows.
   */
  readOnlyReason: 'role' | 'plan' | null;
};

/** Roles `set_item_sold_out` accepts. Cashier settles money, not the menu. */
const SOLD_OUT_ROLES = ['owner', 'manager', 'kitchen'];

export function soldOutLockReason(
  role: string | null | undefined,
  entitlement: Pick<RestaurantEntitlement, 'canWrite'> | null | undefined
): 'role' | 'plan' | null {
  if (!role || !SOLD_OUT_ROLES.includes(role)) return 'role';
  if (entitlement && !entitlement.canWrite) return 'plan';
  return null;
}

type CategoryRow = { id: string; name: string; sort_order: number | null };
type ItemRow = {
  id: string;
  name: string;
  category_id: string | null;
  is_available: boolean | null;
  sort_order: number | null;
};

/**
 * Sort key: the owner's category order, then the owner's dish order. Rows that
 * share a sort_order (every hand-added dish starts at 0) fall back to the name
 * so the list cannot shuffle between two loads of the same menu.
 */
function orderKey(sort: number | null | undefined, name: string): string {
  return `${String(sort ?? 0).padStart(6, '0')}\u0000${name.toLowerCase()}`;
}

export async function getSoldOutMenu(): Promise<SoldOutMenu | null> {
  const staff = await getStaffContextDetailed();
  if (!staff.ok) return null;

  const { supabase, restaurantId, role, entitlement } = staff.context;
  const readOnlyReason = soldOutLockReason(role, entitlement);

  // A restaurant's live menus, then the dishes filed under their categories.
  // Separate queries rather than an embedded select: lib/db/database.ts is
  // hand-written and does not declare every relationship.
  const { data: menuRows, error: menuError } = await supabase
    .from('menus')
    .select('id')
    .eq('restaurant_id', restaurantId)
    .eq('is_published', true);

  if (menuError) throw new Error(`Could not load menus: ${menuError.message}`);

  const liveMenuIds = new Set((menuRows ?? []).map((row) => row.id as string));
  if (liveMenuIds.size === 0) return { dishes: [], readOnlyReason };

  const { data: categoryRows, error: categoryError } = await supabase
    .from('categories')
    .select('id, name, menu_id, sort_order')
    .eq('restaurant_id', restaurantId)
    .order('sort_order', { ascending: true });

  if (categoryError) throw new Error(`Could not load categories: ${categoryError.message}`);

  // Sorted here as well as in the query: the query's order is the owner's, but
  // re-deriving it means two categories that share a sort_order (every new one
  // starts at 0) cannot swap places between two loads of the same menu.
  const liveCategories = ((categoryRows ?? []) as unknown as (CategoryRow & { menu_id?: string | null })[])
    .filter((row) => row.menu_id && liveMenuIds.has(row.menu_id))
    .sort(
      (a, b) =>
        (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
    );
  if (liveCategories.length === 0) return { dishes: [], readOnlyReason };

  const categoryById = new Map(
    liveCategories.map((row, index) => [row.id, { name: row.name, index }])
  );

  const { data: itemRows, error: itemError } = await supabase
    .from('items')
    .select('id, name, category_id, is_available, sort_order')
    .eq('restaurant_id', restaurantId);

  if (itemError) throw new Error(`Could not load dishes: ${itemError.message}`);

  const dishes = ((itemRows ?? []) as unknown as ItemRow[])
    .filter((row) => row.category_id && categoryById.has(row.category_id))
    .map((row) => {
      const category = categoryById.get(row.category_id as string) as { name: string; index: number };
      return {
        id: row.id,
        name: row.name,
        category: category.name,
        available: row.is_available !== false,
        categoryIndex: category.index,
        dishKey: orderKey(row.sort_order, row.name),
      };
    })
    .sort((a, b) =>
      a.categoryIndex !== b.categoryIndex
        ? a.categoryIndex - b.categoryIndex
        : a.dishKey.localeCompare(b.dishKey)
    )
    .map(({ categoryIndex: _index, dishKey: _key, ...dish }) => dish);

  return { dishes, readOnlyReason };
}
