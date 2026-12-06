import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  countFailedStatements,
  loadIntegrityExceptions,
  matchDocumentedExceptions,
  matchUnvalidatedConstraints,
} from './lib-integrity-audit.mjs';

// Pure tests for the owner-approved exception record (decision 2026-12-06):
// the KEPT orphan rows may pass the restore gate, and nothing else may.

const record = {
  exceptions: [
    { table: 'item_variants', constraint: 'item_variants_item_id_fkey', references: 'items.id', maxRows: 2 },
    { table: 'order_items', constraint: 'order_items_item_id_fkey', references: 'items.id', maxRows: 18 },
    { table: 'order_items', constraint: 'order_items_order_id_fkey', references: 'orders.id', maxRows: 18 },
  ],
};

const violation = (table, constraint, violatingRows) => ({ table, constraint, violatingRows });

test('the shipped exception record loads and covers exactly the three known constraints', () => {
  const shipped = loadIntegrityExceptions(new URL('./integrity-exceptions.json', import.meta.url));
  assert.equal(shipped.decision, 'keep-as-audited-exception');
  assert.equal(shipped.exceptions.length, 3);
  assert.deepEqual(
    shipped.exceptions.map((e) => [e.table, e.constraint, e.maxRows]),
    [
      ['item_variants', 'item_variants_item_id_fkey', 2],
      ['order_items', 'order_items_item_id_fkey', 18],
      ['order_items', 'order_items_order_id_fkey', 18],
    ],
  );
  for (const entry of shipped.exceptions) assert.match(entry.reason, /./);
});

test('a restore that failed on exactly the documented constraints passes', () => {
  const match = matchDocumentedExceptions([
    violation('item_variants', 'item_variants_item_id_fkey', 2),
    violation('order_items', 'order_items_item_id_fkey', 18),
    violation('order_items', 'order_items_order_id_fkey', 18),
  ], record);
  assert.equal(match.ok, true);
  assert.equal(match.matched.length, 3);
  assert.deepEqual(match.undocumented, []);
  assert.deepEqual(match.overCap, []);
  assert.deepEqual(match.repaired, []);
});

test('an undocumented constraint still fails the gate', () => {
  const match = matchDocumentedExceptions([
    violation('item_variants', 'item_variants_item_id_fkey', 2),
    violation('payments', 'payments_order_id_fkey', 1),
  ], record);
  assert.equal(match.ok, false);
  assert.deepEqual(match.undocumented, [{ constraint: 'payments_order_id_fkey', table: 'payments', violatingRows: 1 }]);
});

test('growth beyond a recorded maxRows fails the gate', () => {
  const match = matchDocumentedExceptions([violation('order_items', 'order_items_order_id_fkey', 19)], record);
  assert.equal(match.ok, false);
  assert.deepEqual(match.overCap, [
    { constraint: 'order_items_order_id_fkey', table: 'order_items', violatingRows: 19, maxRows: 18 },
  ]);
});

test('fewer rows than recorded is within the exception and missing ones are reported as repaired', () => {
  const match = matchDocumentedExceptions([violation('order_items', 'order_items_order_id_fkey', 4)], record);
  assert.equal(match.ok, true);
  assert.deepEqual(match.repaired, [
    { constraint: 'item_variants_item_id_fkey', table: 'item_variants' },
    { constraint: 'order_items_item_id_fkey', table: 'order_items' },
  ]);
});

test('a malformed or empty exception record fails closed', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'integrity-exceptions-'));
  try {
    const write = (name, body) => {
      const file = path.join(dir, name);
      writeFileSync(file, body);
      return file;
    };
    assert.throws(() => loadIntegrityExceptions(path.join(dir, 'missing.json')), /missing or not valid JSON/);
    assert.throws(() => loadIntegrityExceptions(write('bad.json', '{')), /missing or not valid JSON/);
    assert.throws(() => loadIntegrityExceptions(write('empty.json', '{"exceptions":[]}')), /no exceptions array/);
    assert.throws(
      () => loadIntegrityExceptions(write('norows.json', '{"exceptions":[{"table":"t","constraint":"c","references":"r"}]}')),
      /missing maxRows/,
    );
    assert.throws(
      () => loadIntegrityExceptions(write('twice.json', JSON.stringify({
        exceptions: [
          { table: 't', constraint: 'c', references: 'r', maxRows: 1 },
          { table: 't', constraint: 'c', references: 'r', maxRows: 1 },
        ],
      }))),
      /listed twice/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('verification accepts only documented NOT VALID foreign keys', () => {
  const documented = matchUnvalidatedConstraints(
    [{ table_name: 'order_items', constraint_name: 'order_items_order_id_fkey' }],
    record,
  );
  assert.equal(documented.ok, true);
  assert.deepEqual(documented.documented, [{ table: 'order_items', constraint: 'order_items_order_id_fkey' }]);
  // A recorded constraint that came back validated is a repair, not a failure.
  assert.equal(documented.notApplied.length, 2);

  const undocumented = matchUnvalidatedConstraints(
    [{ table_name: 'payments', constraint_name: 'payments_order_id_fkey' }],
    record,
  );
  assert.equal(undocumented.ok, false);
  assert.deepEqual(undocumented.undocumented, [{ table: 'payments', constraint: 'payments_order_id_fkey' }]);

  assert.equal(matchUnvalidatedConstraints([], record).ok, true);
});

test('countFailedStatements counts one block per failed statement', () => {
  const stderr = [
    'pg_restore: error: could not execute query: ERROR:  insert or update on table "item_variants" violates foreign key constraint "item_variants_item_id_fkey"',
    'DETAIL:  Key (item_id)=(b45039d7) is not present in table "items".',
    'pg_restore: error: could not execute query: ERROR:  insert or update on table "order_items" violates foreign key constraint "order_items_order_id_fkey"',
    'pg_restore: warning: errors ignored on restore: 2',
  ].join('\n');
  assert.equal(countFailedStatements(stderr), 2);
  assert.equal(countFailedStatements(''), 0);
});
