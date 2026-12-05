# AutoDine — audit and implementation plan

**Evidence date:** 2026-12-04 UTC.
**Scope:** the master end-to-end workflow and production-reliability brief supplied by the owner (17 sections), measured against the current tree.
**Tree audited:** `main` at `5905087` — `git status --porcelain` showed no tracked modification at audit time.
**Method:** source and migration reads only, plus targeted Vitest runs listed under *Checks run*. No hosted project was queried, no migration was applied anywhere, and no deployment was made.

**Release status: NO-GO**, unchanged. This document is not release evidence. Per `AGENTS.md`, `/api/health`, local tests or a READY Preview never clear the hosted security, migration, recovery, E2E, performance, rollback and operator-approval gates tracked in `RELEASE-BLOCKER-REPORT.md`.

This file records *repository behaviour* and *recommendations*. It does not claim anything about the live deployment.

---

## 0. Scorecard — the 18 points

The brief has 17 numbered sections plus its owner-approval rules. Verdict per point, measured against the tree above:

| § | Point | Verdict |
|---|---|---|
| 1 | Preserve existing architecture | **Solid.** Stack, RLS, migrations and money rules intact; two deviations are decisions, not defects (Realtime, Queues) |
| 2 | Customer end-to-end flow | **Solid.** QR validation, separate menu QR, no stale cached prices, server-side revalidation, idempotent placement, cart preserved |
| 3 | Kitchen dashboard | **Needs work.** Works on 3s polling and DB-guarded lifecycle, but has no liveness signal (gap 7) |
| 4 | Realtime synchronisation | **Decision.** Polling is the mechanism by design; adopting Realtime breaks token-scoped guest reads |
| 5 | Customer order tracking | **Solid.** Server-confirmed statuses only, bounded backoff, "reconnecting" + "ask counter" states |
| 6 | Offline and network failure | **Needs work.** Customer side is good (cart kept, offline banner, auto-resume); kitchen side is the hole (gap 7) |
| 7 | Database reliability | **Solid.** 56 RLS enables, guarded transitions, unique idempotency; one read index pending (gap 4) |
| 8 | Background processing | **Needs work.** No outbox or dead-letter; in-process retry only (gap 3); needs the infrastructure approval |
| 9 | Performance | **Needs measurement.** Good defaults, but no bundle budget, no slow-query logging, load suite not a PR gate (gap 5) |
| 10 | Security | **Solid in repo.** RLS, server-side authz, token-scoped reads, CSP, safe redirects; Vercel Firewall is external and unverified |
| 11 | Monitoring | **Needs work.** Health/incidents/webhook exist; failed orders and duplicate attempts are invisible (gaps 1, 2) |
| 12 | Backup and recovery | **Solid.** Encrypted storage, retention, RPO check, two drills; a hosted restore was not run here |
| 13 | Load and failure testing | **Needs execution.** Tooling exists; results are not recorded as a gate |
| 14 | UI/UX | **Solid.** Tandoor Paper system, responsive and a11y checks pass; colour direction is an owner decision |
| 15 | Implementation rules | **Solid.** Audit first, additive migrations only, no hosted writes, no production deployment |
| 16 | Acceptance criteria | **Decision / evidence.** Local-verifiable items hold; hosted, recovery and load items need authorised evidence |
| 17 | Final report | **Solid.** This file plus `RELEASE-BLOCKER-REPORT.md`, with hosted items marked not checked |
| 18 | Owner-approval rules | **Solid.** Nothing was applied, merged, pushed or deployed without authorisation |

**Counts: 10 solid · 6 need work · 2 are decisions or evidence gaps.**
The six needing work are §3, §6, §8, §9, §11, §13 — and §3 and §6 are the same defect seen from two sides.

---

## 1. What already holds

### Order placement — atomic and idempotent

