/**
 * Load tables and their QR token state for the locked Tables & QR screen.
 *
 * This is a staff screen, so the restaurant comes from the caller's membership
 * row rather than from a slug. It used to be addressed by a hardcoded slug
 * naming a seeded demo venue that no longer exists, which meant a signed-in
 * owner was shown twelve fictional tables as though they were the floor plan
 * they had to run service on tonight.
 *
 * Returns null when Supabase is not configured, and the screen then falls
 * back to its own demo rows -- the same contract as lib/db/menu-screen.ts,
 * so the locked markup never has to change shape. A configured-but-blocked
 * caller gets `blocked` instead and must be shown a prompt, never the demo
 * rows.
 *
 * A real query error is thrown rather than swallowed: silently swapping a
 * live restaurant's floor plan for twelve fictional tables would be worse
 * than an error page.
 *
 * STATUS MAPPING
 *
 * The mapping is:
 *
 *   is_active = false   -> 'disabled'  (table out of service)
 *   is_active, no live code -> 'no-code'  (nothing to scan; needs a code)
 *   a live code         -> 'active'
 *
 * 'no-code' was called 'revoked' and that word caused a real support report.
 * A table switched on with no live code showed "Revoked", which reads as
 * "somebody took your code away" when the truth is "this table has no code,
 * so nobody can scan in". Worse, the card still drew a QR-shaped pattern, so
 * the screen looked like it had a code that would not turn on. Production had
 * exactly this: T1 with three retired codes and no live one.
 *
 * Migration 0007 puts a trigger on dining_tables so a row cannot be inserted
 * without a code following it, and backfills every table that predates the
 * trigger. Codes retired after that are still reachable, which is why the
 * branch stays.
 *
 * 'printed' is not derivable from the schema and is never returned here. A
 * real deployment would need a printed_at column to tell whether the card
 * on the table matches the code currently in the database.
 *
 * ON qr_tokens
 *
 * This used to read qr_tokens, the twelve-hour rotating scheme. It does not
 * any more, and nothing writes to that table either. table_qr_codes is the
 * scheme that scanning actually uses -- see migration 0007 for why the older
 * functions were left in place rather than granted.
 */

import { getStaffContextDetailed } from './staff';
import { getGuestVerificationMode, type GuestVerificationMode } from './guest-verification-mode';
import { qrSvg, siteOrigin, tableScanUrl } from '../qr';

/**
 * A table's code state, as the floor plan has to show it.
 *
 *   active     the table is enabled and has a live QR code. This does not
 *              imply that the restaurant is open, entitled to take orders, or
 *              has a published menu; guest ordering checks those separately.
 *   no-code    the table is switched on but has NO printable code. This is a
 *              real state and it used to be mislabelled 'revoked', which read
 *              as "somebody took your code away". It is not: the table has
 *              never had one since its last code was retired, so nobody can
 *              scan in and the owner has to be told plainly.
 *   disabled   switched off; scans are refused before a code is even read.
 */
export type TableStatus = 'active' | 'no-code' | 'disabled';

export type TableRow = {
  /**
   * Absent on the demo rows in lib/demo-data.ts. Live rows always have it;
   * the screen only renders the management form when it is present, so a
   * fictional table can never be submitted as if it were real.
   */
  id?: string;
  code: string;
  /** Location descriptor. The schema has no area column, so this is derived. */
  label: string;
  seats: number;
  qr: TableStatus;
  /** Humanised time of the most recent order at this table, or '—'. */
  lastOrder: string;
  /** Orders placed since the current restaurant-local midnight, or null when the database exposes only lifetime activity. */
  ordersToday: number | null;
  /**
   * The code this table scans with. Shown to staff in full, because they have
   * to be able to reprint a card, and they are already inside the
   * restaurant's own dashboard to see it.
   */
  token?: string | null;
  /** The absolute URL the printed card encodes. Never guessed; always built. */
  scanUrl?: string | null;
  /** Rendered QR for that URL, or null if it could not be encoded. */
  qrSvg?: string | null;
};

