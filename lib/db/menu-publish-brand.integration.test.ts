/**
 * Publishing an imported menu must not erase brand fields the owner never
 * touched.
 *
 * The guest storefront paints restaurants.name / logo_path / banner_path /
 * brand_theme, and publish_menu_brand_pair is the only writer. A brand draft
 * created by the import flow leaves logo_asset_id, banner_asset_id and theme
 * empty when the owner uploads nothing (the normal "scan the paper menu and
 * publish" path). Before migration 20261204000000 those empty answers wiped
 * the live logo, banner and theme, so the guest menu lost the restaurant's
 * logo the moment an imported menu was published.
 *
 * Direct-SQL suite against the disposable PostgreSQL created by
 * scripts/local-pg/run-integration-tests.mjs; JWT subjects use the same
 * request claim as the other PostgreSQL-gated suites.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_VALUE = process.env.READINESS_DB_URL || '';
if (URL_VALUE) {
  const url = new URL(URL_VALUE);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/autodine_check_[a-f0-9]+$/.test(url.pathname)) {
    throw new Error('Publish-brand tests require a locally-created disposable autodine_check_* database');
  }
}

type Fixture = { owner: string; restaurant: string; name: string; slug: string; liveLogo: string; liveBanner: string };

let db: Client;
let f: Fixture;

const LIVE_THEME = {
  colors: { primary: '#7A2E1B', secondary: '#F1D9B5', background: '#FFF8EC', surface: '#FFFFFF', text: '#2C231C', muted: '#6B5C4E' },
};

async function publishAs(user: string, menuId: string, profileId: string) {
  await db.query('begin');
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
    await db.query('set local role authenticated');
    const result = await db.query('select public.publish_menu_brand_pair($1,$2) as result', [menuId, profileId]);
    await db.query('commit');
    return result.rows[0].result as { ok: boolean; already?: boolean; reason?: string };
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

async function rollbackAs(user: string, restaurantId: string) {
  await db.query('begin');
  try {
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
    await db.query('set local role authenticated');
    const result = await db.query('select public.rollback_last_publish($1) as result', [restaurantId]);
    await db.query('commit');
    return result.rows[0].result as { ok: boolean; already?: boolean; reason?: string };
  } catch (error) {
    await db.query('rollback');
    throw error;
  }
}

/** A draft menu with one category + one dish, as the import action writes it. */
async function draftMenu(label: string): Promise<string> {
  const menu = (await db.query(
    "insert into public.menus(restaurant_id, name, is_published) values($1,$2,false) returning id",
    [f.restaurant, `${label} menu`],
  )).rows[0].id as string;
  const category = (await db.query(
    'insert into public.categories(restaurant_id, menu_id, name) values($1,$2,$3) returning id',
    [f.restaurant, menu, label],
  )).rows[0].id as string;
  await db.query(
    'insert into public.items(restaurant_id, category_id, name, price_paise) values($1,$2,$3,$4)',
    [f.restaurant, category, `${label} dish`, 24900],
  );
  return menu;
}

async function brandDraft(menu: string, overrides: { name?: string | null; logo?: string | null; theme?: unknown } = {}) {
  return (await db.query(
    `insert into public.restaurant_brand_profiles(restaurant_id, import_id, name, logo_asset_id, theme, status)
     values($1,$2,$3,$4,$5::jsonb,'draft') returning id`,
    [f.restaurant, randomUUID(), overrides.name ?? null, overrides.logo ?? null, JSON.stringify(overrides.theme ?? {})],
  )).rows[0].id as string;
}

async function logoAsset(path: string): Promise<string> {
  return (await db.query(
    `insert into public.restaurant_brand_assets
       (restaurant_id, kind, bucket, path, mime_type, byte_size, checksum)
     values($1,'logo','restaurant-assets',$2,'image/png',1024,$3) returning id`,
    [f.restaurant, path, 'a'.repeat(64)],
  )).rows[0].id as string;
}

