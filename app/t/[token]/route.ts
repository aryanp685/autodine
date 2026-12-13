import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isQrToken, TABLE_SESSION_COOKIE, TABLE_SESSION_COOKIE_OPTIONS } from '@/lib/table-session';
import { loadTableAccess } from '@/lib/table-access';
import { addressFromHeaders, hashAddress } from '@/lib/ip-hash';
import { TABLE_CARD_COOKIE, TABLE_CARD_COOKIE_OPTIONS } from '@/lib/table-card';
import { safeNextPath } from '@/lib/verify-next';
import {
  THROTTLE_COOKIE,
  THROTTLE_COOKIE_OPTIONS,
  THROTTLE_PARAM,
  readRetryAfter,
  scanOutcome,
  throttleFlagForCard,
} from '@/lib/scan-outcome';

/**
 * What a printed QR code points at: /t/<public token>.
 *
 * WHAT THIS USED TO BE
 *
 * Originally a route handler that exchanged the token for a table session on
 * sight, so a photograph of a card was the whole check. That was closed by
 * making the session depend on the restaurant's rotating on-site code.
 *
 * WHAT IT IS NOW
 *
 * The card's address opens the menu. Scanning is not a proof of anything and
 * does not pretend to be: it records which card was scanned -- in an httpOnly
 * cookie, server-side only -- and sends the guest to the restaurant's menu,
 * where they belong. In code mode, the six-digit code is asked for at
 * checkout, when an order would otherwise be written. Restaurants that chose
 * scan-only modes let the database admit a scan under that saved policy.
 *
 * WHY A GET IS ALLOWED TO SET THAT COOKIE
 *
 * The cookie grants nothing but reading a published menu, which any anonymous
 * reader can already select under RLS (see lib/table-card.ts). It cannot name a
 * price or place an order: place_public_order still refuses without a live table
 * session. In code mode, only verify_table_qr_with_code can mint that session,
 * and it demands the rotating code; scan-mode admission is separately decided
 * by open_table_session in the database.
 *
 * The card is still checked here -- live card, active table and restaurant --
 * so a revoked card lands on the explanation page instead of a menu it cannot
 * order from. The saved verification mode is returned as policy copy only.
 *
 * RESTAURANTS THAT HAVE OPTED OUT OF THE CODE
 *
 * A restaurant can set guest_verification_mode to 'scan_confirm' or 'scan'
 * (migration 20261028000900). For those, this handler also asks the database
 * for a table session, because a scan is the only credential their guests are
 * given. The decision is the DATABASE's, not this file's: open_table_session
 * refuses outright when the restaurant is on 'code', rate-limits per card and
 * per address, and mints a session only for a live card on a table in service
 * at a restaurant that is taking orders.
 *
 * A refusal is not an error and not a dead end. The guest still gets the menu,
 * because reading a published menu harms nothing; the code gate (or the
 * kitchen's confirmation, depending on the mode) is what stands between them
 * and an order.
 */
export const dynamic = 'force-dynamic';