/**
 * The six digits showing on the screen inside the restaurant right now.
 *
 * This is the second half of the scan: the card proves the guest has seen the
 * table, this code proves somebody in the room can read a screen. It is
 * derived from a per-restaurant secret and the current ten-minute window, so
 * there is nothing stored to leak and nothing to keep in sync -- see
 * migration 20261023000900.
 *
 * Only staff can read it (the RPC checks membership), which is the whole
 * point: if a guest could fetch this, entering it would prove nothing.
 */
export type VerificationCode = {
  code: string;
  expiresAt: string;
  windowSeconds: number;
  /**
   * The server's clock at render time. Both countdowns measure against it so a
   * wall-mounted tablet whose clock is minutes off cannot show a dead code as
   * live (or a live one as expired).
   */
  serverNow: string;
};

export type TablesScreenData = {
  restaurantName: string;
  /** Restaurant-local calendar zone, used for the printed sheet timestamp. */
  timezone?: string;
  /** Exact guest flow for printed instructions; unknown never defaults to a false claim. */
  guestVerificationMode?: GuestVerificationMode;
  tables: TableRow[];
  /**
   * Null when the code could not be read (see verificationError) or when the
   * caller is blocked. The screen renders the panel only when it has digits:
   * showing an empty box where a code belongs would look like the feature is
   * broken rather than like it is unavailable.
   */
  verification?: VerificationCode | null;
  /** Why the code could not be read, if it could not. Staff-facing only. */
  verificationError?: string;
  /** Shown when the database has only the legacy lifetime order-activity RPC. */
  activityWarning?: string;
  /** Set when the caller has no restaurant to show. See lib/db/staff.ts. */
  blocked?: 'signed-out' | 'no-membership';
};

// There is deliberately no QR_TTL_HOURS any more.
//
// The twelve-hour rotation it described belonged to qr_tokens, and that
// scheme has been replaced. A printed card cannot be rotated on a timer --
// nobody is going to reprint five cards every twelve hours -- so the card
// now carries a permanent token, and what expires is the *session* a scan
// creates from it, inside the database. See migration 0007.
//
// Rotation is still available, as an explicit act: rotating a code is how a
// restaurant takes a leaked one out of service. It is a decision someone
// makes, not a clock running down.

function ago(iso: string | null): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';

  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return 'just now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} min ago`;

  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? '1 h ago' : `${hours} h ago`;

  const days = Math.round(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

type TableOrderActivityRow = {
  table_id: string;
  order_count: number;
  last_order_at: string | null;
};

type TableOrderActivityError = { code?: string; message: string };

type TableOrderActivityResult = {
  data: TableOrderActivityRow[] | null;
  error: TableOrderActivityError | null;
};

type TableOrderActivityLoad = {
  result: TableOrderActivityResult;
  dailyCountsAvailable: boolean;
  warning?: string;
};

const ACTIVITY_WARNING =
  "Today's order totals are unavailable on this database version. Table and QR management still work; daily counts will return after the database update.";

function isMissingTableOrderActivityFunction(error: TableOrderActivityError | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /could not find the function .*table_order_activity|function .*table_order_activity.*does not exist/i.test(
      error.message,
    )
  );
}

/**
 * The timezone-aware RPC is the authoritative source for the "Today" counts.
 * Production databases can lag the application rollout; before migration
 * 20261211000200 they expose only table_order_activity(uuid), which returns
 * lifetime totals. Fall back to that overload for last-order timestamps, but
 * never label its lifetime count as today's orders. If neither signature is
 * installed, the floor and QR controls remain usable without activity stats.
 */
