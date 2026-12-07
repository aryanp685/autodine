import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

/**
 * set_item_sold_out (migration 20261207000100), against a real database.
 *
 * The point of the function is that a kitchen member can flip exactly one
 * boolean and nothing else, so this suite proves both halves: the switch works
 * for owner / manager / kitchen, and it is refused -- with the row untouched --
 * for a cashier, for another restaurant's dish, and for a lapsed plan.
 */

const URL_VALUE = process.env.READINESS_DB_URL || '';
if (URL_VALUE) {
  const url = new URL(URL_VALUE);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/autodine_check_[a-f0-9]+$/.test(url.pathname)
  ) {
    throw new Error('Sold-out tests require a locally-created disposable autodine_check_* database');
  }
}

let db: Client;

type Fixture = {
  restaurantId: string;
  itemId: string;
  ownerId: string;
  managerId: string;
  kitchenId: string;
  cashierId: string;
};

let main: Fixture;
let other: Fixture;
let lapsed: Fixture;

async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await db.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await db.query('set local role authenticated');
    const result = await fn();
    await db.query('commit');
    return result;
  } catch (err) {
    await db.query('rollback');
    throw err;
  }
}

/** Run a statement as a user and return the database's error, if any. */
async function errorAs(userId: string, sql: string, params: unknown[]): Promise<string | null> {
  try {
    await asUser(userId, () => db.query(sql, params));
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

async function seed(options: { plan?: string; expires?: string } = {}): Promise<Fixture> {
  const ownerId = randomUUID();
  const managerId = randomUUID();
  const kitchenId = randomUUID();
  const cashierId = randomUUID();
  const slug = `so-${randomUUID().slice(0, 8)}`;

  await db.query('insert into profiles(id) values ($1), ($2), ($3), ($4)', [
    ownerId,
    managerId,
    kitchenId,
    cashierId,
  ]);

  const restaurantId: string = (
    await db.query(
      `insert into restaurants(
         slug, name, address, phone, tax_rate_bps, guest_verification_mode,
         plan, plan_status, plan_expires_at
       )
       values ($1, 'Sold Out Kitchen', '9 FC Road, Pune', '9876500000', 0, 'scan',
               $2, 'active', $3)
       returning id`,
      [slug, options.plan ?? 'trial', options.expires ?? null],
    )
  ).rows[0].id;

  await db.query(
    `insert into memberships(restaurant_id, user_id, role)
     values ($1, $2, 'owner'), ($1, $3, 'manager'), ($1, $4, 'kitchen'), ($1, $5, 'cashier')`,
    [restaurantId, ownerId, managerId, kitchenId, cashierId],
  );

  const menuId: string = (
    await db.query(
      `insert into menus(restaurant_id, name, is_published) values ($1, 'Main', true) returning id`,
      [restaurantId],
    )
  ).rows[0].id;

  const categoryId: string = (
    await db.query(
      `insert into categories(restaurant_id, menu_id, name, sort_order)
       values ($1, $2, 'Mains', 1) returning id`,
      [restaurantId, menuId],
    )
  ).rows[0].id;

  const itemId: string = (
    await db.query(
      `insert into items(restaurant_id, category_id, name, price_paise)
       values ($1, $2, 'Paneer Tikka', 34900) returning id`,
      [restaurantId, categoryId],
    )
  ).rows[0].id;

  return { restaurantId, itemId, ownerId, managerId, kitchenId, cashierId };
}

async function availableOf(itemId: string): Promise<boolean> {
  return (
    await db.query<{ is_available: boolean }>('select is_available from items where id = $1', [
      itemId,
    ])
  ).rows[0].is_available;
}

beforeAll(async () => {
  if (!URL_VALUE) return;
  db = new Client({ connectionString: URL_VALUE });
  await db.connect();

  main = await seed();
  other = await seed();
  lapsed = await seed({ plan: 'starter', expires: '2020-01-01T00:00:00Z' });
}, 120_000);

afterAll(async () => {
  await db?.end();
});

describe.skipIf(!URL_VALUE)('set_item_sold_out', () => {
  it('lets a kitchen member 86 a dish', async () => {
    const result = await asUser(main.kitchenId, () =>
      db.query('select set_item_sold_out($1, true) as out', [main.itemId]),
    );

    expect(result.rows[0].out).toEqual({
      id: main.itemId,
      name: 'Paneer Tikka',
      available: false,
    });
    expect(await availableOf(main.itemId)).toBe(false);
  });

  it('is idempotent: the same request twice changes nothing and answers the same', async () => {
    await asUser(main.kitchenId, () =>
      db.query('select set_item_sold_out($1, true)', [main.itemId]),
    );
    const second = await asUser(main.kitchenId, () =>
      db.query('select set_item_sold_out($1, true) as out', [main.itemId]),
    );

    expect(second.rows[0].out.available).toBe(false);
    expect(await availableOf(main.itemId)).toBe(false);
  });

  it('puts the dish back for managers and owners too', async () => {
    await asUser(main.managerId, () =>
      db.query('select set_item_sold_out($1, false)', [main.itemId]),
    );
    expect(await availableOf(main.itemId)).toBe(true);

    await asUser(main.ownerId, () => db.query('select set_item_sold_out($1, true)', [main.itemId]));
    expect(await availableOf(main.itemId)).toBe(false);
  });

  it('changes only is_available: the price stays exactly as it was', async () => {
    const before = await db.query('select price_paise from items where id = $1', [main.itemId]);

    await asUser(main.kitchenId, () => db.query('select set_item_sold_out($1, false)', [main.itemId]));

    const after = await db.query('select price_paise from items where id = $1', [main.itemId]);
    expect(after.rows[0].price_paise).toBe(before.rows[0].price_paise);
    expect(after.rows[0].price_paise).toBe('34900');
  });

  it('refuses a cashier and leaves the dish as it was', async () => {
    const before = await availableOf(main.itemId);

    const error = await errorAs(main.cashierId, 'select set_item_sold_out($1, true)', [
      main.itemId,
    ]);

    expect(error).toContain('Only an owner, a manager or kitchen staff');
    expect(await availableOf(main.itemId)).toBe(before);
  });

  it('refuses a dish from another restaurant', async () => {
    const error = await errorAs(main.kitchenId, 'select set_item_sold_out($1, true)', [
      other.itemId,
    ]);

    expect(error).toContain('Only an owner, a manager or kitchen staff');
    expect(await availableOf(other.itemId)).toBe(true);
  });

  it('refuses a lapsed plan', async () => {
    const error = await errorAs(lapsed.kitchenId, 'select set_item_sold_out($1, true)', [
      lapsed.itemId,
    ]);

    expect(error).toContain('Your plan has ended');
    expect(await availableOf(lapsed.itemId)).toBe(true);
  });

  it('refuses a missing dish and a missing answer', async () => {
    expect(
      await errorAs(main.kitchenId, 'select set_item_sold_out($1, true)', [randomUUID()]),
    ).toContain('no longer on the menu');

    expect(
      await errorAs(main.kitchenId, 'select set_item_sold_out($1, null)', [main.itemId]),
    ).toContain('Say whether the dish is sold out');
  });

  it('does not widen items_manage: a kitchen member still cannot touch the price', async () => {
    await asUser(main.kitchenId, async () => {
      const result = await db.query('update items set price_paise = 100 where id = $1', [
        main.itemId,
      ]);
      // RLS filters the row out rather than raising; either way nothing changes.
      expect(result.rowCount).toBe(0);
    });

    const price = await db.query('select price_paise from items where id = $1', [main.itemId]);
    expect(price.rows[0].price_paise).toBe('34900');
  });

  it('is not executable by an anonymous client', async () => {
    await db.query('begin');
    try {
      await db.query("select set_config('request.jwt.claim.role', 'anon', true)");
      await db.query('set local role anon');
      await expect(
        db.query('select set_item_sold_out($1, true)', [main.itemId]),
      ).rejects.toThrow(/permission denied/i);
    } finally {
      await db.query('rollback');
    }
  });
});
