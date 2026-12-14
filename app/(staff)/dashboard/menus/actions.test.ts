import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staffResult: null as unknown,
  generateDescriptions: vi.fn(),
  translateBatch: vi.fn(),
  getDraftForMenu: vi.fn(),
  publishPair: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ set: vi.fn() }),
  headers: async () => new Headers(),
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock('@/lib/db/staff', () => ({ getStaffContextDetailed: () => Promise.resolve(mocks.staffResult) }));
vi.mock('@/lib/ai/describe', () => ({ generateDescriptions: mocks.generateDescriptions }));
vi.mock('@/lib/ai/translate', () => ({ translateBatch: mocks.translateBatch }));
vi.mock('@/lib/branding/brand-data', () => ({
  getDraftForMenu: mocks.getDraftForMenu,
  publishPair: mocks.publishPair,
}));

import { generateDescriptionsAction, generateTranslationsAction, publishMenuAction } from './actions';

function queryResult(rows: Record<string, unknown>[]) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    then: (resolve?: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(resolve, reject),
  };
  return builder;
}

function staffResult(role: 'owner' | 'manager' | 'cashier' | 'kitchen') {
  const from = vi.fn((table: string) =>
    queryResult(table === 'items'
      ? [{ id: 'dish-1', name: 'Paneer Tikka', category_id: 'category-1', description: 'Charred paneer', categories: { name: 'Starters' } }]
      : [{ id: 'category-1', name: 'Starters' }]),
  );
  return {
    value: {
      ok: true,
      context: { supabase: { from }, restaurantId: 'restaurant-1', role },
    },
    from,
  };
}

const descriptionPayload = [{ id: 'dish-1' }];
const translationPayload = { language: 'hi' as const, targets: [{ id: 'dish-1', kind: 'item' as const }] };

beforeEach(() => {
  mocks.staffResult = null;
  mocks.generateDescriptions.mockReset().mockResolvedValue([{ id: 'dish-1', ok: true, description: 'A test description.' }]);
  mocks.translateBatch.mockReset().mockResolvedValue([{ id: 'dish-1', ok: true, name: 'पनीर टिक्का', description: 'चारकोल्ड पनीर' }]);
  mocks.getDraftForMenu.mockReset();
  mocks.publishPair.mockReset().mockResolvedValue({ ok: true, value: { already: false } });
});

describe('menu AI Server Action authorization', () => {
  it.each(['cashier', 'kitchen'] as const)('%s cannot invoke description generation or read menu targets', async (role) => {
    const staff = staffResult(role);
    mocks.staffResult = staff.value;

    const results = await generateDescriptionsAction(descriptionPayload);

    expect(results).toEqual([
      { id: 'dish-1', ok: false, reason: 'Only an owner or manager can generate menu content.' },
    ]);
    expect(staff.from).not.toHaveBeenCalled();
    expect(mocks.generateDescriptions).not.toHaveBeenCalled();
  });

  it.each(['cashier', 'kitchen'] as const)('%s cannot invoke translation generation or read menu targets', async (role) => {
    const staff = staffResult(role);
    mocks.staffResult = staff.value;

    const results = await generateTranslationsAction(translationPayload);

    expect(results).toEqual([
      { id: 'dish-1', ok: false, reason: 'Only an owner or manager can generate menu content.' },
    ]);
    expect(staff.from).not.toHaveBeenCalled();
    expect(mocks.translateBatch).not.toHaveBeenCalled();
  });

  it.each(['owner', 'manager'] as const)('%s can use the description and translation review actions', async (role) => {
    const staff = staffResult(role);
    mocks.staffResult = staff.value;

    await expect(generateDescriptionsAction(descriptionPayload)).resolves.toEqual([
      { id: 'dish-1', ok: true, description: 'A test description.' },
    ]);
    await expect(generateTranslationsAction(translationPayload)).resolves.toEqual([
      { id: 'dish-1', ok: true, name: 'पनीर टिक्का', description: 'चारकोल्ड पनीर' },
    ]);

    expect(staff.from).toHaveBeenCalled();
    expect(mocks.generateDescriptions).toHaveBeenCalledOnce();
    expect(mocks.translateBatch).toHaveBeenCalledOnce();
  });
});

/**
 * The writes behind the Menu Editor's bulk and save buttons.
 *
 * These tests exist because both used to touch more rows than the screen said
 * they would: "mark every dish sold out" wrote to every item on the account,
 * and saving a dish with no category quietly filed it into the first one.
 */
