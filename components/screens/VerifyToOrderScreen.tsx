'use client';

import Link from 'next/link';
import { GuestFlow } from '@/components/GuestFlow';
import { WhereToFindCode } from '@/components/WhereToFindCode';
import { VerifyCodeForm } from '@/components/VerifyCodeForm';
import { useCart } from '@/components/CartProvider';
import { guestBrandStyle, type GuestBrandState } from '@/lib/branding/guest-theme';
import { priceCart, type MenuItemPrice } from '@/lib/cart-pricing';
import { inr } from '@/lib/demo-data';
import { paiseToRupees } from '@/lib/money';
import type { GstMode } from '@/lib/pricing';
import type { GuestVerificationMode } from '@/lib/db/guest-verification-mode';

/**
 * The order-time verification step for a guest with a live card and no session.
 *
 * Code mode asks for the on-site digits here. Scan modes offer another database
 * admission attempt instead, and unknown policy fails closed. A QR browse pass
 * never grants permission to write an order.
 *
 * WHY THE BILL IS ON THIS SCREEN
 *
 * A guest who taps "Place order" and lands on a form with no total has no idea
 * whether their cart survived the hop -- and the cart lives in localStorage,
 * so it looks empty to anyone who panics and goes back. So the money is shown
 * here, exactly as it will be shown one step later, and the code form sits
 * under it saying what it is for.
 *
 * WHAT IT PROMISES
 *
 * Nothing. There is no "your order is placed" copy here, and there cannot be:
 * this screen has not called place_public_order and does not know whether the
 * code it is about to send is right. The success sentence belongs to the order
 * page, which renders only after the database returns a code.
 */
