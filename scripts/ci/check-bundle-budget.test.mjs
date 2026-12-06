import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Contract tests for the bundle budget: a green run must mean "complete build,
// fits the budget", so every broken-input case below has to exit non-zero.

const SCRIPT = new URL('./check-bundle-budget.mjs', import.meta.url).pathname;

/** A miniature completed build: 150 raw bytes across two client chunks. */
function buildFixture({ chunks = { 'a.js': 100, 'b.js': 50 } } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'bundle-budget-'));
  const next = path.join(root, '.next');
  mkdirSync(path.join(next, 'static', 'chunks'), { recursive: true });
  writeFileSync(path.join(next, 'BUILD_ID'), 'test-build\n');
  for (const [name, bytes] of Object.entries(chunks)) {
    writeFileSync(path.join(next, 'static', 'chunks', name), 'x'.repeat(bytes));
  }
  const manifest = (rel, listed) => {
    const file = path.join(next, 'server', 'app', rel, 'page_client-reference-manifest.js');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `globalThis.__RSC_MANIFEST["${rel}/page"] = ${JSON.stringify(
      Object.fromEntries(listed.map((c) => [`chunk-${c}`, { chunks: [`/_next/static/chunks/${c}`] }])),
    )};`);
  };
  manifest('(staff)/dashboard', ['a.js', 'b.js']);
  manifest('', ['a.js']);
  return { root, next, budget: (body) => {
    const file = path.join(root, 'budget.json');
    writeFileSync(file, JSON.stringify(body));
    return file;
  } };
}

const run = (fixture, budgetFile, extra = []) => spawnSync(
  process.execPath,
  [SCRIPT, '--next-dir', fixture.next, '--budget', budgetFile, ...extra],
  { encoding: 'utf8' },
);

test('a build inside its budgets passes and reports route groups without the parens', () => {
  const f = buildFixture();
  try {
    const res = run(f, f.budget({ totalMaxBytes: 1000, defaultRouteMaxBytes: 1000 }), ['--json']);
    assert.equal(res.status, 0, res.stderr);
    const report = JSON.parse(res.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.totals.total, 150);
    assert.deepEqual(report.routes.map((r) => r.name).sort(), ['/', '/dashboard']);
    const dashboard = report.routes.find((r) => r.name === '/dashboard');
    assert.equal(dashboard.bytes, 150, 'both chunks count once');
    const root = report.routes.find((r) => r.name === '/');
    assert.equal(root.bytes, 100);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('a route over its own cap fails and names the route', () => {
  const f = buildFixture();
  try {
    const res = run(f, f.budget({ totalMaxBytes: 1000, defaultRouteMaxBytes: 1000, routes: { '/dashboard': 120 } }));
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\/dashboard 150 > 120/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('a total over budget fails even when every route fits', () => {
  const f = buildFixture();
  try {
    const res = run(f, f.budget({ totalMaxBytes: 140, defaultRouteMaxBytes: 1000 }));
    assert.equal(res.status, 1);
    assert.match(res.stderr, /total client assets 150 > 140/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('no completed build fails closed', () => {
  const f = buildFixture();
  try {
    rmSync(path.join(f.next, 'BUILD_ID'));
    const res = run(f, f.budget({ totalMaxBytes: 1000, defaultRouteMaxBytes: 1000 }));
    assert.equal(res.status, 2);
    assert.match(res.stderr, /no completed build/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('a malformed budget fails closed', () => {
  const f = buildFixture();
  try {
    for (const body of [{ totalMaxBytes: 1000 }, { totalMaxBytes: 'big', defaultRouteMaxBytes: 10 }, { totalMaxBytes: 0, defaultRouteMaxBytes: 10 }]) {
      const res = run(f, f.budget(body));
      assert.equal(res.status, 2, `budget ${JSON.stringify(body)} should be refused`);
    }
    const broken = path.join(f.root, 'broken.json');
    writeFileSync(broken, '{');
    assert.equal(run(f, broken).status, 2);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test('a manifest naming a chunk the build lacks fails closed', () => {
  const f = buildFixture();
  try {
    rmSync(path.join(f.next, 'static', 'chunks', 'b.js'));
    const res = run(f, f.budget({ totalMaxBytes: 1000, defaultRouteMaxBytes: 1000 }));
    assert.equal(res.status, 2);
    assert.match(res.stderr, /names static\/chunks\/b\.js/);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});
