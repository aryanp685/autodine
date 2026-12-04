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
    'select name, logo_path, banner_path, brand_theme from public.restaurants where id=$1',
    [f.restaurant],
  )).rows[0] as { name: string; logo_path: string | null; banner_path: string | null; brand_theme: unknown };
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
});
