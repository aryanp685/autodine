'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { parseCart } from '@/lib/cart-storage';
import { codePageHref, loadTableAccess, scanCardHref } from '@/lib/table-access';
import { cookies } from 'next/headers';
import { THROTTLE_COOKIE, notPlacedNotice, readThrottleFlagForCard } from '@/lib/scan-outcome';
import { decodeOrderAttempt, wasReplayedOrderAttempt } from '@/lib/order-attempt-result';
import { ipHash } from '@/lib/ip-hash';
import {
  describePlaceFailure,
  describeRateLimited,
  isTransientPlaceCode,
  rateLimitWaitSeconds,
} from '@/lib/place-order-failure';
import { duplicateAttemptIncident, orderPlacementIncident, unconfirmedPlacementIncident } from '@/lib/order-failure-signal';
import { operationalIncidents } from '@/lib/incident-registry';
import { formatIncidentLogLine } from '@/lib/monitoring-incidents';

const CART_PATH = '/menu/cart';

/**
 * How long to wait before each retry of a failure that wrote nothing.
 *
 * Two seconds in total, and only for the classes that say "the database was not
 * reachable right now" (see isTransientPlaceCode). A schema-cache reload after
 * a database restart answers PGRST002 for a second or two, which is longer than
 * a single 350 ms wait; a guest waiting two seconds for a placed order is better
 * than a guest told to tap the button again.
 */
const TRANSIENT_RETRY_WAITS_MS = [400, 1200];

/**
 * Back to the cart with a sentence the guest can act on.
 *
 * THE SLUG IS NOT OPTIONAL
 *
 * This redirected to a bare /menu/cart for its whole life, and the slug is what
 * the cart is keyed by -- the localStorage entry, the restaurant it belongs to,
 * the table session that has to still be live. So every failed order sent the
 * guest to a page that believed their cart was empty, next to a message saying
 * the order had failed. A guest reads that as "my order vanished", which is
 * worse than the failure itself: the cart was in their browser the whole time,
 * under a key the redirected page never asked for.
 *
 * The cart page reads `s` and gates on it, so dropping it also dropped the
 * table gate. Passing it through fixes both at once.
 */
function fail(message: string, slug?: string, code?: string): never {
  const query = new URLSearchParams({ error: message });
  if (slug) query.set('s', slug);
  /**
   * A failure nobody has classified yet says what class it was.
   *
   * Every branch below that a guest can cause has its own sentence. What is
   * left is the unknown, and an unknown used to render one fixed sentence with
   * nothing to search for -- which is how a demo died in front of an owner
   * with no way to tell whether the database, the deploy or the wifi was at
   * fault. The SQLSTATE (five characters, e.g. 23502) is not the database's
   * shape; it is the class of refusal. It costs a guest nothing to read and it
   * turns "please try again" into a fact somebody can act on.
   */
  if (code) query.set('code', code);
  redirect(`${CART_PATH}?${query.toString()}`);
}

/**
 * Turn a cart into an order.
 *
 * The browser sends item ids and quantities. That is all it is allowed to
 * send. Every price on the order is read inside the database, by
 * public.place_public_order(), at the moment the order is written.
 *
 * Why the write lives in the database rather than here: the orders and
 * order_items tables have no INSERT policy for anonymous callers, and under
 * row level security a missing policy means denied. They have no such policy
 * on purpose. An INSERT policy can only inspect the row being written, so a
 * guest could name their own unit_price_paise, or attach lines to somebody
 * else's order. A function can check the things that actually matter --
 * which restaurant, which published menu, what the dish really costs -- and
 * do the whole write in one transaction.
 *
 * This file is therefore only the front door. It parses what the browser
 * sent, hands it over, and decides where the customer lands next.
 */
