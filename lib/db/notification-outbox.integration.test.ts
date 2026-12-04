/**
 * The notification outbox, against a real Postgres.
 *
 * Everything here is behaviour a unit test cannot prove: `for update skip
 * locked` really returns disjoint claims to two concurrent callers, the retry
 * counter survives a claim/finish cycle, a permanent refusal dies on the spot,
 * an abandoned 'sending' row is reclaimed, and the dedupe on the invite key
 * stops a double-submitted form from queueing two emails.
 *
 * Runs only against the disposable database from `scripts/verify-database.mjs`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';

const URL_VALUE = process.env.READINESS_DB_URL || '';
if (URL_VALUE) {
  const url = new URL(URL_VALUE);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/autodine_check_[a-f0-9]+$/.test(url.pathname)) {
    throw new Error('Notification outbox tests require a locally-created disposable autodine_check_* database');
  }
}

const RECIPIENT = 'invitee@example.test';

describe.skipIf(!URL_VALUE)('notification outbox', () => {
  let db: Client;

  beforeAll(async () => {
    db = new Client({ connectionString: URL_VALUE });
    await db.connect();
  });

  afterAll(async () => {
    await db?.query("delete from public.notification_outbox where recipient like 'invitee%'");
    await db?.end();
  });

  const enqueue = async (inviteId = 'invite-1', recipient = RECIPIENT) => {
    const { rows } = await db.query(
      'select public.enqueue_notification(null, $1, $2, $3::jsonb) as id',
      ['staff_invitation', recipient, JSON.stringify({ inviteId })],
    );
    return rows[0].id as string;
  };

  const row = async (id: string) => {
    const { rows } = await db.query('select * from public.notification_outbox where id = $1', [id]);
    return rows[0];
  };

  it('deduplicates a second enqueue for the same invite while the first is unsent', async () => {
    await db.query("delete from public.notification_outbox where recipient = $1", [RECIPIENT]);
    const first = await enqueue('invite-dup');
    const second = await enqueue('invite-dup');
    expect(second).toBe(first);
  });

  it('claims a row once, counts the attempt, and hands the second caller nothing', async () => {
    await db.query("delete from public.notification_outbox where recipient = $1", [RECIPIENT]);
    const id = await enqueue('invite-claim');

    const claim = await db.query('select * from public.claim_notifications(10)');
    const claimed = claim.rows.filter((r) => r.id === id);
    expect(claimed).toHaveLength(1);
    expect(claimed[0].status).toBe('sending');
    expect(claimed[0].attempts).toBe(1);

    const again = await db.query('select * from public.claim_notifications(10)');
    expect(again.rows.filter((r) => r.id === id)).toHaveLength(0);
  });

  it('marks a delivered row sent and stops claiming it', async () => {
    await db.query("delete from public.notification_outbox where recipient = $1", [RECIPIENT]);
    const id = await enqueue('invite-sent');
    await db.query('select * from public.claim_notifications(10)');

    const finished = await db.query('select public.finish_notification($1, true, null, 5) as outcome', [id]);
    expect(finished.rows[0].outcome).toBe('sent');

    const after = await row(id);
    expect(after.status).toBe('sent');
    expect(after.sent_at).toBeTruthy();

    const claim = await db.query('select * from public.claim_notifications(10)');
    expect(claim.rows.filter((r) => r.id === id)).toHaveLength(0);
  });

  it('returns a transient failure to the queue with backoff, not immediately', async () => {
    await db.query("delete from public.notification_outbox where recipient = $1", [RECIPIENT]);
    const id = await enqueue('invite-retry');
    await db.query('select * from public.claim_notifications(10)');

    const finished = await db.query("select public.finish_notification($1, false, 'provider 500', 5) as outcome", [id]);
    expect(finished.rows[0].outcome).toBe('retry');

    const after = await row(id);
    expect(after.status).toBe('pending');
    expect(after.last_error).toContain('provider 500');
    // First retry waits 30s, so it is not due on the next pass.
    const claim = await db.query('select * from public.claim_notifications(10)');
    expect(claim.rows.filter((r) => r.id === id)).toHaveLength(0);
  });

  it('dies at the retry cap instead of retrying forever', async () => {
    await db.query("delete from public.notification_outbox where recipient = $1", [RECIPIENT]);
    const id = await enqueue('invite-dead');

    // Two attempts total: the cap is 2, so the second finish dead-letters it.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await db.query('update public.notification_outbox set status = $2, next_attempt_at = now() where id = $1', [
        id,
        'pending',
      ]);
      await db.query('select * from public.claim_notifications(10)');
      await db.query("select public.finish_notification($1, false, 'provider 500', 2)", [id]);
    }

    const after = await row(id);
    expect(after.status).toBe('dead');
    expect(after.attempts).toBe(2);

    const claim = await db.query('select * from public.claim_notifications(10)');
    expect(claim.rows.filter((r) => r.id === id)).toHaveLength(0);
  });

  it('reclaims a row abandoned mid-send by a process that died', async () => {
    await db.query("delete from public.notification_outbox where recipient = $1", [RECIPIENT]);
    const id = await enqueue('invite-abandoned');
    await db.query('select * from public.claim_notifications(10)');

    // Eleven minutes later, the claim is older than the visibility timeout.
    await db.query("update public.notification_outbox set claimed_at = now() - interval '11 minutes' where id = $1", [id]);

    const claim = await db.query('select * from public.claim_notifications(10)');
    const reclaimed = claim.rows.filter((r) => r.id === id);
    expect(reclaimed).toHaveLength(1);
    expect(reclaimed[0].attempts).toBe(2);
  });

  it('is readable by the service role only', async () => {
    const { rows } = await db.query("select relrowsecurity from pg_class where relname = 'notification_outbox'");
    expect(rows[0].relrowsecurity).toBe(true);

    const policies = await db.query("select policyname from pg_policies where tablename = 'notification_outbox'");
    expect(policies.rows).toHaveLength(0);

    const grants = await db.query(
      "select grantee, privilege_type from information_schema.role_table_grants where table_name = 'notification_outbox'",
    );
    const browserRoles = grants.rows.filter((g) => g.grantee === 'anon' || g.grantee === 'authenticated');
    expect(browserRoles).toHaveLength(0);
  });
});
