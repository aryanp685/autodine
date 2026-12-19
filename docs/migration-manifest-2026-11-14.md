# Production migration manifest — 2026-11-14 (all 155 files accounted for; updated 2026-12-17)

**Generated from `supabase/migrations/` on branch `arena/9b120325-autodine`;
extended 2026-11-16 on `arena/2670dd12-autodine`; extended 2026-11-19 on
`arena/bbf0f31b-autodine`.**
Purpose: nothing reaches production without appearing in this table with a
classification and the probe that confirms (or refutes) its presence. Counts:
**76 legacy-rollout-scope · 12 branch set (B1 authorized 2026-11-20 — includes 3
QR/reliability migrations now on hosted) ·
7 GST/IRP Phase B (NOT AUTHORIZED) · 1 scoped ACL revision
(`20261116000100`, pending its own authorization)** — plus three local
remediation migrations added 2026-11-19 (`20261119000100`–`20261119000300`),
plus one announcement claim-recovery (`20261119000400`), plus two QR
migrations (`20261118002200` staff boundary F-01/F-02/F-03 + `20261118002300`
owner management), three of the six branch set now on hosted (announcement
recovery + QR pair, see rows), plus the closed-storefront existing-order
settlement migration (`20261211000100`), three current-branch guest table
activity/session/verification-mode migrations (`20261211000200`–`20261211000400`),
and database-enforced guest verification-mode order gates (`20261211000500`). Of
those five guest migrations, only the explicitly authorized QR scope
(`20261211000300`–`20261211000500`) has been applied to hosted Production; the
closed-storefront and table-activity migrations remain unapplied. Production
records the authorized QR SQL under Supabase-generated ledger versions
`20261216112212`, `20261216112247`, and `20261216112324` (see rows). Zero
duplicate versions (checked 2026-11-14;
rechecked 2026-11-16 at 93/93 and 2026-11-19 at 104/104, rechecked 2026-11-20
post-B1 at 104/104). The release-prep document
(`docs/production-release-prep-2026-11-14.md`) binds this manifest into the
ordered release sequence.

**Evidence boundary:** "Reported applied" means the 2026-11-12 hand-off report
records the legacy rollout as completed. The A1 ledger + catalog-effect
probes were executed read-only against production on 2026-11-16 (72/92 repo
versions present at that time; see the probed rows below) and supersede the
reported-applied assumption for the flagged files. Nothing here
authorizes any application. GST/IRP files are not to be applied in any form
without separate written authorization each.

