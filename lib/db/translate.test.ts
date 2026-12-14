import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  rememberedMenu: null as string | null,
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => mocks.rememberedMenu ? { value: mocks.rememberedMenu } : undefined,
  }),
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import { getTranslateData } from './translate';

type Row = Record<string, unknown>;
type Filter = { kind: 'eq' | 'in'; field: string; value: unknown };

function fakeSupabase(rows: Record<string, Row[]>) {
  const from = (table: string) => {
    const filters: Filter[] = [];
    const chain = {
      select: () => chain,
      eq: (field: string, value: unknown) => {
        filters.push({ kind: 'eq', field, value });
        return chain;
      },
      in: (field: string, value: unknown[]) => {
        filters.push({ kind: 'in', field, value });
        return chain;
      },
      order: () => chain,
      then: (onFulfilled?: unknown, onRejected?: unknown) => {
        const data = (rows[table] ?? []).filter((row) =>
          filters.every((filter) =>
            filter.kind === 'eq'
              ? row[filter.field] === filter.value
              : (filter.value as unknown[]).includes(row[filter.field]),
          ),
        );
        return Promise.resolve({ data, error: null }).then(
          onFulfilled as () => unknown,
          onRejected as () => unknown,
        );
      },
    };
    return chain;
  };
  return { from } as never;
}

function signedIn(supabase: unknown) {
  return {
    ok: true as const,
    context: {
      supabase,
      restaurantId: 'r-1',
      restaurantName: 'Kings of Kings',
      slug: 'kings-of-kings',
      timezone: 'Asia/Kolkata',
      tagline: null,
      role: 'owner',
    },
  };
}

const translations = { hi: { name: 'अनुवाद', description: '', approved: true, sourceHash: 'hash' } };
const categories = [
  { id: 'c-main', restaurant_id: 'r-1', menu_id: 'm-main', name: 'Main', translations },
  { id: 'c-breakfast', restaurant_id: 'r-1', menu_id: 'm-breakfast', name: 'Breakfast', translations: null },
];
const items = [
  { id: 'i-main', restaurant_id: 'r-1', category_id: 'c-main', name: 'Thali', description: null, price_paise: 10000, translations },
  { id: 'i-breakfast', restaurant_id: 'r-1', category_id: 'c-breakfast', name: 'Poha', description: 'Flattened rice', price_paise: 5000, translations: null },
  { id: 'i-unfiled', restaurant_id: 'r-1', category_id: null, name: 'Unfiled dish', description: null, price_paise: 7000, translations: null },
];

beforeEach(() => {
  mocks.staff.result = null;
  mocks.rememberedMenu = null;
});

describe('getTranslateData', () => {
  it('returns null when the staff restaurant cannot be resolved', async () => {
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    expect(await getTranslateData()).toBeNull();
  });

  it('loads items only from categories in the selected menu', async () => {
    mocks.staff.result = signedIn(fakeSupabase({
      menus: [
        { id: 'm-main', restaurant_id: 'r-1', name: 'Main menu', is_published: true, sort_order: 0 },
        { id: 'm-breakfast', restaurant_id: 'r-1', name: 'Breakfast', is_published: false, sort_order: 1 },
      ],
      categories,
      items,
    }));

    const data = await getTranslateData();

    expect(data).toMatchObject({
      menuId: 'm-main',
      menuName: 'Main menu',
      categories: [{ id: 'c-main', name: 'Main' }],
      items: [{ id: 'i-main', name: 'Thali', categoryId: 'c-main' }],
    });
  });

  it('follows the remembered menu and returns only its dishes and categories', async () => {
    mocks.rememberedMenu = 'm-breakfast';
    mocks.staff.result = signedIn(fakeSupabase({
      menus: [
        { id: 'm-main', restaurant_id: 'r-1', name: 'Main menu', is_published: true, sort_order: 0 },
        { id: 'm-breakfast', restaurant_id: 'r-1', name: 'Breakfast', is_published: false, sort_order: 1 },
      ],
      categories,
      items,
    }));

    const data = await getTranslateData();

    expect(data).toMatchObject({
      menuId: 'm-breakfast',
      menuName: 'Breakfast',
      categories: [{ id: 'c-breakfast', name: 'Breakfast' }],
      items: [{ id: 'i-breakfast', name: 'Poha', categoryId: 'c-breakfast' }],
    });
  });

  it('does not issue an item query when the selected menu has no categories', async () => {
    const supabase = fakeSupabase({
      menus: [{ id: 'm-empty', restaurant_id: 'r-1', name: 'Empty', is_published: false, sort_order: 0 }],
      categories: [],
      items,
    });
    mocks.staff.result = signedIn(supabase);

    const data = await getTranslateData();

    expect(data?.items).toEqual([]);
  });
});
