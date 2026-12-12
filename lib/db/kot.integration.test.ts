/**
 * Real PostgreSQL integration tests for station-split KOT tickets (20261208000100).
 *
 * Covers:
 * - Automatic station splitting via deferred constraint triggers (KOT-001A/B/C)
 * - Repeat round in the same order_session -> ticket_type = 'addon'
 * - Quantity increase / decrease -> ticket_type = 'modified' with +/- qty_delta
 * - Order cancellation -> ticket_type = 'void' with negative qty_delta
 * - Held-table gating (`hold_required = true and confirmed_at is null`)
 * - Atomic `claim_kot_auto_print` single-winner guard & `record_kot_print` reprint count
 * - RLS & RPC exclusion for the `kitchen` role (screen-first contract)
 * - 14-arg `upsert_restaurant_printer` (`kitchen` role, `station_key`, `auto_print_kot`)
 * - Parent order delete cascades through append-only child tables
 *
 * Runs only against the disposable database from `scripts/verify-database.mjs`.
 */
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_VALUE = process.env.READINESS_DB_URL || '';
if (URL_VALUE) {
  const url = new URL(URL_VALUE);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/autodine_check_[a-f0-9]+$/.test(url.pathname)
  ) {
    throw new Error('KOT integration tests require a locally-created disposable autodine_check_* database');
  }
}

async function asRole<T>(db: Client, userId: string, fn: () => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await db.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await db.query('set local role authenticated');
    const out = await fn();
    await db.query('commit');
    return out;
  } catch (err) {
    await db.query('rollback');
    throw err;
  }
}