export function VerifyToOrderScreen({
  brandState,
  slug,
  token,
  restaurantName,
  tableLabel,
  windowMinutes,
  items,
  taxRateBps,
  gstMode = 'off',
  verificationMode = 'code',
  throttleNotice,
  cartCount,
  cartTotalPaise,
}: {
  brandState?: GuestBrandState | null;
  slug: string;
  /** The card that was scanned, so the form needs no second scan. */
  token: string;
  restaurantName?: string;
  tableLabel: string;
  windowMinutes: number;
  items: MenuItemPrice[];
  taxRateBps?: number;
  /** The approved GST mode the order RPC will use. Defaults to GST off. */
  gstMode?: GstMode;
  /** Saved policy on the live card, returned by the public QR lookup. */
  verificationMode?: GuestVerificationMode;
  /** Card-scoped explanation when a scan-only retry was throttled. */
  throttleNotice?: string | null;
  /**
   * The cart as the browser holds it. Used only for the "your cart is safe"
   * line when the priced cart cannot be read on the server -- the bill itself
   * is always computed from the menu data and the cart lines.
   */
  cartCount?: number;
  cartTotalPaise?: number;
}) {
  const paint = guestBrandStyle(brandState);
  const cart = useCart();
  const priced = priceCart(
    cart.lines,
    items,
    gstMode === 'off' ? taxRateBps : { mode: gstMode, rateBps: taxRateBps ?? null }
  );
  const { totalPaise } = priced.totals;
  const qty = priced.lines.reduce((sum, line) => sum + line.qty, 0);

  // Before the stored cart is read, the server's count is the honest answer;
  // afterwards the priced one is, because it drops dishes that sold out.
  const showingQty = cart.ready ? qty : (cartCount ?? 0);
  const showingTotal = cart.ready ? totalPaise : (cartTotalPaise ?? 0);

  const next = `/menu/checkout?s=${encodeURIComponent(slug)}`;

  return (
    <GuestFlow
      style={paint.style} brandAttrs={paint.attrs}
      step="pay"
      venue={restaurantName}
      table={tableLabel}
      back={{ href: `/menu/cart?s=${encodeURIComponent(slug)}`, label: 'Back to your order' }}
    >
      <header className="px-4 pt-5 pb-3">
        <p className="g-eyebrow">Table {tableLabel}</p>
        <h1 className="g-title mt-1 text-[24px]">
          {verificationMode === 'code'
            ? 'Confirm your table'
            : verificationMode === 'scan' || verificationMode === 'scan_confirm'
              ? 'Scan your table again'
              : 'Table verification unavailable'}
        </h1>
        <p className="mt-1 text-[13px] leading-[1.45] text-gink-64">
          {verificationMode === 'code'
            ? <>Enter the 6-digit code shown inside {restaurantName ?? 'the restaurant'}. Nothing has been ordered yet.</>
            : verificationMode === 'scan' || verificationMode === 'scan_confirm'
              ? <>This table needs a fresh scan before an order can be sent. Nothing has been ordered yet.</>
              : <>We could not confirm how this table verifies orders. Nothing has been ordered; please ask a member of staff.</>}
        </p>
      </header>

      <div className="px-4 pb-8">
        <section aria-labelledby="vt-order" className="g-panel px-4 py-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="vt-order" className="g-eyebrow m-0">
              Your order
            </h2>
            {showingQty > 0 ? (
              <span className="tnum text-[12px] text-gink-46">
                {showingQty} {showingQty === 1 ? 'item' : 'items'}
              </span>
            ) : null}
          </div>

          {!cart.ready ? (
            // The server cannot see localStorage, so it must not answer for the
            // cart. Before the browser has read it, say that and nothing else.
            <p className="mt-2 mb-0 text-[13px] leading-[1.55] text-gink-64">
              Reading the order saved on this phone&hellip;
            </p>
          ) : showingQty === 0 ? (
            <p className="mt-2 mb-0 text-[13px] leading-[1.55] text-gink-64">
              There is nothing in this cart yet.{' '}
              <Link
                href={`/menu?s=${encodeURIComponent(slug)}`}
                className="font-semibold text-[var(--g-cta-text)] underline underline-offset-2"
              >
                Open the menu
              </Link>{' '}
              and add a dish — it will still be here when you come back.
            </p>
          ) : (
            <>
              <ul className="m-0 mt-2 list-none divide-y divide-hair p-0">
                {priced.lines.map((line) => (
                  <li key={`${line.itemId}|${line.variantId ?? ''}`} className="flex gap-3 py-2">
                    <span className="tnum w-7 shrink-0 text-[13px] text-gink-64">{line.qty}×</span>
                    <span className="min-w-0 flex-1 text-[13px] leading-[1.45] text-gink">
                      {line.name}
                      {line.variantName ? (
                        <em className="text-[12px] text-gink-46 not-italic"> · {line.variantName}</em>
                      ) : null}
                    </span>
                    <span className="tnum shrink-0 text-[13px] font-semibold text-gink">
                      {inr(paiseToRupees(line.lineTotalPaise))}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-baseline justify-between border-t border-hair pt-2.5 text-[15px] font-semibold text-gink">
                <span>Total payable</span>
                <span className="tnum">{inr(paiseToRupees(showingTotal))}</span>
              </div>
              <p className="mt-2 mb-0 text-[11.5px] leading-[1.5] text-gink-46">
                Nothing has been sent to the kitchen and nothing has been charged. The bill is
                written when you place the order.
              </p>
            </>
          )}
        </section>

        {verificationMode === 'code' ? (
          <>
            <WhereToFindCode windowMinutes={windowMinutes} />
            <VerifyCodeForm
              token={token}
              windowMinutes={windowMinutes}
              next={next}
              cta="Place the order"
            />
          </>
        ) : verificationMode === 'scan' || verificationMode === 'scan_confirm' ? (
          <section className="mt-5 rounded-[18px] border border-hair bg-paper-deep px-4 py-4">
            {throttleNotice ? (
              <div role="status" data-throttle-note="">
                <p className="m-0 text-[10.5px] font-semibold tracking-[0.1em] text-gink-46 uppercase">
                  Table check paused
                </p>
                <p className="mt-1 mb-0 text-[13px] leading-[1.45] text-gink">{throttleNotice}</p>
              </div>
            ) : (
              <p className="m-0 text-[13px] leading-[1.5] text-gink-64">
                Open the QR code on your table again to retry. Your cart will stay on this phone.
              </p>
            )}
            {!throttleNotice ? (
              <Link
                href={`/t/${encodeURIComponent(token)}?next=${encodeURIComponent(next)}`}
                className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--g-cta)] px-5 py-2 text-[13px] font-semibold text-[var(--g-cta-text)]"
              >
                Scan the table QR again
              </Link>
            ) : null}
            <p className="mt-3 mb-0 text-[12px] text-gink-46">
              You can also ask a member of staff to take your order.
            </p>
          </section>
        ) : (
          <section role="alert" className="mt-5 rounded-[18px] border border-hair bg-paper-deep px-4 py-4">
            <p className="m-0 text-[13px] leading-[1.5] text-gink">
              Please ask a member of staff to take your order. Your cart is still saved on this phone.
            </p>
          </section>
        )}
      </div>
    </GuestFlow>
  );
}
