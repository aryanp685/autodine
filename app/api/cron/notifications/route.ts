import { NextResponse } from 'next/server';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { drainNotifications } from '@/lib/notifications/outbox';
import { operationalIncidents } from '@/lib/incident-registry';
import { formatIncidentLogLine } from '@/lib/monitoring-incidents';

/**
 * Drains the transactional-email outbox.
 *
 * WHY A ROUTE AND NOT A WORKER
 *
 * The row is written by the invite action and drained here, by the same Vercel
 * Cron mechanism that already calls /api/cron/escalate. No new host, queue
 * service or container is added; the approved workload is "retry an email a
 * process death would otherwise drop".
 *
 * FAIL CLOSED
 *
 * No cron secret configured → 503. Wrong or missing secret → 401. No service
 * role → 503. There is no unauthenticated path that causes a send.
 *
 * WHAT IT REPORTS
 *
 * Counts only. The recipient, the invitation link and the restaurant name never
 * appear in the response or in the log line.
 */
export const dynamic = 'force-dynamic';

function authorized(request: Request): boolean {
  const secret = process.env.AUTODINE_CRON_SECRET?.trim() || process.env.CRON_SECRET?.trim() || '';
  if (!secret) return false;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  if (token.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i += 1) diff |= token.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

export async function GET(request: Request): Promise<Response> {
  const configured = Boolean(process.env.AUTODINE_CRON_SECRET?.trim() || process.env.CRON_SECRET?.trim());
  if (!configured) {
    return NextResponse.json(
      { error: 'Scheduled notifications are not configured on this deployment.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return NextResponse.json(
      { error: 'Notification delivery is not configured on this deployment.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const summary = await drainNotifications(admin, 20);

  // A dead letter is the one outcome someone has to act on: the invitation link
  // is on screen only until that tab closes, so a message that never sent is
  // silent otherwise.
  if (summary.dead > 0) {
    const { record, outcome } = operationalIncidents.report({
      key: 'notification-outbox-dead',
      kind: 'staff_invitation_email_failed',
      severity: 'warning',
      summary: 'Transactional email reached the retry cap and was dead-lettered',
    });
    console.warn(formatIncidentLogLine(outcome, record));
  }

  if (summary.claimed > 0) {
    console.info(
      `[notification-outbox] claimed=${summary.claimed} sent=${summary.sent} retry=${summary.retry} dead=${summary.dead} skipped=${summary.skipped}`
    );
  }

  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } });
}
