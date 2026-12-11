import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staffResult: null as unknown,
  upload: vi.fn(),
  remove: vi.fn(),
  updateResult: { data: null as unknown, error: null as unknown },
  reconcileResult: { data: { image_url: 'old-url' } as unknown, error: null as unknown },
  updateThrows: false,
  from: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staffResult),
}));
vi.mock('@/lib/storage/assets', () => ({
  ASSET_BUCKET: 'restaurant-assets',
  dishAssetPath: (restaurantId: string, itemId: string, extension: string) =>
    `${restaurantId}/dishes/${itemId}-crop.${extension}`,
  publicAssetUrl: (path: string) => `https://assets.test/${path}`,
}));

import { attachImportPhotosAction } from './import-actions';

const JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/AA==';
const CROP = { categoryIndex: 0, itemIndex: 0, dataUrl: JPEG_DATA_URL };

function cropDatabase() {
  const from = vi.fn((table: string) => {
    let operation: 'select' | 'update' = 'select';
    let selectedColumns = '';
    const builder: Record<string, unknown> = {};
    builder.select = vi.fn((columns: string) => {
      selectedColumns = columns;
      return builder;
    });
    builder.eq = vi.fn(() => builder);
    builder.order = vi.fn(() => builder);
    builder.update = vi.fn(() => {
      operation = 'update';
      return builder;
    });
    builder.maybeSingle = vi.fn(async () => {
      if (table === 'menus') return { data: { id: 'menu-1' }, error: null };
      if (table === 'items' && operation === 'update') {
        if (mocks.updateThrows) throw new Error('request timed out after commit');
        return mocks.updateResult;
      }
      if (table === 'items' && selectedColumns === 'image_url') return mocks.reconcileResult;
      return { data: null, error: null };
    });
    (builder as { then?: unknown }).then = (
      resolve?: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => {
      const result = table === 'items'
        ? { data: [{ id: 'item-1', category_id: 'category-1', name: 'Paneer Tikka', sort_order: 0 }], error: null }
        : table === 'categories'
          ? { data: [{ id: 'category-1', name: 'Starters', sort_order: 0 }], error: null }
          : { data: [], error: null };
      return Promise.resolve(result).then(resolve, reject);
    };
    return builder;
  });
  return { from };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.updateResult = { data: null, error: null };
  mocks.reconcileResult = { data: { image_url: 'old-url' }, error: null };
  mocks.updateThrows = false;
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  const database = cropDatabase();
  mocks.from.mockImplementation(database.from);
  mocks.staffResult = {
    ok: true,
    context: {
      role: 'owner',
      restaurantId: 'restaurant-1',
      entitlement: { features: ['import'], canWrite: true },
      supabase: {
        from: mocks.from,
        storage: {
          from: vi.fn(() => ({ upload: mocks.upload, remove: mocks.remove })),
        },
      },
    },
  };
});

describe('attachImportPhotosAction', () => {
  it('removes an uploaded crop when no item row was updated', async () => {
    const result = await attachImportPhotosAction('menu-1', [CROP]);

    expect(result).toEqual({
      ok: true,
      attached: 0,
      skipped: 1,
      skippedNames: ['Paneer Tikka'],
    });
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it('keeps a crop when an ambiguous update response actually committed the item URL', async () => {
    mocks.updateThrows = true;
    mocks.reconcileResult = {
      data: { image_url: 'https://assets.test/restaurant-1/dishes/item-1-crop.jpg' },
      error: null,
    };

    await expect(attachImportPhotosAction('menu-1', [CROP])).resolves.toEqual({
      ok: true,
      attached: 1,
      skipped: 0,
      skippedNames: [],
    });
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('keeps a crop when attachment readback is indeterminate', async () => {
    mocks.updateThrows = true;
    mocks.reconcileResult = { data: null, error: { message: 'read timed out' } };

    await expect(attachImportPhotosAction('menu-1', [CROP])).resolves.toEqual({
      ok: true,
      attached: 0,
      skipped: 1,
      skippedNames: ['Paneer Tikka'],
    });
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('refuses photo writes when plan access is read-only before querying menus or uploading', async () => {
    const current = mocks.staffResult as {
      ok: true;
      context: { entitlement: unknown };
    };
    current.context.entitlement = { features: ['import'], canWrite: false };

    await expect(attachImportPhotosAction('menu-1', [CROP])).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('read-only'),
    });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('does not upload bytes that are not actually JPEG data', async () => {
    const result = await attachImportPhotosAction('menu-1', [
      { ...CROP, dataUrl: 'data:image/jpeg;base64,AAAA' },
    ]);

    expect(result).toMatchObject({ ok: true, attached: 0, skipped: 1 });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('caps one action at four crops and reports the excess instead of silently dropping it', async () => {
    const result = await attachImportPhotosAction('menu-1', Array.from({ length: 5 }, () => ({
      ...CROP,
      dataUrl: 'data:image/jpeg;base64,AAAA',
    })));

    expect(result).toMatchObject({ ok: true, attached: 0, skipped: 5 });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});
