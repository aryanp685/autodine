#!/usr/bin/env node
/**
 * Post-restore verification for the hosted restore rehearsal. Connects ONLY
 * to AUTODINE_RESTORE_TARGET_URL (the disposable drill target — the workflow
 * guarantees a loopback host; this script refuses anything else) and compares
 * the restored database against the backup manifest:
 *
 *   artifact pairing     manifest.file names the artifact AND the artifact's
 *                        SHA-256 equals manifest.sha256 (before connecting)
 *   schema fingerprint   tables / policies / functions counts in the schema
 *   row counts           total rows across tables vs manifest.counts.rows
 *   financial spot check sum(amount_paise) for payments / subscription_payments
 *                        vs manifest.financialSpotChecks (measured at backup
 *                        time from the source — never invented here)
 *   catalog health       no invalid/not-ready indexes or unvalidated check/FK
 *                        constraints in the restored schema. This is not a
 *                        source-to-target definition comparison.
 *
 *   AUTODINE_RESTORE_TARGET_URL=... node scripts/backup/verify-restored-db.mjs \
 *     --manifest <manifest.json> --artifact <artifact.enc>
 *
 * FAIL CLOSED: a manifest that is unreadable, malformed, of an unknown
 * format, or missing the verification contract (`counts` with tables /
 * policies / functions / rows, and `financialSpotChecks` — both written by
 * every current backup, see backup-logical.mjs) exits 1 BEFORE connecting.
 * There is no "skip comparison when absent" path: a drill that cannot
 * compare has not verified anything. Backups taken before the contract
 * existed must be re-taken, not waved through.
 *
 * Prints one JSON report (counts and sums only — no row data, no connection
 * string). Exit 0 = every comparison matches; 1 = mismatch / insufficient
 * evidence; 2 = usage / non-loopback target refused.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { restoreTargetDecision } from './lib-restore-target.mjs';
import { loadIntegrityExceptions, matchUnvalidatedConstraints } from './lib-integrity-audit.mjs';

// Owner-approved record of the orphan rows kept by decision 2026-12-06: those
// constraints come back NOT VALID by design, and nothing else may.
const EXCEPTIONS_FILE = new URL('./integrity-exceptions.json', import.meta.url);
// NOTE: `pg` is imported lazily, AFTER the loopback refusal below — the
// production-connection guard must fire even in a bare environment where
// dependencies were never installed.

const KNOWN_FORMATS = new Set(['autodine-logical-1', 'pg_dump-custom']);
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FINANCIAL_KEYS = ['payments_amount_paise', 'subscription_payments_amount_paise'];

const fail = (msg) => { process.stderr.write(`verify-restored: FAILED: ${msg}\n`); process.exit(1); };

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i += 2) {
  const key = args[i];
  if (!key?.startsWith('--') || args[i + 1] === undefined) {
    process.stderr.write('usage: verify-restored-db.mjs --manifest <manifest.json> --artifact <artifact.enc>\n');
    process.exit(2);
  }
  opt[key.slice(2)] = args[i + 1];
}

const targetUrl = process.env.AUTODINE_RESTORE_TARGET_URL;
if (!targetUrl || !opt.manifest || !opt.artifact) {
  process.stderr.write('verify-restored: set AUTODINE_RESTORE_TARGET_URL and pass --manifest <path> --artifact <path>\n');
  process.exit(2);
}
try { new URL(targetUrl); } catch {
  process.stderr.write('verify-restored: AUTODINE_RESTORE_TARGET_URL is not a valid URL\n');
  process.exit(2);
}
// The same guard the restore itself uses (scripts/backup/lib-restore-target.mjs):
// loopback only by default, a hosted target needs an explicit scratch opt-in
// and an approved project ref, and a Production project is refused outright.
// The message keeps the "REFUSING non-disposable target" wording the drill
// evidence and its tests rely on.
const targetDecision = restoreTargetDecision({
  targetUrl,
  expectedRef: process.env.AUTODINE_RESTORE_EXPECTED_REF,
  allowScratch: process.env.AUTODINE_RESTORE_ALLOW_SCRATCH === '1',
  productionRefs: (process.env.AUTODINE_RESTORE_PRODUCTION_REFS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean),
});
if (!targetDecision.allowed) {
  process.stderr.write(
    `verify-restored: REFUSING non-disposable target host "${targetDecision.host}" — ${targetDecision.reason}\n`,
  );
  process.exit(2);
}

// --- Manifest: must exist, parse, and carry the full verification contract.
let manifest;
try {
  manifest = JSON.parse(readFileSync(opt.manifest, 'utf8'));
} catch {
  fail(`manifest is missing or not valid JSON: ${path.basename(opt.manifest)}`);
}
if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('manifest is not a JSON object');
if (!KNOWN_FORMATS.has(manifest.format)) fail(`manifest format is missing or unknown (${JSON.stringify(manifest.format ?? null)}); refusing to verify against unrecognised evidence`);
if (typeof manifest.file !== 'string' || manifest.file.length === 0) fail('manifest does not name its artifact (file)');
if (typeof manifest.sha256 !== 'string' || !SHA256_HEX_RE.test(manifest.sha256)) fail('manifest has no well-formed sha256');
if (!Number.isSafeInteger(manifest.bytes) || manifest.bytes <= 0) fail('manifest has no positive integer byte count');
if (typeof manifest.createdAt !== 'string' || Number.isNaN(new Date(manifest.createdAt).getTime())) fail('manifest has no parseable createdAt');
const schema = manifest.schema === undefined ? 'public' : manifest.schema;
if (typeof schema !== 'string' || !IDENT_RE.test(schema)) fail(`manifest schema is not a safe identifier (${JSON.stringify(manifest.schema ?? null)})`);

const counts = manifest.counts;
if (!counts || typeof counts !== 'object' || Array.isArray(counts)) {
  fail('manifest carries no counts — it predates the verification contract and cannot support a restore drill; re-take the backup');
}
for (const key of ['tables', 'policies', 'functions', 'rows']) {
  if (!Number.isSafeInteger(counts[key]) || counts[key] < 0) fail(`manifest counts.${key} is missing or invalid; refusing to verify on incomplete evidence`);
}
const expectedFinancial = manifest.financialSpotChecks;
if (!expectedFinancial || typeof expectedFinancial !== 'object' || Array.isArray(expectedFinancial)) {
  fail('manifest carries no financialSpotChecks — it predates the verification contract and cannot support a restore drill; re-take the backup');
}
for (const key of FINANCIAL_KEYS) {
  const v = expectedFinancial[key];
  if (!(v === null || (Number.isSafeInteger(v) && v >= 0))) fail(`manifest financialSpotChecks.${key} is missing or invalid; refusing to verify on incomplete evidence`);
}

// --- Pairing: the manifest must name THIS artifact, and the artifact bytes
// must hash to the manifest's sha256. Checked before any database contact.
let artifactBytes;
try {
  artifactBytes = readFileSync(opt.artifact);
} catch {
  fail(`artifact is missing or unreadable: ${path.basename(opt.artifact)}`);
}
if (path.basename(manifest.file) !== path.basename(opt.artifact)) {
  fail(`manifest names ${manifest.file}, not ${path.basename(opt.artifact)} — artifact/manifest pairing mismatch`);
}
const artifactSha256 = createHash('sha256').update(artifactBytes).digest('hex');
if (artifactSha256 !== manifest.sha256) {
  fail('artifact SHA-256 does not match its manifest — artifact/manifest pairing mismatch');
}

const { default: pg } = await import('pg');

const client = new pg.Client({ connectionString: targetUrl, application_name: 'autodine-verify-restored' });
await client.connect();
try {
  const one = async (sql, params = []) => (await client.query(sql, params)).rows[0];
  // The same count definitions the backup manifest producers use
  // (lib-dump.mjs): tables = pg_class relkind 'r', functions = prokind f/p.
  const tables = await one(`select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and c.relkind = 'r'`, [schema]);
  const policies = await one(`select count(*)::int as n from pg_policies where schemaname = $1`, [schema]);
  const functions = await one(`select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = $1 and p.prokind in ('f','p') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`, [schema]);
  const invalidIndexes = await one(`select count(*)::int as n from pg_index i join pg_class c on c.oid = i.indexrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and (not i.indisvalid or not i.indisready or not i.indislive)`, [schema]);
  const unvalidated = (await client.query(`select c.conname as constraint_name, c.contype, cl.relname as table_name from pg_constraint c join pg_class cl on cl.oid = c.conrelid join pg_namespace n on n.oid = c.connamespace where n.nspname = $1 and c.contype in ('f', 'c') and not c.convalidated order by cl.relname, c.conname`, [schema])).rows;
  // A restored database may carry NOT VALID foreign keys ONLY where the owner
  // recorded the orphan rows as an audited exception (decision 2026-12-06);
  // an unvalidated CHECK, or an undocumented foreign key, still fails.
  const exceptionRecord = loadIntegrityExceptions(opt.exceptions ?? EXCEPTIONS_FILE);
  const unvalidatedChecks = unvalidated.filter((r) => r.contype === 'c');
  const exceptionMatch = matchUnvalidatedConstraints(unvalidated.filter((r) => r.contype === 'f'), exceptionRecord);
  const unvalidatedConstraints = { n: unvalidated.length };
  const tableNames = (await client.query(`select c.relname as tablename from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = $1 and c.relkind = 'r' order by c.relname`, [schema])).rows.map((r) => r.tablename);
  let totalRows = 0;
  for (const t of tableNames) {
    const r = await one(`select count(*)::bigint as n from "${schema.replaceAll('"', '""')}"."${t.replaceAll('"', '""')}"`);
    totalRows += Number(r.n);
  }
  const sumIfPresent = async (table) => {
    if (!tableNames.includes(table)) return null;
    const col = await one(`select 1 as ok from information_schema.columns where table_schema = $1 and table_name = $2 and column_name = 'amount_paise'`, [schema, table]);
    if (!col) return null;
    const r = await one(`select coalesce(sum(amount_paise), 0)::bigint as s from "${schema.replaceAll('"', '""')}"."${table}"`);
    return Number(r.s);
  };
  const financialSpotChecks = {
    payments_amount_paise: await sumIfPresent('payments'),
    subscription_payments_amount_paise: await sumIfPresent('subscription_payments'),
  };

  // Earlier logical archives omitted WITH options even when counts matched.
  // Missing views and views restored without their barriers both fail closed.
  const financeViews = await one(`
    select count(*)::int as protected_count
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = $1 and c.relkind = 'v'
      and c.relname in ('orders_finance', 'order_items_finance')
      and exists (select 1 from pg_options_to_table(c.reloptions)
                  where option_name = 'security_barrier' and lower(option_value) in ('true','on','yes','1'))
  `, [schema]);
  const matches = {
    financeViewsProtected: financeViews.protected_count === 2,
    tables: tables.n === counts.tables,
    policies: policies.n === counts.policies,
    functions: functions.n === counts.functions,
    totalRows: totalRows === counts.rows,
    indexesValid: invalidIndexes.n === 0,
    constraintsValidated: unvalidatedChecks.length === 0 && exceptionMatch.ok,
    payments_amount_paise: financialSpotChecks.payments_amount_paise === expectedFinancial.payments_amount_paise,
    subscription_payments_amount_paise: financialSpotChecks.subscription_payments_amount_paise === expectedFinancial.subscription_payments_amount_paise,
  };
  const report = {
    verifiedAt: new Date().toISOString(),
    schema,
    artifact: path.basename(opt.artifact),
    artifactSha256,
    schemaFingerprint: { tables: tables.n, policies: policies.n, functions: functions.n },
    catalogHealth: { invalidIndexes: invalidIndexes.n, unvalidatedConstraints: unvalidatedConstraints.n, unvalidatedChecks: unvalidatedChecks.length },
    integrityExceptions: {
      record: path.basename(String(opt.exceptions ?? EXCEPTIONS_FILE)),
      documentedUnvalidated: exceptionMatch.documented ?? [],
      undocumentedUnvalidated: exceptionMatch.undocumented,
      recordedButRepaired: exceptionMatch.notApplied,
    },
    totalRows,
    financialSpotChecks,
    manifestExpectations: { counts, financialSpotChecks: expectedFinancial },
    matches,
    verified: Object.values(matches).every(Boolean),
  };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (!report.verified) {
    process.stderr.write('verify-restored: MISMATCH against backup manifest (see report above)\n');
    process.exit(1);
  }
} finally {
  await client.end();
}
