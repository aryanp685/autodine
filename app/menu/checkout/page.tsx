import type { Metadata } from 'next';
import { CartProvider } from '@/components/CartProvider';
import { Checkout } from '@/components/screens/CheckoutScreen';
import { getTableSessionBill } from '@/lib/db/table-session-bill';
import { TableGateScreen } from '@/components/screens/TableGateScreen';
import { VerifyToOrderScreen } from '@/components/screens/VerifyToOrderScreen';
import { getCartScreenData } from '@/lib/db/cart-screen';
import { menuPriceItems, restaurant as demoRestaurant } from '@/lib/demo-data';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { loadTableAccess, verifyAgainHref } from '@/lib/table-access';
import { cookies } from 'next/headers';
import { THROTTLE_COOKIE, THROTTLE_PARAM, readThrottleFlagForCard, throttleNotice } from '@/lib/scan-outcome';

export const metadata: Metadata = { title: 'Checkout · AutoDine', robots: { index: false, follow: false } };

/**
 * ?s=<slug> names the restaurant. See the note on the cart page.
 *
 * WHERE THE GUEST'S TABLE IS VERIFIED
 *
 * This is the step at which an order would be written, so this is where the
 * saved policy is completed. Code mode shows the six-digit form; scan modes
 * offer a fresh scan and explain a card-scoped throttle. Unknown policy fails
 * closed. A guest sees their own bill before any order is written, and the cart
 * remains in localStorage throughout.
 *
 * The states after that are unchanged and still fail closed:
 *
 *   none         no card, no session. Scan the code on the table.
 *   stale        a card that is no longer live. Rescan.
 *   unavailable  the database could not be asked. Do not guess.
 *   verified     the database confirmed a live session -- render checkout.
 */
export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; [key: string]: string | undefined }>;
}) {
  const params = await searchParams;
  const { s } = params;
  const v = params[THROTTLE_PARAM];

  const access = await loadTableAccess(s);

  if (access.status === 'none') return <TableGateScreen reason="none" />;
  if (access.status === 'unavailable') return <TableGateScreen reason="unavailable" />;
  if (access.status === 'stale') {
    return <TableGateScreen reason="stale" verifyHref={verifyAgainHref(access)} />;
  }

  // The throttle note is card-scoped copy, never permission. The route flag
  // wins over an older cookie, just as it does on the menu.
  const cardToken = access.status === 'browse' ? access.qrToken : null;
  const fromAddress = readThrottleFlagForCard(v, cardToken);
  const throttleCookie = (await cookies()).get(THROTTLE_COOKIE)?.value;
  const fromCookie = readThrottleFlagForCard(throttleCookie, cardToken);
  const throttle = fromAddress.throttled ? fromAddress : fromCookie;
  const throttleCopy = access.status === 'browse'
    && (access.verificationMode === 'scan' || access.verificationMode === 'scan_confirm')
    && throttle.throttled
      ? throttleNotice(throttle.retryAfterSeconds)
      : null;

  const data = await getCartScreenData(s);
  // Earlier tickets in this sitting, read with the guest's own session token.
  // A failed read must never cost the guest the checkout: the summary falls
  // back to this order's amount alone.
  const tableBill =
    access.status === 'verified'
      ? await getTableSessionBill(s, access.session.token).catch(() => null)
      : null;

  /**
   * A live card, no session: show the bill and ask for the code, on one screen.
   *
   * The card has already been resolved by public_qr_intro_with_mode inside
   * loadTableAccess, so the restaurant, table, code window and saved mode here
   * are the database's answer, not the cookie's.
   */
  if (access.status === 'browse') {
    return (
      <CartProvider slug={s}>
        <VerifyToOrderScreen
          brandState={data?.brandState}
          slug={access.slug}
          token={access.qrToken}
          restaurantName={data?.restaurantName}
          tableLabel={access.tableLabel}
          windowMinutes={Math.max(1, Math.round(access.windowSeconds / 60))}
          items={data?.items ?? []}
          taxRateBps={data?.gst.rateBps ?? undefined}
          gstMode={data?.gst.mode}
          verificationMode={access.verificationMode}
          throttleNotice={throttleCopy}
        />
      </CartProvider>
    );
  }

  return (
    <CartProvider slug={s}>
      <Checkout
        brandState={data?.brandState}
        slug={s}
        restaurantName={data?.restaurantName ?? (isSupabaseConfigured ? undefined : demoRestaurant.name)}
        restaurantLogoUrl={data?.restaurantLogoUrl}
        restaurantTagline={data?.restaurantTagline ?? (isSupabaseConfigured ? undefined : demoRestaurant.tagline)}
        tableLabel={access.status === 'verified' ? access.tableLabel : null}
        taxRateBps={data?.gst.rateBps ?? undefined}
        gstMode={data?.gst.mode}
        // With no database at all, the demo menu is the menu. On a configured
        // deployment an unresolved restaurant still gets no prices at all --
        // prices that came from nowhere are worse than none.
        items={!isSupabaseConfigured ? menuPriceItems : (data?.items ?? [])}
        tableBill={tableBill}
      />
    </CartProvider>
  );
}
