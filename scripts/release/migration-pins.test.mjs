import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// The repository migration count is pinned in three checked-in places. A new
// migration that updates only some of them fails CI in a job that is slow and
// hard to read (the Disposable Supabase job dies at "Apply migrations"), so
// this test names every stale pin at once, before any of those jobs start.

const root = new URL('../..', import.meta.url).pathname;

const actual = readdirSync(join(root, 'supabase/migrations'))
  .filter((file) => file.endsWith('.sql')).length;

const pins = {
  'scripts/release/verify-release-readiness.mjs': /check\('migration_count_(\d+)', migFiles\.length === (\d+)/,
  'scripts/e2e/prepare-local-supabase.mjs': /const expectedRepositoryMigrations = (\d+);/,
};

test('every migration-count pin matches the migrations on disk', () => {
  const stale = [];
  for (const [file, pattern] of Object.entries(pins)) {
    const source = readFileSync(join(root, file), 'utf8');
    assert.match(source, pattern, `${file} no longer carries a readable migration-count pin`);
    for (const pinned of source.match(pattern).slice(1)) {
      if (Number(pinned) !== actual) stale.push(`${file} pins ${pinned}`);
    }
  }
  assert.deepEqual(stale, [], `${actual} migrations on disk; stale pins: ${stale.join(', ')}`);
});

test('the manifest header and row count match the migrations on disk', () => {
  const manifest = readFileSync(join(root, 'docs/migration-manifest-2026-11-14.md'), 'utf8');
  const header = manifest.match(/all (\d+) files accounted for/);
  assert.ok(header, 'manifest header no longer states "all N files accounted for"');
  assert.equal(Number(header[1]), actual, `manifest header states ${header[1]} files`);

  const rows = manifest.split('\n').filter((line) => /^\| `\d{14}` \|/.test(line));
  assert.equal(rows.length, actual, `manifest lists ${rows.length} migrations`);
});