- One plpgsql transaction takes `pg_advisory_xact_lock(hashtext('guest:' || p_guest_token))` before doing work (`supabase/migrations/20261110000800_remove_order_submission_caps.sql:71`; the attempt-audit function does the same at `:196`), so two taps from the same guest serialise.
- `orders.idempotency_key text unique` (`supabase/migrations/20261019000001_init.sql:220`) — the database, not the client, is the source of truth for "already placed".
- Prices and availability are re-read server-side inside the same function; clients never submit trusted totals.
- Order submission carries no per-session, per-restaurant or per-IP attempt budget — the budgets were removed on purpose, and a guard test in `lib/db/readiness.integration.test.ts` fails if they reappear.

### Status transitions — guarded in the database

`supabase/migrations/20261109000400_order_write_boundary.sql:21-24` permits only `new → preparing → ready → served` on `prep_status`; anything else is rejected by trigger. Kitchen and Cashier cannot write arbitrary statuses even if the UI is bypassed.

### Tenant isolation and RLS

- 57 `create table public.*` statements and 56 `enable row level security` statements across 29 migration files (counted programmatically).
- Guest reads are token-scoped; the only permissive `using (true)` policies are for `service_role`.
- Public restaurant data is limited to the three approved facts through `public_restaurant_profile()`.

### Indexing — mostly right

- `orders_restaurant_idx (restaurant_id)` and `orders_placed_idx (placed_at desc)` (`supabase/migrations/20261019000001_init.sql:184-185`).
- Per-order indexes on `order_items` and `payments`, plus QR-attempt indexes. Roughly 80 index statements overall.

### Refresh and recovery — polling by design

- Guest tracking polls with backoff `[2s, 5s, 10s, 20s, 30s, 60s]` (`lib/order-status-poller.ts:80`) and keeps the last known status visible while offline.
- No Postgres Changes subscription exists anywhere in `app/`, `lib/` or `components/` (grep for `postgres_changes` / `channel(` returns only an unrelated colour helper in `lib/branding/palette.ts`). The kitchen board re-runs its Server Component every 3s through `router.refresh()` (`components/screens/KitchenScreen.tsx:2676-2690`).
- **Correction to an earlier claim in this chat:** the kitchen board does *not* degrade visibly. `components/screens/KitchenScreen.tsx:1677` renders the literal string `'3s polling'` whenever data exists — a static label, not a health light. Nothing detects a failed refresh, and `router.refresh()` failures are silent in Next.js, so a kitchen that loses internet keeps showing a board that looks live while the tickets stop arriving. Recorded as gap 7.
- This is deliberate: Realtime would need the anon key plus a broad browser read policy, which breaks the token-scoped guest read rule. The trade-off is documented; the brief's §4 "Realtime primary" is not adopted (see §6).

### Alerting, backups, CI

- Fixed-vocabulary structured incident log with an in-memory tracker, `/api/ops/incidents`, `/api/health` → `notifyHealthFailure`, an escalation cron and an owner-configured webhook (`lib/monitoring-incidents.ts`, `lib/incident-notify.ts`). Existing kinds already include `staff_invitation_email_failed`, `kitchen_realtime_degraded`, `kot_handoff_pending`.
- Encrypted backups with daily/weekly/monthly retention, RPO objective check, and two restore drills (`scripts/backup/`, `dr-drill.yml`, `hosted-restore-drill.yml`).
- CI runs typecheck, lint, the design guard, `sql:check`, `migrations:verify`, `verify:release`, the isolation self-test, embedded-Postgres DB integration, backup/DR selftests, E2E, preview, throttle and load workflows.

---

## 2. Gaps register

Severity uses the brief's own scale (P0 critical security/data loss → P3 optional).

