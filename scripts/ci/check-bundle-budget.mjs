#!/usr/bin/env node
/**
 * Bundle budget check: refuses a production build whose client payload grew
 * past the checked-in budgets.
 *
 * WHY THIS EXISTS
 *
 * The release register's performance gate had no automatic input at all — no
 * hosted measurement and no local regression guard, so a component could double
 * a route's JavaScript and nothing in CI would notice. This is that guard. It
 * measures a LOCAL build only: it says nothing about hosted latency, capacity
 * or Core Web Vitals, and it never clears the performance gate on its own.
 *
 * WHAT IT MEASURES (Next 16)
 *
 * App Router no longer emits `.next/app-build-manifest.json`, so the numbers
 * come from two places that do exist after `next build`:
 *
 *   - total  = every `.js` and `.css` file under `.next/static` (the client
 *              assets the deployment serves for this build);
 *   - routes = per page, the client chunks named by that page's
 *              `page_client-reference-manifest.js`, so a heavy screen can be
 *              capped on its own instead of hiding inside the total.
 *
 * Sizes are raw bytes, not gzip: deterministic across runners and versions.
 * A route is compared with its own cap when the budget lists one, otherwise
 * with `defaultRouteMaxBytes`.
 *
 * FAIL CLOSED: a missing `.next`, a missing static directory, a malformed
 * budget or a manifest that names a chunk the build does not contain all exit
 * non-zero. A green run therefore always means "a complete build that fits".
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_NEXT_DIR = '.next';
const DEFAULT_BUDGET = 'scripts/ci/bundle-budget.json';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (!a.startsWith('--')) continue;
  const key = a.slice(2);
  const next = args[i + 1];
  if (typeof next === 'undefined' || next.startsWith('--')) opt[key] = true;
  else {
    opt[key] = next;
    i += 1;
  }
}

const fail = (message) => {
  process.stderr.write(`bundle-budget: FAILED: ${message}\n`);
  process.exit(2);
};

const nextDir = opt['next-dir'] ?? DEFAULT_NEXT_DIR;
const budgetPath = opt.budget ?? DEFAULT_BUDGET;

if (!existsSync(path.join(nextDir, 'BUILD_ID'))) {
  fail(`${nextDir} holds no completed build (no BUILD_ID) — run the production build first`);
}

let budget;
try {
  budget = JSON.parse(readFileSync(budgetPath, 'utf8'));
} catch (err) {
  fail(`budget ${budgetPath} is unreadable: ${err.message}`);
}
for (const field of ['totalMaxBytes', 'defaultRouteMaxBytes']) {
  if (!Number.isSafeInteger(budget?.[field]) || budget[field] <= 0) {
    fail(`budget ${budgetPath} needs a positive integer ${field}`);
  }
}
if (budget.routes && typeof budget.routes !== 'object') {
  fail(`budget ${budgetPath} has a malformed routes map`);
}
const routeCaps = budget.routes ?? {};

const walk = (dir) => {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
};

const staticDir = path.join(nextDir, 'static');
if (!existsSync(staticDir)) fail(`${staticDir} is missing — the build produced no client assets`);

const assets = walk(staticDir);
const totals = { js: 0, css: 0 };
for (const file of assets) {
  const ext = path.extname(file);
  if (ext === '.js') totals.js += statSync(file).size;
  else if (ext === '.css') totals.css += statSync(file).size;
}
const totalBytes = totals.js + totals.css;

const serverApp = path.join(nextDir, 'server', 'app');
if (!existsSync(serverApp)) fail(`${serverApp} is missing — the build produced no route manifests`);

/** `/menu/page_client-reference-manifest.js` -> `/menu`; route groups are dropped. */
const routeName = (file) => {
  const rel = path.relative(serverApp, file).replace(/\/?page_client-reference-manifest\.js$/, '');
  const segments = rel.split(path.sep).filter((s) => !/^\(.*\)$/.test(s));
  return segments.length === 0 ? '/' : `/${segments.join('/')}`;
};

const routes = [];
const manifestFiles = walk(serverApp).filter((f) => f.endsWith('page_client-reference-manifest.js'));
for (const manifest of manifestFiles) {
  const body = readFileSync(manifest, 'utf8');
  const chunkPaths = new Set();
  for (const match of body.matchAll(/"\/_next\/(static\/[^"]+)"/g)) chunkPaths.add(match[1]);
  let bytes = 0;
  for (const rel of chunkPaths) {
    const file = path.join(nextDir, rel);
    if (!existsSync(file)) {
      fail(`${path.relative(nextDir, manifest)} names ${rel}, which the build does not contain`);
    }
    bytes += statSync(file).size;
  }
  routes.push({ route: routeName(manifest), bytes, chunks: chunkPaths.size });
}
routes.sort((a, b) => b.bytes - a.bytes || a.route.localeCompare(b.route));

const checks = [];
const over = [];
const totalCap = budget.totalMaxBytes;
checks.push({ name: 'total client assets', bytes: totalBytes, cap: totalCap, ok: totalBytes <= totalCap });
if (totalBytes > totalCap) over.push(`total client assets ${totalBytes} > ${totalCap}`);

for (const { route, bytes } of routes) {
  const cap = Number.isSafeInteger(routeCaps[route]) ? routeCaps[route] : budget.defaultRouteMaxBytes;
  const ok = bytes <= cap;
  checks.push({ name: route, bytes, cap, ok });
  if (!ok) over.push(`${route} ${bytes} > ${cap}`);
}

const report = {
  ok: over.length === 0,
  buildId: readFileSync(path.join(nextDir, 'BUILD_ID'), 'utf8').trim(),
  budget: path.basename(budgetPath),
  totals: { ...totals, total: totalBytes, cap: totalCap },
  routes: checks.filter((c) => c.name !== 'total client assets'),
  overBudget: over,
};

if (opt.json) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  process.stdout.write(`bundle budget (${report.budget}, build ${report.buildId})\n`);
  process.stdout.write(`  total client assets ${kb(totalBytes)} / ${kb(totalCap)}${totalBytes > totalCap ? '  OVER' : ''}\n`);
  process.stdout.write(`  ${routes.length} routes from page manifests\n`);
  const worst = checks.filter((c) => c.name !== 'total client assets').slice(0, 5);
  for (const c of worst) {
    process.stdout.write(`  ${c.name.padEnd(34)} ${kb(c.bytes).padStart(10)} / ${kb(c.cap)}${c.ok ? '' : '  OVER'}\n`);
  }
  if (routeCaps && Object.keys(routeCaps).length > 0) {
    const missing = Object.keys(routeCaps).filter((r) => !routes.some((x) => x.route === r));
    if (missing.length > 0) process.stdout.write(`  note: budgeted routes with no manifest: ${missing.join(', ')}\n`);
  }
}

if (over.length > 0) {
  process.stderr.write(`bundle-budget: ${over.length} over budget — ${over.join('; ')}\n`);
  process.stderr.write(`raise ${budgetPath} only with a reason in the commit message, or shrink the payload\n`);
  process.exit(1);
}