| Version | Migration | Classification | Note |
|---|---|---|---|
| `20261019000001` | `init` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261019000002` | `public_read` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261020000004` | `counter_payment` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000004` | `missing_qr_tables` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000005` | `public_place_order` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000006` | `table_qr_verification` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000007` | `table_qr_provisioning` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000008` | `charge_for_portions` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000009` | `report_sales` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000010` | `realtime_orders` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000200` | `item_spoken_name` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000300` | `item_addons` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000400` | `multiple_menus` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000500` | `restaurant_settings` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261021000600` | `cancel_and_change_order` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261022000700` | `multi_outlet` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261022000800` | `online_payments` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261023000900` | `table_verification_code` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261024000900` | `drop_old_qr_scan` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261025001000` | `restaurant_branding` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261026001100` | `trial_plans_and_write_gate` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261026001200` | `plan_entitlements` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261026001300` | `restaurant_upi` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261026001400` | `default_accent` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261026001500` | `place_order_addon_pricing_where` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261027000900` | `idempotent_guest_orders` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261028000100` | `renew_the_king_trial` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261028000900` | `guest_scan_confirm` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261029000100` | `staff_invites` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261103000100` | `brand_studio` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261105000100` | `veg_tri_state` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261106000000` | `menu_translations` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261107000000` | `storefront_settings` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261107074545` | `order_sessions` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261107080000` | `payment_audit_ledger` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261107082936` | `session_manual_payment_p4` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261107104440` | `p5_voice_waiter` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108000000` | `guest_rate_limits` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108000200` | `drift_reconcile` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108000300` | `publish_menu_snapshot` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108000500` | `order_session_staff_read` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108001000` | `order_code_and_kitchen_announce_guard` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108002000` | `invoice_receipts` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108003000` | `session_checkout_payment_receipts` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108005000` | `p9_security_hardening` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108006000` | `restore_public_order_session_attach` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108007000` | `payment_recorded_by` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108008000` | `p8_require_settlement_before_close` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108009000` | `p9_financial_read_roles` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261108010000` | `invoice_share_links` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000100` | `restore_hold_fields` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000200` | `order_attempt_lock` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000300` | `payment_state_guards` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000400` | `order_write_boundary` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000500` | `session_payment_guard` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000600` | `finalized_source_guard` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000700` | `order_line_removal` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000800` | `table_activity_summary` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109000900` | `staff_tts_budget` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261109001000` | `operational_readiness` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | health gate — /api/health green |
| `20261110000100` | `counter_payment_lock_order` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000200` | `financial_session_serialization` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000300` | `shared_wifi_scan_limits` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000400` | `durable_order_attempt_budget` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000500` | `public_restaurant_profile` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000600` | `staff_finance_boundaries` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000700` | `restaurants_member_only` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | Batch B — apply only after app deploy |
| `20261110000800` | `remove_order_submission_caps` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | removes guest order-submission caps (AGENTS.md) |
| `20261110000851` | `payment_audit_provider_actor` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | **PROBED 2026-11-16 (prod, read-only): EFFECT ABSENT** — `payment_audit_events.actor_id` still NOT NULL, no FK to `profiles`; live settlement defect persists. Apply candidate (before `20261110000950`); pre-apply orphan-`actor_id` data preflight required (file validates FK and fails closed) |
| `20261110000900` | `converge_qr_verification_attempts` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110000950` | `online_payment_attempt_uniqueness` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | **PROBED 2026-11-16: EFFECT PARTIAL** — hosted `begin/settle_online_payment` are older bodies (signatures identical; begin lacks the per-order pending guard, settle lacks the stale-balance guard; bodies 3540/2480 vs repo 4300/3427). `CREATE OR REPLACE` — no duplicate-object risk. Apply candidate after `20261110000851` (settle inserts NULL actor) |
| `20261110001000` | `account_subscriptions` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110001100` | `subscription_billing` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261110001210` | `checkout_outstanding_guard` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | **RESOLVED 2026-11-16: EFFECT PRESENT, behaviour-identical.** Full `pg_get_functiondef` diff vs the repo file: signature, `SECURITY DEFINER`, `search_path=public, pg_temp`, volatility, auth/role guards (`owner/manager/cashier`, 42501/P0002), write-gate, both outstanding-balance guards and error texts, close update and receipt call are statement-for-statement identical. Only differences: function COMMENT wording and inline body comments (no behaviour). Grants end-state identical (anon: none; authenticated + service_role: EXECUTE; the repo revoke list does not touch service_role's explicit grant). **No reconciliation migration needed; excluded from the apply batch to avoid a needless production write.** Optional ledger-parity application is owner-discretionary and changes only the comment |
| `20261110001220` | `revoke_client_bypass_privileges` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 | **PROBED 2026-11-16: EFFECT PARTIAL — DO NOT APPLY VERBATIM.** TRUNCATE/REFERENCES/TRIGGER already revoked on tables, but `MAINTAIN` remains for `anon`+`authenticated` on **17 tables** (D2 confirmed) and in `postgres` default ACLs; `supabase_admin` defaults untouched (owner-operation scope). Two live sequences (`restaurant_invoice_share_audit_id_seq`, `subscription_receipt_seq`) grant client USAGE/SELECT/UPDATE; source verification (2026-11-16) shows both are consumed only inside SECURITY DEFINER functions, so the sequence revoke is safe — but production should apply the scoped revision `20261116000100` (below) instead of this file, which stays in the chain for local/staging parity |
| `20261112000100` | `schedule_subscription_expiry` | Legacy rollout scope — reported applied 2026-11-12; re-probe via A1 |  |
| `20261112000200` | `immutable_restaurant_account_link` | Branch set — apply only with B1 (release prep §2) | P0 security — effect absent in prod (D1) |
| `20261112000300` | `report_sales_export_authorization` | Branch set — apply only with B1 (release prep §2) | staging-applied 2026-11-15; prod unverified |
| `20261112000400` | `bound_subscription_history` | Branch set — apply only with B1 (release prep §2) |  |
| `20261112000500` | `role_scoped_order_reads` | main (PR #191 main-merge reconciliation, 2026-11-16) — staff-access boundary | NOT AUTHORIZED for hosted application by this merge; arrived via main merge |
| `20261112000501` | `serialize_outlet_creation` | Branch set — apply only with B1 (release prep §2) |  |
| `20261112000600` | `cap_subscription_history_ceiling` | main (PR #191 main-merge reconciliation, 2026-11-16) — subscription boundary | NOT AUTHORIZED for hosted application by this merge; arrived via main merge |
| `20261112000601` | `serialize_subscription_payments` | Branch set — apply only with B1 (release prep §2) |  |
| `20261112000700` | `order_line_edit_boundary` | main (PR #191 main-merge reconciliation, 2026-11-16) — order-line boundary | NOT AUTHORIZED for hosted application by this merge; arrived via main merge |
| `20261112000701` | `serialize_subscription_expiry` | Branch set — apply only with B1 (release prep §2) |  |
| `20261113000100` | `gst_two_mode` | GST/IRP Phase B — NOT AUTHORIZED |  |
| `20261114000100` | `owner_manager_subscription_reads` | main (PR #191 main-merge reconciliation, 2026-11-16) — subscription boundary | NOT AUTHORIZED for hosted application by this merge; arrived via main merge |
| `20261114000101` | `gst_b2b_einvoice_readiness` | GST/IRP Phase B — NOT AUTHORIZED |  |
| `20261114000200` | `irp_reconciliation` | GST/IRP Phase B — NOT AUTHORIZED |  |
| `20261114000300` | `gst_mode_gates` | GST/IRP Phase B — NOT AUTHORIZED |  |
| `20261114000400` | `restrict_trigger_functions_execute` | GST/IRP Phase B — NOT AUTHORIZED | Phase B5 — EXECUTE revoke; independent hardening, still NOT AUTHORIZED (Phase B) |
| `20261114000500` | `credit_debit_notes` | GST/IRP Phase B — NOT AUTHORIZED |  |
| `20261114000600` | `einvoice_issuance_profile` | GST/IRP Phase B — NOT AUTHORIZED |  |
| `20261115000100` | `fix_redeem_staff_invite_status_returns` | Branch set — apply only with B1 (release prep §2) | P0 auth — invite single-use fix |
| `20261115000200` | `owner_billing_configuration_guard` | Branch set — apply only with B1 (release prep §2) | P0 security — owner-only tax/GSTIN trigger (PR #181 content, renumbered) |
| `20261115000300` | `audit_restaurant_account_reassignment` | Branch set — apply only with B1 (release prep §2) | P0 security — account-reassignment audit ledger |
| `20261118000100` | `merge_boundary_gst_order_line_edits` | PR #191 main-merge reconciliation (2026-11-16) | Re-asserts main's order-line edit boundary (owner/manager/cashier only; Kitchen 42501) on the GST replacement; NOT AUTHORIZED for hosted application by this merge |
| `20261116000100` | `revoke_client_maintain_privileges` | Scoped ACL revision — NOT AUTHORIZED (own decision; production substitute for `20261110001220`, see its probed row) | Added 2026-11-16 after production catalog probes: completes the MAINTAIN/default-ACL scope 01220 misses in the production-shaped catalog, with fail-closed post-revoke verification; sequence revokes justified by definer-only consumption (verified in source). Locally replay-tested; never applied to any hosted project |
| `20261119000100` | `restore_receipt_helper_boundary` | Local remediation — NOT AUTHORIZED for hosted application | Restores the P8 boundary loosened by `20261114000101`: revokes EXECUTE on `issue_closed_session_receipt(uuid,jsonb)` from public/anon/authenticated/service_role, so settlement continues to go through `close_order_session_and_issue_receipt`. Verified by `supabase/checks/07_p8_close_settlement.sql` in the local harness |
| `20261119000200` | `new_outlet_tax_default` | Local remediation — NOT AUTHORIZED for hosted application | Owner decision (2026-11-19): new restaurants start at `tax_rate_bps = 0` instead of the sample 500 bps; existing rows are unchanged and the owner sets a rate explicitly |
| `20261119000300` | `public_guest_gst_quote` | Local remediation — NOT AUTHORIZED for hosted application | Adds the guest-only `public_restaurant_gst(text)` projection (mode plus the closed Regular profile rate, never tenant identity) so the cart quote matches `place_public_order` in off, composition and regular modes |
| `20261118002200` | `qr_code_staff_boundary` | Branch set — P0 QR security (F-01/F-02/F-03) | **APPLIED 2026-11-20 via B1:** autodinetest `20261120190508_qr_code_staff_boundary` + autodine-production `20261120190546_qr_code_staff_boundary` — fixes F-01/F-02 via `has_restaurant_role` + `is_member`, F-03 via `table_qr_codes_one_active_per_table` + `pg_advisory_xact_lock`, heals duplicates, re-asserts RLS. Verified: index present, 4 functions present, `is_member` policy active, both projects `ACTIVE_HEALTHY`. |
| `20261118002300` | `qr_owner_management` | Branch set — QR owner management completeness | **APPLIED 2026-11-20 via B1:** autodinetest `20261120190520_qr_owner_management` + autodine-production `20261120190553_qr_owner_management` — `restore_table_qr_code` + `delete_table_safe` (archive vs delete, owner/manager only, advisory-locked). Verified: both functions present with correct grants, health green. |
| `20261119000400` | `announcement_claim_recovery` | Branch set — announcement delivery reliability (order claim stale-expiry + waiter-call poll index) | Added 2026-11-19: fixes `claim_kitchen_order_announcement` to expire stale `kitchen_announcement_claims` (>2 min) before INSERT so a crashed device does not hold the announcement forever; mirrors waiter-call API re-queue of `announcement_status='claimed'` >2 min; adds `table_waiter_calls_announcement_claimed_idx` for efficient poll. Applied to hosted autodine-production (20261119101116) and autodinetest (20261119101121). `migrations:verify` 104/104; `sql:check` DDL parses. |
| `20261121000100` | `item_allergens_jain` | Mainline — menu item allergen/Jain flags | Added on main and applied on hosted production (`20261121000100`). |
| `20261121000200` | `upi_ref_at_mark_paid` | Mainline — required UPI reference at Mark Paid | Added on main and applied on hosted production (`20261121000200`). |
| `20261122000100` | `single_counter_payment_function` | Mainline — drop five-argument `record_counter_payment` overload | Forward-only overload fix applied on main and hosted production (`20261122000100`). |
| `20261122000200` | `announcement_claim_and_table_delete_fixes` | Mainline — `delete_table_safe` write gate + waiter-call history + claim recovery | Forward-only function redefinitions applied on main and hosted production (`20261122000200`). |
| `20261123000100` | `billing_v2_foundation` | Billing Spec v2.0 | Added 2026-11-23: FSSAI/bill footer/default charges/round-off on `restaurants`; takeaway/delivery channels, discounts, complimentary, charges, round-off on `orders`/`order_sessions`; `create_counter_order`, `apply_order_billing_adjustment`, `record_split_counter_payments`, `record_counter_refund`, `restaurant_invoice_reprints`, `record_invoice_reprint`, `report_billing_summary`, `report_day_end_closing`. Locally replay-tested on embedded PostgreSQL 17. |
| `20261123000200` | `waiter_coupons_split_bill` | Billing Spec v2.0 / Features — NOT AUTHORIZED for hosted application yet | Added 2026-11-23: extends `member_role` with `'waiter'` + table confirm / waiter-call / counter-order permissions; `restaurant_coupons` + `upsert_restaurant_coupon` / `toggle_restaurant_coupon` / `apply_coupon_to_order`; `order_sessions` split tracking + `split_order_session_for_billing` RPC. Locally replay-tested on embedded PostgreSQL 17. |
| `20261123000300` | `print_devices_and_einvoice_irp` | Billing Spec v2.0 / Printing & Devices + IRP persistence — NOT AUTHORIZED for hosted application yet | Added 2026-11-23: `restaurant_printers` + printer CRUD/status RPCs; `ack_no`/`ack_date`/`signed_qr_payload`/`irp_generated_at`/`irp_cancelled_at` on `restaurant_invoices` + RPC-scoped `restaurant_invoices_immutable` + `complete_restaurant_invoice_irp` & `cancel_restaurant_invoice_irp`. Locally replay-tested on embedded PostgreSQL 17. |
| `20261123000400` | `operating_modes_kot_handoff` | Compatible Operating Paths (Mode A alongside POS / Mode B primary OS) — NOT AUTHORIZED for hosted application yet | Added 2026-11-23: `operating_mode` (`mode_a` / `mode_b`) & `pos_integration_name` on `restaurants`; owner/manager-scoped `restaurant_pos_integrations` webhook settings; `kot_handoff_status`/`kot_handoff_at`/`kot_handoff_by`/`kot_handoff_ref` on `orders` + `save_restaurant_operating_mode` & `record_order_kot_handoff` RPCs. Locally replay-tested on embedded PostgreSQL 17. |
| `20261123000500` | `order_reliability_and_traceability` | Phase 1 Order Reliability & Recovery — NOT AUTHORIZED for hosted application yet | Added 2026-11-23: `orders.counter_idempotency_key` + `create_counter_order(..., p_idempotency_key)` deduplication; `recover_public_order_by_attempt` RPC for duplicate-free guest reconnect recovery; immutable `order_status_events` table + trigger recording `placed`, `confirmed`, `prep_changed`, `cancelled`, `payment_changed`, and `kot_handoff`. |
| `20261123000600` | `staff_billing_settings_reads` | Staff billing settings reads — grants authenticated staff SELECT on billing display columns of `public.restaurants` (fssai_number, bill_footer_note, default_service_charge_bps, default_packaging_charge_paise, default_delivery_charge_paise, round_off_enabled). | Added 2026-11-23. |
| `20261122190000` | `verification_session_id_repair` | Repair schema drift on `table_verification_sessions` — production table was created without the `id` column (a `create table if not exists` silently skipped it), so guest checkout failed with 42703; this adds the missing column + default. | Repaired on prod 2026-11-22 (commit `ee887cc`). |
| `20261124000100` | `mark_paid_method` | Method-aware manual session settlement — replaces `mark_order_session_paid(uuid)` with `(uuid, p_method, p_upi_ref)` (cash/card/upi; manual legacy default via a one-argument overload), requires the UPI transaction reference for upi, keys manual payments per method, and carries the stated method into `payments`, `payment_audit_events` and the bill. | Added 2026-11-23; applied to staging 2026-11-23. |
| `20261124020000` | `operational_readiness_settlement_sig` | Align readiness probes with current settlement signatures and service-role-only order placement grants. | Added 2026-11-24. |
| `20261124030000` | `restore_finance_view_acl` | Restore explicit finance-view ACLs after the Billing v2 drop/rebuild: revoke guest/public/client defaults, grant SELECT only to authenticated and service_role, and retain role-scoped row predicates. | Added 2026-11-24; hosted application pending. |
| `20261124040000` | `google_review_invite` | Add `google_review_url` to the `public_restaurant_profile` projection (drop + recreate — the return row gains a column), persist a per-restaurant `google_review_url`, and gate it to https:// prefixes. | Added 2026-11-24; hosted application pending. |
| `20261126200000` | `pricing_v2_and_professional_trial` | Pricing v2: Starter ₹999, Professional ₹1,999 (was ₹2,699), Business ₹3,699; the 21-day trial now carries the Professional feature set and re-declares `plan_features()` in full. | Added 2026-11-26; applied to production 2026-11-26. |
| `20261124050000` | `order_reviews` | In-app review capture: one row per order (rating 1–5 + optional 500-char note), written only via the SECURITY DEFINER `submit_order_review` RPC that matches the order's `guest_token`; staff reads scoped by memberships. | Added 2026-11-24; hosted application pending. |
| `20261128120000` | `test_price_starter_one_rupee` | TEMPORARY: Starter priced at ₹1 for one live Cashfree payment, so subscription activation is proven end to end. The ₹999 price returns when testing ends. | Added 2026-11-28; applied to production for the test, must be reverted. |
| `20261128130000` | `subscription_cancellation_flow` | Makes cancellation exact: a cancelled trial keeps write access to the end of its period, a second request returns the recorded date and writes nothing, a request with no running period is refused, and the sweep clears the plan without dating the cancellation in the past. | Added 2026-11-28; hosted application to be confirmed against the project. |
| `20261128150000` | `coupon_usage_release` | One trigger gives a coupon use back when the code is cleared, swapped or the order cancelled, so `uses_count` stops drifting upward; paid bills keep their use. | Added 2026-11-28; hosted application to be confirmed against the project. |
| `20261128160000` | `rate_limit_release_on_success` | `release_rate_limit_hit(key)` hands back one counted attempt, and the sign-in action calls it once the password is accepted, so the brake counts refused guesses instead of successful logins. | Added 2026-11-28; hosted application to be confirmed against the project. |
| `20261203000000` | `table_sort_order` | Adds `dining_tables.sort_order` (backfilled from label order) and `reorder_dining_tables(uuid, uuid[])` so owners can order tables physically on the floor. | Added on main 2026-12-03; hosted application to be confirmed against the project. |
| `20261203000100` | `table_label_unique` | Deterministically renames duplicate table labels per restaurant and adds unique index `dining_tables_floor_label (restaurant_id, label)`. | Added on main 2026-12-03; hosted application to be confirmed against the project. |
| `20261204000000` | `publish_keeps_unanswered_brand_fields` | Updates `publish_menu_brand_pair` to preserve existing live `logo_path`, `banner_path`, and `brand_theme` when a brand draft leaves those fields unanswered. | Added on main 2026-12-04; hosted application to be confirmed against the project. |
| `20261204010000` | `promo_banners` | Adds `restaurants.promo_banners jsonb not null default '[]'::jsonb` (max 4 slides), updates `public_restaurant_profile(text)` projection, and grants `SELECT (promo_banners)` on `public.restaurants` to `authenticated`. | Added 2026-12-04 (PR #213); applied to hosted production `bdbaqpevwmgdvghszjno` (hosted version 20261204111031). |
| `20261204020000` | `waiter_call_reliability` | Adds `ring_count` and `last_called_at` to `public.table_waiter_calls` and updates `public.call_waiter(text, uuid)` to auto-resolve open calls older than 15 minutes (or from expired/revoked QR sessions) and re-ring active open calls after the 30-second cooldown (`'recalled'`). | Added 2026-12-04; pending explicit owner authorization for hosted production apply. |
| `20261204030000` | `kitchen_cancelled_read_index` | Adds the partial index `(restaurant_id, updated_at)` on `public.orders` where `prep_status = 'cancelled'`, which the kitchen board's cancelled-ticket read scans on every refresh. Read path only; no table or policy change. | Added 2026-12-04; pending explicit owner authorization for hosted production apply. |
| `20261204040000` | `notification_outbox` | Adds `public.notification_outbox` plus the service-role-only claim/finish/begin/enqueue functions, so invitation email survives a deploy or timeout instead of dying with the request. Additive; no existing table is altered. | Added 2026-12-04; pending explicit owner authorization for hosted production apply. |
| `20261204050000` | `order_replay_flag` | `place_public_order` and `place_public_order_attempt` return an explicit `replayed` boolean, so a guest-token retry is distinguishable from a fresh placement without comparing cookies. Idempotency and replay protection are unchanged. | Added 2026-12-04; pending explicit owner authorization for hosted production apply. |
| `20261204060000` | `invoice_share_irp_guard` | Enforces issued-document and supported-type eligibility in share-link creation, shared reads, and reprint auditing; GST tax invoices require `not_required` IRP status or a generated IRN with nonempty signed QR payload. Existing share links are denied if the invoice later becomes ineligible. | Added in the invoice-history hardening branch; no hosted application requested or performed. |
| `20261204070000` | `invoice_signed_qr_binding` | Decodes generated signed-QR JSON and binds seller/buyer GSTIN, invoice number/type, amount, and IRN to the immutable invoice before persisting generated status, creating/reading share links, or recording reprints. Structural data binding only; no cryptographic NIC signature verification is claimed. | Added in the invoice-history hardening branch; no hosted application requested or performed. |
| `20261204080000` | `menu_import_idempotency_and_publish_guards` | Clears duplicate legacy menu import keys deterministically; adds a partial unique import index; requires an exactly linked menu and persisted conflict-free review state at the publish RPC; serializes concurrent publish/rollback calls. | Branch-only audit change; replayed only on disposable local PostgreSQL. No hosted application requested or performed. |
| `20261205000100` | `table_session_bill` | `get_table_session_bill(slug, session_token)` returns the sitting's running bill — every ticket the session has placed, added up, with tax — so a guest adding a dish sees one bill instead of a halved one. Reads only; no table altered. | Added 2026-12-05; pending explicit owner authorization for hosted production apply. |
| `20261205000200` | `announcement_claim_after_accept` | A kitchen announcement claim survives the kitchen accepting the ticket, so a follow-up ticket in the same sitting is still read out instead of being refused silently. Function-only change; claim rows are unchanged. | Added 2026-12-05; pending explicit owner authorization for hosted production apply. |
| `20261207000100` | `kitchen_sold_out` | `set_item_sold_out(item, sold_out)` lets an owner, manager or kitchen member flip `items.is_available` for one dish, idempotently, behind `restaurant_can_write`. SECURITY DEFINER so a kitchen tablet can change exactly one boolean — prices, names and photos stay owner/manager only. Cashier refused. | Added 2026-12-07; pending explicit owner authorization for hosted production apply. |
| `20261208000100` | `kot_tickets_and_stations` | Adds `categories.kitchen_station`, `restaurant_printers` kitchen role / `station_key` / `auto_print_kot`, `kot_daily_counters`, `kitchen_tickets`, immutable `kitchen_ticket_items` & `kitchen_ticket_prints`, deferred constraint triggers for `new`/`addon`/`modified`/`void` station-split KOT generation (skips unconfirmed held tables), and `ensure_order_kots` / `claim_kot_auto_print` / `record_kot_print` RPCs (excludes `kitchen` role). | Added 2026-12-08; authorized by owner for hosted production apply. |
| `20261208000200` | `kot_sync_timezone_guard` | Replaces the KOT sync trigger body's `pg_timezone_names` scan with a guarded `at time zone` validation (same Asia/Kolkata fallback) and syncs KOTs once per order per transaction instead of once per line. Order commit had fallen to ~50/s with p95 7.2s under the previous body. Function-only change; `kitchen_tickets` rows are unchanged. | Added 2026-12-08; pending explicit owner authorization for hosted production apply. |
| `20261208000300` | `kot_type_from_deltas` | Replaces the KOT sync body so a slip's type follows its own deltas: a later round of new dishes on the same order is `addon` (it was `modified`), a removed line or a cancelled order is `void`, and a quantity change stays `modified`. Carries `curr_qty` inside the internal delta rows only; no table, column or grant changes. | Added 2026-12-08; pending explicit owner authorization for hosted production apply. |
| `20261208000400` | `subscription_tenant_by_slug` | Adds `public.subscription_account_for(text)`, which resolves a payment's tenant handle by restaurant id, then slug, then display name, and recreates `record_subscription_payment`, `record_subscription_payment_failure` and `record_subscription_refund` to use it. Fixes a paid subscription landing on `restaurant_ambiguous` when two accounts share a restaurant name. Signatures, defaults and grants are unchanged. | Added 2026-12-08; pending explicit owner authorization for hosted production apply. |
| `20261209000000` | `restore_prices_and_resize_outlets` | Retires the temporary 1-rupee Starter test price: `plan_price_paise()` returns 999 / 1999 / 3699 again. Re-declares `account_outlet_limit()` with Starter 1, Professional 2, Business 4 and trial 4, replacing the former 5 / unlimited allowances. `plan_features()` is unchanged. Owner-directed 2026-12-09; mirrors `lib/plans.ts`, which `lib/plans.test.ts` pins against this file. | Added on main; no hosted application requested or performed. |
| `20261209000100` | `optional_upi_reference` | Makes UPI transaction references optional for counter and table-session settlement; blank references are stored as NULL while method, amount, idempotency, tenant and audit protections remain. No existing payment rows are changed. | Added in the current branch; no hosted application requested or performed. |
| `20261209000200` | `report_day_end_recorded_payment_time` | Groups recorded payments in `report_day_end_closing` by `recorded_at` (falling back to `created_at` for legacy rows); refund rows remain grouped by their creation time. This aligns daily collections with settlement time rather than asynchronous payment-attempt creation. | Versioned after the observed hosted production history and the repository's existing migrations; no hosted application requested or performed. |
| `20261210000000` | `exact_checkout_reference` | Requires successful subscription payment records to include the exact provider checkout reference, persists it in payment history, serializes reuse, and prevents one successful checkout from granting multiple paid periods. | Added in the current branch; no hosted application requested or performed. |
| `20261211000100` | `closed_storefront_existing_orders` | Separates storefront closure from the account write entitlement so staff can settle and progress already accepted orders while guest scan and new-order entry remain closed. | Added in the current branch; no hosted application requested or performed. |
| `20261211000200` | `table_activity_today_local_day` | Adds a restaurant-local-day table activity RPC, with timezone-aware midnight-to-midnight counts while preserving lifetime last-order activity. | Added in the current branch; disposable PostgreSQL validation only; no hosted application requested or performed. |
| `20261211000300` | `table_qr_session_lifecycle_guards` | Revokes guest sessions when tables/cards are retired or code mode is restored, and serializes safe table deletion against concurrent scan admission. | Added in the current branch; disposable PostgreSQL rehearsal passed. Applied to authorized hosted Production project `bdbaqpevwmgdvghszjno` as Supabase ledger version `20261216112212`; verified all three lifecycle triggers/functions, authenticated execution is granted, and anon execution is denied for `delete_table_safe`. |
| `20261211000400` | `public_qr_intro_guest_mode` | Adds a live-card-only public QR intro RPC that includes the saved verification mode, allowing guest recovery to choose code entry, a fresh scan, or a fail-closed unknown state. | Applied to authorized hosted Production project `bdbaqpevwmgdvghszjno` as Supabase ledger version `20261216112247`; verified RPC exists and anon can call it while anon direct SELECT on `restaurants.guest_verification_mode` remains denied. |
| `20261211000500` | `guest_verification_mode_order_gates` | Enforces saved verification mode in the database: code redemption is exclusive to `code`, fresh scans can open sessions only in `scan`/`scan_confirm`, unknown modes cannot reuse sessions or place orders, and order stamping fails closed unless the live session/card/table/restaurant match. | Applied to authorized hosted Production project `bdbaqpevwmgdvghszjno` as Supabase ledger version `20261216112324`; verified the gate RPCs exist, guest admission/resolution RPC grants remain available, anon cannot execute order stamping or safe deletion, and anon direct SELECT on the saved-mode column remains denied. |
| `20261212000100` | `menu_public_visibility_and_same_tenant_links` | Scopes public categories, dishes, portions, and add-ons to active restaurants with published menus; blocks anonymous reads of draft and uncategorised rows, and checks category/menu and item/category tenant links on writes. | Added in the current branch; validated on disposable PostgreSQL only. No staging or production database was touched. |
| `20261217000100` | `staff_identity_and_session_security` | Verified email invitations, revocation on editor removal and session assurance controls. | Local verification only. Hosted application pending. |
| `20261217000200` | `privileged_staff_mfa` | Owner and manager MFA hook, activation pending | Verify unauthenticated second factor blocks memberships and allows own setup only |

## Owner-operation (never applied automatically — separate on purpose)

| File | Status |
|---|---|
| `supabase/owner-operations/20261110000501_revoke_supabase_admin_client_defaults.sql` | **OWNER-ONLY OPERATION.** Not part of the 92. Requires the owner to run it deliberately against the chosen project; closes the `supabase_admin` default-privilege residual (baseline drift D6/D7). Not run anywhere as part of this cycle. Verify per §A2 of the closure package after the owner runs it. |

## Reading the classes

- **Legacy rollout scope (76):** everything from the repository baseline
  through `20261112000100_schedule_subscription_expiry.sql`. Production exposure
  is plausible (hand-off, 2026-11-12) but **unproven at this SHA** — this is
  exactly what A1 re-probes. Two of these carry release-critical behaviour:
  `20261109001000_operational_readiness` (health goes green) and
  `20261110000700_restaurants_member_only` (Batch B; only after app deploy).
- **Branch set (12):** the forward migrations this cycle adds on top of the
  boundary. Apply in filename order, only under B1 authorization, per release
  prep §2. `20261112000300_report_sales_export_authorization` is already applied
  on **staging only** (2026-11-15 rehearsal); production presence is unverified.
  `20261119000400_announcement_claim_recovery` + `20261118002200_qr_code_staff_boundary`
  + `20261118002300_qr_owner_management` are now on both hosted projects as of
  2026-11-20 B1 (see rows) — tracked here for 104/104 completeness.
- **GST/IRP Phase B (7):** `20261113000100` → `20261114000600` (B1–B7 in
  `docs/gst-irp-production-readiness-2026-11-14.md`). **NOT AUTHORIZED. Do not
  apply.** Note: B5 (`20261114000400_restrict_trigger_functions_execute`) is
  data-safe privilege hardening and could be authorized separately as a pure
  security item — it is listed as Phase B here because that is its dependency
  grouping in the GST analysis; it must still not be applied without an
  explicit authorization decision.