async function loadTableOrderActivity(
  supabase: Parameters<typeof getGuestVerificationMode>[0],
  restaurantId: string,
  timezone: string,
): Promise<TableOrderActivityLoad> {
  const current = await supabase.rpc('table_order_activity', {
    p_restaurant_id: restaurantId,
    p_timezone: timezone,
  });

  if (!isMissingTableOrderActivityFunction(current.error)) {
    return { result: current, dailyCountsAvailable: true };
  }

  // lib/db/database.ts describes the current (uuid, text) overload. Keep that
  // generated contract intact and isolate the one-argument compatibility call
  // to this branch, reached only after PostgREST proves that overload is absent.
  const legacyRpc = supabase.rpc.bind(supabase) as unknown as (
    fn: 'table_order_activity',
    args: { p_restaurant_id: string },
  ) => PromiseLike<TableOrderActivityResult>;
  const legacy = await legacyRpc('table_order_activity', {
    p_restaurant_id: restaurantId,
  });

  if (!legacy.error) {
    console.warn('[tables-screen] using legacy lifetime activity; daily counts are unavailable');
    return { result: legacy, dailyCountsAvailable: false, warning: ACTIVITY_WARNING };
  }

  if (!isMissingTableOrderActivityFunction(legacy.error)) {
    return { result: legacy, dailyCountsAvailable: false };
  }

  console.warn('[tables-screen] no table activity RPC is available; loading the floor without order stats');
  return {
    result: { data: [], error: null },
    dailyCountsAvailable: false,
    warning: ACTIVITY_WARNING,
  };
}

