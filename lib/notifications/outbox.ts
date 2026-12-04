/**
 * The transactional-email outbox, from the application side.
 *
 * WHAT PROBLEM THIS SOLVES
 *
 * Email used to be sent from an in-process retry loop. That loop dies with the
 * process: a deploy, a cold start or a timeout mid-send loses the message, and
 * the owner is told the invitation went out. The row in
 * `notification_outbox` is written before the network is touched, so a process
 * death leaves work for the cron instead of a lost invitation.
 *
 * THE TWO PATHS
 *
 *   * The invite action queues, then sends inline through `begin`/`finish`, so
 *     the owner still gets the honest "delivered" answer on the common path.
 *   * `/api/cron/notifications` claims whatever is due with
 *     `for update skip locked` and finishes it the same way. Two overlapping
 *     invocations cannot send one row twice, and a row abandoned in 'sending'
 *     is reclaimed after ten minutes.
 *
 * WHAT NEVER LEAVES THIS MODULE
 *
 * The recipient address, the invitation link and the restaurant name stay in
 * the row and the email. Log lines carry the kind, the attempt count and the
 * outcome only.
 */
import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { sendEmail } from '@/lib/email/provider';
import { staffInvitationEmail, type StaffInvitationEmail } from '@/lib/email/templates';
import type { Database } from '@/lib/db/database';

type Admin = SupabaseClient<Database>;

export type OutboxOutcome = 'sent' | 'retry' | 'dead' | 'missing';

/** What a drain pass did, for the cron's log line and its response. */
export type DrainSummary = {
  claimed: number;
  sent: number;
  retry: number;
  dead: number;
  skipped: number;
};

/** The payload shape for `kind = 'staff_invitation'`. Kept small on purpose. */
export type StaffInvitationPayload = {
  restaurantName: string;
  roleLabel: string;
  joinUrl: string;
  expiresAt: string;
  inviteId?: string;
};

/**
 * Queue the invitation. Returns the row id, or `null` when the database refused
 * the write, where the caller falls back to the old direct send.
 */
export async function queueStaffInvitation(
  admin: Admin,
  input: { restaurantId: string; recipient: string } & StaffInvitationPayload
): Promise<string | null> {
  const payload: StaffInvitationPayload = {
    restaurantName: input.restaurantName,
    roleLabel: input.roleLabel,
    joinUrl: input.joinUrl,
    expiresAt: input.expiresAt,
    inviteId: input.inviteId,
  };
  const { data, error } = await admin.rpc('enqueue_notification', {
    p_restaurant_id: input.restaurantId,
    p_kind: 'staff_invitation',
    p_recipient: input.recipient,
    p_payload: payload,
  });
  if (error || !data) return null;
  return data;
}

/** Build the message a claimed row represents. Unknown kinds are skipped. */
function messageFor(kind: string, payload: unknown): StaffInvitationEmail | null {
  if (kind !== 'staff_invitation') return null;
  const row = (payload ?? {}) as Partial<StaffInvitationPayload>;
  if (!row.restaurantName || !row.roleLabel || !row.joinUrl || !row.expiresAt) return null;
  return staffInvitationEmail({
    restaurantName: row.restaurantName,
    roleLabel: row.roleLabel,
    joinUrl: row.joinUrl,
    expiresAt: row.expiresAt,
  });
}

/**
 * Send one row that has already been claimed, and record the outcome.
 *
 * A permanent refusal (invalid recipient, or a deployment with no provider) is
 * closed as dead: retrying either would never succeed, and a late invitation
 * email is worse than none. A transient failure keeps the row pending, and the
 * database sets the backoff.
 */
export async function deliverClaimed(
  admin: Admin,
  row: { id: string; kind: string; recipient: string; payload: unknown }
): Promise<OutboxOutcome> {
  const message = messageFor(row.kind, row.payload);
  if (!message) {
    await admin.rpc('finish_notification', {
      p_id: row.id,
      p_ok: false,
      p_error: 'unsupported outbox kind',
      p_max_attempts: 1,
    });
    return 'dead';
  }

  const delivery = await sendEmail('staff_invitation', { to: row.recipient, subject: message.subject, text: message.text, html: message.html });

  if (delivery.outcome === 'delivered') {
    const { data } = await admin.rpc('finish_notification', {
      p_id: row.id,
      p_ok: true,
      p_error: null,
      p_max_attempts: 5,
    });
    return (data as OutboxOutcome | null) ?? 'sent';
  }

  const permanent = delivery.outcome === 'invalid_recipient' || delivery.outcome === 'not_configured';
  const { data } = await admin.rpc('finish_notification', {
    p_id: row.id,
    p_ok: false,
    p_error: delivery.outcome,
    // A permanent refusal dies on this attempt; a transient one gets the
    // normal five.
    p_max_attempts: permanent ? 1 : 5,
  });
  return (data as OutboxOutcome | null) ?? (permanent ? 'dead' : 'retry');
}

/**
 * One drain pass: claim what is due, send it, record the outcome.
 *
 * Never throws: a single bad row must not stop the rest, and the caller is a
 * cron that has to answer with a status either way.
 */
export async function drainNotifications(admin: Admin, limit = 20): Promise<DrainSummary> {
  const summary: DrainSummary = { claimed: 0, sent: 0, retry: 0, dead: 0, skipped: 0 };

  const { data, error } = await admin.rpc('claim_notifications', { p_limit: limit });
  if (error || !data) return summary;

  const rows = data as { id: string; kind: string; recipient: string; payload: unknown }[];
  summary.claimed = rows.length;

  for (const row of rows) {
    try {
      const outcome = await deliverClaimed(admin, row);
      if (outcome === 'sent') summary.sent += 1;
      else if (outcome === 'dead') summary.dead += 1;
      else summary.retry += 1;
    } catch {
      // The row stays claimed; the ten-minute visibility timeout returns it.
      summary.skipped += 1;
    }
  }

  return summary;
}
