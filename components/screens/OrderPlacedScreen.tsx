import Image from 'next/image';
import Link from 'next/link';
import { inr } from '@/lib/demo-data';
import { paiseToRupees } from '@/lib/money';
import { FadeUp, PopIn, SpringUp } from '@/components/MotionBits';
import { GuestOrderEditor } from '@/components/screens/GuestOrderEditor';
import { OrderMoreLink } from '@/components/OrderMoreLink';
import { GuestFlow } from '@/components/GuestFlow';
import { ReorderOffer } from '@/components/ReorderOffer';
import { CopyCodeButton } from '@/components/CopyCodeButton';
import {
  AccentSwoosh,
  ChefHatIcon,
  ClocheSketch,
  CrownMark,
  SparkLines,
  UtensilsIcon,
} from '@/components/GuestDecor';
import { guestBrandStyle, type GuestBrandState } from '@/lib/branding/guest-theme';
import { OrderStatusRefresh } from '@/components/OrderStatusRefresh';
import type { TableSessionBill } from '@/lib/db/table-session-bill';
import { CallWaiterButton } from '@/components/CallWaiterButton';
import { GoogleReviewInvite } from '@/components/GoogleReviewInvite';
import { GUEST_CHANGE_WINDOW_MS, type OrderScreenData } from '@/lib/db/order-screen';

/**
 * Why the guest cannot change this order any more, in their own words.
 *
 * Returning a sentence rather than a boolean matters: a screen that silently
 * drops the buttons leaves the guest tapping a dead bill and guessing.
 */
function lockedReason(data: OrderScreenData): string {
  if (data.prepStatus === 'cancelled') {
    return 'This order was cancelled, so it cannot be changed here.';
  }
  if (data.paymentStatus !== 'pending') {
    // Money has changed hands, so the order is closed to edits here. Returning
    // '' left the guest looking at a locked bill with no explanation at all.
    return data.paymentStatus === 'paid'
      ? 'This order has been paid, so it cannot be changed here. Please ask the staff if something is wrong.'
      : 'This order has a payment against it, so it cannot be changed here. Please ask the staff if something is wrong.';
  }
  if (data.prepStatus !== 'new') {
    return 'The kitchen has started on this order, so it cannot be changed here. Please ask the staff.';
  }

  const placed = new Date(data.placedAt).getTime();
  if (!Number.isNaN(placed) && Date.now() - placed > GUEST_CHANGE_WINDOW_MS) {
    return 'Orders can only be changed in the first ten minutes, and this one is older. Please ask the staff.';
  }

  return '';
}

const PREP_LABEL: Record<string, string> = {
  new: 'Sent to the kitchen',
  preparing: 'Being cooked',
  ready: 'Ready to serve',
  served: 'Served',
  cancelled: 'Cancelled',
};

/**
 * The four states a ticket actually moves through, in the order it moves.
 *
 * Read straight from `prepStatus`, which the kitchen board writes. This is not
 * a decorative progress bar: every mark on it corresponds to a state the
 * database holds, and the guest can compare it with what is on the table.
 *
 * `preparing` used to be called "cooking" on the board and "preparing" here;
 * one product, one word.
 */
const PREP_STEPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'new', label: 'Sent to the kitchen' },
  { key: 'preparing', label: 'Being cooked' },
  { key: 'ready', label: 'Ready to serve' },
  { key: 'served', label: 'Served' },
];

function formatPlacedTime(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(date);
  } catch {
    return null;
  }
}

