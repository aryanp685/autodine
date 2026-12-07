import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The kitchen's sold-out list: what it shows, in what order, and who it says
 * may touch it.
 *
 * Two behaviours are load-bearing and pinned here:
 *  - only dishes on the LIVE menu are listed. A dish on a draft menu cannot be
 *    ordered either, so 86-ing it hides nothing from anybody and listing it
 *    would bury the dishes the pass actually ran out of;
 *  - `readOnlyReason` mirrors the database's gate, because the screen uses it
 *    to decide whether a switch is tap-able. The database re-checks regardless.
 */

const state = vi.hoisted(() => ({
  context: null as null | {
    supabase: unknown;
    restaurantId: string;
    role: string;
    entitlement: { canWrite: boolean } | null;
  },
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: async () =>
    state.context ? { ok: true, context: state.context } : { ok: false, reason: 'signed-out' },
}));

const { getSoldOutMenu, soldOutLockReason } = await import('./sold-out');

type Row = Record<string, unknown>;

/** A chainable stand-in for the PostgREST builder: filters, then resolves. */
function client(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      const rows = tables[table] ?? [];
      const filters: ((row: Row) => boolean)[] = [];
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          filters.push((row) => row[column] === value);
          return chain;
        },
        order: () => chain,
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) =>
          Promise.resolve({
            data: rows.filter((row) => filters.every((filter) => filter(row))),
            error: null,
          }).then(resolve),
      };
      return chain;
    },
  };
}

const LIVE = 'menu-live';
const DRAFT = 'menu-draft';

function menu(dishes: Row[] = []) {
  state.context = {
    supabase: client({
      menus: [
        { id: LIVE, restaurant_id: 'r-1', is_published: true },
        { id: DRAFT, restaurant_id: 'r-1', is_published: false },
      ],
      categories: [
        { id: 'c-mains', name: 'Mains', restaurant_id: 'r-1', menu_id: LIVE, sort_order: 2 },
        { id: 'c-starters', name: 'Starters', restaurant_id: 'r-1', menu_id: LIVE, sort_order: 1 },
        { id: 'c-draft', name: 'Winter drafts', restaurant_id: 'r-1', menu_id: DRAFT, sort_order: 0 },
      ],
      items: dishes,
    }),
    restaurantId: 'r-1',
    role: 'kitchen',
    entitlement: { canWrite: true },
  };
}

beforeEach(() => {
  state.context = null;
});

describe('getSoldOutMenu', () => {
  it('lists only dishes on published menus, in the owner’s order', async () => {
    menu([
      { id: 'i-3', name: 'Gulab Jamun', category_id: 'c-mains', restaurant_id: 'r-1', is_available: true, sort_order: 9 },
      { id: 'i-1', name: 'Paneer Tikka', category_id: 'c-starters', restaurant_id: 'r-1', is_available: false, sort_order: 1 },
      { id: 'i-2', name: 'Butter Chicken', category_id: 'c-mains', restaurant_id: 'r-1', is_available: true, sort_order: 1 },
      { id: 'i-9', name: 'Mulled Wine', category_id: 'c-draft', restaurant_id: 'r-1', is_available: true, sort_order: 0 },
    ]);

    const result = await getSoldOutMenu();

    expect(result).not.toBeNull();
    expect(result!.dishes.map((dish) => dish.name)).toEqual([
      'Paneer Tikka',
      'Butter Chicken',
      'Gulab Jamun',
    ]);
    expect(result!.dishes.map((dish) => dish.category)).toEqual([
      'Starters',
      'Mains',
      'Mains',
    ]);
    expect(result!.dishes[0].available).toBe(false);
    expect(result!.dishes[1].available).toBe(true);
    expect(result!.readOnlyReason).toBeNull();
  });

  it('reads the checked state as available when the boolean is null', async () => {
    menu([
      { id: 'i-1', name: 'Dal', category_id: 'c-mains', restaurant_id: 'r-1', is_available: null, sort_order: 0 },
    ]);

    const result = await getSoldOutMenu();

    expect(result!.dishes[0].available).toBe(true);
  });

  it('returns an empty list, not an error, when nothing is published', async () => {
    state.context = {
      supabase: client({
        menus: [{ id: DRAFT, restaurant_id: 'r-1', is_published: false }],
        categories: [{ id: 'c-draft', name: 'Winter', menu_id: DRAFT, sort_order: 0 }],
        items: [{ id: 'i-1', name: 'Ghost dish', category_id: 'c-draft', sort_order: 0 }],
      }),
      restaurantId: 'r-1',
      role: 'owner',
      entitlement: { canWrite: true },
    };

    const result = await getSoldOutMenu();

    expect(result).toEqual({ dishes: [], readOnlyReason: null });
  });

  it('names the plan as the reason when the account cannot write', async () => {
    state.context = {
      supabase: client({ menus: [] }),
      restaurantId: 'r-1',
      role: 'kitchen',
      entitlement: { canWrite: false },
    };

    const result = await getSoldOutMenu();

    expect(result!.readOnlyReason).toBe('plan');
  });

  it('returns null for a caller with no staff session', async () => {
    expect(await getSoldOutMenu()).toBeNull();
  });
});

describe('soldOutLockReason', () => {
  it('allows owner, manager and kitchen on a writable account', () => {
    for (const role of ['owner', 'manager', 'kitchen']) {
      expect(soldOutLockReason(role, { canWrite: true })).toBeNull();
    }
  });

  it('refuses roles the function refuses', () => {
    expect(soldOutLockReason('cashier', { canWrite: true })).toBe('role');
    expect(soldOutLockReason(null, { canWrite: true })).toBe('role');
  });

  it('names the plan when the account is read-only', () => {
    expect(soldOutLockReason('kitchen', { canWrite: false })).toBe('plan');
  });

  it('does not invent a lock when the entitlement read failed', () => {
    // A transient read failure must not hide a switch the database would allow;
    // the write is where the gate is enforced.
    expect(soldOutLockReason('kitchen', null)).toBeNull();
  });
});
