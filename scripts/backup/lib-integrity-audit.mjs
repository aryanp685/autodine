/**
 * Post-restore integrity audit.
 *
 * A restore rehearsal only proves something if the operator can tell WHY it
 * failed. pg_restore stops at the first post-data constraint it cannot add and
 * the run report otherwise says nothing but "exit code 1" — which reads like a
 * tooling bug even when the dump is a byte-faithful copy of a source database
 * that already contains orphans.
 *
 * auditForeignKeyViolations() counts, in the RESTORED database, every row that
 * breaks a single-column foreign key. A non-zero count means the source data
 * is inconsistent; the backup is fine and the source must be repaired before
 * the gate can pass. The audit never writes.
 *
 *   import { auditForeignKeyViolations, parseRestoreErrors } from './lib-integrity-audit.mjs';
 *   const audit = await auditForeignKeyViolations(client, 'public');
 *   audit.violations            // [{ constraint, table, column, references, violatingRows }]
 *   audit.unvalidatedConstraints
 *   audit.truncated             // true when the row cap was hit
 *
 * A failed restore leaves the offending constraint OUT of the restored schema,
 * so there is nothing to count yet. parseConstraintFailures() reads the
 * constraints pg_restore refused, and reapplyFailedConstraints() adds them back
 * as NOT VALID — a schema-only step that touches no row — so the same audit can
 * report per-constraint row counts on the failure path too.
 */
const quoteIdent = (s) => '"' + String(s).replaceAll('"', '""') + '"';

// Per-constraint scan cap: big enough for a real restaurant chain, small enough
// that a pathological constraint cannot spin the drill forever.
const MAX_SCAN_ROWS = 5_000_000;

const FK_SQL = `
select con.conname as constraint_name,
       cl.relname   as table_name,
       att.attname   as column_name,
       rn.nspname   as ref_schema,
       rcl.relname  as ref_table,
       ratt.attname as ref_column,
       con.convalidated as validated
from pg_constraint con
join pg_class cl on cl.oid = con.conrelid
join pg_namespace n on n.oid = cl.relnamespace
join pg_class rcl on rcl.oid = con.confrelid
join pg_namespace rn on rn.oid = rcl.relnamespace
join pg_attribute att on att.attrelid = cl.oid and att.attnum = con.conkey[1]
join pg_attribute ratt on ratt.attrelid = rcl.oid and ratt.attnum = con.confkey[1]
where con.contype = 'f'
  and n.nspname = $1
  and array_length(con.conkey, 1) = 1
  and array_length(con.confkey, 1) = 1
order by cl.relname, con.conname`;

/**
 * Count foreign-key orphan rows in the restored database. Read-only: SELECT
 * statements only. Validated constraints are always counted; NOT VALID ones
 * only when includeUnvalidated is set (the failure path re-adds failed
 * constraints that way).
 */
export async function auditForeignKeyViolations(client, schema = 'public', { includeUnvalidated = false } = {}) {
  const fks = await client.query(FK_SQL, [schema]);
  const violations = [];
  const unvalidatedConstraints = [];
  let truncated = false;

  for (const fk of fks.rows) {
    if (!fk.validated) {
      unvalidatedConstraints.push({ constraint: fk.constraint_name, table: fk.table_name });
      if (!includeUnvalidated) continue;
    }
    const sql = `
select count(*)::bigint as n from (
  select 1 from ${quoteIdent(schema)}.${quoteIdent(fk.table_name)} t
  where t.${quoteIdent(fk.column_name)} is not null
    and not exists (
      select 1 from ${quoteIdent(fk.ref_schema)}.${quoteIdent(fk.ref_table)} r
      where r.${quoteIdent(fk.ref_column)} = t.${quoteIdent(fk.column_name)}
    )
  limit ${MAX_SCAN_ROWS}
) orphans`;
    const res = await client.query(sql);
    const violatingRows = Number(res.rows[0].n);
    if (violatingRows >= MAX_SCAN_ROWS) truncated = true;
    if (violatingRows > 0) {
      violations.push({
        constraint: fk.constraint_name,
        table: fk.table_name,
        column: fk.column_name,
        references: `${fk.ref_table}.${fk.ref_column}`,
        violatingRows,
      });
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    unvalidatedConstraints,
    truncated,
    constraintsChecked: fks.rows.length,
  };
}

/**
 * Keep the lines pg_restore actually complained about, de-duplicated and
 * without the "pg_restore: error: could not execute query: ERROR:" prefix.
 * Bounded so a pathological dump cannot flood the evidence file.
 */
export function parseRestoreErrors(stderr, limit = 25) {
  const seen = new Set();
  const out = [];
  for (const raw of String(stderr ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/pg_restore: error: .*?ERROR:\s+(.*)$/);
    const text = (m ? m[1] : line).trim();
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Turn pg_restore's stderr into the constraints it could not add, with the
 * failing statement so it can be re-applied as NOT VALID.
 */
export function parseConstraintFailures(stderr) {
  const text = String(stderr ?? '');
  const failures = [];
  const seen = new Set();
  const re = /ERROR:\s+insert or update on table "([^"]+)" violates foreign key constraint "([^"]+)"[\s\S]*?DETAIL:\s+([^\n]+)[\s\S]*?Command was:\s*([\s\S]*?;)\s*(?:\n|$)/g;
  for (const m of text.matchAll(re)) {
    const key = `${m[1]}|${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    failures.push({
      table: m[1],
      constraint: m[2],
      detail: m[3].trim(),
      statement: m[4].trim(),
    });
  }
  return failures;
}

/**
 * Re-add the constraints that failed, as NOT VALID. Schema-only: no row is
 * inserted, updated or deleted. Returns the constraint names actually applied.
 */
export async function reapplyFailedConstraints(client, failures) {
  const applied = [];
  for (const failure of failures) {
    const statement = String(failure.statement ?? '').trim();
    if (!/^ALTER TABLE[\s\S]+ADD CONSTRAINT[\s\S]+FOREIGN KEY/i.test(statement)) continue;
    const notValid = /\bNOT VALID\s*;?$/i.test(statement)
      ? statement
      : statement.replace(/;?\s*$/, ' NOT VALID');
    await client.query(notValid);
    applied.push(failure.constraint);
  }
  return applied;
}
