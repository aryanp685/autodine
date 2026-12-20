'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRef } from 'react';
import { DishPhoto } from '@/components/DishPhoto';
import { CashierIcon, CrownMark, SparkLines, UtensilsIcon } from '@/components/GuestDecor';
import { GuestFlow } from '@/components/GuestFlow';
import { SittingBillCard, sittingItemCount } from '@/components/GuestSittingBill';
import type { TableSessionBill } from '@/lib/db/table-session-bill';
import { guestBrandStyle, type GuestBrandState } from '@/lib/branding/guest-theme';
import { PlaceOrderButton } from '@/components/PlaceOrderButton';
import { AttemptToken } from '@/components/AttemptToken';
import { OrderRecoveryBanner } from '@/components/OrderRecoveryBanner';
import { useCart } from '@/components/CartProvider';
import { browserStorage } from '@/lib/guest-orders';
import { buildCartSignature, markPendingOrderSubmitting } from '@/lib/order-recovery';
import { VegMark } from '@/components/ui';
import { formatCounterMoney } from '@/lib/money';
import { priceCart, type MenuItemPrice } from '@/lib/cart-pricing';
import { placeOrderAction } from '@/app/menu/checkout/actions';
import { gstLabel, type GstMode } from '@/lib/pricing';

/**
 * Checkout — warm editorial summary matching reference design.
 * Strictly pay-at-counter: sends order to the kitchen marked payment pending.
 */