async function restaurant() {
  return (await db.query(
    'select name, logo_path, banner_path, brand_theme, brand_profile_id from public.restaurants where id=$1',
    [f.restaurant],
  )).rows[0] as {
    name: string;
    logo_path: string | null;
    banner_path: string | null;
    brand_theme: unknown;
    brand_profile_id: string | null;
  };
}

describe.skipIf(!URL_VALUE)('publishing an imported menu keeps unanswered brand fields', () => {
  beforeAll(async () => {
    db = new Client({ connectionString: URL_VALUE });
    await db.connect();
    const owner = randomUUID();
    const slug = `import-brand-${owner}`;
    const name = 'Tandoor Import Test';
    await db.query('insert into public.profiles(id) values($1)', [owner]);
    const restaurantId = (await db.query(
      'select public.create_account_with_restaurant($1,$2,$3,$4) id',
      [name, slug, 'Asia/Kolkata', owner],
    )).rows[0].id as string;
    const liveLogo = `${restaurantId}/logo/live.png`;
    const liveBanner = `${restaurantId}/banner/live.png`;
    await db.query(
      'update public.restaurants set logo_path=$2, banner_path=$3, brand_theme=$4::jsonb where id=$1',
      [restaurantId, liveLogo, liveBanner, JSON.stringify(LIVE_THEME)],
    );
    f = { owner, restaurant: restaurantId, name, slug, liveLogo, liveBanner };
  }, 30000);

  afterAll(async () => {
    if (db) await db.end();
  });

  it('keeps the live logo, banner and theme when the draft names none', async () => {
    const menu = await draftMenu('Draft');
    const profile = await brandDraft(menu, { name: 'Tandoor Renamed' });

    const result = await publishAs(f.owner, menu, profile);
    expect(result).toEqual({ ok: true, already: false });

    const live = await restaurant();
    expect(live.name).toBe('Tandoor Renamed');
    expect(live.logo_path).toBe(f.liveLogo);
    expect(live.banner_path).toBe(f.liveBanner);
    expect(live.brand_theme).toEqual(LIVE_THEME);

    const published = (await db.query(
      "select is_published from public.menus where id=$1", [menu],
    )).rows[0];
    expect(published.is_published).toBe(true);
  });

  it('replaces the logo when the draft names an asset the restaurant owns', async () => {
    const menu = await draftMenu('Second');
    const asset = await logoAsset(`${f.restaurant}/logo/uploaded.png`);
    const profile = await brandDraft(menu, { logo: asset, theme: { colors: { primary: '#0F5132' } } });

    const result = await publishAs(f.owner, menu, profile);
    expect(result).toEqual({ ok: true, already: false });

    const live = await restaurant();
    expect(live.logo_path).toBe(`${f.restaurant}/logo/uploaded.png`);
    // Answered fields win; unanswered ones keep the previous live value.
    expect(live.brand_theme).toEqual({ colors: { primary: '#0F5132' } });
    expect(live.banner_path).toBe(f.liveBanner);
    expect(live.name).toBe('Tandoor Renamed');
  });

  it('restores the previous live brand and the target menu snapshot on rollback', async () => {
    const previousLive = await restaurant();
    const menu = await draftMenu('Rollback');
    const profile = await brandDraft(menu, {
      name: 'Temporary new live name',
      theme: { colors: { primary: '#172B4D' } },
    });
    const category = (await db.query(
      'select id from public.categories where menu_id=$1', [menu],
    )).rows[0].id as string;
    const item = (await db.query(
      'select id from public.items where category_id=$1', [category],
    )).rows[0].id as string;

    expect(await publishAs(f.owner, menu, profile)).toEqual({ ok: true, already: false });
    await db.query('update public.categories set name=$2 where id=$1', [category, 'Changed after publish']);
    await db.query('update public.items set name=$2 where id=$1', [item, 'Changed after publish']);

    expect(await rollbackAs(f.owner, f.restaurant)).toEqual({ ok: true, already: false });
    expect(await restaurant()).toEqual(previousLive);
    expect((await db.query('select is_published from public.menus where id=$1', [menu])).rows[0].is_published)
      .toBe(false);
    expect((await db.query('select name from public.categories where menu_id=$1', [menu])).rows)
      .toEqual([{ name: 'Rollback' }]);
    expect((await db.query('select name from public.items where category_id=$1', [category])).rows)
      .toEqual([{ name: 'Rollback dish' }]);
    expect((await db.query('select status from public.restaurant_brand_profiles where id=$1', [profile])).rows[0].status)
      .toBe('draft');

    // A second click is an idempotent acknowledgement, not another rollback.
    expect(await rollbackAs(f.owner, f.restaurant)).toEqual({ ok: true, already: true });
  });

  it('rejects a stale promo-banner replacement instead of losing a concurrent update', async () => {
    const initial = [
      { id: 'slide-a', path: `${f.restaurant}/banner-a.png`, title: 'A' },
      { id: 'slide-b', path: `${f.restaurant}/banner-b.png`, title: 'B' },
    ];
    await db.query('update public.restaurants set promo_banners=$2::jsonb where id=$1', [
      f.restaurant, JSON.stringify(initial),
    ]);

    const uploader = new Client({ connectionString: URL_VALUE });
    const reordering = new Client({ connectionString: URL_VALUE });
    await Promise.all([uploader.connect(), reordering.connect()]);
    try {
      await Promise.all([uploader.query('begin'), reordering.query('begin')]);
      await Promise.all([
        uploader.query("select set_config('request.jwt.claim.sub',$1,true)", [f.owner]),
        reordering.query("select set_config('request.jwt.claim.sub',$1,true)", [f.owner]),
      ]);
      await Promise.all([uploader.query('set local role authenticated'), reordering.query('set local role authenticated')]);

      const [uploadRead, reorderRead] = await Promise.all([
        uploader.query('select promo_banners, updated_at::text as updated_at from public.restaurants where id=$1', [f.restaurant]),
        reordering.query('select promo_banners, updated_at::text as updated_at from public.restaurants where id=$1', [f.restaurant]),
      ]);
      const uploadSnapshot = uploadRead.rows[0].promo_banners as typeof initial;
      const reorderSnapshot = reorderRead.rows[0].promo_banners as typeof initial;
      const version = uploadRead.rows[0].updated_at as string;
      expect(reorderRead.rows[0].updated_at).toEqual(version);
      const appended = [...uploadSnapshot, { id: 'slide-c', path: `${f.restaurant}/banner-c.png`, title: 'C' }];
      const reordered = [reorderSnapshot[1]!, reorderSnapshot[0]!];

      const uploadWrite = await uploader.query(
        `update public.restaurants
            set promo_banners=$2::jsonb,
                updated_at=greatest(statement_timestamp(), $3::timestamptz + interval '1 millisecond')
          where id=$1 and updated_at=$3 returning id`,
        [f.restaurant, JSON.stringify(appended), version],
      );
      expect(uploadWrite.rowCount).toBe(1);
      await uploader.query('commit');

      const staleWrite = await reordering.query(
        'update public.restaurants set promo_banners=$2::jsonb where id=$1 and updated_at=$3 returning id',
        [f.restaurant, JSON.stringify(reordered), version],
      );
      expect(staleWrite.rowCount).toBe(0);
      await reordering.query('commit');

      const final = (await db.query(
        'select promo_banners from public.restaurants where id=$1', [f.restaurant],
      )).rows[0].promo_banners as typeof initial;
      expect(final).toEqual(appended);
      expect(final.some((slide) => slide.id === 'slide-c')).toBe(true);
    } finally {
      await uploader.query('rollback').catch(() => undefined);
      await reordering.query('rollback').catch(() => undefined);
      await Promise.all([uploader.end(), reordering.end()]);
    }
  });
});
