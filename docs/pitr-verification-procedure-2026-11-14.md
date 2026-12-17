# PITR verification procedure (recovery gate)

For a companion logical backup, use a direct connection or the session pooler on port 5432. The transaction pooler on port 6543 cannot guarantee the same session across backup steps.

**Status: procedure only.** No hosted PITR has been enabled, purchased, restored
from, or tested. Production stays read-only throughout. This document is the
human procedure behind `scripts/verify-pitr-checklist.mjs`; the machine
checklist it validates is a schema check, not a signature.

## Why this exists

The release register's recovery gate needs two things the pipeline alone cannot
give: a recorded decision about *which* recovery mechanism AutoDine relies on,
and evidence that a restore through that mechanism actually worked. The logical
backup pipeline (`docs/backup-restore-runbook.md`) is snapshot-only; PITR is the
only mechanism that recovers between snapshots.

## What PITR covers, and what it does not

- Entitlement is plan-dependent. As recorded in
  `docs/backup-restore-runbook.md` (checked 2026-11): Free projects have no
  usable scheduled backups and no PITR; Pro includes daily backups with 7-day
  retention; PITR is a paid add-on whose retention window sets the price.
  Confirm the live entitlement in **Project → Database → Backups** — never
  assume it from this paragraph.
- PITR covers the **database only**. Supabase Storage objects are never included
  in a database backup or a PITR restore.
- The `auth` schema is restoreable only through the platform's own mechanism, not
  through the logical pipeline.

## Preconditions

- An authorised **non-Production** target for every restore: a scratch project
  or a disposable local database. Restoring into the Production project is
  forbidden, as is any DML against it.
- The drill workflow `.github/workflows/hosted-restore-drill.yml` is the approved
  way to prove a logical backup restores (it destroys its own scratch container).
- Start from the template:
  `npm run pitr:check -- --template > pitr-evidence.json`

## Phases (one block per phase in the evidence JSON)

**P1 — observe the platform baseline, read-only.** From the dashboard record the
plan tier, whether PITR is enabled, the project region, the database size in
bytes, and who currently holds project access. Write nothing; this phase is
observation.

**P2 — decide and record the mechanism.** One of `pitr`, `scheduled_backups`,
`logical_pipeline`, `written_waiver`. Name the human who owns backups, and give
an alert route a person actually reads — not a shared mailbox nobody opens. A
waiver is a decision, not a pass: it must say what risk is accepted.

**P3 — prove one restore.** Restore the newest verified backup into the scratch
target (the drill workflow does this end to end and writes `restore-audit.json`).
Record the backup file and its SHA-256, the restore target, when it was verified,
whether row fingerprints and the money invariant matched, whether health passed
on the scratch database, that the scratch target was destroyed, and where the
raw transcript lives. A restore that passes only because the source data violates
its own constraints is not a proof — see the documented exception in
`scripts/backup/integrity-exceptions.json`.

**P4 — PITR rehearsal (only when P2 chose `pitr`).** On a copy project, restore
to a chosen timestamp, then measure recovery point and recovery time in seconds.
Destroy the copy and record that you did.

**P5 — keep it true.** Record whether the backup schedule is installed, whether
the alert webhook has actually delivered a message, and when the next drill is
calendared. An untested alert is an assumption.

**P6 — sign.** List the owner decisions still open, and sign with a name and a
timestamp.

## Validate and file

```
npm run pitr:check -- --template > pitr-evidence.json   # start from the template
npm run pitr:check -- --check pitr-evidence.json        # exit 1 names every failing field
```

Exit 0 means the evidence is complete and internally consistent. It does not
mean recovery is verified — that is what the signatures in P6 assert. Keep the
filled JSON with the release evidence; review it for anything secret before
committing it anywhere.

A missing field, an untested alert, or a restore that was not destroyed keeps
the gate closed. Reporting a pass without the transcript reference is exactly the
failure mode this procedure exists to prevent.
