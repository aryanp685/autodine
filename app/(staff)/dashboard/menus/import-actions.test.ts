import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ staffResult: null as unknown }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staffResult),
}));

import { createImportedMenuAction } from './import-actions';

const RESTAURANT_ID = 'restaurant-1';
const IMPORT_ID = '11111111-2222-4333-8444-555555555555';
const LOSING_MENU_ID = 'menu-loser';
const WINNING_MENU_ID = 'menu-winner';

function raceDatabase() {
  let importLookupCount = 0;
  let menuInsert: Record<string, unknown> | null = null;
  let claimUpdate: Record<string, unknown> | null = null;
  const events: string[] = [];

  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {};
    let operation: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let selectOptions: { count?: string; head?: boolean } | undefined;
    const builder: Record<string, unknown> = {};

    builder.select = vi.fn((_: string, options?: typeof selectOptions) => {
      selectOptions = options;
      return builder;
    });
    builder.eq = vi.fn((column: string, value: unknown) => {
      filters[column] = value;
      return builder;
    });
    builder.in = vi.fn(() => builder);
    builder.order = vi.fn(() => builder);
    builder.insert = vi.fn((value: Record<string, unknown>) => {
      operation = 'insert';
      if (table === 'menus') menuInsert = value;
      events.push(`insert:${table}`);
      return builder;
    });
    builder.update = vi.fn((value: Record<string, unknown>) => {
      operation = 'update';
      if (table === 'menus') claimUpdate = value;
      events.push(`claim:${table}`);
      return builder;
    });
    builder.delete = vi.fn(() => {
      operation = 'delete';
      events.push(`delete:${table}`);
      return builder;
    });
    builder.maybeSingle = vi.fn(async () => {
      if (table === 'menus' && operation === 'insert') {
        return { data: { id: LOSING_MENU_ID }, error: null };
      }
      if (table === 'categories' && operation === 'insert') {
        return { data: { id: 'category-loser' }, error: null };
      }
      if (table === 'menus' && operation === 'update') {
        return {
          data: null,
          error: { code: '23505', message: 'duplicate key value violates unique constraint' },
        };
      }
      if (table === 'menus' && filters.import_id === IMPORT_ID) {
        importLookupCount += 1;
        return importLookupCount === 1
          ? { data: null, error: null }
          : { data: { id: WINNING_MENU_ID }, error: null };
      }
      return { data: null, error: null };
    });

    (builder as { then?: unknown }).then = (
      resolve?: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => {
      let result: unknown;
      if (operation === 'delete') {
        result = { data: [], error: null };
      } else if (table === 'menus') {
        result = { data: [], error: null };
      } else if (table === 'categories' && operation === 'select') {
        result = { data: [{ id: 'category-winner' }], error: null };
      } else if (table === 'items' && selectOptions?.head) {
        result = { data: null, count: 7, error: null };
      } else if (table === 'items' && operation === 'insert') {
        result = { data: [{ id: 'item-loser' }], error: null };
      } else {
        result = { data: null, error: null };
      }
      return Promise.resolve(result).then(resolve, reject);
    };

    return builder;
  });

  return {
    from,
    events,
    get menuInsert() { return menuInsert; },
    get claimUpdate() { return claimUpdate; },
  };
}

beforeEach(() => {
  mocks.staffResult = null;
});

describe('createImportedMenuAction idempotency race', () => {
  it('fails closed before database access when plan access is unknown, import is excluded, or the account is read-only', async () => {
    const from = vi.fn();
    const payload = {
      importId: IMPORT_ID,
      categories: [{ name: 'Starters', items: [{ name: 'Paneer Tikka', pricePaise: 32000 }] }],
    };
    const setEntitlement = (entitlement: unknown) => {
      mocks.staffResult = {
        ok: true,
        context: {
          supabase: { from },
          restaurantId: RESTAURANT_ID,
          role: 'owner',
          entitlement,
        },
      };
    };

    setEntitlement(null);
    await expect(createImportedMenuAction(payload)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('could not confirm'),
    });

    setEntitlement({ features: [], canWrite: true });
    await expect(createImportedMenuAction(payload)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('Professional and Business'),
    });

    setEntitlement({ features: ['import'], canWrite: false });
    await expect(createImportedMenuAction(payload)).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('read-only'),
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('claims the import id only after writing all rows, then returns the completed concurrent winner', async () => {
    const supabase = raceDatabase();
    mocks.staffResult = {
      ok: true,
      context: {
        supabase,
        restaurantId: RESTAURANT_ID,
        role: 'owner',
        entitlement: { features: ['import'], canWrite: true },
      },
    };

    const result = await createImportedMenuAction({
      importId: IMPORT_ID,
      categories: [
        {
          name: 'Starters',
          items: [{ name: 'Paneer Tikka', pricePaise: 32000, description: null, isVeg: true }],
        },
      ],
    });

    expect(result).toEqual({ ok: true, menuId: WINNING_MENU_ID, items: 7, existing: true });
    expect(supabase.menuInsert).toMatchObject({ import_id: null });
    expect(supabase.claimUpdate).toEqual({ import_id: IMPORT_ID });
    expect(supabase.events.indexOf('insert:items')).toBeLessThan(supabase.events.indexOf('claim:menus'));
    expect(supabase.from).toHaveBeenCalledWith('categories');
    expect(supabase.from).toHaveBeenCalledWith('items');
    expect(supabase.events).toContain('delete:items');
    expect(supabase.events).toContain('delete:categories');
    expect(supabase.events).toContain('delete:menus');
  });

  it('refuses a non-owner/manager before querying or writing menus', async () => {
    const from = vi.fn();
    mocks.staffResult = {
      ok: true,
      context: {
        supabase: { from },
        restaurantId: RESTAURANT_ID,
        role: 'cashier',
        entitlement: { features: ['import'] },
      },
    };

    await expect(createImportedMenuAction({
      importId: IMPORT_ID,
      categories: [{ name: 'Starters', items: [{ name: 'Paneer Tikka', pricePaise: 32000 }] }],
    })).resolves.toEqual({ ok: false, error: 'Only an owner or manager can import a menu.' });
    expect(from).not.toHaveBeenCalled();
  });
});
