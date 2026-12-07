import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { auditForeignKeyViolations, parseConstraintFailures, parseRestoreErrors, reapplyFailedConstraints } from './lib-integrity-audit.mjs';

// Runs against a real PostgreSQL (DATABASE_URL / PGHOST defaults of this
// workspace). The scratch schema is dropped in a finally block.
const connectionString = process.env.DATABASE_URL
  || `[hidden: stored credential]ql://${process.env.PGUSER ?? 'ubuntu'}@${process.env.PGHOST ?? '127.0.0.1'}:${process.env.PGPORT ?? '5432'}/${process.env.PGDATABASE ?? 'app'}`;

const schema = `it_fk_audit_${process.pid}`;
// The three database tests need a disposable PostgreSQL. Without DATABASE_URL
// they skip instead of failing on a workspace that has none.
const dbSkip = process.env.DATABASE_URL ? false : 'set DATABASE_URL to a disposable PostgreSQL to run this';

test('audit finds orphan rows that a validated FK would have rejected', { skip: dbSkip }, async () => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.query(`create schema ${schema}`);
    // FK added at the end: data is inconsistent BEFORE the constraint exists,
    // which is the only way a validated FK and orphan rows coexist (a restore
    // or a replica-mode data load).
    await client.query(`
      create table ${schema}.parents (id int primary key);
      create table ${schema}.children (
        id int primary key,
        parent_id int references ${schema}.parents (id),
        parent_nullable int
      );
      insert into ${schema}.parents (id) values (1), (2);
      insert into ${schema}.children (id, parent_id, parent_nullable) values
        (10, 1, 1), (11, 2, 2), (13, null, null);
    `);
    // A validated FK plus orphan rows is only reachable when the RI triggers
    // were off during the write — exactly the state the hosted source is in.
    await client.query(`alter table ${schema}.children disable trigger all`);
    try {
      await client.query(`insert into ${schema}.children (id, parent_id, parent_nullable) values (12, 99, 99)`);
    } finally {
      await client.query(`alter table ${schema}.children enable trigger all`);
    }
    const validated = await client.query(
      `select convalidated from pg_constraint where conname = 'children_parent_id_fkey'`,
    );
    assert.equal(validated.rows[0].convalidated, true);

    const audit = await auditForeignKeyViolations(client, schema);
    assert.equal(audit.ok, false);
    assert.equal(audit.violations.length, 1, JSON.stringify(audit.violations));
    assert.deepEqual(audit.violations[0], {
      constraint: 'children_parent_id_fkey',
      table: 'children',
      column: 'parent_id',
      references: 'parents.id',
      violatingRows: 1,
    });
    // A NULL foreign key is not a violation.
    assert.equal(audit.unvalidatedConstraints.length, 0);
  } finally {
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.end();
  }
});

test('audit is clean on consistent data and ignores other schemas', { skip: dbSkip }, async () => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.query(`create schema ${schema}`);
    await client.query(`
      create table ${schema}.parents (id int primary key);
      create table ${schema}.children (
        id int primary key,
        parent_id int references ${schema}.parents (id) on delete cascade
      );
      insert into ${schema}.parents (id) values (1);
      insert into ${schema}.children (id, parent_id) values (10, 1), (11, null);
    `);
    const audit = await auditForeignKeyViolations(client, schema);
    assert.equal(audit.ok, true);
    assert.deepEqual(audit.violations, []);
    assert.equal(audit.constraintsChecked, 1);
  } finally {
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.end();
  }
});

test('parseRestoreErrors keeps distinct causes and drops pg_restore noise', () => {
  const stderr = [
    '',
    'pg_restore: error: could not execute query: ERROR:  insert or update on table "order_items" violates foreign key constraint "order_items_order_id_fkey"',
    'DETAIL:  Key (order_id)=(6baf5a8a) is not present in table "orders".',
    'pg_restore: error: could not execute query: ERROR:  insert or update on table "order_items" violates foreign key constraint "order_items_order_id_fkey"',
    'pg_restore: warning: errors ignored on restore: 3',
  ].join('\n');
  const errors = parseRestoreErrors(stderr);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /violates foreign key constraint "order_items_order_id_fkey"/);
  assert.match(errors[1], /^DETAIL:\s+Key \(order_id\)/);
  assert.match(errors[2], /errors ignored on restore/);
  assert.deepEqual(parseRestoreErrors(''), []);
});

test('parseConstraintFailures extracts the refused FK and its statement', () => {
  const stderr = [
    'pg_restore: error: could not execute query: ERROR:  insert or update on table "order_items" violates foreign key constraint "order_items_order_id_fkey"',
    'DETAIL:  Key (order_id)=(6baf5a8a-0000-0000-0000-000000000000) is not present in table "orders".',
    'Command was: ALTER TABLE ONLY public.order_items',
    '    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);',
    '',
    'pg_restore: warning: errors ignored on restore: 1',
  ].join('\n');
  const failures = parseConstraintFailures(stderr);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].table, 'order_items');
  assert.equal(failures[0].constraint, 'order_items_order_id_fkey');
  assert.match(failures[0].detail, /Key \(order_id\)/);
  assert.match(failures[0].statement, /^ALTER TABLE ONLY public\.order_items/);
  assert.deepEqual(parseConstraintFailures(''), []);
});

test('reapplyFailedConstraints adds the refused FK as NOT VALID and the audit counts the rows', { skip: dbSkip }, async () => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.query(`create schema ${schema}`);
    await client.query(`
      create table ${schema}.orders (id int primary key);
      create table ${schema}.order_items (id int primary key, order_id int);
      insert into ${schema}.orders (id) values (1), (2);
      insert into ${schema}.order_items (id, order_id) values (10, 1), (11, 99);
    `);
    const statement = `ALTER TABLE ONLY ${schema}.order_items ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES ${schema}.orders(id);`;
    const applied = await reapplyFailedConstraints(client, [{ constraint: 'order_items_order_id_fkey', statement }]);
    assert.deepEqual(applied, ['order_items_order_id_fkey']);
    const validated = await client.query(
      `select convalidated from pg_constraint where conname = 'order_items_order_id_fkey'`,
    );
    assert.equal(validated.rows[0].convalidated, false, 'the re-applied constraint must stay NOT VALID');

    // Without includeUnvalidated the NOT VALID constraint is only listed…
    const strict = await auditForeignKeyViolations(client, schema);
    assert.equal(strict.violations.length, 0);
    assert.deepEqual(strict.unvalidatedConstraints, [{ constraint: 'order_items_order_id_fkey', table: 'order_items' }]);
    // …with it, the failure path gets the real row count.
    const counted = await auditForeignKeyViolations(client, schema, { includeUnvalidated: true });
    assert.equal(counted.violations.length, 1);
    assert.equal(counted.violations[0].violatingRows, 1);
    assert.equal(counted.violations[0].column, 'order_id');

    // Non-FK statements are never replayed.
    assert.deepEqual(await reapplyFailedConstraints(client, [{ constraint: 'x', statement: 'DROP TABLE public.users;' }]), []);
  } finally {
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.end();
  }
});