export async function placeOrderAction(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) fail('Ordering is not available right now.');

  const slug = String(formData.get('slug') ?? '').trim();
  if (!slug) fail('We lost track of which restaurant this is for. Open the menu again.');

  // The cart is the customer's to edit, so it is read as untrusted input.
  const lines = parseCart(String(formData.get('lines') ?? ''));
  if (lines.length === 0) fail('Your cart is empty.', slug);

  const note = String(formData.get('note') ?? '').trim().slice(0, 300) || null;

  // Arriving by QR means the order belongs to a table, and the table is what
  // the kitchen calls out. The session is passed rather than a table number
  // the browser could have typed: the database resolves the table from it.
  //
  // THIS IS NOW REQUIRED, AND THE DATABASE IS ASKED
  //
  // An expired session used to be dropped and the order placed as a counter
  // order -- a "clock should not lose a sale" decision that also meant anyone
  // holding a cart could order from anywhere. place_public_order now raises
  // without a table session, so this cannot quietly fall back even if this
  // line were wrong; the check here exists so the guest gets a sentence they
  // can act on instead of a Postgres error, and so a guest whose hour ran out
  // is sent through the database-confirmed verification flow rather than left
  // staring at a cart.
  const access = await loadTableAccess(slug);

  /**
   * A live card but no current session. Code mode asks for digits; scan modes
   * retry through the scan route; an unknown saved mode never guesses. The
   * checkout destination is narrowed by the route or code action before any
   * redirect is followed.
   */
  if (access.status === 'browse') {
    /*
     * A throttle note is copy, not permission. The scan endpoint can only
     * return it for scan-mode admission; still match it to this database-
     * confirmed card so a pause on another table cannot block this one.
     */
    if (access.verificationMode === 'unknown') {
      fail('We could not confirm how this table verifies orders. Please order with staff.', slug);
    }

    const throttle = readThrottleFlagForCard((await cookies()).get(THROTTLE_COOKIE)?.value, access.qrToken);
    const scanOnly = access.verificationMode === 'scan' || access.verificationMode === 'scan_confirm';
    if (scanOnly && throttle.throttled) fail(notPlacedNotice(throttle.retryAfterSeconds), slug);

    const back = `/menu/checkout?s=${encodeURIComponent(slug)}`;
    if (access.verificationMode === 'code') {
      redirect(`${codePageHref(access.qrToken)}?next=${encodeURIComponent(back)}`);
    }
    // Scan-mode restaurants do not have digits to type. Retry their live card
    // through the route, which asks open_table_session and returns either a
    // fresh session or a scoped throttle notice to checkout.
    redirect(scanCardHref(access.qrToken, back));
  }

  if (access.status === 'stale' && access.qrToken) {
    // Re-run the card's current database policy: code mode returns to browsing
    // and asks for digits at checkout; scan modes may mint a fresh session.
    const back = `/menu/checkout?s=${encodeURIComponent(slug)}`;
    redirect(scanCardHref(access.qrToken, back));
  }

  if (access.status === 'stale') {
    fail('Your table session could not be confirmed. Scan the QR code on your table again or ask staff to take your order.', slug);
  }
  if (access.status === 'none') {
    fail('This menu takes orders from a table. Scan the QR code on your table before ordering.', slug);
  }
  if (access.status === 'unavailable') {
    fail('We could not check your table just now. Please try again, or order with staff.', slug);
  }
  if (access.status !== 'verified') {
    fail('This menu takes orders from a table. Please scan the QR code on your table.', slug);
  }

  const liveSession = access.session.token;

  // The guest's own key to this order, made here and never shown to anyone
  // else. It goes into the redirect that follows, which is what lets the
  // confirmation screen read, change and cancel the order without a login.
  // The order code cannot do that job: it is short, it is read out at the
  // counter, and a page that opened on a guessed code would show a stranger's
  // bill.
  /**
   * The attempt key, when the browser sent one.
   *
   * It is a UUID or nothing: a value that is not one is replaced rather than
   * forwarded, so the database never has to reason about a caller-controlled
   * string, and a guest who re-posts the same form gets the order the first
   * post wrote instead of a second one. See migration 20261027000900 for the
   * other half -- the function returns the existing code for a key it has
   * already used.
   */
  const attempt = String(formData.get('attempt') ?? '').trim();
  const guestToken = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attempt)
    ? attempt
    : crypto.randomUUID();

  const requestArgs = {
    p_slug: slug, p_lines: lines, p_note: note, p_session_token: liveSession,
    p_guest_token: guestToken, p_ip_hash: await ipHash(slug),
  };
  const submit = async () => {
    const result = await supabase.rpc('place_public_order_attempt', requestArgs);
    if (result.error) return { data: null, error: result.error };
    return { ...decodeOrderAttempt(result.data), raw: result.data };
  };
  let attemptResult = await submit();
  let { data: code, error } = attemptResult;

  /**
   * One more try, but only for failures that prove nothing was written.
   *
   * A free-tier database answers PGRST002 while its schema cache reloads after a
   * restart, PGRST003 when the connection pool is momentarily full, and 57P01
   * when the server is being recycled. All of these abort before the order is
   * written, so a second call cannot produce a second order -- and the guest's
   * only alternative is to tap Place order again and hope, which is what this
   * whole screen exists to avoid. A lost response (the connection dropping after
   * a commit) is a thrown fetch error, not one of these codes, and is not
   * retried.
   */
  for (const waitMs of TRANSIENT_RETRY_WAITS_MS) {
    if (!isTransientPlaceCode(error?.code)) break;

    console.warn('[placeOrderAction] transient failure, retrying', {
      code: error?.code,
      inMs: waitMs,
    });
    await new Promise((resolve) => setTimeout(resolve, waitMs));

    const retry = await submit();
    attemptResult = retry;
    code = retry.data;
    error = retry.error;
  }

  if (error) {
    // A budget refusal is not an outage: it carries hint 'rate-limited' and a
    // wait the guest can act on. It never falls into the generic mapper,
    // which would describe it as a failure and invite a tap that cannot win.
    if (error.hint === 'rate-limited') {
      fail(describeRateLimited(rateLimitWaitSeconds(error.message)), slug, 'rate');
    }
    // Every branch that reaches a guest is logged with its code. Without this
    // an "unexpected failure" was untraceable from the server: the guest saw
    // one fixed sentence and the log carried nothing to search for.
    console.error('[placeOrderAction] place_public_order failed', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      // What was being asked, without the guest's session token or the note.
      // A failure that says "more than one row" is only actionable next to
      // the request that produced it: which restaurant, how many lines, and
      // whether the ordering came with a live table session.
      slug,
      lines: Array.isArray(lines) ? lines.length : null,
      note: note ? 'present' : 'none',
      tableSession: liveSession ? 'present' : 'none',
    });

    // The guest is told one fixed sentence and nothing counts the failure, so
    // without a log drain a broken ordering path looked like a quiet service.
    // Fixed vocabulary only: no guest token, no table session, no order
    // contents. Repeats fold into one counted incident per restaurant.
    const signal = orderPlacementIncident(error.code, slug);
    if (signal) {
      const { record, outcome } = operationalIncidents.report(signal);
      console.warn(formatIncidentLogLine(outcome, record));
    }

    // A missing function or a missing column is a deployment problem, not a
    // guest problem, and "please try again" sends them round the same loop.
    // Supabase answers PGRST202/PGRST203 when the RPC is not in the schema
    // cache -- i.e. the migration that defines it has not been applied here.
    if (error.code === 'PGRST202' || error.code === 'PGRST203') {
      fail(
        'Ordering is not switched on for this restaurant yet. Please ask a member of staff to take your order.',
        slug
      );
    }
    if (error.code === '42501') {
      fail('Ordering is not switched on for this restaurant yet. Please order with staff.', slug);
    }
    if (error.code === '42883' || error.code === '42P01' || error.code === '42703') {
      fail(
        'This restaurant is still being set up, so the order could not be placed. Please order with staff.',
        slug
      );
    }

    // The function raises P0001 for the failures a customer can cause --
    // empty cart, sold out, wrong restaurant -- and its messages are written
    // to be read by a customer, so those pass straight through.
    if (error.code === 'P0001') {
      fail(error.message, slug);
    }

    // The rest are classified rather than flattened into one sentence. A
    // constraint violation and a dropped connection are not the same problem
    // and the guest cannot fix them the same way -- "one of the dishes came
    // off the menu" is actionable, "please try again" is a loop.
    //
    // The database's own words never reach the banner: these are the classes
    // of refusal, written for the person reading them at a table.
    fail(describePlaceFailure(error.code), slug, error.code || 'net');
  }

  if (typeof code !== 'string' || code === '') {
    console.error('[placeOrderAction] function returned no code', code);
    // A malformed answer is the one class that might have written the order
    // anyway, so it is reported rather than swallowed.
    const { record, outcome } = operationalIncidents.report(unconfirmedPlacementIncident(slug));
    console.warn(formatIncidentLogLine(outcome, record));
    fail('The order did not come back with a number, so it is not confirmed. Please try again.', slug);
  }

  /*
   * A re-post of an attempt that already placed an order.
   *
   * The wrapper answers with the existing code and now says so explicitly
   * (`replayed`), so this is the database's own verdict: the guest, or a retry
   * timer, asked for an order that is already in the kitchen. Counting it is
   * what turns a retry storm into a trend someone can see. The cookie is still
   * set below for recovery, but it is no longer the thing this relies on.
   */
  if (wasReplayedOrderAttempt(attemptResult)) {
    const { record, outcome } = operationalIncidents.report(duplicateAttemptIncident(slug));
    console.info(formatIncidentLogLine(outcome, record));
  }

  /*
   * `placed=1` is what tells the confirmation screen that this visit came from
   * the button, not from the Orders tab.
   *
   * The screen empties the cart once the order exists, which is right on the
   * redirect and wrong everywhere else: a guest who has started a second order
   * and then opens an OLD order from their history would have the new cart
   * silently emptied. The flag is in the address the action wrote, so an old
   * link, a bookmark or a pasted code never carries it.
   */
  (await cookies()).set('autodine_guest_token', guestToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24,
  });
  redirect(
    `/menu/order?s=${encodeURIComponent(slug)}&code=${encodeURIComponent(code)}&t=${encodeURIComponent(guestToken)}&placed=1`
  );
}