| # | Sev | Finding | Evidence |
|---|---|---|---|
| 1 | P1 | **Failed order creation is not alertable.** Checkout only writes `console.error`; no incident kind describes it, so without an external log drain a failed order looks like silence. | `app/menu/checkout/actions.ts:233`, `:286` |
| 2 | P1 | **Duplicate order attempts are invisible.** Dedupe is correct, so a retry storm looks like no traffic at all: no counter, no incident entry. | same file; idempotency returns the existing order silently |
| 3 | P1 | **Notification delivery does not survive a crash.** Retry is an in-process loop (default 3 attempts, exponential sleep); there is no outbox and no dead-letter. A deploy or cold start mid-send loses the message. | `lib/monitoring-incidents.ts:340-361`, used at `lib/email/provider.ts:195`; grep for `outbox` across `supabase/migrations`, `lib`, `app` returns nothing |
| 4 | P2 | **The cancelled-ticket read has no matching index.** Every 3s, per kitchen screen, it filters `restaurant_id` + `prep_status='cancelled'` + `updated_at >= cutoff`; only `restaurants_updated_at_idx` exists, so this read is a filtered scan of the restaurant's orders. | `lib/db/kitchen-screen.ts:346-349` |
| 5 | P2 | **The load suite is not a pull-request gate.** It runs on `workflow_dispatch` and on push to `main` only, so a regression in query cost is found after merge. | `.github/workflows/supabase-e2e-load.yml:16-18` |
| 7 | P1 | **The kitchen board has no liveness signal.** A failed refresh is silent, and the "3s polling" pill is static copy, so a disconnected screen keeps looking current while tickets stop arriving — the brief's §6C failure mode ("do not claim new orders are being received"). | `components/screens/KitchenScreen.tsx:1677`, `:2676-2690` |
| 6 | P2 | **Stale configuration.** Razorpay variables remain in the example env although guest online payment is permanently disabled and the block is labelled reserved/unused. Left there, they invite someone to wire a payment path the product forbids. | `.env.example:54-59` |

No P0 was found in the audited surfaces. That is not a security clearance: hosted grants, PostgREST behaviour, migration parity and provider settings were **not** queried (see §7).

---

## 3. Implementation plan — five independently shippable PRs

Ordered so that the non-migration work comes first; PRs 2 and 3 are additive and PR 2 stays gated.

**Status 2026-12-04:** all five are built and green locally (see §5), and the owner approved PR 2 explicitly on 2026-12-04. PR 2 stayed inside the infrastructure lock: it adds a table and RPCs, not a host, worker or queue service, and the existing daily cron drains it (`/api/cron/notifications` remains for a Pro plan or an external scheduler).

PR 3 note: the index was verified on a disposable Postgres, not only parsed — `lib/db/kitchen-read-index.integration.test.ts` asserts it exists with the predicate it was built for and that the planner picks it for the board's read.
PR 4 note: the pull-request profile runs 500 guests / 20 restaurants / 24 concurrent readers and skips the 64 hermetic and 49 integration conversations, which stay on `main`.

### PR 1 · Order-failure observability

- Add `order_placement_failed` and `order_duplicate_attempt` to the incident vocabulary (the `KIND_RE` at `lib/monitoring-incidents.ts:67` already permits both shapes; they need explicit kinds so Operations can count them).
- Checkout reports a signal containing no guest token, no tenant id and no order contents — kind, severity, and a coarse reason only.
- On an idempotent replay, record the duplicate-attempt kind so a retry storm becomes visible as a trend rather than as silence.
- Operations surfaces the counts next to the existing incident list.
- Tests: payload shape, no identifier leakage, repeats deduped, a successful order records nothing.
- No migration, no new dependency.

### PR 2 · Durable notification outbox *(needs separate owner approval)*

- Additive migration `restaurant_notification_outbox` (status, attempts, `next_attempt_at`, `last_error`), a `claim_notifications` RPC using `for update skip locked`, a drain cron with capped backoff, and dead-letter visibility in Operations; move staff invites onto it.
- Tests: concurrent claim, retry cap → dead letter, no double send, replay after a simulated crash.
- **This one is gated.** `docs/infrastructure-architecture.md:9` forbids adding a queue or worker workload without an approved workload, threat model, cost/operations owner and a tested migration/rollback plan. The brief's §8 asks for Supabase Queues; the locked decision says not without that approval.

### PR 3 · Kitchen read index

- Additive migration: `create index if not exists orders_restaurant_updated_idx on public.orders(restaurant_id, updated_at desc)`.
- Checks: `npm run sql:check`, `npm run migrations:verify`, and a plan assertion in the DB integration test that the cancelled-ticket query uses the index.
- Forward-only and additive: reverting the code leaves a harmless unused index.

