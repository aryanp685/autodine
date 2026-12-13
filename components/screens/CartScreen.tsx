'use client';

import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { DishPhoto } from '@/components/DishPhoto';
import { ClocheSketch } from '@/components/GuestDecor';
import { GuestFlow } from '@/components/GuestFlow';
import { GuestTabs } from '@/components/GuestTabs';
import { OrderRecoveryBanner } from '@/components/OrderRecoveryBanner';
import { SittingBillCard, sittingItemCount } from '@/components/GuestSittingBill';
import type { TableSessionBill } from '@/lib/db/table-session-bill';
import type { GuestVerificationMode } from '@/lib/db/guest-verification-mode';
import { guestBrandStyle, type GuestBrandState } from '@/lib/branding/guest-theme';
import { useCart } from '@/components/CartProvider';
import { inr } from '@/lib/demo-data';
import { VegMark } from '@/components/ui';
import { paiseToRupees } from '@/lib/money';
import { priceCart, type MenuItemPrice } from '@/lib/cart-pricing';
import { gstLabel, type GstMode } from '@/lib/pricing';

function Totals({ subtotalPaise, taxablePaise, taxPaise, totalPaise, taxRateBps, mode = 'off', compact, priorTotalPaise, priorItemCount }: {
  subtotalPaise: number;
  taxablePaise: number;
  taxPaise: number;
  totalPaise: number;
  /** The restaurant's own rate; absent means the bill is priced at a sample. */
  taxRateBps?: number;
  /** Which approved GST mode priced this bill. */
  mode?: GstMode;
  compact?: boolean;
  /**
   * What the sitting already owes from earlier tickets. The counter settles the
   * sitting as one bill, so the headline total must be the two together -- a
   * guest reading only this order's amount would hand over too little.
   */
  priorTotalPaise?: number;
  priorItemCount?: number;
}) {
  const regular = mode === 'regular';
  const composition = mode === 'composition';
  const prior = priorTotalPaise && priorTotalPaise > 0 ? priorTotalPaise : 0;
  const runningTotal = totalPaise + prior;

  return (
    <dl className={compact ? 'text-[13px]' : 'text-[14px]'}>
      {regular ? (
        <>
          <div className="flex items-baseline justify-between py-1.5 text-gink-64">
            <dt>Taxable value</dt>
            <dd className="tnum">{inr(paiseToRupees(taxablePaise))}</dd>
          </div>
          <div className="flex items-baseline justify-between py-1.5 text-gink-64">
            <dt>{gstLabel(taxRateBps)} included</dt>
            <dd className="tnum">{inr(paiseToRupees(taxPaise))}</dd>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between py-1.5 text-gink-64">
            <dt>Subtotal</dt>
            <dd className="tnum">{inr(paiseToRupees(subtotalPaise))}</dd>
          </div>
          <div className="flex items-baseline justify-between py-1.5 text-gink-64">
            <dt>{composition ? 'GST' : taxRateBps == null ? 'Taxes' : `Taxes (${gstLabel(taxRateBps)})`}</dt>
            <dd className="tnum">
              {composition ? 'Not charged' : inr(paiseToRupees(taxPaise))}
            </dd>
          </div>
        </>
      )}
      {prior > 0 && (
        <div className="mt-1 flex items-baseline justify-between py-1.5 text-[14px] text-gink-64">
          <dt>
            Already ordered
            {priorItemCount ? ` (${priorItemCount} ${priorItemCount === 1 ? 'item' : 'items'})` : ''}
          </dt>
          <dd className="tnum">{inr(paiseToRupees(prior))}</dd>
        </div>
      )}
      <div className="mt-2.5 flex items-baseline justify-between border-t border-hair pt-3">
        <dt className="g-serif text-[18px] font-bold text-gink">
          <span>{prior > 0 ? 'Running bill' : 'Total'}</span>{' '}
          <span className="text-[14.5px] font-semibold text-gink-64">
            {prior > 0 ? 'this sitting' : 'payable'}
          </span>
        </dt>
        <dd className="g-forest-text tnum text-[26px] leading-none font-bold">
          {inr(paiseToRupees(prior > 0 ? runningTotal : totalPaise))}
        </dd>
      </div>
      {prior > 0 && (
        <p className="mt-2 text-[11.5px] leading-[1.45] text-gink-46">
          This order {inr(paiseToRupees(totalPaise))} plus{' '}
          {inr(paiseToRupees(prior))} already on your table. The counter settles both together.
        </p>
      )}
      {regular && (
        <p className="mt-2.5 text-[11.5px] leading-[1.45] text-gink-46">
          Prices include GST.
        </p>
      )}
      {composition && (
        <p className="mt-2.5 text-[11.5px] leading-[1.45] text-gink-46">
          Composition scheme · Bill of Supply (no GST charged).
        </p>
      )}
      {!regular && !composition && taxRateBps === undefined && (
        <p className="mt-2.5 text-[11.5px] leading-[1.45] text-gink-46">
          Demo preview — no tax rate configured.
        </p>
      )}
    </dl>
  );
}

