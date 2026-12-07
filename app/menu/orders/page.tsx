import type { Metadata } from 'next';
import { CartProvider } from '@/components/CartProvider';
import { GuestOrdersScreen } from '@/components/screens/GuestOrdersScreen';
import { getRestaurantName } from '@/lib/db/cart-screen';
import { getTableSessionBill } from '@/lib/db/table-session-bill';
import { getGuestBrandState } from '@/lib/branding/guest-brand-server';
import { loadTableAccess } from '@/lib/table-access';

export const metadata: Metadata = { title: 'Your order · AutoDine', robots: { index: false } };

/**
 * ?s=<slug> names the restaurant.
 *
 * WHY THIS PAGE IS NOT GATED ON A TABLE SESSION
 *
 * The menu, the cart and checkout all refuse to render without a live scan,
 * because each of them can place an order. This one only reads what the guest's
 * own browser already stored, and it links to the order page -- which is
 * guarded by the guest token, not by a session.
 *
 * Gating it would produce a specific, bad failure: a guest orders at table 4,
 * walks to the counter, the session expires, and the tab that says "your order"
 * turns into "scan the QR again" while their food is being cooked. The token
 * they hold is still a perfectly good credential; nothing here needs a table.
 */
export default async function GuestOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  const { s } = await searchParams;

  // The venue's name, and nothing else: this screen only prints it. The full
  // menu read that used to sit here was six queries for four words.
  const [access, restaurantName, brandState] = await Promise.all([
    loadTableAccess(s),
    getRestaurantName(s),
    getGuestBrandState(s),
  ]);

  /* The sitting's running bill, only while the scan that opened it is live.
     Without a session there is nothing server-side to add up, and the screen
     still shows every ticket with its own status from the device's own tokens. */
  const sittingBill =
    s && access.status === 'verified'
      ? await getTableSessionBill(s, access.session.token).catch(() => null)
      : null;

  return (
    <CartProvider slug={s}>
      <GuestOrdersScreen
        brandState={brandState}
        slug={s}
        restaurantName={restaurantName}
        sittingBill={sittingBill}
        /* Only a verified session names a table; a stale one names nothing
           rather than keeping a claim the QR gate would have dropped. */
        tableLabel={access.status === 'verified' ? access.tableLabel : null}
      />
    </CartProvider>
  );
}