describe.skipIf(!URL_VALUE)('KOT station-split tickets & security boundaries', () => {
  let db: Client;

  beforeAll(async () => {
    db = new Client({ connectionString: URL_VALUE });
    await db.connect();
  });

  afterAll(async () => {
    if (db) await db.end();
  });

  it('splits by station, handles addon/modified/void, gates holds, enforces claims, and excludes kitchen role', async () => {
    const ownerId = crypto.randomUUID();
    const cashierId = crypto.randomUUID();
    const kitchenId = crypto.randomUUID();
    const slug = `kot-test-${crypto.randomBytes(4).toString('hex')}`;

    await db.query('insert into public.profiles(id) values ($1), ($2), ($3)', [
      ownerId,
      cashierId,
      kitchenId,
    ]);

    const rest = (
      await db.query(
        'insert into public.restaurants(name, slug, timezone) values ($1, $2, $3) returning id',
        ['KOT Bistro', slug, 'Asia/Kolkata'],
      )
    ).rows[0].id as string;

    await db.query(
      'insert into public.memberships(restaurant_id, user_id, role) values ($1, $2, $3), ($1, $4, $5), ($1, $6, $7)',
      [rest, ownerId, 'owner', cashierId, 'cashier', kitchenId, 'kitchen'],
    );

    const tableId = (
      await db.query(
        'insert into public.dining_tables(restaurant_id, label) values ($1, $2) returning id',
        [rest, 'T-05'],
      )
    ).rows[0].id as string;

    const menuId = (
      await db.query(
        'insert into public.menus(restaurant_id, name, is_published) values ($1, $2, true) returning id',
        [rest, 'Dinner'],
      )
    ).rows[0].id as string;

    const catKitchen = (
      await db.query(
        "insert into public.categories(restaurant_id, menu_id, name, kitchen_station) values ($1, $2, 'Mains', 'kitchen') returning id",
        [rest, menuId],
      )
    ).rows[0].id as string;
    const catTandoor = (
      await db.query(
        "insert into public.categories(restaurant_id, menu_id, name, kitchen_station) values ($1, $2, 'Breads', 'tandoor') returning id",
        [rest, menuId],
      )
    ).rows[0].id as string;
    const catBar = (
      await db.query(
        "insert into public.categories(restaurant_id, menu_id, name, kitchen_station) values ($1, $2, 'Bar', 'bar') returning id",
        [rest, menuId],
      )
    ).rows[0].id as string;

    const itemCurry = (
      await db.query(
        "insert into public.items(restaurant_id, category_id, name, price_paise, is_veg) values ($1, $2, 'Paneer Butter Masala', 32000, true) returning id",
        [rest, catKitchen],
      )
    ).rows[0].id as string;
    const itemNaan = (
      await db.query(
        "insert into public.items(restaurant_id, category_id, name, price_paise, is_veg) values ($1, $2, 'Garlic Naan', 9000, true) returning id",
        [rest, catTandoor],
      )
    ).rows[0].id as string;
    const itemDrink = (
      await db.query(
        "insert into public.items(restaurant_id, category_id, name, price_paise, is_veg) values ($1, $2, 'Mojito', 18000, true) returning id",
        [rest, catBar],
      )
    ).rows[0].id as string;

    const sessionId = (
      await db.query(
        'insert into public.order_sessions(restaurant_id, table_id) values ($1, $2) returning id',
        [rest, tableId],
      )
    ).rows[0].id as string;

    // 1. Multi-station order splits into KOT-001A (kitchen), KOT-001B (tandoor), KOT-001C (bar)
    await db.query('begin');
    const order1 = (
      await db.query(
        `insert into public.orders(restaurant_id, table_id, order_session_id, code, customer_note, subtotal_paise, tax_paise, total_paise)
         values ($1, $2, $3, 'KB-101', 'Less spicy', 59000, 0, 59000) returning id`,
        [rest, tableId, sessionId],
      )
    ).rows[0].id as string;

    const lineCurry = (
      await db.query(
        `insert into public.order_items(order_id, item_id, name_snapshot, addons_snapshot, is_veg, unit_price_paise, qty, sort_order)
         values ($1, $2, 'Paneer Butter Masala', array['Extra Cream'], true, 32000, 2, 0) returning id`,
        [order1, itemCurry],
      )
    ).rows[0].id as string;
    await db.query(
      `insert into public.order_items(order_id, item_id, name_snapshot, is_veg, unit_price_paise, qty, sort_order)
       values ($1, $2, 'Garlic Naan', true, 9000, 3, 1)`,
      [order1, itemNaan],
    );
    await db.query(
      `insert into public.order_items(order_id, item_id, name_snapshot, is_veg, unit_price_paise, qty, sort_order)
       values ($1, $2, 'Mojito', true, 18000, 1, 2)`,
      [order1, itemDrink],
    );
    await db.query('commit');

    const kots1 = (
      await db.query(
        'select id, kot_code, station_key, ticket_type, table_label_snapshot, print_count, auto_print_status from public.kitchen_tickets where order_id = $1 order by split_suffix asc',
        [order1],
      )
    ).rows;
    expect(kots1.map((r) => [r.kot_code, r.station_key, r.ticket_type])).toEqual([
      ['KOT-001A', 'kitchen', 'new'],
      ['KOT-001B', 'tandoor', 'new'],
      ['KOT-001C', 'bar', 'new'],
    ]);
    expect(kots1[0].table_label_snapshot).toBe('T-05');

    // 2. Repeat order in the same order_session -> ADD-ON KOT-002 (single station, no suffix)
    await db.query('begin');
    const order2 = (
      await db.query(
        `insert into public.orders(restaurant_id, table_id, order_session_id, code, subtotal_paise, tax_paise, total_paise)
         values ($1, $2, $3, 'KB-102', 9000, 0, 9000) returning id`,
        [rest, tableId, sessionId],
      )
    ).rows[0].id as string;
    await db.query(
      `insert into public.order_items(order_id, item_id, name_snapshot, is_veg, unit_price_paise, qty)
       values ($1, $2, 'Garlic Naan', true, 9000, 1)`,
      [order2, itemNaan],
    );
    await db.query('commit');

    const kots2 = (
      await db.query('select kot_code, station_key, ticket_type from public.kitchen_tickets where order_id = $1', [order2])
    ).rows;
    expect(kots2).toEqual([{ kot_code: 'KOT-002', station_key: 'tandoor', ticket_type: 'addon' }]);

    // 3. Modify quantity on order1 (2 -> 1 curry) -> MODIFIED KOT-003 with qty_delta = -1
    await db.query('update public.order_items set qty = 1 where id = $1', [lineCurry]);
    const modTicket = (
      await db.query(
        "select kt.kot_code, kt.station_key, kt.ticket_type, kti.qty_delta from public.kitchen_tickets kt join public.kitchen_ticket_items kti on kti.ticket_id = kt.id where kt.order_id = $1 and kt.ticket_type = 'modified'",
        [order1],
      )
    ).rows;
    expect(modTicket).toEqual([
      { kot_code: 'KOT-003', station_key: 'kitchen', ticket_type: 'modified', qty_delta: -1 },
    ]);

    // 4. Staff cancellation -> order status and its deferred KOT void commit atomically.
    const cancellation = await asRole(db, cashierId, async () => {
      const result = await db.query(
        "select public.cancel_order($1::uuid, null, 'KOT integration test') as result",
        [order2],
      );
      return result.rows[0].result;
    });
    expect(cancellation).toMatchObject({ status: 'cancelled', already: false });
    expect((await db.query('select prep_status from public.orders where id = $1', [order2])).rows[0].prep_status)
      .toBe('cancelled');

    const voidTicket = (
      await db.query(
        "select kt.kot_code, kt.ticket_type, kti.qty_delta from public.kitchen_tickets kt join public.kitchen_ticket_items kti on kti.ticket_id = kt.id where kt.order_id = $1 and kt.ticket_type = 'void'",
        [order2],
      )
    ).rows;
    expect(voidTicket).toEqual([{ kot_code: 'KOT-004', ticket_type: 'void', qty_delta: -1 }]);

    // 5. Held unconfirmed order generates 0 KOTs until confirmed_at is stamped
    await db.query('begin');
    const heldOrder = (
      await db.query(
        `insert into public.orders(restaurant_id, table_id, code, hold_required, confirmed_at, subtotal_paise, tax_paise, total_paise)
         values ($1, $2, 'KB-103', true, null, 18000, 0, 18000) returning id`,
        [rest, tableId],
      )
    ).rows[0].id as string;
    await db.query(
      `insert into public.order_items(order_id, item_id, name_snapshot, is_veg, unit_price_paise, qty)
       values ($1, $2, 'Mojito', true, 18000, 1)`,
      [heldOrder, itemDrink],
    );
    await db.query('commit');

    expect(
      (await db.query('select count(*)::int as c from public.kitchen_tickets where order_id = $1', [heldOrder])).rows[0].c,
    ).toBe(0);

    await db.query('update public.orders set confirmed_at = now() where id = $1', [heldOrder]);
    expect(
      (await db.query('select kot_code, ticket_type from public.kitchen_tickets where order_id = $1', [heldOrder])).rows,
    ).toEqual([{ kot_code: 'KOT-005', ticket_type: 'new' }]);

    // 6. 14-arg upsert_restaurant_printer stores kitchen role, station_key, auto_print_kot
    const printer = await asRole(db, ownerId, async () => {
      const r = await db.query(
        "select * from public.upsert_restaurant_printer($1, null, 'Tandoor 80mm', 'kitchen', 'thermal', 'network_tcp', '80mm', null, '192.168.1.50', 9100, false, false, 'tandoor', true)",
        [rest],
      );
      return r.rows[0];
    });
    expect(printer.role).toBe('kitchen');
    expect(printer.station_key).toBe('tandoor');
    expect(printer.auto_print_kot).toBe(true);

    // 7. Auto-print claim grants strictly once & reprint increments print_count
    const targetTicketId = kots1[1].id as string;
    const c1 = await asRole(db, cashierId, async () =>
      (await db.query('select public.claim_kot_auto_print($1) as res', [targetTicketId])).rows[0].res,
    );
    const c2 = await asRole(db, ownerId, async () =>
      (await db.query('select public.claim_kot_auto_print($1) as res', [targetTicketId])).rows[0].res,
    );
    expect(c1.claimed).toBe(true);
    expect(c2.claimed).toBe(false);

    const p1 = await asRole(db, cashierId, async () =>
      (
        await db.query(
          "select public.record_kot_print($1, 'bridge_auto', true, $2, 'Tandoor 80mm', null) as res",
          [targetTicketId, printer.id],
        )
      ).rows[0].res,
    );
    expect(p1).toMatchObject({ print_count: 1, is_reprint: false, auto_print_status: 'printed' });

    const p2 = await asRole(db, cashierId, async () =>
      (
        await db.query(
          "select public.record_kot_print($1, 'bridge_manual', true, $2, 'Tandoor 80mm', null) as res",
          [targetTicketId, printer.id],
        )
      ).rows[0].res,
    );
    expect(p2).toMatchObject({ print_count: 2, is_reprint: true, auto_print_status: 'printed' });

    // 8. Kitchen role is completely excluded from KOT reads & RPCs
    const kitchenRead = await asRole(db, kitchenId, async () =>
      (await db.query('select id from public.kitchen_tickets where restaurant_id = $1', [rest])).rows,
    );
    expect(kitchenRead).toHaveLength(0);

    await expect(
      asRole(db, kitchenId, () => db.query('select public.claim_kot_auto_print($1)', [targetTicketId])),
    ).rejects.toThrow();
    await expect(
      asRole(db, kitchenId, () => db.query('select public.ensure_order_kots($1)', [order1])),
    ).rejects.toThrow();

    // 9. Direct mutation of append-only child tables is blocked, while parent ticket delete cascades cleanly
    await expect(
      db.query('delete from public.kitchen_ticket_items where ticket_id = $1', [targetTicketId]),
    ).rejects.toThrow();
    await expect(
      db.query('delete from public.kitchen_ticket_prints where ticket_id = $1', [targetTicketId]),
    ).rejects.toThrow();

    await db.query('delete from public.kitchen_tickets where id = $1', [targetTicketId]);
    expect(
      (await db.query('select count(*)::int as c from public.kitchen_ticket_items where ticket_id = $1', [targetTicketId])).rows[0].c,
    ).toBe(0);
    expect(
      (await db.query('select count(*)::int as c from public.kitchen_ticket_prints where ticket_id = $1', [targetTicketId])).rows[0].c,
    ).toBe(0);
  });

  it('types a later slip by what it changes: add-on for new dishes, void for removals', async () => {
    const rest = (
      await db.query(
        'insert into public.restaurants(name, slug, timezone) values ($1, $2, $3) returning id',
        ['KOT Delta', `kot-delta-${crypto.randomBytes(4).toString('hex')}`, 'Asia/Kolkata'],
      )
    ).rows[0].id as string;
    const menuId = (
      await db.query('insert into public.menus(restaurant_id, name, is_published) values ($1, $2, true) returning id', [
        rest,
        'Dinner',
      ])
    ).rows[0].id as string;
    const categoryId = (
      await db.query(
        "insert into public.categories(restaurant_id, menu_id, name, kitchen_station) values ($1, $2, 'Mains', 'kitchen') returning id",
        [rest, menuId],
      )
    ).rows[0].id as string;
    const [itemA, itemB] = (
      await db.query(
        `insert into public.items(restaurant_id, category_id, name, price_paise, is_veg)
         values ($1, $2, 'Dal Makhani', 28000, true), ($1, $2, 'Jeera Rice', 16000, true)
         returning id`,
        [rest, categoryId],
      )
    ).rows.map((r) => r.id as string);

    await db.query('begin');
    const orderId = (
      await db.query(
        `insert into public.orders(restaurant_id, code, subtotal_paise, tax_paise, total_paise)
         values ($1, 'KD-001', 28000, 0, 28000) returning id`,
        [rest],
      )
    ).rows[0].id as string;
    const lineA = (
      await db.query(
        `insert into public.order_items(order_id, item_id, name_snapshot, is_veg, unit_price_paise, qty, sort_order)
         values ($1, $2, 'Dal Makhani', true, 28000, 1, 0) returning id`,
        [orderId, itemA],
      )
    ).rows[0].id as string;
    await db.query('commit');

    // A second dish on the same order is a new round, not a modification of a
    // line the station already has.
    await db.query('begin');
    const lineB = (
      await db.query(
        `insert into public.order_items(order_id, item_id, name_snapshot, is_veg, unit_price_paise, qty, sort_order)
         values ($1, $2, 'Jeera Rice', true, 16000, 1, 1) returning id`,
        [orderId, itemB],
      )
    ).rows[0].id as string;
    await db.query('commit');

    // A quantity change is still a modification, with a signed delta.
    await db.query('update public.order_items set qty = 2 where id = $1', [lineA]);

    // A line that is taken off the order is a cancellation slip.
    await db.query('delete from public.order_items where id = $1', [lineB]);

    const typed = (
      await db.query(
        `select kt.kot_code, kt.ticket_type, kti.name_snapshot, kti.qty_delta
           from public.kitchen_tickets kt
           join public.kitchen_ticket_items kti on kti.ticket_id = kt.id
          where kt.order_id = $1
          order by kt.kot_number asc`,
        [orderId],
      )
    ).rows;

    expect(typed).toEqual([
      { kot_code: 'KOT-001', ticket_type: 'new', name_snapshot: 'Dal Makhani', qty_delta: 1 },
      { kot_code: 'KOT-002', ticket_type: 'addon', name_snapshot: 'Jeera Rice', qty_delta: 1 },
      { kot_code: 'KOT-003', ticket_type: 'modified', name_snapshot: 'Dal Makhani', qty_delta: 1 },
      { kot_code: 'KOT-004', ticket_type: 'void', name_snapshot: 'Jeera Rice', qty_delta: -1 },
    ]);
  });
});
