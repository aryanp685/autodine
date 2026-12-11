import { beforeEach, describe, expect, it, vi } from 'vitest';

type QueryRecord = {
  operation: 'select' | 'insert' | 'update' | 'delete';
  filters: Record<string, unknown>;
  inserted?: unknown;
};

const mocks = vi.hoisted(() => ({ staffResult: null as unknown }));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staffResult),
}));

import { upsertBrandDraft } from './brand-data';
import { parseTheme } from './theme';

const IMPORT_ID = '11111111-2222-4333-8444-555555555555';

function raceDatabase() {
  let draftReads = 0;
  const queries: QueryRecord[] = [];
  const winner = {
    id: 'brand-winner',
    import_id: IMPORT_ID,
    status: 'draft',
    version: 1,
    name: 'Test Restaurant',
    logo_asset_id: null,
    banner_asset_id: null,
    menu_id: 'menu-1',
    theme: { colors: { primary: '#7a2e1b' } },
    source: { nameConfirmed: false, conflicts: [], provenance: {}, notes: [] },
    updated_at: '2026-12-04T00:00:00.000Z',
  };

  const from = vi.fn((_: string) => {
    const query: QueryRecord = { operation: 'select', filters: {} };
    queries.push(query);
    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => builder);
    builder.eq = vi.fn((column: string, value: unknown) => {
      query.filters[column] = value;
      return builder;
    });
    builder.insert = vi.fn((value: unknown) => {
      query.operation = 'insert';
      query.inserted = value;
      return builder;
    });
    builder.update = vi.fn(() => {
      query.operation = 'update';
      return builder;
    });
    builder.delete = vi.fn(() => {
      query.operation = 'delete';
      return builder;
    });
    builder.maybeSingle = vi.fn(async () => {
      if (query.operation === 'insert') {
        return {
          data: null,
          error: { code: '23505', message: 'duplicate key value violates unique constraint' },
        };
      }
      draftReads += 1;
      return draftReads === 1
        ? { data: null, error: null }
        : { data: winner, error: null };
    });
    return builder;
  });

  return { from, queries };
}

let database: ReturnType<typeof raceDatabase>;

beforeEach(() => {
  database = raceDatabase();
  mocks.staffResult = {
    ok: true,
    context: {
      role: 'owner',
      restaurantId: 'restaurant-1',
      supabase: { from: database.from },
    },
  };
});

describe('upsertBrandDraft idempotency race', () => {
  it('rereads and returns the draft that won the partial unique index race', async () => {
    const result = await upsertBrandDraft({
      menuId: 'menu-1',
      draft: {
        importId: IMPORT_ID,
        name: 'Test Restaurant',
        nameConfirmed: false,
        theme: parseTheme({ colors: { primary: '#7a2e1b' } })!,
        logoAssetId: null,
        bannerAssetId: null,
        provenance: {},
        conflicts: [],
        notes: [],
      },
    });

    expect(result).toMatchObject({
      ok: true,
      value: {
        id: 'brand-winner',
        importId: IMPORT_ID,
        status: 'draft',
        menuId: 'menu-1',
      },
    });
    expect(database.from).toHaveBeenCalledTimes(3);
    expect(database.queries.map((query) => query.operation)).toEqual(['select', 'insert', 'select']);
    expect(database.queries[2]?.filters).toMatchObject({
      restaurant_id: 'restaurant-1',
      import_id: IMPORT_ID,
      status: 'draft',
    });
  });
});
