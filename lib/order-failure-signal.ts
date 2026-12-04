/**
 * When a failed order is worth an incident, and how it is described.
 *
 * WHY THIS EXISTS
 *
 * A guest whose order failed saw one fixed sentence and a cart; the server
 * wrote a `console.error` line that nothing counted. Without an external log
 * drain a broken ordering path therefore looked exactly like a quiet service:
 * the person at the table was told "please try again" and no one else knew.
 *
 * WHAT IS REPORTED
 *
 * Only failures the guest cannot cause. `P0001` is the database's own
 * customer-facing refusal (empty cart, sold out, expired table) — those are
 * business as usual and stay out of the incident list. A rate-limit refusal is
 * also not reported here: it is an expected answer under load, and the caller
 * handles it before this module is consulted.
 *
 * WHAT IS NOT IN A SIGNAL
 *
 * No guest token, no table session, no order contents, no error text. The
 * deduplication key carries the restaurant slug because the tracker holds keys
 * in memory only (the same precedent as staff invitations); the summary that
 * can leave the process is fixed vocabulary.
 */
import { isTransientPlaceCode } from './place-order-failure';
import type { AlertSeverity } from './monitoring-incidents';

export type OrderFailureClass = 'deploy' | 'refused' | 'busy' | 'unknown';

export type OrderIncidentSignal = {
  key: string;
  kind: 'order_placement_failed' | 'order_duplicate_attempt';
  severity: AlertSeverity;
  summary: string;
};

/**
 * Deploy problems: the function, a column or a grant the order path needs is
 * missing on the database this deploy is talking to. Every guest is affected
 * until someone fixes it, which is why these are critical.
 */
const DEPLOY_CODES = new Set([
  'PGRST202', // RPC not in the schema cache: the migration is not applied
  'PGRST203', // same function, ambiguous overload
  '42501', // permission denied
  '42883', // undefined function
  '42P01', // undefined table
  '42703', // undefined column
  '23502', // not-null violation: the deploy expects a column the row lacks
]);

/**
 * The order transaction refused to write for its own reasons. Nothing reached
 * the kitchen and nothing was charged, but a repeat may still succeed — a
 * warning, not a critical.
 */
const REFUSED_CODES = new Set([
  '23505', // unique violation: a duplicate slipped past the replay path
  '23514', // check violation: the bill did not add up
  '23503', // foreign key: the dish was deleted under the cart
  '22P02', // invalid text representation: a stale cart id
  '21000', // cardinality violation / safeupdate refusal
  'PGRST116', // singular response, not exactly one row
  '57014', // statement timeout
]);

/** `null` means "not an incident": the guest caused it, or the caller already handled it. */
export function classifyOrderFailure(code?: string | null): OrderFailureClass | null {
  if (!code) return 'unknown';
  // The function's own customer-facing refusals. Read by the guest, counted by
  // nobody, and not a sign that anything is broken.
  if (code === 'P0001' || code === 'P0002') return null;
  if (DEPLOY_CODES.has(code)) return 'deploy';
  if (isTransientPlaceCode(code)) return 'busy';
  if (REFUSED_CODES.has(code)) return 'refused';
  return 'unknown';
}

const SUMMARIES: Record<OrderFailureClass, string> = {
  deploy: 'Order submission failed: the database this deploy expects is not the one it reached',
  refused: 'Order submission was refused while writing the order',
  busy: 'Order submission failed while the database was unreachable',
  unknown: 'Order submission failed with an unclassified error',
};

const SEVERITIES: Record<OrderFailureClass, AlertSeverity> = {
  deploy: 'critical',
  refused: 'warning',
  busy: 'warning',
  unknown: 'critical',
};

/**
 * The signal for a failed placement, or `null` when it is the guest's own
 * refusal rather than an incident.
 *
 * One key per restaurant per class: repeats of the same failure fold into one
 * counted incident, and two different restaurants failing the same way do not
 * hide each other.
 */
export function orderPlacementIncident(
  code: string | null | undefined,
  slug: string
): OrderIncidentSignal | null {
  const failure = classifyOrderFailure(code);
  if (!failure) return null;
  return {
    key: `order-placement:${slug}:${failure}`,
    kind: 'order_placement_failed',
    severity: SEVERITIES[failure],
    summary: SUMMARIES[failure],
  };
}

/**
 * A submission that re-posted an attempt key this browser already placed.
 *
 * The action sets `autodine_guest_token` to the attempt key only after the
 * order exists, so a later post carrying that same key is the guest (or a
 * retry timer) asking for an order that is already in the kitchen — the
 * database answers with the existing code, which is correct and silent.
 * Counting it is what turns a retry storm from nothing into a trend.
 *
 * KNOWN LIMIT: a second tap that lands before the first response's cookie is
 * stored is not seen here. The server has no replay flag to read (the RPC
 * returns only the code), so that case is missable without a migration.
 */
export function isReplayedAttempt(
  submittedAttempt: string | null | undefined,
  placedAttempt: string | null | undefined
): boolean {
  if (!submittedAttempt || !placedAttempt) return false;
  return submittedAttempt === placedAttempt;
}

/**
 * The database's own verdict, from the attempt wrapper's `replayed` key.
 *
 * Preferred over `isReplayedAttempt`: the wrapper knows, a cookie comparison
 * only guesses, and a double-tap that beats the cookie used to go uncounted.
 */
export function wasReplayedAttemptResult(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  return (value as Record<string, unknown>).replayed === true;
}

/** The signal for a replayed submission. Informational: nothing is broken. */
export function duplicateAttemptIncident(slug: string): OrderIncidentSignal {
  return {
    key: `order-replay:${slug}`,
    kind: 'order_duplicate_attempt',
    severity: 'info',
    summary: 'A guest submission re-posted an attempt that had already placed an order',
  };
}

/**
 * The signal for an answer that carried no order number.
 *
 * This is the one failure that cannot promise nothing was written: the call
 * may have committed and lost its response, so it is always reported.
 */
export function unconfirmedPlacementIncident(slug: string): OrderIncidentSignal {
  return {
    key: `order-placement:${slug}:unconfirmed`,
    kind: 'order_placement_failed',
    severity: 'critical',
    summary: 'Order submission returned no order number, so the order is unconfirmed',
  };
}