export function Checkout({
  brandState,
  slug,
  restaurantName,
  restaurantLogoUrl,
  restaurantTagline,
  tableLabel,
  taxRateBps,
  gstMode = 'off',
  items,
  tableBill,
}: {
  brandState?: GuestBrandState | null;
  slug?: string;
  restaurantName?: string;
  restaurantLogoUrl?: string | null;
  restaurantTagline?: string | null;
  tableLabel?: string | null;
  taxRateBps?: number;
  gstMode?: GstMode;
  items: MenuItemPrice[];
  /** Earlier tickets in this sitting; the counter settles them as one bill. */
  tableBill?: TableSessionBill | null;
}) {
  const paint = guestBrandStyle(brandState);
  const cart = useCart();
  const formRef = useRef<HTMLFormElement>(null);
  const submitGuardRef = useRef(false);
  const cartSignature = buildCartSignature(cart.lines);
  const priced = priceCart(
    cart.lines,
    items,
    gstMode === 'off' ? taxRateBps : { mode: gstMode, rateBps: taxRateBps ?? null },
  );
  const { subtotalPaise, taxablePaise, taxPaise, totalPaise } = priced.totals;
  const regular = gstMode === 'regular';
  const composition = gstMode === 'composition';

  const withSlug = (path: string) => (slug ? `${path}?s=${encodeURIComponent(slug)}` : path);
  const canOrder = cart.ready && priced.lines.length > 0;
  const orderableQty = priced.lines.reduce((sum, line) => sum + line.qty, 0);
  const heroPhoto = priced.lines.find((line) => Boolean(line.img))?.img;

  return (
    <GuestFlow
      style={paint.style}
      brandAttrs={paint.attrs}
      step="pay"
      venue={restaurantName}
      logoUrl={restaurantLogoUrl}
      tagline={restaurantTagline}
      table={tableLabel}
      showTableInHeader={false}
      back={{ href: withSlug('/menu/cart'), label: 'Back to your order' }}
      docked={canOrder}
    >
      {/* Editorial Hero Header with subtle food photo vignette on right */}
      <header className="relative overflow-hidden px-4 pt-5 pb-4">
        {heroPhoto ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 -right-3 h-[168px] w-[52%] max-w-[260px] overflow-hidden rounded-bl-[48px] opacity-90"
          >
            <Image
              src={heroPhoto}
              alt=""
              fill
              sizes="260px"
              className="object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, var(--p-paper) 0%, rgba(253,245,234,0.65) 38%, rgba(253,245,234,0) 80%)',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(0deg, var(--p-paper) 0%, rgba(253,245,234,0) 42%)',
              }}
            />
          </div>
        ) : null}

        <div className="relative max-w-[68%]">
          <div className="g-forest-text mb-1.5 inline-flex items-center">
            <svg viewBox="0 0 28 24" width="30" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <rect x="2" y="5" width="19" height="14" rx="2.5" strokeLinejoin="round" />
              <path d="M5 5l11-2.5L18.5 5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="20.5" cy="15.5" r="5.5" fill="var(--g-forest)" stroke="var(--p-paper)" strokeWidth="1.5" />
              <path d="M18.3 15.5l1.5 1.5 3-3" stroke="white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 className="g-display text-[30px]">Checkout</h1>
          {cart.ready && orderableQty > 0 ? (
            <p className="mt-1 text-[13.5px] font-medium text-gink-80">
              {orderableQty} {orderableQty === 1 ? 'item' : 'items'}
              {restaurantName ? ` · ${restaurantName}` : ''}
            </p>
          ) : null}
          <span
            aria-hidden="true"
            className="mt-2.5 block h-[3px] w-10 rounded-full"
            style={{ backgroundColor: 'var(--brand-primary, var(--g-cta))' }}
          />
          <p className="mt-2.5 text-[13.5px] leading-[1.48] text-gink-80">
            {!cart.ready ? (
              <span role="status">Loading your order…</span>
            ) : orderableQty > 0 ? (
              <>
                Review your order.
                <br />
                Please <strong className="g-accent-text font-semibold">pay at the counter</strong>.
              </>
            ) : (
              'Add a dish from the menu to place an order.'
            )}
          </p>
        </div>
      </header>

      {slug ? (
        <div className="px-4 pb-3">
          <OrderRecoveryBanner
            slug={slug}
            mode="checkout"
            onRetryForm={() => formRef.current?.requestSubmit()}
          />
        </div>
      ) : null}

      <form
        ref={formRef}
        id="co-place-order"
        hidden={!cart.ready}
        action={placeOrderAction}
        className="px-4 pb-8"
        onSubmit={(event) => {
          if (submitGuardRef.current) {
            event.preventDefault();
            return;
          }
          submitGuardRef.current = true;
          window.setTimeout(() => {
            submitGuardRef.current = false;
          }, 8000);
          if (slug) {
            const fd = new FormData(event.currentTarget);
            const attemptToken = String(fd.get('attempt') ?? '').trim();
            const note = String(fd.get('note') ?? '').trim();
            if (attemptToken) {
              markPendingOrderSubmitting(browserStorage(), {
                attemptToken,
                slug,
                lines: cart.lines,
                note,
              });
            }
          }
        }}
      >
        <input type="hidden" name="slug" value={slug ?? ''} />
        <input type="hidden" name="lines" value={JSON.stringify(cart.lines)} />
        <AttemptToken slug={slug} lines={cart.lines} cartSignature={cartSignature} />

        <div className="flex flex-col gap-3.5">
          {/* Unified Order Summary + Bill Breakdown Card */}
          <SittingBillCard bill={tableBill} />

          <section className="g-panel overflow-hidden rounded-[24px]">
            <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2.5">
              <h2 className="g-serif flex items-center gap-2 text-[19px] font-bold text-gink">
                <UtensilsIcon className="size-5" />
                Order Summary
              </h2>
              <span
                className="rounded-full px-3 py-1 text-center text-[12px] font-semibold text-gink-80"
                style={{ backgroundColor: 'var(--g-cta-soft)' }}
              >
                {tableLabel ? `Table ${tableLabel}` : 'Counter order'}
              </span>
            </div>

            <ul className="divide-y divide-hair px-5">
              {priced.lines.map((l) => (
                <li
                  key={`${l.itemId}|${l.variantId ?? ''}|${(l.addonIds ?? []).join(',')}`}
                  className="flex items-center gap-3.5 py-3.5"
                >
                  <DishPhoto
                    src={l.img}
                    name={l.name}
                    size={64}
                    className="size-16 shrink-0 rounded-[14px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <VegMark veg={l.isVeg} />
                      <strong className="min-w-0 break-words leading-snug text-[15px] font-bold text-gink">{l.name}</strong>
                    </div>
                    {l.variantName ? (
                      <p className="mt-0.5 break-words text-[12px] text-gink-64">{l.variantName}</p>
                    ) : null}
                    {l.addonNames && l.addonNames.length > 0 ? (
                      <p className="mt-0.5 break-words text-[11.5px] text-gink-64">
                        + {l.addonNames.join(', ')}
                      </p>
                    ) : null}
                    <p className="g-forest-text tnum mt-1 text-[16px] font-bold">
                      {formatCounterMoney(l.lineTotalPaise)}
                    </p>
                  </div>
                  <span className="tnum shrink-0 text-[15px] font-semibold text-gink-80">
                    × {l.qty}
                  </span>
                </li>
              ))}
              {cart.ready && priced.lines.length === 0 && (
                <li className="py-7 text-center text-[13.5px] text-gink-64">
                  Nothing to order yet —{' '}
                  <Link
                    href={withSlug('/menu')}
                    className="g-accent-text font-semibold underline underline-offset-2"
                  >
                    open the menu
                  </Link>
                  .
                </li>
              )}
            </ul>

            <dl className="border-t border-hair px-5 pt-3 pb-3.5 text-[14px]">
              {tableBill && tableBill.totalPaise > 0 && (
                <div className="flex items-baseline justify-between py-1 text-gink-64">
                  <dt>
                    Already ordered ({sittingItemCount(tableBill)}{' '}
                    {sittingItemCount(tableBill) === 1 ? 'item' : 'items'})
                  </dt>
                  <dd className="tnum font-semibold">{formatCounterMoney(tableBill.totalPaise)}</dd>
                </div>
              )}
              {regular ? (
                <>
                  <div className="flex items-baseline justify-between py-1 text-gink-80">
                    <dt>Taxable value</dt>
                    <dd className="tnum font-semibold text-gink">{formatCounterMoney(taxablePaise)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between py-1 text-gink-80">
                    <dt>{gstLabel(taxRateBps)} included</dt>
                    <dd className="tnum font-semibold text-gink">{formatCounterMoney(taxPaise)}</dd>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-baseline justify-between py-1 text-gink-80">
                    <dt>Subtotal</dt>
                    <dd className="tnum font-semibold text-gink">{formatCounterMoney(subtotalPaise)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between py-1 text-gink-80">
                    <dt>{composition ? 'GST' : taxRateBps == null ? 'Taxes' : `Taxes (${gstLabel(taxRateBps)})`}</dt>
                    <dd className="tnum font-semibold text-gink">
                      {composition ? 'Not charged' : formatCounterMoney(taxPaise)}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            <dl
              className="flex items-baseline justify-between border-t border-hair px-5 py-3.5"
              style={{ backgroundColor: 'var(--g-total-band)' }}
            >
              <dt className="g-serif text-[20px] font-bold text-gink">
                {tableBill && tableBill.totalPaise > 0 ? 'Running bill' : 'Total payable'}
              </dt>
              <dd className="g-forest-text tnum text-[26px] leading-none font-bold">
                {formatCounterMoney(totalPaise + (tableBill?.totalPaise ?? 0))}
              </dd>
            </dl>
            {tableBill && tableBill.totalPaise > 0 && (
              <p
                className="px-5 pb-3 text-[11px] leading-[1.4] text-gink-46"
                style={{ backgroundColor: 'var(--g-total-band)' }}
              >
                This order {formatCounterMoney(totalPaise)} plus{' '}
                {formatCounterMoney(tableBill.totalPaise)} already on your table — settled
                together at the counter.
              </p>
            )}

            {regular || composition ? (
              <p
                className="px-5 pb-3 text-[11px] leading-[1.4] text-gink-46"
                style={{ backgroundColor: 'var(--g-total-band)' }}
              >
                {regular
                  ? 'Prices include GST.'
                  : 'Composition scheme · Bill of Supply (no GST charged).'}
              </p>
            ) : null}
          </section>

          {priced.unavailableIds.length > 0 && (
            <div role="status" className="g-card g-soft px-4 py-2.5 text-[12.5px] leading-[1.45] text-gink-80">
              {priced.unavailableIds.length === 1
                ? 'One dish has sold out since you added it, so it is not in this bill.'
                : `${priced.unavailableIds.length} dishes have sold out since you added them, so they are not in this bill.`}{' '}
              <Link href={withSlug('/menu/cart')} className="g-accent-text font-semibold underline underline-offset-2">
                Review your order
              </Link>
            </div>
          )}

          {priced.missingIds.length > 0 && (
            <div role="status" className="g-card g-soft px-4 py-2.5 text-[12.5px] leading-[1.45] text-gink-80">
              {priced.missingIds.length === 1
                ? 'One dish is no longer on the menu, so it is not in this bill.'
                : `${priced.missingIds.length} dishes are no longer on the menu, so they are not in this bill.`}{' '}
              <Link href={withSlug('/menu/cart')} className="g-accent-text font-semibold underline underline-offset-2">
                Review your order
              </Link>
            </div>
          )}

          {priced.staleVariantIds.length > 0 && (
            <div role="status" className="g-card g-soft px-4 py-2.5 text-[12.5px] leading-[1.45] text-gink-80">
              A selected portion is no longer on the menu — priced at the base menu price.
            </div>
          )}

          {/* Compact optional cooking instructions */}
          <label className="block">
            <span className="mb-2 block px-1 text-sm font-semibold text-gink">Cooking instructions <span className="font-normal text-gink-64">(optional)</span></span>
            <textarea
              name="note"
              rows={2}
              maxLength={300}
              placeholder="E.g. less spicy or no onions"
              className="g-note block w-full resize-none rounded-[18px] border border-hair bg-[var(--g-panel-solid)] px-4 py-2.5 text-base text-gink shadow-g1 placeholder:text-gink-64 focus:border-[var(--g-cta)] focus:outline-none"
            />
          </label>

          {/* Soft Sage "Pay at the Counter" banner card with Cashier icon */}
          <section>
            <h2 className="sr-only">How you will pay</h2>
            <div
              data-co-pay=""
              className="g-sage-card flex items-center gap-3 px-4 py-3.5"
            >
              <span
                aria-hidden="true"
                className="g-serif grid size-9 shrink-0 place-items-center rounded-full text-[16px] font-bold text-white"
                style={{ backgroundColor: 'var(--g-forest)' }}
              >
                i
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block text-[14.5px] font-bold text-gink">
                  At the counter
                </strong>
                <p className="mt-0.5 text-[12px] leading-[1.4] text-gink-64">
                  Cash, UPI or card. Order goes to the kitchen straight away, marked payment pending.
                </p>
              </div>
              <CashierIcon className="hidden size-12 shrink-0 min-[360px]:block" />
            </div>
          </section>

          {/* Primary Orange Pill CTA flanked by celebratory spark ticks */}
          <div className="mt-1 flex items-center justify-center gap-2">
            <SparkLines side="left" className="hidden h-7 w-5 shrink-0 min-[360px]:block" />
            <div className="min-w-0 flex-1">
              <PlaceOrderButton canOrder={canOrder} form="co-place-order" variant="bill" />
            </div>
            <SparkLines side="right" className="hidden h-7 w-5 shrink-0 min-[360px]:block" />
          </div>

          {/* Bottom 3-column micro reassurance row + crown flourish */}
          <div className="mt-1 grid grid-cols-3 divide-x divide-hair text-center text-[11px] font-medium text-gink-64">
            <span className="flex items-center justify-center gap-1 px-1">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" strokeLinejoin="round" />
                <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="truncate">Fast &amp; Safe</span>
            </span>
            <span className="flex items-center justify-center gap-1 px-1">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z" strokeLinejoin="round" />
              </svg>
              <span className="truncate">Great Food</span>
            </span>
            <span className="flex items-center justify-center gap-1 px-1">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <circle cx="12" cy="12" r="8.5" />
                <path d="M9 10h.01M15 10h.01M8.8 14.2a4 4 0 0 0 6.4 0" strokeLinecap="round" />
              </svg>
              <span className="truncate">Visit Again</span>
            </span>
          </div>

          <div aria-hidden="true" className="mt-1 flex items-center justify-center gap-3 opacity-40" style={{ color: 'var(--g-botanical)' }}>
            <span className="h-px w-16 bg-current" />
            <CrownMark className="size-5" />
            <span className="h-px w-16 bg-current" />
          </div>
        </div>

        {/* Sticky bottom checkout bar inside the same form so useFormStatus stays synced */}
        {canOrder && (
          <div data-co-bar="" className="fixed inset-x-0 bottom-0 z-40">
            <div data-flow-chrome="shelf" className="w-full">
              <div className="mx-auto flex w-full max-w-[720px] items-center gap-3 px-3 pt-2.5 pb-2">
                <span className="flex shrink-0 flex-col leading-tight">
                  <span className="text-[10px] font-semibold tracking-[0.08em] text-gink-46 uppercase">
                    Total payable
                  </span>
                  <strong className="g-forest-text tnum text-[18px] font-bold">
                    {formatCounterMoney(totalPaise)}
                  </strong>
                </span>
                <PlaceOrderButton canOrder={canOrder} form="co-place-order" variant="dock" />
              </div>
            </div>
          </div>
        )}
      </form>
    </GuestFlow>
  );
}