function StepGlyph({ stepKey }: { stepKey: string }) {
  if (stepKey === 'preparing') {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M5 11h14v5.5A3.5 3.5 0 0 1 15.5 20h-7A3.5 3.5 0 0 1 5 16.5V11Z" fill="currentColor" fillOpacity="0.18" strokeLinejoin="round" />
        <path d="M3.5 11h17M9 7.5c0-1 .6-1.4.6-2.3M12 7.5c0-1 .6-1.4.6-2.3M15 7.5c0-1 .6-1.4.6-2.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (stepKey === 'ready') {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <circle cx="12" cy="7.5" r="1.2" />
        <path d="M5 16a7 7 0 0 1 14 0" strokeLinecap="round" />
        <path d="M3.5 18.2h17" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function OrderTrack({ prepStatus, placedTime }: { prepStatus: string; placedTime: string | null }) {
  const currentIndex = PREP_STEPS.findIndex((step) => step.key === prepStatus);
  if (currentIndex < 0) return null;

  const progressPct = (currentIndex / (PREP_STEPS.length - 1)) * 100;

  return (
    <div className="relative mt-4">
      {/* Horizontal rail behind the 4 circular status nodes */}
      <div
        aria-hidden="true"
        className="absolute top-[19px] right-[12.5%] left-[12.5%] h-[2.5px] rounded-full bg-gink-12"
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${progressPct}%`,
            backgroundColor: 'var(--brand-primary, var(--g-cta))',
          }}
        />
      </div>

      <ol
        data-placed-track=""
        aria-label="Kitchen progress"
        className="relative grid grid-cols-4 gap-1 text-center"
      >
        {PREP_STEPS.map((step, index) => {
          const state = index < currentIndex ? 'done' : index === currentIndex ? 'now' : 'todo';
          return (
            <li
              key={step.key}
              data-placed-step={state}
              className="flex min-w-0 flex-col items-center"
            >
              <span
                aria-hidden="true"
                className="grid size-10 shrink-0 place-items-center rounded-full transition-all"
                style={
                  state === 'done'
                    ? {
                        backgroundColor: 'var(--brand-primary, var(--g-cta))',
                        color: '#ffffff',
                      }
                    : state === 'now'
                      ? {
                          backgroundColor: 'var(--g-panel-solid)',
                          color: 'var(--brand-primary, var(--g-cta))',
                          border: '2px solid var(--brand-primary, var(--g-cta))',
                          boxShadow: '0 0 0 4px var(--g-cta-soft)',
                        }
                      : {
                          backgroundColor: '#eceae6',
                          color: '#6d6b66',
                        }
                }
              >
                <StepGlyph stepKey={step.key} />
              </span>
              <span
                className={[
                  'mt-2 px-0.5 text-[10.5px] leading-[1.25] sm:text-[11.5px]',
                  state === 'now' || state === 'done'
                    ? 'font-bold text-gink'
                    : 'font-medium text-gink-64',
                ].join(' ')}
              >
                {step.label}
                {index === currentIndex ? <span className="sr-only"> — where it is now</span> : null}
              </span>
              {index === 0 && placedTime ? (
                <span className="tnum mt-0.5 text-[9.5px] text-gink-46 uppercase">
                  {placedTime}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * The sentence under the bill while it is still unpaid: what the kitchen is
 * doing, and nothing about money. How the bill gets paid is the job of the
 * sentences around it (see counterPayment), because saying both here and there
 * is how a served guest ended up reading "at the counter" twice in one breath.
 *
 * "The kitchen has your order already and is starting on it now" was printed in
 * every unpaid state -- including once the food had arrived. A guest reading
 * that next to "Served" is being told that the meal on their table has not
 * begun. The sentence now follows the same prep status the tracker above it
 * draws, so the two cannot contradict each other.
 */
function unpaidNextStep(
  prepStatus: string,
  tableLabel: string | null,
  awaitingConfirmation: boolean,
): string {
  switch (prepStatus) {
    case 'preparing':
      return 'The kitchen is cooking this now.';
    case 'ready':
      return tableLabel
        ? 'This is ready — it is on its way to your table.'
        : 'This is ready for pickup.';
    case 'served':
      return 'This has been served.';
    default:
      // A held order is not cooking and must not say it is: the notice above
      // already says the table is waiting to be confirmed, and "starting on it
      // now" next to it would be the exact lie that notice exists to prevent.
      return awaitingConfirmation
        ? 'The kitchen starts once the table is confirmed.'
        : 'The kitchen has your order and is starting on it now.';
  }
}

/**
 * How an unpaid bill gets paid, phrased once per screen.
 *
 * A served guest is asked to settle; everyone else is asked to pay.
 */
function counterPayment(prepStatus: string): string {
  if (prepStatus === 'served') {
    return 'Please settle the bill at the counter before you leave.';
  }
  return 'Pay at the counter before you leave.';
}

/**
 * Confirmation, and the only screen that tells the diner what happens next.
 *
 * It says plainly how the bill gets paid: at the counter, in as many words.
 * Online payment is gone from customer ordering, so there is no card button
 * to wait for and nothing here pretends otherwise.
 */
export function OrderPlacedScreen({
  brandState,
  data,
  token,
  slug,
  canCallWaiter = false,
  cartClearing = false,
  sittingBill = null,
}: {
  brandState?: GuestBrandState | null;
  data: OrderScreenData | null;
  /** The guest's credential from the URL. Absent on a stale or hand-typed link. */
  token?: string;
  /** Which restaurant, for the UPI panel's server call. */
  slug?: string;
  /** Only a current verified table session may request a waiter. */
  canCallWaiter?: boolean;
  /** The just-placed cart must finish clearing before the next-round CTA navigates. */
  cartClearing?: boolean;
  /** The sitting's running bill, so a follow-up ticket does not hide the first. */
  sittingBill?: TableSessionBill | null;
}) {
  const paint = guestBrandStyle(brandState);
  if (!data) {
    return (
      <div
        data-flow-root=""
        style={paint.style} {...paint.attrs}
        className="mx-auto min-h-dvh w-full max-w-[560px] px-5 py-16 text-gink"
      >
        <p className="g-eyebrow">Order</p>
        <h1 className="g-display mt-2">Order not found</h1>
        <p className="mt-3 text-[14.5px] leading-[1.55] text-gink-64">
          We could not find that order. It may have been closed, or the link may be
          incomplete.
        </p>
        {/* The slug is carried through when we have one. A bare /menu is
            not "the menu" against a configured database -- it is the
            "open this from your table" page, which is a dead end for
            somebody whose order has just failed to load. */}
        <Link
          href={slug ? `/menu?s=${encodeURIComponent(slug)}` : '/menu'}
          className="g-primary mt-6 inline-flex rounded-full px-4 py-2.5 text-[13px] font-semibold"
        >
          Back to the menu
        </Link>
      </div>
    );
  }

  const prepLabel = PREP_LABEL[data.prepStatus] ?? data.prepStatus;
  const placedTime = formatPlacedTime(data.placedAt);
  const cancelled = data.prepStatus === 'cancelled';
  const menuHref = slug ? `/menu?s=${encodeURIComponent(slug)}` : '/menu';
  const isTrackable = !cancelled && PREP_STEPS.some((s) => s.key === data.prepStatus);

  return (
    <GuestFlow
      step="placed"
      style={paint.style}
      brandAttrs={paint.attrs}
      venue={data.restaurantName}
      logoUrl={data.restaurantLogoUrl}
      tagline={data.restaurantTagline}
      table={data.tableLabel}
      showTableInHeader={false}
      hideVisibleSteps
      back={{ href: menuHref, label: 'Back to the menu' }}
      dock={
        <SpringUp className="w-full">
          <div className="flex flex-col items-center gap-2">
            {canCallWaiter && data.tableLabel ? <CallWaiterButton /> : null}
            <OrderMoreLink href={menuHref} waitForEmptyCart={cartClearing} />
          </div>
        </SpringUp>
      }
    >
      {/* Centered Celebration Hero matching reference */}
      <header className="relative overflow-hidden px-4 pt-6 pb-5 text-center">
        <ClocheSketch className="absolute top-6 -left-6 w-28 opacity-45 sm:w-36" />

        <div className="relative flex flex-col items-center">
          <div className="relative inline-flex items-center justify-center">
            <PopIn>
              <span
                data-placed-mark={cancelled ? 'void' : 'ok'}
                aria-hidden="true"
                className="grid size-[74px] place-items-center rounded-full"
                style={{
                  backgroundColor: cancelled ? 'rgba(180, 35, 24, 0.12)' : 'var(--g-ok-soft)',
                }}
              >
                <span
                  className="grid size-[54px] place-items-center rounded-full text-white shadow-sm"
                  style={{
                    backgroundColor: cancelled ? 'var(--alert)' : 'var(--g-ok)',
                  }}
                >
                  {cancelled ? (
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.6">
                      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3">
                      <path d="M4.5 12.5l5 5L19.5 7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
              </span>
            </PopIn>
            {!cancelled ? (
              <SparkLines side="right" className="absolute -top-0.5 -right-7 h-8 w-6" />
            ) : null}
          </div>

          <FadeUp delay={0.08}>
            <h1 className="g-display mt-3 text-[32px] sm:text-[36px]">
              {cancelled ? 'Order Cancelled' : 'Order Placed!'}
            </h1>
          </FadeUp>

          <FadeUp delay={0.14}>
            <p className="mt-1 text-[14.5px] font-medium text-gink-64">
              {cancelled
                ? 'Nothing is being cooked · nothing is owed'
                : data.awaitingConfirmation
                  ? 'Waiting for the table to be confirmed'
                  : 'Thank you for your order'}
            </p>
          </FadeUp>

          <FadeUp delay={0.2}>
            <div
              aria-label="Order reference"
              className="mt-3.5 inline-flex items-center gap-2 rounded-full px-4 py-1.5"
              style={{ backgroundColor: 'var(--g-cta-soft)' }}
            >
              <span className="text-[13px] font-semibold text-gink-80">Order ID</span>
              <strong className="tnum text-[13.5px] font-bold tracking-[0.04em] text-gink">
                #{data.code}
              </strong>
              <CopyCodeButton code={data.code} />
            </div>
          </FadeUp>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] text-gink-46">
            <span data-server-id={data.id} title={`Server Order ID: ${data.id}`} className="tnum">
              Server ID {data.id.slice(0, 8).toUpperCase()}
            </span>
            {!cancelled ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[var(--g-ok)]">Server confirmed</span>
              </>
            ) : null}
          </div>

          {!cancelled ? (
            <FadeUp delay={0.24}>
              <p className="mx-auto mt-3 max-w-[34ch] text-[13px] leading-[1.48] text-gink-80">
                {data.awaitingConfirmation
                  ? `${data.restaurantName} · waiting for the table to be confirmed.`
                  : data.prepStatus === 'served'
                    ? `${data.restaurantName} · ${prepLabel}.`
                    : `Your order has been sent to the kitchen. It will be ready shortly.`}
              </p>
              <AccentSwoosh className="mx-auto mt-1.5 w-28" />
            </FadeUp>
          ) : null}

          {data.awaitingConfirmation && !cancelled ? (
            <p
              role="status"
              className="mt-3.5 w-full rounded-[16px] border border-[color-mix(in_oklab,var(--g-cta)_28%,transparent)] bg-[var(--g-cta-soft)] px-4 py-2.5 text-left text-[12.5px] leading-[1.45] text-gink-80"
            >
              <strong className="font-semibold text-gink">Waiting for the restaurant.</strong>{' '}
              Staff confirm each visit once before cooking starts.
            </p>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-3.5 px-4 pb-8">
        {/* Horizontal 4-step Order Tracking Card with • Live badge */}
        {cancelled ? (
          <div className="g-panel rounded-[22px] px-5 py-4 text-center text-[13px] leading-[1.5] text-gink-64">
            Nothing is being cooked and nothing is owed.
          </div>
        ) : isTrackable ? (
          <section className="g-panel rounded-[22px] px-4 py-4 sm:px-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="g-serif flex items-center gap-2 text-[18px] font-bold text-gink">
                <ChefHatIcon className="size-5" />
                Order Tracking
              </h2>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-bold"
                style={{
                  backgroundColor: 'var(--g-ok-soft)',
                  color: 'var(--g-ok)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="g-live-dot size-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--g-ok)' }}
                />
                Live
              </span>
            </div>

            <OrderTrack prepStatus={data.prepStatus} placedTime={placedTime} />

            {slug && token ? (
              <div className="mt-2.5 flex justify-center">
                <OrderStatusRefresh
                  slug={slug}
                  code={data.code}
                  token={token}
                  status={data.prepStatus}
                  awaitingConfirmation={data.awaitingConfirmation}
                  paymentStatus={data.paymentStatus}
                />
              </div>
            ) : null}
          </section>
        ) : (
          slug && token ? (
            <div className="flex justify-center">
              <OrderStatusRefresh
                slug={slug}
                code={data.code}
                token={token}
                status={data.prepStatus}
                awaitingConfirmation={data.awaitingConfirmation}
                paymentStatus={data.paymentStatus}
              />
            </div>
          ) : null
        )}

        {/* Unified Order Summary + Bill Card */}
        <section className="g-panel rounded-[22px] px-5 py-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="g-serif flex items-center gap-2 text-[18px] font-bold text-gink">
              <UtensilsIcon className="size-5" />
              Bill
            </h2>
            <span
              className="rounded-full px-3 py-1 text-[12px] font-semibold text-gink-80"
              style={{ backgroundColor: 'var(--g-chip-bg)' }}
            >
              {data.tableLabel ? `Table ${data.tableLabel}` : 'Counter order'}
            </span>
          </div>

          <GuestOrderEditor
            orderId={data.id}
            token={token ?? ''}
            lines={data.lines}
            canEdit={Boolean(token) && data.canGuestChange}
            lockedReason={
              token
                ? lockedReason(data)
                : 'Open this order from the link given after ordering to make changes.'
            }
            subtotalPaise={data.subtotalPaise}
          />

          <dl className="mt-3 border-t border-hair pt-2.5 text-[13px]">
            <div className="flex items-baseline justify-between py-0.5 text-gink-64">
              <dt>Subtotal</dt>
              <dd className="tnum">{inr(paiseToRupees(data.subtotalPaise))}</dd>
            </div>
            <div className="flex items-baseline justify-between py-0.5 text-gink-64">
              <dt>Taxes</dt>
              <dd className="tnum">{inr(paiseToRupees(data.taxPaise))}</dd>
            </div>
            <div className="mt-2 flex items-baseline justify-between border-t border-hair pt-2.5">
              <dt className="g-serif text-[16px] font-bold text-gink">Total</dt>
              <dd className="g-forest-text tnum text-[24px] leading-none font-bold">
                {inr(paiseToRupees(data.totalPaise))}
              </dd>
            </div>
          </dl>

          {/* A sitting's second ticket is not a second bill: the counter settles
              every ticket together, so the guest sees the running total here
              rather than a number that looks like their first order was lost. */}
          {sittingBill && sittingBill.totalPaise > data.totalPaise ? (
            <Link
              href={slug ? `/menu/orders?s=${encodeURIComponent(slug)}` : '/menu/orders'}
              className="mt-2.5 flex items-baseline justify-between rounded-2xl px-3 py-2.5 text-[12.5px] font-semibold text-gink-80"
              style={{ backgroundColor: 'var(--g-chip-bg)' }}
            >
              <span>This sitting, all tickets together</span>
              <span className="g-forest-text tnum text-[15px] font-bold">
                {inr(paiseToRupees(sittingBill.totalPaise))}
              </span>
            </Link>
          ) : null}

          {cancelled ? (
            <p className="mt-2.5 text-[11.5px] font-semibold leading-[1.45] text-gink">
              This order was cancelled, so nothing is being cooked and nothing is owed.
            </p>
          ) : data.paymentStatus === 'pending' ? (
            <p className="mt-2.5 text-[11.5px] leading-[1.45] text-gink-46">
              <strong className="font-semibold text-gink">{counterPayment(data.prepStatus)}</strong>{' '}
              {unpaidNextStep(data.prepStatus, data.tableLabel, data.awaitingConfirmation)}
            </p>
          ) : (
            <p
              className="mt-2.5 text-[12px] font-semibold leading-[1.45]"
              style={{ color: 'var(--g-ok)' }}
            >
              Paid. Thank you.
            </p>
          )}
        </section>

        {data.customerNote ? (
          <div className="g-card rounded-[18px] px-4 py-3 text-[13px] leading-[1.45] text-gink-64">
            <strong className="font-semibold text-gink">Note:</strong> {data.customerNote}
          </div>
        ) : null}

        <ReorderOffer slug={slug} enabled={!cancelled} />

        {/* Deep Forest-Green "Enjoy your meal!" banner card matching reference */}
        {!cancelled ? (
          <div className="g-forest-banner relative overflow-hidden rounded-[20px] px-5 py-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[34%] max-w-[160px] overflow-hidden opacity-85"
            >
              <Image
                src="/img/dishes/butter-chicken.jpg"
                alt=""
                fill
                sizes="160px"
                className="object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(19,36,25,0.08) 0%, rgba(19,36,25,0.68) 65%, var(--g-forest) 100%)',
                }}
              />
            </div>

            <CrownMark
              className="pointer-events-none absolute top-1/2 right-4 size-12 -translate-y-1/2 text-white opacity-10"
            />

            <div className="relative pl-[22%] text-center sm:pl-0">
              <p className="g-serif m-0 text-[20px] leading-tight font-bold text-white sm:text-[22px]">
                Enjoy your meal!
              </p>
              <p className="m-0 mt-0.5 text-[12px] text-white/80">
                Good Food. Great Mood.
              </p>
              <AccentSwoosh className="mx-auto mt-1.5 w-20" />
            </div>
          </div>
        ) : null}
      </div>

      {!cancelled && data.paymentStatus === 'paid' && data.googleReviewUrl ? (
        <GoogleReviewInvite
          orderId={data.id}
          restaurantName={data.restaurantName}
          reviewUrl={data.googleReviewUrl}
          guestToken={token ?? ''}
        />
      ) : null}
    </GuestFlow>
  );
}