### PR 4 · Pipeline hygiene

- Run the load suite on pull requests that touch `lib/db/`, `app/menu/` or `app/(staff)/kitchen` (short profile); the full run stays on `main`.
- Remove the dead Razorpay variables and the reserved/unused block from `.env.example`.
- Add an explicit rollback section to `docs/infrastructure-architecture.md`.
- Code and CI only; the previous Vercel deployment is the rollback.

### PR 5 · Kitchen board liveness

- Track the outcome of each `router.refresh()`: a timestamp of the last successful paint plus a failure count, with a bounded retry that does not stack overlapping refreshes.
- Show it honestly: a quiet "updated 4s ago" that ages, and a visible banner past ~15s saying the board may be stale with the counter's phone number, replacing the static "3s polling" pill. Screen readers get the same state through a live region.
- Announcer must not claim a new order during the stale window, matching the brief's §6C rule.
- Tests: a failed refresh ages the badge, the banner appears at the threshold, recovery clears it, and no announcement is spoken while stale.
- No migration; client and one component test file.

---

## 4. Verification plan per PR

1. Targeted Vitest for the changed files.
2. `npx vitest run` (whole suite).
3. `npx tsc --noEmit`.
4. `npx eslint` on changed files.
5. `npm run design:check`.
6. `npm run sql:check` and `npm run migrations:verify` for PRs 2 and 3.
7. The isolated local stack from `docs/e2e-local.md` for order/kitchen behaviour, PR 1 and PR 3.
8. Browser check at 390 and 1280 for any UI change.

A PR is reported done only with the exit status of those commands on the final tree, and hosted/performance/recovery gates stay explicitly listed as not run.

---

## 5. Checks run for this audit

Run at audit time (2026-12-04, `npx vitest run`):

```
 ✓ lib/db/kitchen-screen.test.ts (19 tests)
 ✓ lib/monitoring-incidents.test.ts (19 tests)
 ✓ components/GuestLiveStatus.test.tsx (8 tests)
 ✓ lib/health.test.ts (15 tests)
 ✓ lib/incident-notify.test.ts (6 tests)
 Test Files  5 passed (5)
      Tests  67 passed (67)
```

These cover the surfaces named above. They are not evidence for the hosted application.

### After PR 1 and PR 5 were built

Run on the final tree, 2026-12-04:

```
 ✓ lib/order-failure-signal.test.ts (17 tests)
 ✓ components/screens/KitchenScreen.test.tsx (52 tests)
 Test Files  274 passed | 13 skipped (287)
      Tests  2989 passed | 240 skipped (3231)
npx tsc --noEmit                 exit 0
npx eslint (changed files)       exit 0
npm run design:check             passed
```

The 13 skipped files are the DB/hosted integration suites that need the local Postgres harness; nothing new is skipped by this work.

### Landing contrast pass, 2026-12-04

The landing page was measured in the browser at 390 and 1280 after the shared
page merged. Four labels failed WCAG AA at 1280 and one at 390; three were
hardcoded oranges that bypassed the token layer (`#FF6B1A`, `#F37820`,
`#E07A28` — 2.6–2.9:1 on the paper background) and one was the muted grey at
4.41:1. All four now resolve through the design tokens, whose values were
measured rather than eyeballed:

| token | before | after | on `#fbf6ee` |
|---|---|---|---|
| brand orange (hero CTA, nav CTA, numerals) | `#FF6B1A` | `#C2410C` | 2.65 → 4.81 |
| white on brand orange | — | — | 2.85 → 5.18 |
| `--color-brass-strong` (small labels) | `#9a6d34` | `#8a5f2b` | 4.23 → 5.20 |
| `--color-mute-dim` | `#7a7266` | `#6b6255` | 4.41 → 5.57 |

Browser result after: low contrast 0 at 390 and 1 at 1280, no console errors, no
failed requests, no horizontal overflow, no clipped text.

