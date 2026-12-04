/**
 * The kitchen board's cancelled-ticket read has an index that fits it.
 *
 * `lib/db/kitchen-screen.ts` reads, per board and per refresh:
 *
 *   select ... from orders
 *    where restaurant_id = $1 and prep_status = 'cancelled' and updated_at >= $2
 *    order by updated_at
 *
 * Before `20261204030000_kitchen_cancelled_read_index.sql` that predicate had no
 * index at all, so it walked every order the restaurant had ever taken, on the
 * busiest screens in the product. This pins both halves: the index exists with
 * the predicate it was built for, and the planner will actually use it for that
 * query shape.
 *
 * Runs only against the disposable database from `scripts/verify-database.mjs`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_VALUE = process.env.READINESS_DB_URL || '';
if (URL_VALUE) {
  const url = new URL(URL_VALUE);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/autodine_check_[a-f0-9]+$/.test(url.pathname)) {
    throw new Error('Kitchen-read index tests require a locally-created disposable autodine_check_* database');
  }
}

const INDEX = 'orders_restaurant_cancelled_idx';

/** The read, with literals in place of the bound parameters. */
const READ = `select id, table_id, updated_at, placed_at
                from public.orders
               where restaurant_id = '00000000-0000-0000-0000-000000000000'::uuid
                 and prep_status = 'cancelled'
                 and updated_at >= now() - interval '1 hour'
               order by updated_at`;

describe.skipIf(!URL_VALUE)('kitchen cancelled-ticket read index', () => {
  let db: Client;

  beforeAll(async () => {
    db = new Client({ connectionString: URL_VALUE });
    await db.connect();
  });

  afterAll(async () => {
    await db?.end();
  });

  it('exists as a partial index on the predicate the board filters by', async () => {
    const { rows } = await db.query(
      "select indexdef from pg_indexes where schemaname = 'public' and indexname = $1",
      [INDEX],
    );
    expect(rows).toHaveLength(1);
    const definition = String(rows[0].indexdef);
    expect(definition).toContain('(restaurant_id, updated_at)');
    expect(definition).toContain("WHERE (prep_status = 'cancelled'::");
  });

  it('is the plan the planner picks for that read', async () => {
    // A disposable database is small enough that a sequential scan would win on
    // cost alone; the setting removes that choice so the question is "can this
    // index serve this query", not "is it cheapest on an empty table".
    await db.query("set enable_seqscan = off");
    try {
      const { rows } = await db.query(`explain ${READ}`);
      const plan = rows.map((row) => String(row['QUERY PLAN'])).join('\n');
      expect(plan).toContain(INDEX);
    } finally {
      await db.query("set enable_seqscan = on");
    }
  });
});