export async function getTablesScreenData(): Promise<TablesScreenData | null> {
  const staff = await getStaffContextDetailed();

  // Nested rather than a compound condition: a narrowed && does not carry into
  // the next if, so the union would stay wide and `blocked` would not typecheck.
  if (!staff.ok) {
    if (staff.reason === 'unconfigured') return null;
    return { restaurantName: '', tables: [], blocked: staff.reason };
  }

  const { supabase, restaurantId, restaurantName, timezone } = staff.context;

  const [withOrder, tokensResult, activityLoad, guestVerificationMode] = await Promise.all([
    supabase
      .from('dining_tables')
      .select('id, label, seats, is_active, sort_order')
      .eq('restaurant_id', restaurantId)
      // The owner's running order first — the order the room is walked — then
      // the label for the day before this column existed, when every sort_order
      // is still 0 for that restaurant.
      .order('sort_order', { ascending: true })
      .order('label', { ascending: true }),
    supabase
      .from('table_qr_codes')
      .select('id, table_id, public_token, created_at')
      .eq('restaurant_id', restaurantId)
      .is('revoked_at', null)
      .order('created_at', { ascending: false }),
    loadTableOrderActivity(supabase, restaurantId, timezone),
    getGuestVerificationMode(supabase, restaurantId),
  ]);
  const ordersResult = activityLoad.result;

  // Six digits are only the requested proof in code mode. Do not fetch or show
  // a usable code when the saved workflow is scan + staff confirmation or scan
  // only. Unknown settings fail closed; the floor remains useful and the UI
  // tells staff to confirm the workflow before directing guests.
  const codeResult = guestVerificationMode === 'code'
    ? await supabase.rpc('current_verification_code', { p_restaurant_id: restaurantId })
    : { data: null, error: null };

  /* The running order is new (migration 20261203000000). Until that migration
     is applied to a database, asking for the column makes PostgREST reject the
     whole query and this screen 500s — which is exactly what happened on the
     hosted build. So a missing column falls back to the label order instead of
     taking the page down; any other error is still a real failure. */
  type TableRowResult = { id: string; label: string; seats: number; is_active: boolean };
  let tablesResult: { data: TableRowResult[] | null; error: { message: string; code?: string } | null } =
    withOrder;
  if (tablesResult.error) {
    const missingOrder =
      /sort_order/i.test(tablesResult.error.message) ||
      tablesResult.error.code === '42703' ||
      tablesResult.error.code === 'PGRST204';
    if (missingOrder) {
      tablesResult = await supabase
        .from('dining_tables')
        .select('id, label, seats, is_active')
        .eq('restaurant_id', restaurantId)
        .order('label', { ascending: true });
    }
  }

  if (tablesResult.error) {
    throw new Error(`Could not load tables: ${tablesResult.error.message}`);
  }
  if (tokensResult.error) {
    throw new Error(`Could not load QR codes: ${tokensResult.error.message}`);
  }
  if (ordersResult.error) {
    throw new Error(`Could not load orders: ${ordersResult.error.message}`);
  }

  // Unlike the three reads above, a failure here is not fatal: the rest of the
  // floor plan is still worth showing, and the panel that displays the code is
  // the only thing that needs it.
  const codeRow = Array.isArray(codeResult.data) ? codeResult.data[0] : codeResult.data;
  const verification: VerificationCode | null =
    codeRow && typeof codeRow.code === 'string'
      ? {
          code: codeRow.code,
          expiresAt: codeRow.expires_at,
          windowSeconds: codeRow.window_seconds ?? 600,
          serverNow: new Date().toISOString(),
        }
      : null;

  if (codeResult.error) {
    console.error('[tables-screen] could not read verification code', codeResult.error);
  }

  // One live code per table. The query already excludes revoked rows, and the
  // trigger in migration 0007 keeps a table to one; this picks the newest so
  // a table that somehow ended up with two still resolves to a single answer
  // rather than whichever the database happened to return first.
  const liveCodeByTable = new Map<string, string>();
  for (const row of tokensResult.data ?? []) {
    if (!row.table_id || !row.public_token) continue;
    liveCodeByTable.set(row.table_id, row.public_token);
  }

  // Every card is rendered here rather than in the component, so the SVG is
  // built once per table on the server and the page carries no encoder with
  // it. The origin is resolved from the request: a code printed with the
  // preview host baked in is a dead card in production.
  const origin = await siteOrigin();
  const svgByToken = new Map<string, string>();
  await Promise.all(
    [...liveCodeByTable.values()].map(async (token) => {
      const svg = await qrSvg(tableScanUrl(origin, token));
      if (svg) svgByToken.set(token, svg);
    })
  );

  const statsByTable = new Map<string, { ordersToday: number | null; last: string | null }>();
  for (const row of ordersResult.data ?? []) {
    if (!row.table_id) continue;
    statsByTable.set(row.table_id, {
      // The legacy overload returns lifetime totals. Preserve its timestamp,
      // but do not misrepresent that total as today's count.
      ordersToday: activityLoad.dailyCountsAvailable ? Number(row.order_count) : null,
      last: row.last_order_at,
    });
  }

  const tables: TableRow[] = (tablesResult.data ?? []).map((row) => {
    const token = liveCodeByTable.get(row.id) ?? null;
    const stats = statsByTable.get(row.id);

    return {
      id: row.id,
      code: row.label,
      label: `${row.seats} seater`,
      seats: row.seats,
      qr: !row.is_active ? 'disabled' : token ? 'active' : 'no-code',
      lastOrder: ago(stats?.last ?? null),
      ordersToday: activityLoad.dailyCountsAvailable ? (stats?.ordersToday ?? 0) : null,
      token,
      scanUrl: token ? tableScanUrl(origin, token) : null,
      qrSvg: token ? (svgByToken.get(token) ?? null) : null,
    };
  });

  return {
    restaurantName,
    timezone,
    guestVerificationMode,
    tables,
    ...(activityLoad.warning ? { activityWarning: activityLoad.warning } : {}),
    verification,
    ...(guestVerificationMode === 'code' && !verification
      ? {
          verificationError: codeResult.error
            ? 'The six-digit code could not be read. Guests cannot use code verification until it is available.'
            : 'The six-digit code is not available. Check the code setting before service.',
        }
      : {}),
  };
}
