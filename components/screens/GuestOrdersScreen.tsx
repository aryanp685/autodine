'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GuestFlow } from '@/components/GuestFlow';
import { GuestTabs } from '@/components/GuestTabs';
import { GuestLiveStatus } from '@/components/GuestLiveStatus';
import { SittingBillCard } from '@/components/GuestSittingBill';
import type { TableSessionBill } from '@/lib/db/table-session-bill';
import { OrderRecoveryBanner } from '@/components/OrderRecoveryBanner';
import { guestBrandStyle, type GuestBrandState } from '@/lib/branding/guest-theme';
import {
  browserStorage,
  forgetLastOrder,
  orderHref,
  readOrders,
  type RememberedOrder,
} from '@/lib/guest-orders';

/**
 * The tickets this device placed in this sitting.
 *
 * A guest who orders again is adding to the same bill, so the screen shows
 * every ticket it remembers — newest first — each with its own live status,
 * and the sitting's running bill when the table session is still live. The
 * earlier ticket used to vanish the moment a second one was placed, which read
 * as if the first order had been cancelled.
 *
 * THREE STATES, ALL DESIGNED
 *
 *   checking   one line of text, not a spinner: the read from storage takes a
 *              frame and a spinner would flash.
 *   none       what to do next, not an apology.
 *   found      one card per ticket, newest first, plus the sitting bill.
 */
export function GuestOrdersScreen({
  brandState,
  slug,
  restaurantName,
  tableLabel,
  sittingBill,
}: {
  brandState?: GuestBrandState | null;
  slug?: string | null;
  restaurantName?: string | null;
  tableLabel?: string | null;
  /** The sitting's running bill, when the table session is still live. */
  sittingBill?: TableSessionBill | null;
}) {
  const paint = guestBrandStyle(brandState);
  const [state, setState] = useState<'checking' | 'none' | 'found'>('checking');
  const [orders, setOrders] = useState<RememberedOrder[]>([]);

  useEffect(() => {
    if (!slug) {
      setState('none');
      return;
    }
    const found = readOrders(browserStorage(), slug);
    setOrders(found);
    setState(found.length > 0 ? 'found' : 'none');
  }, [slug]);

  const menuHref = slug ? `/menu?s=${encodeURIComponent(slug)}` : '/menu';

  return (
    <GuestFlow
      /* Not a step in the flow: this is somewhere the tabs can take you. */
      venue={restaurantName}
      table={tableLabel}
      style={paint.style} brandAttrs={paint.attrs}
      back={{ href: menuHref, label: 'Back to the menu' }}
      tabs={<GuestTabs slug={slug} active="orders" />}
    >
      <header className="px-4 pt-5 pb-3">
        <p className="g-eyebrow">Your order</p>
        <h1 className="g-title mt-1 text-[24px]">On this device</h1>
      </header>

      <div className="px-4 pb-8">
        {slug ? (
          <div className="mb-4">
            <OrderRecoveryBanner slug={slug} mode="summary" />
          </div>
        ) : null}

        {state === 'checking' && (
          <p className="text-[13.5px] text-gink-46">
            Checking this device…
            {/* Without JavaScript the read never happens, so the screen would sit
                on that sentence for ever. Say what is true instead. */}
            <noscript>
              <span className="mt-2 block text-[12.5px] leading-[1.5]">
                This needs JavaScript on. Your order code is still at the counter —
                the staff can look it up there.
              </span>
            </noscript>
          </p>
        )}

        {state === 'none' && (
          <div className="g-card px-5 py-8 text-center">
            <span aria-hidden="true" className="g-accent-soft mx-auto mb-4 grid size-14 place-items-center rounded-full">
              <svg className="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h4" />
              </svg>
            </span>
            <p className="g-serif text-xl font-bold tracking-[-0.01em] text-gink">Nothing ordered yet</p>
            <p className="mx-auto mt-1.5 max-w-[36ch] text-[13px] leading-[1.55] text-gink-64">
              Once you order, it will be here with its status. No need to scan the QR code again.
            </p>
            <Link
              href={menuHref}
              className="g-primary mt-5 inline-flex rounded-full px-4 py-2.5 text-[13px] font-semibold"
            >
              Browse the menu
            </Link>
          </div>
        )}

        {state === 'found' && orders.length > 0 && slug && (
          <div className="space-y-3">
            {sittingBill && sittingBill.lines.length > 0 ? <SittingBillCard bill={sittingBill} variant="bill" /> : null}

            {orders.map((order, index) => (
              <div key={`${order.code}|${order.token}`} className="g-panel px-4 py-4">
                <dl className="text-[13.5px]">
                  <div className="flex items-baseline justify-between py-1.5">
                    <dt className="text-[11px] font-semibold tracking-[0.09em] text-gink-46 uppercase">
                      Order{orders.length > 1 ? ` ${orders.length - index} of ${orders.length}` : ''}
                    </dt>
                    <dd className="tnum text-[15px] font-semibold tracking-[0.12em] text-gink">{order.code}</dd>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-hair py-1.5">
                    <dt className="text-[11px] font-semibold tracking-[0.09em] text-gink-46 uppercase">Placed</dt>
                    <dd className="text-gink-64">{formatPlacedAt(order.placedAt)}</dd>
                  </div>
                </dl>

                {/* The kitchen's own answer, read from the order the token belongs
                    to. It starts as "checking" because the token lives on this
                    phone, not on the server: there is nothing truthful to server-
                    render here, and guessing "placed" would be a claim nobody made. */}
                <GuestLiveStatus slug={slug} code={order.code} token={order.token} className="mt-3.5" />

                <Link
                  href={orderHref(order, slug)}
                  className="g-primary mt-4 flex h-11 items-center justify-center rounded-full text-[13.5px] font-semibold"
                >
                  Track this order
                </Link>
              </div>
            ))}

            <Link
              href={menuHref}
              className="g-quiet flex h-11 items-center justify-center rounded-full text-[13.5px] font-semibold"
            >
              Order something else
            </Link>

            <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-gink-46">
              <span>{orders.length > 1 ? `${orders.length} orders on this phone` : 'Order on this phone'}</span>
              <button
                type="button"
                className="font-semibold text-[var(--g-cta-text)] underline underline-offset-2"
                onClick={() => {
                  forgetLastOrder(browserStorage(), slug);
                  setOrders([]);
                  setState('none');
                }}
              >
                Forget {orders.length > 1 ? 'them' : 'it'}
              </button>
            </div>
          </div>
        )}
      </div>
    </GuestFlow>
  );
}

/**
 * "Today at 8:12 pm", or the date when it was not today.
 *
 * Formatted here rather than on the server because the browser knows the
 * guest's own time zone, and a guest reading "3:42 am" for a meal they ate at
 * dinner is the kind of detail that makes an app feel foreign.
 */
function formatPlacedAt(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return 'earlier';

  const now = new Date();
  const sameDay =
    when.getDate() === now.getDate() &&
    when.getMonth() === now.getMonth() &&
    when.getFullYear() === now.getFullYear();

  const time = when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `Today at ${time}` : `${when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}