function to(path: string, request: NextRequest): NextResponse {
  return NextResponse.redirect(new URL(path, request.url));
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;

  // Shape first: this value is copied into a cookie and into redirects, so it
  // must never be arbitrary text.
  if (!isQrToken(token)) return to('/t/problem?r=unreadable', request);
  if (!isSupabaseConfigured) return to('/t/problem?r=offline', request);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return to('/t/problem?r=offline', request);

  const { data, error } = await supabase.rpc('public_qr_intro_with_mode', {
    p_public_token: token,
  });

  if (error) {
    // Ours, not the guest's: a constraint, a permission problem, a database
    // that is not answering. Its words are not for a guest.
    console.error('[table-scan] public_qr_intro_with_mode failed', error);
    return to('/t/problem?r=failed', request);
  }

  const row = Array.isArray(data) ? data[0] : undefined;
  if (!row) return to('/t/problem?r=unreadable', request);

  const menuHref = `/menu?s=${encodeURIComponent(row.restaurant_slug)}`;
  // A checkout recovery may return here with a `next` path. Accept only the
  // app's closed guest-path list and always overwrite its restaurant slug.
  const requestedNext = request.nextUrl.searchParams.get('next');
  const destination = requestedNext
    ? safeNextPath(requestedNext, row.restaurant_slug)
    : menuHref;

  // Re-scanning the SAME table needs no second form. A live session for another
  // table in this restaurant is not enough: otherwise scanning table B could
  // silently keep ordering against table A. Compare the restaurant and table
  // label returned by the database on both reads; never trust qrToken metadata
  // from the editable session cookie. Table labels are unique within a floor.
  const access = await loadTableAccess(row.restaurant_slug);
  const alreadyAtThisTable = access.status === 'verified'
    && access.slug === row.restaurant_slug
    && access.tableLabel === row.table_label;
  if (alreadyAtThisTable) {
    const response = to(destination, request);
    response.cookies.set(TABLE_CARD_COOKIE, token, TABLE_CARD_COOKIE_OPTIONS);
    // A live, matching session supersedes any old throttle note.
    if (request.cookies.get(THROTTLE_COOKIE)) {
      response.cookies.set(THROTTLE_COOKIE, '', { ...THROTTLE_COOKIE_OPTIONS, maxAge: 0 });
    }
    return response;
  }

  // The scan may be for a different table (or restaurant), or the old session
  // may have expired/revoked. In scan mode the database can mint a replacement;
  // in code mode it refuses and the guest will enter the code at checkout.
  const opened = await openSessionOnScan(token, request);
  /*
   * The wait travels WITH the flag, when the database gave one.
   *
   * `open_table_session` has no retry column today, so this is `throttled` and
   * the screens say "a short while". If a later migration adds one, the number
   * reaches the guest without a second change here — and it is capped and
   * rounded before `throttleFlagForCard()` puts it in the URL and cookie.
   */
  const flag = opened?.throttled ? throttleFlagForCard(token, opened.retryAfterSeconds) : null;
  const target = new URL(destination, request.url);
  if (flag) target.searchParams.set(THROTTLE_PARAM, flag);
  const response = NextResponse.redirect(target);
  // Retry-After on the redirect itself: the refusal says how long, at the
  // HTTP level as well as in the sentence the menu shows. Only when the
  // database gave a real number — a header carrying a made-up wait is worse
  // than no header.
  if (opened?.throttled && typeof opened.retryAfterSeconds === 'number' && opened.retryAfterSeconds > 0) {
    response.headers.set('Retry-After', String(Math.round(Math.min(opened.retryAfterSeconds, 3600))));
  }
  response.cookies.set(TABLE_CARD_COOKIE, token, TABLE_CARD_COOKIE_OPTIONS);

  /*
   * A THROTTLED SCAN IS SAID OUT LOUD, ONCE, WHERE IT HAPPENED.
   *
   * For a long time this answer was swallowed: the guest was sent to the menu
   * and found out at checkout that ordering was impossible, with nothing to
   * explain it — and in a restaurant that has switched the code off, no code to
   * enter. The flag below is what lets the menu say it plainly, and the cookie
   * is what carries it to the screens after the menu. It changes no permission:
   * no session is minted for a throttled scan, and the order path still refuses
   * one without.
   */
  if (flag) {
    response.cookies.set(THROTTLE_COOKIE, flag, THROTTLE_COOKIE_OPTIONS);
  } else if (request.cookies.get(THROTTLE_COOKIE)) {
    // This live scan was not throttled. Clear any old note, including one for a
    // different card or a previous scan-mode restaurant.
    response.cookies.set(THROTTLE_COOKIE, '', { ...THROTTLE_COOKIE_OPTIONS, maxAge: 0 });
  }
  /*
   * ONLY A REAL SESSION IS WRITTEN AS ONE.
   *
   * `opened` used to be either an object or null, so "is it truthy" was the
   * same question as "did we get a session". It is no longer: a throttle answer
   * is also an object, and writing `{ throttled: true }` into the table-session
   * cookie would have told the rest of the app that this guest was verified —
   * a silent bypass dressed as a JSON payload. The discriminator is explicit
   * now, and the test that caught this is in route.test.ts.
   */
  if (opened && !opened.throttled) {
    // Written on the RESPONSE, like the card cookie above, rather than through
    // cookies().set(): this handler already owns a response, and one cookie
    // mechanism per handler is one place to look when a guest arrives without
    // a table. This replaces any session for the previously scanned table.
    response.cookies.set(TABLE_SESSION_COOKIE, JSON.stringify(opened), {
      ...TABLE_SESSION_COOKIE_OPTIONS,
      maxAge: 60 * 59,
    });
  } else if (request.cookies.get(TABLE_SESSION_COOKIE)) {
    // A refused or indeterminate scan cannot inherit a prior session from a
    // different table. Clear only when a cookie was actually sent: a fresh
    // browser gets no synthetic deletion cookie, and an unreadable cookie
    // cannot linger after a real scan.
    response.cookies.set(TABLE_SESSION_COOKIE, '', { ...TABLE_SESSION_COOKIE_OPTIONS, maxAge: 0 });
  }
  return response;
}

/**
 * Ask for a table session on a scan, and keep it only if the database agrees.
 *
 * Deliberately silent on failure: a guest who cannot get a session here is in
 * exactly the position every guest was in before this existed -- they read the
 * menu, and the order path asks for whatever the restaurant requires. Logging
 * is reserved for genuine failures, not for the expected 'code' answer.
 */
async function openSessionOnScan(cardToken: string, request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase.rpc('open_table_session', {
    p_public_token: cardToken,
    // The request is already here; next/headers would be a second, slower
    // lookup that only works inside a request scope.
    p_ip_hash: hashAddress(addressFromHeaders((name) => request.headers.get(name)), cardToken),
  });

  if (error) {
    console.error('[table-scan] open_table_session failed', error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;

  /*
   * THE ANSWER IS READ, NOT GUESSED AT.
   *
   * This used to test `row.status !== 'opened'` and return null for everything
   * else -- which collapsed five different answers into one silent outcome. It
   * is still silent BY DESIGN for a guest (they always get their menu), but the
   * meaning is now explicit: `code` is expected, `revoked` is a dead card, and
   * `limited` is a throttle whose next step is shown on the menu and at checkout.
   * See lib/scan-outcome.ts for why that distinction matters, and
   * docs/scan-throttle-coverage.md for the throttle evidence map
   * (the former docs/scan-limit-l1.md proposal was removed in the
   * 2026-11-21 cleanup).
   */
  const outcome = scanOutcome(row?.status as string | undefined);

  // Throttled: no session, and the guest is told — including how long, if the
  // database said. Everything else that is not a session stays silent, because
  // the menu is always theirs to read.
  if (outcome.reason === 'throttled') {
    return {
      throttled: true as const,
      retryAfterSeconds: readRetryAfter(row as Record<string, unknown> | undefined),
    };
  }

  if (!outcome.keepSession || !row?.session_token) return null;

  return {
    throttled: false as const,
    token: row.session_token as string,
    slug: row.restaurant_slug as string,
    tableLabel: row.table_label as string,
    expiresAt: row.expires_at as string,
    qrToken: cardToken,
  };
}
