# Account security rollout

The GitHub deployment and Supabase activation are separate. Until the migration is installed, invitations with an email will fail closed. Avoid issuing transferable links as a workaround. Authenticator setup and the session list require the pre-request check as well.

## Stage and verify

1. Use an isolated Supabase project with synthetic users. Record the existing PostgREST configuration and a tested restore point. Check migration history against the manifest. Resolve drift before applying `20261217000100_staff_identity_and_session_security.sql` followed by `20261217000200_privileged_staff_mfa.sql`. Do not apply unrelated pending migrations.
2. Enable Supabase email confirmations and TOTP enrollment and verification. Review previously auto-confirmed accounts. Confirm that the migration owner can read the required Auth tables. Review other enabled factor types first. The hook requires AAL2 for any verified factor and the app supports TOTP challenges only.
3. Check the authenticator role, database settings and existing API configuration for a pre-request function. Preserve existing checks in a reviewed wrapper if one exists. On an instance with no previous hook, an authorized administrator can run [the activation script](../scripts/enable-account-session-check.sql). It checks the required functions and tables and refuses to replace a different role or database hook. Check external PostgREST configuration separately. The script performs the following activation after its checks.

```sql
ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.check_staff_session';
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
```

4. In Settings, open Account security. Confirm only the current user's sessions appear. Enroll a test authenticator. Test password and Google login, invalid codes, success, refresh, recovery and removal with a fresh code. Verify the recovery process with a second administrator before onboarding owners and managers. Enrollment is optional under the first hook. Never record QR images, setup keys, invite codes or tokens in logs.
5. With two devices, sign out the other device. Confirm its previous token cannot read staff records via the Data API. Check AAL1 denial with a verified factor, AAL2 success, guest ordering, background jobs and revoked membership. The hook covers PostgREST. Verify Storage and Realtime policies separately. Other services may accept an issued access token until expiry even after refresh tokens are revoked.
6. Test invitations with the correct verified address, another address and an unverified address. Confirm exact outlet and role. Revoke outstanding legacy links and reissue with email where identity is required. Legacy and blank-email invitations remain transferable until used, expired or revoked.
7. Review Vercel firewall rules and route `sign_in_attempts_blocked` logs to a monitored alert destination. Verify delivery and check normal shared restaurant traffic before enforcing additional limits. Guest order credentials are pruned on browser reads after 24 hours without a new order for the outlet. This does not revoke server-side receipt access.

## Require MFA for owners and managers

After testing recovery and enrolling existing operators, switch to the stricter hook in isolation. Preserve other pre-request checks as in step 3. This example assumes only the first hook is active.

```sql
ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.require_privileged_staff_mfa';
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
```

- Test a new owner and a newly promoted manager. They must reach authenticator setup before any outlet data is returned. Their own session list remains available for setup. Confirm an enrolled user needs AAL2. Verify that removing the last factor forces setup again.
- A privileged role at any outlet protects the account across all outlets. Check kitchen and cashier accounts separately. Test a user with multiple roles. Confirm other enabled authentication methods and any existing pre-request logic are compatible before switching.
- In Settings → People, verify the latest 20 invitation and membership changes for the current outlet. Check role changes, removals and revocations. Staff who cannot manage the team must have no access to this history. This panel excludes provider sign-in logs and billing records.

Record staged results and approvals before repeating in production. Check login errors, Data API denials and latency after activation.

## Recovery

If access breaks, restrict staff traffic while investigating. Keep the guard in place for enrolled accounts. Restore the previously recorded hook configuration only under a reviewed rollback with equivalent protection. Reload PostgREST and repeat denial tests. Retain the additive schema and recipient checks. Older clients can issue transferable invitations, so pause invitation creation during an application rollback. Use an independently verified identity and the Supabase administrator recovery process for a lost factor.

## Device checks and sign-out

A deployment on its own does not activate the database guard. If Account security reports that device checks are unavailable, use the server log code to distinguish a missing RPC or stale schema cache (PGRST202) from a refused session (42501). For 42501, verify the current login, Auth permissions and pre-request configuration. After a configuration change, retry the device check in the same browser. Confirm the current session appears before enrollment. Never remove the checked-session requirement to clear this message.

The sidebar and account page end the current session. “Sign out other devices” keeps the current session and checks the session list again after revocation. An unconfirmed result requires another device check. If the provider is unavailable, local sign-out clears this browser and warns that server revocation could not be confirmed.