### Landing contrast pass 2, 2026-12-04 (marketing sections)

The merged marketing sections behind `HowItWorksSection` are rendered by a
component the first pass never opened, and the browser check went from 1 to 9
low-contrast labels once they were on screen. Three causes, three fixes:

| sample | cause | fix |
|---|---|---|
| "From Scan to Service — in Just 4 Simple Steps." | gradient `#CC6A19 → #F77E24` with `bg-clip-text`; the bright end measured 2.47:1 on white | `#B4530F → #C8600F` (3.8–4.7:1 at every stop), desktop solid `#EE6B19` → `#C25A12` (4.1:1) |
| "FOR THE KITCHEN", "Live kitchen tickets…" | `text-white/90` on the forest card: the 90% alpha made the measured pair depend on what was behind it | opaque `text-white` (9.63:1 on `--color-forest`) |
| "Scan the QR on your table" | white text straight over a photograph | opaque `bg-forest` chip behind the label (9.63:1) |

Browser result after pass 2 at 1440 and 390: **low contrast 0**, page errors 0,
console errors 0, failed requests 0, horizontal overflow false, clipped text 0.
Two "overlap" reports remain at 390 (parent heading vs the `<em>` inside it) and
one at 1440 — nested spans measured twice, as described above, not a layout defect.

The two remaining "overlap" reports are the same element measured twice — the
heading and the `<em>` inside it ("room." inside "More time for the room.",
"The Urban Table" inside its own lockup). They are nested spans, not overlapping
layout; the checker's own text alternates between the parent's full sentence and
the child's word.

### After PR 2 (outbox) and the three leftovers

```
npm run test:db:embedded        Test Files 12 passed | Tests 233 passed | 2 skipped
npx vitest run                  Test Files 275 passed | 15 skipped | 2998 passed | 249 skipped
npx tsc --noEmit                exit 0
npx eslint (changed files)      exit 0
npm run design:check            passed
npm run sql:check               DDL parses
npm run migrations:verify       chain OK
git merge origin/main           clean, then both suites re-run above
```

Not run: the load profile. Setting it up here hit a real pre-existing defect —
`scripts/e2e/prepare-local-supabase.mjs` pinned `expectedRepositoryMigrations`
to 125 while the chain has 133 files, so the load workflow was red on `main`
for every migration added after that constant was written. The constant is
fixed in this change; the disposable stack this session started had already
been half-prepared by the failing run, and resetting it needed an approval that
was not available. The probe therefore has no numbers yet — it runs on the PR
that changes these paths, or on the next `main` push.

### After PR 3 and PR 4 were built

```
npm run sql:check               20261204030000_kitchen_cancelled_read_index.sql: DDL parses
npm run migrations:verify       Migration chain OK: 131 files, 131 unique versions
npm run test:db:embedded        Test Files 11 passed (11) | Tests 226 passed | 2 skipped
npx vitest run                  exit 0, no failures
npx tsc --noEmit                exit 0
npx eslint (changed files)      exit 0
npm run design:check            passed
```

The two new embedded-DB tests are the ones that make the index real: they run against a thrown-away Postgres that replayed every migration, so "the DDL parses" is not being passed off as "the index works".

Not verified: the stale banner and the aged pill were not seen in a browser. They need an authenticated live kitchen screen against a database, and the local server on port 3000 was serving static files, not the app. Their thresholds and labels are covered by the pure-function tests above; the rendering is not.

---

## 6. Decisions needed — where the brief conflicts with locked rules

1. **Brief §4 wants Realtime primary with polling fallback.** The repo polls deliberately. Recommendation: keep polling and document the reason at the poller header; adopting Realtime would need a browser read policy that breaks token-scoped guest reads.
2. **Brief §14 asks for a forest-green direction.** The owner-selected system in this tree is Tandoor Paper (burnt orange). Recommendation: keep Tandoor Paper.
3. **Brief §10 asks for API rate limiting.** Order submission is never throttled (locked, with a migration and a guard test). Recommendation: keep the lock; throttle only non-order public endpoints if a real abuse case appears.
4. **Brief §8 asks for Supabase Queues.** PR 2 introduces a queue and therefore needs explicit approval against the infrastructure lock, not just a code review.