describe('menu editor writes stay inside what the screen asked for', () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  /** Run an action that is expected to redirect and return the path it chose. */
  async function landingPath(run: () => Promise<void>): Promise<string> {
    try {
      await run();
    } catch (error) {
      return (error as Error).message;
    }
    throw new Error('the action returned without redirecting');
  }

  function writer() {
    const writes: { table: string; values: Record<string, unknown>; ids: string[] }[] = [];
    const from = vi.fn((table: string) => {
      const record = { table, values: {} as Record<string, unknown>, ids: [] as string[] };
      const builder: Record<string, unknown> = {};
      builder.update = (values: Record<string, unknown>) => {
        record.values = values;
        writes.push(record);
        return builder;
      };
      builder.in = (_column: string, ids: string[]) => {
        record.ids = ids;
        return builder;
      };
      builder.eq = () => builder;
      builder.select = () => builder;
      builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
      (builder as { then?: unknown }).then = (
        resolve?: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown
      ) => Promise.resolve({ data: null, error: null }).then(resolve, reject);
      return builder;
    });

    return {
      writes,
      from,
      staff: { ok: true, context: { supabase: { from }, restaurantId: 'restaurant-1', role: 'owner' } },
    };
  }

  it('marks sold out only the dishes the button counted', async () => {
    const { setAllAvailabilityAction } = await import('./actions');
    const w = writer();
    mocks.staffResult = w.staff;

    const payload = new FormData();
    payload.set('available', 'false');
    payload.set('itemIds', [uuid(1), uuid(2), uuid(3)].join(','));

    await expect(setAllAvailabilityAction(payload)).rejects.toThrow(/^redirect:/);

    expect(w.writes).toHaveLength(1);
    expect(w.writes[0].table).toBe('items');
    expect(w.writes[0].values).toEqual({ is_available: false });
    expect(w.writes[0].ids).toEqual([uuid(1), uuid(2), uuid(3)]);
  });

  it('refuses a mark-all that names no dishes', async () => {
    const { setAllAvailabilityAction } = await import('./actions');
    const w = writer();
    mocks.staffResult = w.staff;

    const payload = new FormData();
    payload.set('available', 'false');

    await expect(setAllAvailabilityAction(payload)).rejects.toThrow(/redirect:.*error=/);
    expect(w.writes).toHaveLength(0);
  });

  it('seeds presets independently for each menu in a multi-menu restaurant', async () => {
    const { addPresetCategoriesAction } = await import('./actions');
    let inserted: Record<string, unknown>[] = [];
    let categoriesSelectHead = false;

    const from = vi.fn((table: string) => {
      const filters: Record<string, unknown> = {};
      const builder: Record<string, unknown> = {};
      builder.select = (_columns: string, options?: { head?: boolean }) => {
        categoriesSelectHead = table === 'categories' && Boolean(options?.head);
        return builder;
      };
      builder.eq = (field: string, value: unknown) => {
        filters[field] = value;
        return builder;
      };
      builder.maybeSingle = () => Promise.resolve({ data: { id: 'menu-2' }, error: null });
      builder.insert = (rows: Record<string, unknown>[]) => {
        inserted = rows;
        return builder;
      };
      (builder as { then?: unknown }).then = (
        resolve?: (value: unknown) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => {
        if (inserted.length > 0) {
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        }
        if (categoriesSelectHead) {
          return Promise.resolve({ data: null, error: null, count: 0 }).then(resolve, reject);
        }
        const rows = table === 'categories'
          ? [{ name: 'Starters', menu_id: 'menu-1', restaurant_id: 'restaurant-1' }]
              .filter((row) => Object.entries(filters).every(([field, value]) => row[field as keyof typeof row] === value))
          : [];
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      };
      return builder;
    });
    mocks.staffResult = {
      ok: true,
      context: { supabase: { from }, restaurantId: 'restaurant-1', role: 'owner' },
    };

    const form = new FormData();
    form.set('menuId', 'menu-2');
    await expect(addPresetCategoriesAction(form)).rejects.toThrow(/^redirect:/);

    expect(inserted.map((row) => row.name)).toContain('Starters');
    expect(inserted.every((row) => row.menu_id === 'menu-2')).toBe(true);
    expect(from).toHaveBeenCalled();
  });

  it('writes no category when the owner chose "No category"', async () => {
    const { saveItemAction } = await import('./actions');
    const w = writer();
    mocks.staffResult = w.staff;

    const payload = new FormData();
    payload.set('itemId', uuid(1));
    payload.set('name', 'Paneer Tikka');
    payload.set('price', '349');
    payload.set('veg', 'not');
    payload.set('categoryId', 'none');

    await expect(saveItemAction(payload)).rejects.toThrow(/^redirect:/);

    const write = w.writes.find((row) => row.table === 'items');
    expect(write?.values).toMatchObject({ category_id: null, is_veg: null });
  });

  it.each(['', '-1', 'NaN', 'Infinity', '100001'])(
    'rejects invalid or over-limit prices when adding a dish (%s)',
    async (price) => {
      const { addItemAction } = await import('./actions');
      const w = writer();
      mocks.staffResult = w.staff;
      const payload = new FormData();
      payload.set('name', 'Paneer Tikka');
      payload.set('price', price);
      payload.set('categoryId', uuid(2));

      await expect(addItemAction(payload)).rejects.toThrow(/^redirect:\/dashboard\/menus\?error=/);
      expect(w.from).not.toHaveBeenCalled();
      expect(w.writes).toHaveLength(0);
    },
  );

  it('keeps the open dish and the filter in the redirect', async () => {
    const { saveItemAction } = await import('./actions');
    const w = writer();
    mocks.staffResult = w.staff;

    const payload = new FormData();
    payload.set('itemId', uuid(1));
    payload.set('name', 'Paneer Tikka');
    payload.set('price', '349');
    payload.set('veg', 'veg');
    payload.set('next', `/dashboard/menus?item=${uuid(1)}&cat=c-2`);

    const redirect = await landingPath(() => saveItemAction(payload));
    expect(redirect).toContain(`item=${uuid(1)}`);
    expect(redirect).toContain('cat=c-2');
  });

  it('refuses a redirect target that leaves the editor', async () => {
    const { saveItemAction } = await import('./actions');
    const w = writer();
    mocks.staffResult = w.staff;

    const payload = new FormData();
    payload.set('itemId', uuid(1));
    payload.set('name', 'Paneer Tikka');
    payload.set('price', '349');
    payload.set('veg', 'veg');
    payload.set('next', 'https://evil.example/steal');

    const redirect = await landingPath(() => saveItemAction(payload));
    expect(redirect.startsWith('redirect:/dashboard/menus?')).toBe(true);
    expect(redirect).not.toContain('evil.example');
  });

  it.each([
    ['an unconfirmed null name', { name: null, nameConfirmed: false, conflicts: [] }],
    ['an open conflict', { name: 'Old Name', nameConfirmed: true, conflicts: [{ field: 'logo' }] }],
  ])('blocks pair publish with %s', async (_label, draft) => {
    const w = writer();
    mocks.staffResult = w.staff;
    mocks.getDraftForMenu.mockResolvedValue({
      ok: true,
      value: { id: 'brand-profile-1', draft },
    });
    const form = new FormData();
    form.set('menuId', 'menu-1');

    await expect(publishMenuAction(form)).rejects.toThrow(/^redirect:\/dashboard\/menus\?error=/);
    expect(mocks.publishPair).not.toHaveBeenCalled();
    expect(w.writes).toHaveLength(0);
  });

  it('fails closed if the linked brand draft cannot be read', async () => {
    const w = writer();
    mocks.staffResult = w.staff;
    mocks.getDraftForMenu.mockResolvedValue({ ok: false, error: 'draft lookup failed' });
    const form = new FormData();
    form.set('menuId', 'menu-1');

    await expect(publishMenuAction(form)).rejects.toThrow(/draft%20lookup%20failed/);
    expect(mocks.publishPair).not.toHaveBeenCalled();
    expect(w.writes).toHaveLength(0);
  });

  it('publishes a linked pair only after stored review state passes', async () => {
    const w = writer();
    mocks.staffResult = w.staff;
    mocks.getDraftForMenu.mockResolvedValue({
      ok: true,
      value: { id: 'brand-profile-1', draft: { name: null, nameConfirmed: true, conflicts: [] } },
    });
    const form = new FormData();
    form.set('menuId', 'menu-1');

    await expect(publishMenuAction(form)).rejects.toThrow(/^redirect:\/dashboard\/menus\?notice=/);
    expect(mocks.publishPair).toHaveBeenCalledWith('menu-1', 'brand-profile-1');
    expect(w.writes).toHaveLength(0);
  });
});
