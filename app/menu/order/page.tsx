import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { CartProvider } from '@/components/CartProvider';
import { ClearCartOnOrder } from '@/components/ClearCartOnOrder';
import { RememberOrder } from '@/components/RememberOrder';
import { OrderPlacedScreen } from '@/components/screens/OrderPlacedScreen';
import { getOrderScreenData } from '@/lib/db/order-screen';
import { getTableSessionBill } from '@/lib/db/table-session-bill';
import { loadTableAccess } from '@/lib/table-access';

// Not "Order placed": this page also renders the state of a link that could
// not be opened, and a tab promising an order that is not there is a small lie.
export const metadata: Metadata = { title: 'Your order · AutoDine', robots: { index: false, follow: false } };

// This page is keyed by a guest credential and contains a private bill plus
// the current kitchen state. Never cache it across order requests; a stale
// render would expose another guest's bill or misreport a ticket's status.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ?s=<slug>&code=<order code>&t=<guest token>
 *
 * All three are needed, and the token is the one that matters: the code alone
 * is five characters read out at the counter, so a page that opened on a
 * guessed code would show a stranger's bill. The token is issued once, in the
 * redirect straight after ordering, and it is the guest's credential for
 * reading, changing and cancelling the order.
 *
 * A link without a token is not an error -- it is what an old bookmark or a
 * pasted code looks like -- so the screen says the order could not be opened
 * rather than pretending it does not exist.
 */
export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; code?: string; t?: string; placed?: string }>;
}) {
  const { s, code, t: urlToken, placed: justPlaced } = await searchParams;
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get('autodine_guest_token')?.value;
  const t = urlToken || cookieToken;
  const [data, access] = await Promise.all([
    getOrderScreenData(s, code, t),
    loadTableAccess(s),
  ]);

  // The cart provider is mounted here for one reason: the order in it has just
  // become a real order, and the cart must not survive that. See
  // ClearCartOnOrder -- the cart used to stay full after ordering, so the next
  // visit to the menu offered to place the same meal again.
  /*
   * Clearing the cart is right on the redirect that follows an order and wrong
   * on every other visit: a guest who has started a second order and then opens
   * an old one from their history would lose the new cart to it.
   *
   * `placed=1` is written by the order action and by nothing else, so this is
   * "the button sent me here", not "this order exists".
   */
  const placed = Boolean(data) && data?.prepStatus !== 'cancelled' && justPlaced === '1';

  /* The sitting's running bill, only for the order the guest just placed and
     only while the scan is live: it turns a follow-up ticket from "your bill
     halved" into "this is what the counter will settle". */
  const sittingBill =
    placed && s && access.status === 'verified'
      ? await getTableSessionBill(s, access.session.token).catch(() => null)
      : null;

  return (
    <CartProvider slug={s}>
      <ClearCartOnOrder clear={placed} slug={s} />
      {/* Only a real, non-cancelled order is remembered: a cancelled one is not
          something to offer back from the Orders tab. */}
      <RememberOrder
        slug={s}
        code={data?.code}
        token={t}
        placedAt={data?.placedAt}
        enabled={placed}
      />
      <OrderPlacedScreen
        data={data}
        token={t}
        slug={s}
        canCallWaiter={access.status === 'verified'}
        cartClearing={placed}
        sittingBill={sittingBill}
        brandState={data?.brandState}
      />
    </CartProvider>
  );
}