---

## 7. Not checked — do not read this document as clearing these

- Hosted security state: RLS, grants, PostgREST behaviour, CSP headers on the deployed project.
- Migration parity between `supabase/migrations/` and any hosted project; no migration was applied.
- Recovery: no restore drill was run in this audit (existing drills are recorded elsewhere).
- Performance: no load test was executed this turn; no numbers are claimed.
- Guest-to-staff E2E on a hosted environment.
- Rollback rehearsal beyond the reasoning in §3.
- Operator approval.

Release and pilot status therefore stay **NO-GO** until fresh, authorised evidence for each of the above is recorded in `RELEASE-BLOCKER-REPORT.md`.

---

## 8. Owner actions this plan needs

1. Approve or reject PR 2 against the infrastructure lock (`docs/infrastructure-architecture.md:9`).
2. Settle the four decisions in §6.
3. Approve implementation of PR 1, 3 and 4 (replacements for the ambiguous brief sections are already recommended above).
4. Approve any merge, push and deployment separately — none is implied by this plan.
5. Configure the external uptime prober yourself (Vercel or a third-party monitor); no in-repo synthetic prober is justified by the current evidence.

---

## 9. After the six red integration tests (2026-12-04, later pass)

The disposable-stack workflow was red on every `main` push in this window. Five
tests failed with the same shape of error (the CI run `47386985950`, 17:26 UTC):

```
guest-order-flow.spec.ts:48    dl filtered by "Total payable" not found
guest-order-flow.spec.ts:136   getByText("Bill") not found
guest-order-flow.spec.ts:187   section with heading "Bill" not found
kitchen-flow.spec.ts:153       the cancelled-order sentence not found
security-flow.spec.ts:89       getByText("Bill") not found
responsive-owner.spec.ts:84    (earlier run) floor toolbar overflowed a 320px page by 65px
```

Cause: the UI rebuilds renamed or restructured three pieces of guest-visible
contract without changing their tests. `Order Summary` had replaced the `Bill`
heading on the order screen (`components/screens/OrderPlacedScreen.tsx:500`);
the checkout total had left the definition list (`components/screens/CheckoutScreen.tsx:285`);
the cancelled sentence had been split into two text nodes
(`components/screens/OrderPlacedScreen.tsx:542`); and the 320px floor toolbar
could not wrap (`app/globals.css`, `@media (max-width: 639px)`).

Fixes, all in the app rather than in the tests:

- `Bill` heading restored; the totals stay inside the section's `<dl>`, so the
  guest bill is still announced as a labelled list of amounts.
- Checkout's total row is `<dt>Total payable</dt><dd>₹…</dd>` in its own banded
  `<dl>` — same pixels, and the total is now a term/definition pair for a screen
  reader instead of a bare pair of spans.
- The cancelled banner is one sentence again.
- The floor filter track wraps onto a second line below 640px instead of pushing
  the page sideways. Measured in a demo-mode dev server at 320×720 and 390×844:
  `documentElement.scrollWidth - clientWidth = 0`; the only element past the
  right edge is the decorative `pointer-events-none` glow, which no longer
  contributes to scroll width.
- Announcement toasts are named for what they hide (`Hide the “…” alert`) rather
  than repeating `Dismiss notification` on every toast. Playwright matches
  accessible names by substring, so three identical `Dismiss …` buttons made the
  kitchen board's own bulk `Dismiss` ambiguous; distinct names fix the ambiguity
  and tell a screen-reader user which alert they are hiding.

Checks run on this tree:

```
npx vitest run                  275 files passed | 15 skipped, 0 failed
npx tsc --noEmit                exit 0
npx eslint (4 changed sources)  exit 0
npm run build                   compiled in 4.9s, 30 static pages, 0 errors
```

