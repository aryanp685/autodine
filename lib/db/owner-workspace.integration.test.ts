/**
 * The data layer behind lib/owner-workspace.ts, against the disposable
 * PostgreSQL created by scripts/local-pg/run-integration-tests.mjs.
 *
 * WHAT THIS GUARDS
 *
 * Both ways in (email signup and Google signup) create the same thing through
 * one helper, and that helper exists because a workspace is more than a
 * restaurants row: Migration 20261110001000 makes the ACCOUNT own the outlet,
 * and the account is what carries the trial and what is billed. A helper that
 * stopped calling this function, or called it with different argument names,
 * would still sign people in -- to a restaurant with no account, no trial and
 * no way to add a second outlet. These assertions pin the contract the helper
 * depends on, and the grants that make the service role the only caller.
 *
 * Direct SQL against the real roles, not PostgREST: this is the schema's
 * behaviour, which is what the helper is trusting.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_VALUE = process.env.READINESS_DB_URL || '';
if (URL_VALUE) {
  const url = new URL(URL_VALUE);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/autodine_check_[a-f0-9]+$/.test(url.pathname)) {
    throw new Error('Owner-workspace tests require a locally-created disposable autodine_check_* database');
  }
}

let db: Client;

/** The exact pair of statements lib/owner-workspace.ts issues. */
async function createWorkspace(fullName: string, phone: string, restaurantName: string) {
  const userId = randomUUID();
  const slug = `${restaurantName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${userId.slice(0, 8)}`;

  await db.query("insert into public.profiles (id, full_name, phone) values ($1, $2, $3) on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone", [
    userId,
    fullName,
    phone,
  ]);
  const restaurantId = (
    await db.query('select public.create_account_with_restaurant($1,$2,$3,$4) id', [
      restaurantName,
      slug,
      'Asia/Kolkata',
      userId,
    ])
  ).rows[0].id as string;

  return { userId, slug, restaurantId };
}

describe.skipIf(!URL_VALUE)('owner workspace creation', () => {
  beforeAll(async () => {
    db = new Client({ connectionString: URL_VALUE });
    await db.connect();
  });

  afterAll(async () => {
    await db?.end().catch(() => undefined);
  });

  it('creates the account, the outlet, a published menu and the owner membership together', async () => {
    const workspace = await createWorkspace('Aryan Patel', '+91 90000 00000', 'Saffron Smoke');

    const salon = (
      await db.query(
        `select r.name, r.slug, r.timezone, r.account_id,
                a.owner_id, a.plan, a.plan_status, a.trial_ends_at,
                (select count(*)::int from public.memberships m
                   where m.restaurant_id = r.id and m.user_id = $2 and m.role = 'owner') as owners,
                (select count(*)::int from public.menus me
                   where me.restaurant_id = r.id and me.is_published) as published_menus,
                (select full_name from public.profiles p where p.id = $2) as profile_name
           from public.restaurants r
           join public.accounts a on a.id = r.account_id
          where r.id = $1`,
        [workspace.restaurantId, workspace.userId],
      )
    ).rows[0];

    expect(salon.name).toBe('Saffron Smoke');
    expect(salon.slug).toBe(workspace.slug);
    expect(salon.timezone).toBe('Asia/Kolkata');
    expect(salon.owner_id).toBe(workspace.userId);
    expect(salon.plan).toBe('trial');
    expect(salon.plan_status).toBe('trialing');
    expect(salon.owners).toBe(1);
    expect(salon.published_menus).toBe(1);
    // The helper writes the profile first; the RPC must not overwrite it.
    expect(salon.profile_name).toBe('Aryan Patel');

    // Trial length is materialised, not recomputed -- so it is a date the
    // owner can be told, not an interval that changes meaning later.
    const days = (
      await db.query('select extract(day from trial_ends_at - now())::int as d from public.accounts where id = $1', [
        salon.account_id,
      ])
    ).rows[0].d as number;
    expect(days).toBeGreaterThanOrEqual(20);
    expect(days).toBeLessThanOrEqual(21);
  });

  it('refuses a second outlet on a slug that is already taken', async () => {
    const first = await createWorkspace('First Owner', '', 'Blue Door Cafe');

    // What uniqueSlug() exists to prevent: the transaction itself says no.
    await expect(
      db.query('select public.create_account_with_restaurant($1,$2,$3,$4) id', [
        'Blue Door Cafe',
        first.slug,
        'Asia/Kolkata',
        randomUUID(),
      ]),
    ).rejects.toThrow(/slug_taken/);
  });

  it('is callable only with the service role', async () => {
    const userId = randomUUID();
    await db.query('insert into public.profiles (id) values ($1)', [userId]);

    // The owner's own session cannot mint an account: that is the boundary
    // that makes lib/owner-workspace.ts run server-side with the admin client.
    await db.query('begin');
    try {
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [userId]);
      await db.query('set local role authenticated');
      await expect(
        db.query('select public.create_account_with_restaurant($1,$2,$3,$4) id', [
          'Forbidden Kitchen',
          `forbidden-${userId.slice(0, 8)}`,
          'Asia/Kolkata',
          userId,
        ]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.query('rollback');
    }
  });

  it('lets the new owner read their own outlet and hides it from everyone else', async () => {
    const workspace = await createWorkspace('Read Back Owner', '', 'Copper Pot');

    await db.query('begin');
    try {
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [workspace.userId]);
      await db.query('set local role authenticated');
      const own = await db.query('select name from public.restaurants where id = $1', [workspace.restaurantId]);
      expect(own.rows.map((row) => row.name)).toEqual(['Copper Pot']);
    } finally {
      await db.query('rollback');
    }

    await db.query('begin');
    try {
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [randomUUID()]);
      await db.query('set local role authenticated');
      const other = await db.query('select id from public.restaurants where id = $1', [workspace.restaurantId]);
      expect(other.rows).toHaveLength(0);
    } finally {
      await db.query('rollback');
    }
  });
});
