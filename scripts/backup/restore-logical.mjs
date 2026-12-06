#!/usr/bin/env node
/**
 * Restore an AutoDine backup into an EMPTY database.
 *
 *   AUTODINE_RESTORE_TARGET_URL=postgresql://... \
 *   AUTODINE_BACKUP_PASSPHRASE=... \
 *   node scripts/backup/restore-logical.mjs --file backups/autodine-....sql.gz.enc --confirm-empty-db
 *
 * Safety, in order:
 *   - refuses to run unless the target has zero tables in the restored
 *     schema, unless --allow-non-empty is passed;
 *   - refuses a target that is not a loopback disposable database unless a
 *     scratch opt-in AND an approved project ref are both present, and
 *     refuses a Production project outright (see lib-restore-target.mjs);
 *   - never prints the target URL, the user name or the password.
 * After restore it prints a verification report (table/function/policy counts
 * and row totals) — treat it as a smoke check, not as proof of completeness.
 * A restore that fails on a constraint prints the violated foreign keys and
 * says whether the source data (not the backup) is the problem.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { decryptBuffer, sha256 } from './lib-crypto.mjs';
import { auditForeignKeyViolations, countFailedStatements, loadIntegrityExceptions, matchDocumentedExceptions, parseConstraintFailures, parseRestoreErrors, reapplyFailedConstraints } from './lib-integrity-audit.mjs';
import { restoreTargetDecision } from './lib-restore-target.mjs';
import { resolvePgClient } from './lib-pg-client.mjs';

// Owner-approved record of the orphan rows kept by decision 2026-12-06; see
// loadIntegrityExceptions() for the matching rules.
const EXCEPTIONS_FILE = new URL('./integrity-exceptions.json', import.meta.url);

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a.startsWith('--')) opt[a.slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : '1';
}
const quoteIdent = (s) => '"' + String(s).replaceAll('"', '""') + '"';
const fail = (msg) => { process.stderr.write(`restore: FAILED: ${msg}\n`); process.exit(1); };
const file = opt.file;
if (!file) fail('missing --file');
const targetUrl = process.env.AUTODINE_RESTORE_TARGET_URL || opt['target-url'];
if (!targetUrl) fail('set AUTODINE_RESTORE_TARGET_URL (never on the command line)');

// Target guard, BEFORE anything is decrypted or connected to.
//
// A restore replays a dump into whatever it is pointed at. The hosted drill
// must only ever reach the runner's own disposable loopback container, so a
// hosted target needs an explicit scratch opt-in plus an approved project
// ref, and a Production project is refused outright — no flag unlocks it.
// The decision names the host and project ref only: never the URL, the
// user name or the password.
const targetDecision = restoreTargetDecision({
  targetUrl,
  expectedRef: process.env.AUTODINE_RESTORE_EXPECTED_REF,
  allowScratch: opt['allow-scratch'] === '1' || process.env.AUTODINE_RESTORE_ALLOW_SCRATCH === '1',
  productionRefs: (process.env.AUTODINE_RESTORE_PRODUCTION_REFS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean),
});
if (!targetDecision.allowed) fail(targetDecision.reason);
process.stderr.write(`restore: target accepted — ${targetDecision.reason}\n`);
const passphrase = process.env.AUTODINE_BACKUP_PASSPHRASE;
if (!passphrase) fail('set AUTODINE_BACKUP_PASSPHRASE');
const confirmEmpty = opt['confirm-empty-db'] === '1' || opt['confirm-empty-db'] === true;
const allowNonEmpty = opt['allow-non-empty'] === '1';
if (!confirmEmpty && !allowNonEmpty) {
  fail('refusing to guess intent — pass --confirm-empty-db (safe) or --allow-non-empty (advanced: you know the target holds data you intend to keep)');
}
const schema = opt.schema || 'public';

const encrypted = readFileSync(file);
process.stderr.write(`restore: file sha256 = ${sha256(encrypted)}\n`);
let plaintext;
try {
  plaintext = decryptBuffer(encrypted, passphrase);
} catch (err) {
  fail(err.message);
}

const client = new pg.Client({ connectionString: targetUrl, application_name: 'autodine-logical-restore' });
await client.connect();
try {
  const tableCount = await client.query('select count(*)::int as n from pg_tables where schemaname = $1', [schema]);
  if (tableCount.rows[0].n > 0 && !allowNonEmpty) {
    fail(`target database already has ${tableCount.rows[0].n} table(s) in schema ${schema}; refusing to overwrite (use --allow-non-empty only if the restore will coexist with existing objects)`);
  }
  const isDump = file.endsWith('.dump.enc');
  if (isDump) {
    // pg_dump custom format requires pg_restore.
    const tmp = mkdtempSync(path.join(tmpdir(), 'autodine-restore-'));
    try {
      const dumpPath = path.join(tmp, 'restore.dump');
      writeFileSync(dumpPath, plaintext);
      // Resolve pg_restore to the binary that will actually run.
      //
      // The reader must be the same major version as the writer: a dump
      // written by a newer pg_dump carries an archive format an older
      // pg_restore refuses outright. The runner image ships an older
      // client that can shadow the pinned one on PATH, so when the
      // composite action has pinned a directory the absolute path of the
      // VERIFIED binary is used and the version is re-checked here.
      const pgRestore = resolvePgClient('pg_restore', { required: true });
      let restoreError = null;
      try {
        execFileSync(pgRestore.path, ['--no-owner', `--schema=${schema}`, '--dbname', targetUrl, dumpPath], { stdio: ['ignore', 'ignore', 'pipe'] });
      } catch (err) {
        if (err.stderr) process.stderr.write(String(err.stderr));
        restoreError = err;
      }
      if (restoreError) {
        // pg_restore stops at the first post-data constraint it cannot add and
        // says nothing about WHY the source had that data. Audit the restored
        // rows so the report names the violated constraints instead of an
        // opaque exit code, and compare them with the owner-approved exception
        // record (scripts/backup/integrity-exceptions.json, decision
        // 2026-12-06): the gate passes only when every failure is exactly that
        // recorded set, within its row caps, and nothing else failed.
        const restoreErrors = parseRestoreErrors(restoreError.stderr);
        const constraintFailures = parseConstraintFailures(restoreError.stderr);
        const failedStatements = countFailedStatements(restoreError.stderr);
        await reapplyFailedConstraints(client, constraintFailures);
        const audit = await auditForeignKeyViolations(client, schema, { includeUnvalidated: true });

        let exceptions = null;
        let exceptionError = null;
        try {
          exceptions = loadIntegrityExceptions(opt.exceptions ?? EXCEPTIONS_FILE);
        } catch (err) {
          exceptionError = err.message;
        }
        const match = exceptions
          ? matchDocumentedExceptions(audit.violations, exceptions)
          : { ok: false, matched: [], undocumented: [], overCap: [], repaired: [] };
        const onlyConstraintStatementsFailed = failedStatements === constraintFailures.length;
        const accepted = exceptionError === null
          && onlyConstraintStatementsFailed
          && constraintFailures.length > 0
          && match.ok
          && match.matched.length > 0;

        if (accepted) {
          process.stdout.write(JSON.stringify({
            ok: true,
            stage: 'restore',
            verdict: `restored — the backup is a faithful copy; ${match.matched.length} documented integrity exception(s) are present in the source and were carried over as NOT VALID constraints (scripts/backup/integrity-exceptions.json, owner decision 2026-12-06)`,
            documentedExceptions: match.matched,
            repairedSinceRecorded: match.repaired,
            constraintFailures: constraintFailures.map(({ table, constraint, detail }) => ({ table, constraint, detail })),
            integrityAudit: audit,
          }, null, 2) + '\n');
          await client.end();
          process.exit(0);
        }

        const verdict = audit.violations.length > 0
          ? 'the backup is a faithful copy; the SOURCE database itself contains rows that violate validated foreign keys — repair the source (owner approval required for any Production data change) or record the exact damage in scripts/backup/integrity-exceptions.json before this gate can pass'
          : 'the restore failed for a reason other than foreign-key integrity — see restoreErrors';
        process.stdout.write(JSON.stringify({
          ok: false,
          stage: 'restore',
          verdict,
          restoreErrors,
          constraintFailures: constraintFailures.map(({ table, constraint, detail }) => ({ table, constraint, detail })),
          integrityAudit: audit,
          exceptionRecord: exceptionError
            ? { error: exceptionError }
            : { matched: match.matched, undocumented: match.undocumented, overCap: match.overCap, repaired: match.repaired },
          onlyConstraintStatementsFailed,
        }, null, 2) + '\n');
        fail(`${restoreErrors.length} restore error(s), ${audit.violations.length} foreign-key violation(s) in the restored data — ${verdict}`);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } else {
    const sql = plaintext.toString('utf8');
    try {
      await client.query(sql);
    } catch (err) {
      fail(`replay failed: ${err.message} (the target may be partially restored — drop and recreate the schema before retrying)`);
    }
  }
  // Verification report
  const report = {};
  const tables = await client.query('select count(*)::int as n from pg_tables where schemaname = $1', [schema]);
  const fns = await client.query('select count(*)::int as n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and p.prokind in (\'f\',\'p\')', [schema]);
  const pols = await client.query('select count(*)::int as n from pg_policies where schemaname=$1', [schema]);
  const triggers = await client.query('select count(*)::int as n from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname=$1 and not t.tgisinternal', [schema]);
  const rls = await client.query('select count(*)::int as n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=$1 and c.relkind=\'r\' and c.relrowsecurity', [schema]);
  const userTables = await client.query('select tablename from pg_tables where schemaname=$1 order by tablename', [schema]);
  let exactRows = 0;
  if (userTables.rows.length <= 200) {
    for (const t of userTables.rows) {
      const c = await client.query('select count(*)::bigint as n from ' + quoteIdent(schema) + '.' + quoteIdent(t.tablename));
      exactRows += Number(c.rows[0].n);
    }
  }
  report.tables = tables.rows[0].n; report.functions = fns.rows[0].n; report.policies = pols.rows[0].n;
  report.triggers = triggers.rows[0].n; report.rlsTables = rls.rows[0].n; report.rows = userTables.rows.length <= 200 ? exactRows : 'skipped (>200 tables)';
  // A clean restore should also be a consistent one: pgs restored from a
  // NOT VALID constraint could still hold orphans, so say it out loud.
  const integrity = await auditForeignKeyViolations(client, schema);
  report.foreignKeyViolations = integrity.violations;
  report.unvalidatedConstraints = integrity.unvalidatedConstraints.length;
  report.verdict = report.tables > 0 ? 'restored (smoke check only — compare row counts and run app-level checks against a restored copy before relying on it)' : 'EMPTY RESTORE — investigate';
  process.stdout.write(JSON.stringify({ ok: report.tables > 0, report }, null, 2) + '\n');
} finally {
  await client.end();
}