One §9 figure is now measured rather than assumed: the production build ships
**2.71 MB of JavaScript across `.next/static/chunks`, 0.81 MB gzipped**, the
largest single chunk being 444 kB (raw). That is the whole-client budget, not a
per-route first load — a per-route figure needs the production server up, and
`next start` in this hermetic workspace answers 500 from middleware because the
demo build expects `next dev`. Not verified: per-route first-load JS, LCP and INP.

Not verified: the five integration tests were not re-run against a live database
here. The disposable stack this session had already been half-prepared by the
failed run, and `supabase db reset --local` needs an approval that was not
available. They run on the next `main` push; until that run is green this section
is a fix, not a cleared gate.

Still open from §6 and §7:

- §4 Realtime: **decision made — keep polling.** Adopting Realtime would need a
  browser read policy that breaks token-scoped guest reads, and the polling path
  is the approved behaviour. No code changes.
- §9 / §13 numbers: still none. The load probe needs a clean disposable stack
  (`npx supabase db reset --local`, then the workflow's load step); it was not
  run in this pass, so no latency or bundle figures are claimed.
- §16 acceptance evidence: unchanged — hosted security, migration parity,
  recovery drill, rollback rehearsal and operator approval are all still not
  checked.

---

## 10. Google sign-in / sign-up landed (2026-12-05)

Scope: owner sign-in and sign-up with Google, added to `/login` and `/signup`
alongside the existing email form. The OAuth exchange stays in Supabase Auth;
no Google client secret enters this repository.

What the code does, and where:

- `components/auth/GoogleAuthButton.tsx` — the button on both screens, 44px,
  with a pending state; `components/AuthShell.tsx` places it above an
  "or continue with email" divider.
- `app/auth/google-actions.ts` — starts the flow and fails closed with three
  distinct messages (database not connected, host not allowed, provider
  refused). No redirect happens when the provider is not configured.
- `app/auth/callback/route.ts` — completes the exchange on the server, then
  routes an existing owner to their own home and a brand-new owner to
  `/signup/complete` (restaurant name plus explicit, unticked DPDP consent).
- `lib/owner-workspace.ts` — one creation path for email and Google signup:
  profile, account, 21-day trial, first outlet, starter menu and owner
  membership. Email signup keeps its rollback; Google signup keeps the identity
  and asks the owner to retry, because the mailbox is already proven.
- `docs/SETUP.md` — the operator steps: enable the Google provider in the
  Supabase project, register
  `https://<project-ref>.supabase.co/auth/v1/callback` with Google, and add
  `https://<your-domain>/auth/callback` plus `http://localhost:3000/auth/callback`
  to the project's redirect URLs.

Checks run on this tree (2026-12-05):

```
npx vitest run                  279 files passed | 16 skipped, 0 failed (3027 tests)
npm run test:db:integration     15 files passed, 244 tests, exit 0 (disposable local Postgres)
npx tsc --noEmit                exit 0
npx eslint (changed files)      exit 0
browser 390x844, 1440x900        /login and /signup
```

The browser pass on both pages: no page errors, no console errors, no failed
requests, no horizontal overflow, no clipped text, no low-contrast text; the
Google button is present on both and clicking it round-trips to the server
action, which answers with the fail-closed message. The two `overlaps` the
checker reports on these pages are text inside its own box — the rotated
tagline's two line spans and the inline `Terms of Service` link — nothing is
covered or cut.

Not verified: a real Google round trip. It needs the provider enabled on a
non-production Supabase project (the owner step above); until then the button
only exercises the fail-closed path.

Same pass, kitchen board (gap 7): the demo board was opened at 390x844. It
states `Demo board · local only` and never claims to be live, so a rehearsal
screen cannot pass for a real one. No page or console errors and no overflow.
The checker flags three low-contrast samples on the demo board — the `NEW`
stage chip and the `Start preparing` / `Cancel` controls — which were not
measured or changed in this pass.

Still not verified, unchanged: the live stale banner and the aged pill need an
authenticated kitchen screen against a database; §9/§13 load and per-route
performance numbers; and every §7 hosted gate. Release status stays **NO-GO**.