/**
 * The cart, priced against the menu the server just read.
 *
 * Names and prices come from `items`, not from the browser: the cart in
 * localStorage holds ids and quantities, so there is no amount there for a
 * customer to change. Anything that has gone missing or sold out since the cart
 * was filled is named rather than quietly dropped -- a dish that vanishes from
 * the bill without a word looks like a mistake.
 */
export function Cart({
  brandState,
  slug,
  restaurantName,
  restaurantLogoUrl,
  restaurantTagline,
  tableLabel,
  taxRateBps,
  gstMode = 'off',
  items,
  placedError,
  placedErrorCode,
  verificationMode,
  throttleNotice,
  tableBill,
}: {
  brandState?: GuestBrandState | null;
  slug?: string;
  restaurantName?: string;
  restaurantLogoUrl?: string | null;
  restaurantTagline?: string | null;
  /** The table a live session confirmed, when there is one. */
  tableLabel?: string | null;
  /** The restaurant's own rate. Without it the bill is priced at a sample. */
  taxRateBps?: number;
  /** The approved GST mode the order RPC will use. Defaults to GST off. */
  gstMode?: GstMode;
  /** The database-confirmed guest workflow for the live scanned card. */
  verificationMode?: GuestVerificationMode;
  /** Card-scoped notice when a scan-only verification attempt was throttled. */
  throttleNotice?: string | null;
  items: MenuItemPrice[];
  /**
   * Why the last attempt to place this order failed, in the action's own words.
   *
   * The message used to float in a fixed banner over the top of the page, on
   * top of the guest's header, and repeated its own headline: "Could not place
   * that order. / We could not place that order. Please try again." A guest
   * reads that and has no idea whether the cart survived. It sits in the page
   * now, under the heading it belongs to, and says what happened to the cart.
   */
  placedError?: string;
  /**
   * The five-character class of the failure (a SQLSTATE or a PostgREST code).
   *
   * It is not the database's shape and it is not a secret: it says WHICH kind of
   * refusal this was. Without it, an unclassified failure is a sentence a guest
   * can only screenshot, and the next person has no way to tell a busy
   * connection from a missing column.
   */
  placedErrorCode?: string;
  /**
   * What this sitting has already ordered, read with the guest's own session
   * token on the server. Null when there is no open sitting or nothing has been
   * placed yet -- the cards simply do not render.
   */
  tableBill?: TableSessionBill | null;
}) {
  const paint = guestBrandStyle(brandState);
  const cart = useCart();
  const reduce = useReducedMotion();
  const motionOn = !reduce;

  const withSlug = (path: string) => (slug ? `${path}?s=${encodeURIComponent(slug)}` : path);
  const verificationHint = verificationMode === 'code'
    ? 'Table code required at checkout'
    : verificationMode === 'scan' || verificationMode === 'scan_confirm'
      ? 'Scan the table QR again to verify before ordering'
      : verificationMode === 'unknown'
        ? 'Table verification is unavailable. Please order with staff.'
        : null;
  const priced = priceCart(
    cart.lines,
    items,
    gstMode === 'off' ? taxRateBps : { mode: gstMode, rateBps: taxRateBps ?? null }
  );
  const { subtotalPaise, taxablePaise, taxPaise, totalPaise } = priced.totals;

  const dropped = priced.missingIds.length + priced.unavailableIds.length;

  /**
   * How many dishes will actually be ordered.
   *
   * Not `cart.count`: that counts what the browser remembers, and a dish that
   * sold out overnight is still remembered. The header said "3 items" over a
   * bill for one, which is the kind of small disagreement that makes a guest
   * stop trusting the total.
   */
  const orderableQty = priced.lines.reduce((sum, line) => sum + line.qty, 0);

  /* The restaurant, and how much is in the order -- but only once the browser
     has been read. Before that the count is a zero we do not believe, and a
     header reading "Maddi · 0 items" over a cart that is about to appear is
     the same lie as an empty-cart screen. */
  const headerMeta = [
    restaurantName ?? 'Your order',
    cart.ready && orderableQty > 0
      ? `${orderableQty} ${orderableQty === 1 ? 'item' : 'items'}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <GuestFlow
      step="cart"
      style={paint.style}
      brandAttrs={paint.attrs}
      venue={restaurantName}
      logoUrl={restaurantLogoUrl}
      tagline={restaurantTagline}
      table={tableLabel}
      showTableInHeader={false}
      back={{ href: withSlug('/menu'), label: 'Back to the menu' }}
      headerRight={
        cart.ready && cart.lines.length > 0 ? (
          <button
            type="button"
            onClick={() => cart.clear()}
            className="g-accent-text inline-flex items-center gap-1.5 rounded-full border border-hair bg-[var(--g-panel-solid)] px-3 py-1.5 text-[12px] font-semibold shadow-xs transition hover:bg-[var(--g-cta-soft)] active:scale-95"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <path d="M4 7h16M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M10 11v5M14 11v5" strokeLinecap="round" />
            </svg>
            Clear Cart
          </button>
        ) : undefined
      }
      dock={
        priced.lines.length > 0 ? (
          <motion.div
            key="cart-dock"
            data-cart-dock=""
            className="flex w-full items-center"
            initial={motionOn ? { y: 20, opacity: 0 } : false}
            animate={motionOn ? { y: 0, opacity: 1 } : undefined}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
          >
            <Link
              href={withSlug('/menu/checkout')}
              className="g-primary flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full px-6 text-[15px] font-bold tracking-[-0.005em] transition-transform duration-150 active:scale-[0.98]"
            >
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <rect x="3" y="5.5" width="18" height="13" rx="2.5" strokeLinejoin="round" />
                <path d="M3 10h18M7 14.5h3" strokeLinecap="round" />
              </svg>
              <span>Continue to checkout</span>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          </motion.div>
        ) : null
      }
      tabs={<GuestTabs slug={slug} active="cart" />}
    >
      <header className="relative overflow-hidden px-4 pt-5 pb-3">
        <ClocheSketch className="absolute -right-2 -bottom-1 w-28 opacity-55 sm:w-36" />
        <div className="relative flex items-start gap-3">
          <div className="g-forest-text relative mt-0.5 grid size-10 shrink-0 place-items-center">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 5h2.4l2.4 9.6h9.2L19.8 8H6.5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="9.6" cy="18.6" r="1.5" fill="currentColor" stroke="none" />
              <circle cx="16.6" cy="18.6" r="1.5" fill="currentColor" stroke="none" />
            </svg>
            {cart.ready && orderableQty > 0 ? (
              <span className="g-accent-bg tnum absolute -top-1 -right-1 grid h-[19px] min-w-[19px] place-items-center rounded-full px-1 text-[10.5px] leading-none font-bold ring-2 ring-[var(--p-paper)]">
                {orderableQty}
              </span>
            ) : null}
          </div>
          <div className="min-w-0 flex-1 pr-14">
            <h1 className="g-display text-[29px]">Your Cart</h1>
            <p className="mt-0.5 text-[13px] text-gink-64">
              Review your order before checkout
            </p>
            <p className="mt-0.5 text-[11.5px] font-medium text-gink-46">
              {headerMeta}
              {tableLabel ? ` · Table ${tableLabel}` : ''}
            </p>
          </div>
        </div>
        {verificationHint && priced.lines.length > 0 ? (
          <p className="g-accent-soft relative mt-2.5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold">
            <span aria-hidden="true" className="g-accent-bg size-1.5 shrink-0 rounded-full" />
            {verificationHint}
          </p>
        ) : null}
      </header>

      {throttleNotice ? (
        <div role="status" data-throttle-note="" className="g-card mx-3.5 mt-2.5 rounded-[16px] px-3.5 py-2.5">
          <p className="text-[10.5px] font-semibold tracking-[0.1em] text-gink-46 uppercase">Table check paused</p>
          <p className="mt-1 text-[13px] leading-[1.45] text-gink">{throttleNotice}</p>
        </div>
      ) : null}

      {slug && !placedError ? (
        <div className="px-4 pb-2">
          <OrderRecoveryBanner slug={slug} mode="summary" />
        </div>
      ) : null}

      {placedError ? (
        <div className="px-4 pb-2">
          {slug ? (
            <div className="mb-2">
              <OrderRecoveryBanner
                slug={slug}
                placedError={placedError}
                placedErrorCode={placedErrorCode}
                mode="summary"
              />
            </div>
          ) : null}
          <div
            role="alert"
            data-place-error=""
            className="g-panel border-[color-mix(in_oklab,var(--alert)_32%,transparent)] px-4 py-3"
          >
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[color-mix(in_oklab,var(--alert)_14%,white)] text-[12px] font-semibold text-[var(--alert)]"
              >
                !
              </span>
              <div className="min-w-0">
                <strong className="block text-[13px] font-semibold text-gink">
                  That order was not placed
                </strong>
                <p className="mt-0.5 text-[12.5px] leading-[1.55] text-gink-64">{placedError}</p>
                {/* The one thing a guest actually wants to know at this point.
                    Nothing was charged, and the cart is still here -- saying it
                    turns a dead end back into a decision. */}
                <p className="mt-1 text-[11.5px] leading-[1.5] text-gink-46">
                  Nothing has been charged, and your cart is still here.
                </p>
                {placedErrorCode ? (
                  <p className="mt-1 text-[10.5px] leading-[1.45] text-gink-46">
                    Reference {placedErrorCode} — quote this to staff if it happens again.
                  </p>
                ) : null}

              </div>
              <Link
                href={withSlug('/menu/cart')}
                aria-label="Dismiss this message"
                className="relative ml-auto -mr-1 grid size-7 shrink-0 place-items-center rounded-full before:absolute before:-inset-2 before:rounded-full before:content-[''] text-gink-46 transition hover:bg-gink-07 hover:text-gink"
              >
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <div className="px-4 pb-8">
        <div className="flex flex-col gap-2.5">
          {/* The server renders an empty cart because it cannot read
              localStorage. Showing that emptiness for a moment over a cart
              that is not empty reads as the order having been lost. */}
          {!cart.ready ? (
            <div className="g-card px-4 py-8 text-center text-[13.5px] text-gink-46">
              Loading your order…
            </div>
          ) : (
            <>
              {/* Lines settle in and leave honestly: removing a dish slides it
                  away and the rest close the gap, instead of the whole list
                  snapping to a new shape under the guest's thumb. */}
              <AnimatePresence initial={false}>
                {priced.lines.map((l, index) => (
                  // Keyed by portion too. Keying by item alone collapsed a
                  // half and a full plate of the same dish onto one React
                  // element, so changing one quantity re-rendered the other.
                  <motion.div
                    key={`${l.itemId}|${l.variantId ?? ''}|${(l.addonIds ?? []).join(',')}`}
                    layout={motionOn ? 'position' : undefined}
                    initial={motionOn ? { opacity: 0, y: 16 } : false}
                    animate={motionOn ? { opacity: 1, y: 0 } : undefined}
                    exit={motionOn ? { opacity: 0, x: -22, transition: { duration: 0.22 } } : undefined}
                    transition={{
                      default: {
                        type: 'spring',
                        stiffness: 340,
                        damping: 32,
                        delay: motionOn ? Math.min(index * 0.06, 0.3) : 0,
                      },
                      // Closing the gap when a line leaves must not inherit the
                      // entrance stagger -- the rows above are already home.
                      layout: { type: 'spring', stiffness: 380, damping: 34 },
                    }}
                    className="g-card flex gap-3 p-3"
                  >
                  <DishPhoto src={l.img} name={l.name} size={78} className="size-[78px] shrink-0 rounded-[16px]" />

                  <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <VegMark veg={l.isVeg} />
                          <strong className="truncate text-[15.5px] font-bold text-gink">{l.name}</strong>
                        </div>
                        {l.variantName ? (
                          <div className="mt-0.5 truncate text-[12px] text-gink-64">{l.variantName}</div>
                        ) : null}
                        {l.addonNames && l.addonNames.length > 0 ? (
                          <div className="mt-0.5 truncate text-[11.5px] text-gink-64">
                            + {l.addonNames.join(', ')}
                            {l.addonPaise ? ` (${inr(paiseToRupees(l.addonPaise))})` : ''}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => cart.remove(l.itemId, l.variantId, l.addonIds)}
                        aria-label={`Remove ${l.name} from your order`}
                        className="grid size-6 shrink-0 place-items-center rounded-full bg-gink-07 text-[14px] leading-none text-gink-64 transition hover:bg-[var(--alert)]/12 hover:text-[var(--alert)] active:scale-90"
                      >
                        ×
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                        <span className="g-forest-text tnum text-[17px] font-bold">
                          {inr(paiseToRupees(l.lineTotalPaise))}
                        </span>
                        {l.qty > 1 ? (
                          <span className="tnum text-[11.5px] font-normal text-gink-46">
                            {inr(paiseToRupees(l.unitPricePaise))} each
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center overflow-hidden rounded-full border border-hair-strong bg-[var(--g-panel-solid)] shadow-xs">
                        <button
                          type="button"
                          onClick={() => cart.setQty(l.itemId, l.qty - 1, l.variantId, l.addonIds)}
                          aria-label={`Decrease ${l.name}`}
                          className="relative grid h-8 w-8 place-items-center text-[16px] font-medium text-gink-80 transition hover:bg-gink-07 active:scale-90"
                        >
                          −
                        </button>
                        <motion.span
                          key={l.qty}
                          className="tnum inline-block min-w-6 text-center text-[13.5px] font-bold text-gink"
                          initial={motionOn ? { scale: 1.25 } : false}
                          animate={motionOn ? { scale: 1 } : undefined}
                          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                        >
                          {l.qty}
                        </motion.span>
                        <button
                          type="button"
                          onClick={() => cart.setQty(l.itemId, l.qty + 1, l.variantId, l.addonIds)}
                          aria-label={`Increase ${l.name}`}
                          className="relative grid h-8 w-8 place-items-center text-[16px] font-medium text-gink-80 transition hover:bg-gink-07 active:scale-90"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {cart.lines.length === 0 && (
                <div className="g-card px-5 py-10 text-center">
                  <p className="text-[15px] font-semibold text-gink">Your cart is empty</p>
                  <Link
                    href={withSlug('/menu')}
                    className="g-primary mt-4 inline-flex rounded-full px-5 py-2.5 text-[13px] font-semibold"
                  >
                    Open the menu
                  </Link>
                </div>
              )}

              {/* Warnings are not errors: nothing is broken and nothing needs
                  undoing, the menu simply moved under a cart that was filled
                  yesterday. So they are a quiet paper card with one action, not
                  a red banner. */}
              {dropped > 0 && (
                <div className="g-card g-soft px-4 py-3">
                  <p className="text-[13px] leading-[1.5] text-gink-80">
                    {dropped === 1 ? 'One dish is' : `${dropped} dishes are`} no longer available, so{' '}
                    {dropped === 1 ? 'it is' : 'they are'} not on the bill.
                  </p>
                  {/* Without this the notice was permanent: the ids stayed in
                      localStorage, so every visit re-read the same dead lines
                      and re-printed the same warning. */}
                  <button
                    type="button"
                    data-cart-notice-action=""
                    onClick={() => cart.removeItems([...priced.missingIds, ...priced.unavailableIds])}
                    className="mt-1.5 text-[12.5px] font-semibold text-[var(--g-cta-text)] underline underline-offset-2"
                  >
                    Remove {dropped === 1 ? 'it' : 'them'} from my cart
                  </button>
                </div>
              )}

              {/*
                A portion that no longer exists is kept and priced at the menu
                price rather than dropped -- losing the line would lose the
                sale over a menu edit. But the guest has to be told, because
                they chose a cheaper portion and are now being billed the
                dearer one.
              */}
              {/* An add-on the restaurant has since removed is not charged.
                  Saying so is the difference between a bill the guest can
                  check and one they have to take on trust. */}
              {priced.staleAddonIds.length > 0 && (
                <div className="g-card g-soft px-4 py-3 text-[13px] leading-[1.5] text-gink-80">
                  {priced.staleAddonIds.length === 1
                    ? 'One add-on you picked is'
                    : `${priced.staleAddonIds.length} add-ons you picked are`}{' '}
                  no longer on the menu, so {priced.staleAddonIds.length === 1 ? 'it is' : 'they are'}{' '}
                  not on the bill.
                </div>
              )}

              {priced.staleVariantIds.length > 0 && (
                <div className="g-card g-soft px-4 py-3 text-[13px] leading-[1.5] text-gink-80">
                  The portion you picked for{' '}
                  {priced.staleVariantIds.length === 1 ? 'one dish is' : 'some dishes is'} no
                  longer on the menu, so {priced.staleVariantIds.length === 1 ? 'it is' : 'they are'}{' '}
                  priced at the menu price. Please check the bill before paying.
                </div>
              )}
            </>
          )}
        </div>

        {/* The bill, inline. It used to be a second column on a wide screen and
            a card under the lines on a phone, which meant two layouts to keep
            agreeing; one card that reads the same at every width is the version
            a guest can actually check. */}
        {/* A bill of zeroes is not a bill -- and the `|| !cart.ready` that used
            to gate this section drew exactly that under "Loading your order":
            every guest's first paint of the cart was Subtotal Rs 0 / Total Rs 0
            for a cart the browser had not read yet. It renders now only when
            there is a real, priced bill to show: the empty state and the
            loading state each explain themselves above. */}
        <SittingBillCard bill={tableBill} />

        {cart.ready && priced.lines.length > 0 ? (
        <>
          <motion.section
            className="g-panel mt-4 rounded-[22px] px-5 py-4"
            initial={motionOn ? { opacity: 0, y: 16 } : false}
            whileInView={motionOn ? { opacity: 1, y: 0 } : undefined}
            viewport={{ once: true, margin: '-32px 0px' }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <h2 className="g-serif mb-2.5 flex items-center gap-2 text-[19px] font-bold capitalize text-gink">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <rect x="5" y="3.5" width="14" height="17" rx="2" strokeLinejoin="round" />
                <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" strokeLinecap="round" />
              </svg>
              Bill summary
            </h2>
            <Totals
              subtotalPaise={subtotalPaise}
              taxablePaise={taxablePaise}
              taxPaise={taxPaise}
              totalPaise={totalPaise}
              taxRateBps={taxRateBps}
              mode={gstMode}
              priorTotalPaise={tableBill?.totalPaise}
              priorItemCount={tableBill ? sittingItemCount(tableBill) : undefined}
            />
          </motion.section>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-gink-46">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" strokeLinejoin="round" />
              <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Pay at the counter · Cash, UPI or card
          </p>
        </>
        ) : null}
      </div>
    </GuestFlow>
  );
}
