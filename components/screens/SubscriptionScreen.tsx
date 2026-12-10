'use client';

/**
 * The owner's subscription.
 *
 * WHAT THIS SCREEN HAS TO GET RIGHT
 *
 * It is the page an owner reads when something has gone wrong with their
 * money, which is the worst moment to be vague. So it says, in this order:
 * is the account working, what does it cost, when does it end, and what
 * happens then. It never says "active" about a plan nobody has paid for, and
 * it never shows a Buy button that cannot work without also saying why.
 *
 * HOW IT IS LAID OUT
 *
 *   the plate   one warm card: plan, status pill, the sentence that explains
 *               the state, and -- for a trial -- a thin rule from the day it
 *               began to the day it stops, so "how long have I got" is one
 *               glance rather than a date to work out. The facts that matter
 *               (price, paid-through date, outlets, writing) sit beside it.
 *   the plans   three cards, priced from the server catalog, with what each
 *               plan actually switches on. The current one is marked, not
 *               disabled, so it reads as a comparison and not a form.
 *   the ledger  payments (with receipts) and subscription history, side by
 *               side on a wide screen and stacked on a phone.
 *   the exit    cancellation, in place, asked once with the date and what
 *               stays.
 *
 * THREE STATES THAT LOOK ALIKE
 *
 *   trial running     everything works, and it stops on a date
 *   period ending     everything works, and it stops on a date
 *   payment failed    everything works, and it stops on a date
 *
 * All three are the same sentence with a different cause, and the cause is
 * printed. Only one of them is the owner's doing.
 *
 * Nothing here invents a price: every figure comes from the server's catalog.
 * Nothing here can switch a paid plan on: the action refuses while no payment
 * provider is configured, and the database refuses it from an authenticated
 * caller regardless.
 */

import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { Card, Notice, OwnerPage, PageHead, Panel, Tag, btn } from '@/components/owner/chrome';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { SubmitButton } from '@/components/owner/SubmitButton';
import { formatBillMoney } from '@/lib/bill';
import { planName } from '@/lib/billing/catalog';
import { PROVIDER_UNAVAILABLE_MESSAGE } from '@/lib/billing/provider';
import { PLANS, capabilitiesFor } from '@/lib/plans';
import { TRIAL_DAYS } from '@/lib/trial';
import {
  choosePlanAction,
  requestCancellationAction,
  retryPaymentAction,
  withdrawCancellationAction,
  type SubscriptionActionResult,
} from '@/lib/billing/actions';
import type { SubscriptionScreenData, SubscriptionState } from '@/lib/db/subscription-screen';
import type { OutletBar } from '@/lib/outlets';

/** How many outlets a plan includes, in the shopkeeper's words. */
function planOutlets(outlets: number | null): string {
  if (outlets === null) return 'Unlimited outlets';
  return `${outlets} ${outlets === 1 ? 'outlet' : 'outlets'}`;
}

function when(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date);
}

function whenWithTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** The one line that explains the state, read directly under the heading. */
function statusLine(data: SubscriptionScreenData): string {
  const state = data.state;
  if (!state) return 'The subscription for this account has not been set up yet.';

  if (state.expired) {
    return 'This subscription has ended. Every outlet, menu, order and report is still here and still readable — nothing has been deleted. Choose a plan to start writing again.';
  }
  if (state.pastDue) {
    const paidThrough = state.period.expiresAt ? when(state.period.expiresAt) : 'the end of the paid period';
    return `The last payment did not go through. Everything keeps working until ${paidThrough}. To continue, the owner must complete a new one-time checkout; there is no automatic retry or charge.`;
  }
  if (state.status === 'cancel_requested') {
    return state.cancellation?.effectiveAt
      ? `Cancellation requested. Everything keeps working until ${when(state.cancellation.effectiveAt)}.`
      : 'Cancellation requested. Everything keeps working until the end of the period.';
  }
  if (state.trial.running) {
    return `The Professional plan, free until ${when(state.trial.endsAt)}. Every feature is switched on.`;
  }
  if (state.plan !== 'trial') {
    return state.period.expiresAt
      ? `${planName(state.plan)} · paid until ${when(state.period.expiresAt)}.`
      : `${planName(state.plan)} · no paid-through date recorded yet.`;
  }
  return 'No plan is active on this account.';
}

/** The short status word, in the pill. Same words the page has always used. */
function statusWord(state: SubscriptionState | null): string {
  if (!state) return 'Not set up';
  if (state.expired) return 'Subscription ended';
  if (state.pastDue) return 'Payment failed';
  if (state.cancellation?.confirmed) return 'Cancelled';
  if (state.status === 'cancel_requested') return 'Cancellation requested';
  if (state.trial.running) return 'Free trial running';
  return 'Active';
}

type PlateTone = 'live' | 'due' | 'neutral';

function statusTone(state: SubscriptionState | null): PlateTone {
  if (!state) return 'neutral';
  if (state.expired || state.pastDue) return 'due';
  if (state.status === 'cancel_requested') return 'due';
  return 'live';
}

/**
 * The sentence at display size. It carries the human truth ("12 days left",
 * "Nothing has been deleted"); the quieter line beneath carries the detail, so
 * the same fact is never said twice in the same voice.
 */
function headline(state: SubscriptionState | null): string {
  if (!state) return 'No plan yet';
  if (state.expired) return 'Nothing has been deleted';
  if (state.pastDue) return 'Everything still works';
  if (state.cancellation?.confirmed) return 'Subscription cancelled';
  if (state.status === 'cancel_requested') {
    return state.cancellation?.effectiveAt
      ? `Ending ${when(state.cancellation.effectiveAt)}`
      : 'Ending at the close of the period';
  }
  if (state.trial.running) {
    const days = state.trial.daysRemaining;
    return days === 1 ? '1 day left on the trial' : `${days} days left on the trial`;
  }
  if (state.plan !== 'trial') return `${planName(state.plan)} plan`;
  return 'No plan yet';
}

/** Trial span in whole days, or null when the dates do not make a span. */
function trialSpan(state: SubscriptionState): { total: number; left: number; pct: number } | null {
  if (!state.trial.startedAt || !state.trial.endsAt) return null;
  const start = new Date(state.trial.startedAt).getTime();
  const end = new Date(state.trial.endsAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const total = Math.max(1, Math.round((end - start) / 86_400_000));
  const left = Math.max(0, Math.min(total, state.trial.daysRemaining));
  return { total, left, pct: Math.round((left / total) * 100) };
}

/**
 * The one plan the catalog marks as recommended. Read from the approved plan
 * list rather than pinned here, so the badge cannot outlive the decision.
 */
const RECOMMENDED = new Set(PLANS.filter((plan) => plan.recommended).map((plan) => plan.id));

/** A payment's status, in words an owner reads rather than the enum. */
function paymentWord(status: string): string {
  switch (status) {
    case 'succeeded':
      return 'Paid';
    case 'failed':
      return 'Failed';
    case 'pending':
      return 'Pending';
    case 'refunded':
      return 'Refunded';
    default:
      return status;
  }
}

export function SubscriptionScreen({
  data,
  outlet,
  requestedPlan = null,
}: {
  data: SubscriptionScreenData;
  outlet: OutletBar | null;
  requestedPlan?: string | null;
}) {
  const [flash, setFlash] = useState<SubscriptionActionResult | null>(null);
  // Cancellation is the one action on this screen that changes the bill, so it
  // is asked once -- in place, with the date and what stays -- instead of
  // firing on the first press of a ghost button (components/screens/
  // SubscriptionScreen.cancel.test.tsx holds this).
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const state = data.state;
  // The subscription routes admit owners and managers. Plan changes, cancellation
  // and payment retries are owner-only; each Server Action repeats that check,
  // and the cancellation RPC independently enforces it in the database.
  const isOwner = data.role === 'owner';
  const selectedPlan = data.catalog.some((plan) => plan.id === requestedPlan) ? requestedPlan : null;
  // The day access would end if the owner cancelled now: the end of the paid
  // period for a plan, the last day of the trial for a trial.
  const cancelEndsAt =
    state?.period.expiresAt ?? (state?.plan === 'trial' ? state.trial.endsAt : null);

  async function run(action: () => Promise<SubscriptionActionResult>) {
    setFlash(null);
    const result = await action();
    setFlash(result);
    if (result.ok && result.checkoutUrl) {
      window.location.assign(result.checkoutUrl);
    }
  }

  return (
    <OwnerPage active="subscription" outlet={outlet} wide>
      <OpsSurface>
        <PageHead
          kicker="Account · subscription"
          title="Subscription"
          actions={
            <a className={btn('ghost', 'sm')} href="#plans">
              Compare plans
            </a>
          }
        />

        {/* Where you are on the page: a long page should never need scrolling
            just to find out what it holds. */}
        <nav aria-label="Subscription sections" className="mb-5 overflow-x-auto">
          <ul className="inline-flex items-center gap-1.5 rounded-full border border-hair bg-card p-1.5 shadow-[var(--p-shadow-1)]">
            {[
              ['overview', 'Overview'],
              ['plans', 'Plans'],
              ['payments', 'Payments'],
              ['history', 'History'],
              ['ending', 'Ending'],
            ].map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="inline-flex h-8 items-center rounded-full px-3.5 text-[12.5px] font-medium whitespace-nowrap text-gink-64 transition-colors duration-150 outline-none hover:bg-[var(--p-accent-soft)] hover:text-[var(--p-accent-strong)] focus-visible:ring-2 focus-visible:ring-[var(--p-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--p-card)]"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div id="overview" className="scroll-mt-28">
          {/* The state of the account, before anything else on the page. */}
          <StatusPlate
            data={data}
            isOwner={isOwner}
            onRetry={() => run(retryPaymentAction)}
            onWithdraw={() => run(withdrawCancellationAction)}
          />
        </div>

        {/* No provider: say it once, plainly, in the place an owner looks for a
            Buy button. This is not an error state; it is the current truth. */}
        {data.providerMode === null ? (
          <div className="mt-4">
            <Notice tone="plain" label="Online payment is not switched on">
              {state?.trial.running
                ? PROVIDER_UNAVAILABLE_MESSAGE
                : 'Online checkout is not available, so a plan cannot be changed or paid for from this page. No automatic charge is made. Write to us if you need help with your account.'}
            </Notice>
          </div>
        ) : data.providerMode === 'sandbox' ? (
          <div className="mt-4">
            <Notice tone="plain" label="Billing sandbox · rehearsal only">
              Checkout is running in sandbox mode. It cannot collect real money or renew a plan automatically.
            </Notice>
          </div>
        ) : null}

        {flash ? (
          <div className="mt-4">
            <Notice tone={flash.ok ? 'live' : 'plain'} label={flash.ok ? 'Done' : 'Not now'}>
              {flash.message}
            </Notice>
          </div>
        ) : null}

        <section id="plans" className="mt-9 scroll-mt-28" aria-label="Choose a plan">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.016em]">Choose a plan</h2>
              <p className="mt-1 text-[12.5px] text-gink-64">
                Monthly, per account. Each period needs a separate one-time checkout; there is no automatic renewal.
              </p>
            </div>
            <p className="text-[11.5px] text-gink-46">
              {!state
                ? 'No plan is running yet'
                : state.expired
                  ? `Last plan: ${planName(state.plan)}`
                  : state.trial.running
                    ? 'On the free trial'
                    : `This account runs ${planName(state.plan)}`}
            </p>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.catalog.map((plan) => {
              const current = Boolean(state && !state.expired && state.plan === plan.id);
              const selected = selectedPlan === plan.id;
              const recommended = RECOMMENDED.has(plan.id);
              const features = capabilitiesFor(plan.id).filter((capability) => capability.state === 'live');
              return (
                <Card
                  key={plan.id}
                  lift
                  data-selected-plan={selected ? 'true' : 'false'}
                  className={[
                    'flex h-full min-w-0 flex-col p-5',
                    current || selected || recommended
                      ? 'border-[var(--p-accent)] shadow-[var(--p-shadow-2)]'
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-[13.5px] font-semibold tracking-[-0.012em]">{plan.name}</h3>
                    {current ? (
                      <Tag tone="live">Current</Tag>
                    ) : selected ? (
                      <Tag tone="work">Selected</Tag>
                    ) : recommended ? (
                      <Tag tone="work">Recommended</Tag>
                    ) : null}
                  </div>

                  <p className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-display text-[clamp(1.6rem,2.4vw,2rem)] leading-none font-semibold tracking-[-0.04em] tabular-nums">
                      {formatBillMoney(plan.paise)}
                    </span>
                    <span className="text-[12.5px] text-gink-46">/ month</span>
                  </p>

                  <p className="mt-2 text-[12.5px] font-medium">{planOutlets(plan.outlets)}</p>
                  <p className="mt-0.5 text-[12.5px] leading-[1.55] text-gink-64">{plan.fit}</p>

                  <ul className="mt-4 space-y-1.5 border-t border-hair pt-4 text-[12.5px] leading-[1.5] text-gink-64">
                    {features.map((feature) => (
                      <li key={feature.id} className="flex gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-[6px] h-[5px] w-[5px] shrink-0 rounded-full bg-[var(--p-accent)]"
                        />
                        <span>{feature.label}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-5">
                    {current ? (
                      <div>
                        <p className="flex h-9 items-center text-[12.5px] font-medium">
                          On this plan
                        </p>
                        <p className="-mt-1 text-[11.5px] text-gink-46">
                          {state?.status === 'cancel_requested'
                            ? `Ends ${when(state.cancellation?.effectiveAt)}`
                            : `Paid through ${when(state?.period.expiresAt)}`}
                        </p>
                      </div>
                    ) : !isOwner ? (
                      <p className="flex h-9 items-center text-[12.5px] text-gink-46">
                        Owner only
                      </p>
                    ) : data.providerMode === null ? (
                      <p className="flex h-9 items-center text-[12.5px] text-gink-46">
                        Checkout unavailable
                      </p>
                    ) : (
                      <SubmitButton
                        tone={recommended ? 'solid' : 'ghost'}
                        pendingLabel="Opening checkout…"
                        onClick={() => run(() => choosePlanAction(plan.id))}
                      >
                        {selected
                          ? `Continue with ${plan.name}`
                          : state?.expired || state?.plan === 'trial'
                            ? `Choose ${plan.name}`
                            : `Switch to ${plan.name}`}
                      </SubmitButton>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          <p className="mt-3 max-w-[74ch] text-[12.5px] leading-[1.6] text-gink-64">
            Switching to a smaller plan is allowed at any time and deletes nothing. If the account
            already has more outlets than the smaller plan includes, creation stops at that number
            and every existing outlet keeps working.
          </p>
        </section>

        <div className="mt-9 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section id="payments" className="scroll-mt-28" aria-label="Payment history">
            <Panel title="Payments" bodyClassName="p-0">
              {data.payments.length === 0 ? (
                <div className="px-5 py-6">
                  <p className="text-[13.5px] font-medium">No payments yet</p>
                  <p className="mt-1.5 max-w-[52ch] text-[12.5px] leading-[1.6] text-gink-64">
                    Nothing has been charged. Payments and their receipts appear here once a
                    payment provider is switched on.
                  </p>
                </div>
              ) : (
                <ul>
                  {data.payments.map((payment) => (
                    <li
                      key={payment.id}
                      className="grid gap-x-4 gap-y-2 border-b border-hair px-5 py-4 last:border-0 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] sm:items-start"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13px] font-medium">{payment.planLabel}</p>
                          <Tag
                            tone={
                              payment.status === 'succeeded'
                                ? 'live'
                                : payment.status === 'failed'
                                  ? 'due'
                                  : 'neutral'
                            }
                          >
                            {paymentWord(payment.status)}
                          </Tag>
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-gink-46">
                          {whenWithTime(payment.paidAt)}
                        </p>
                        {payment.periodStart ? (
                          <p className="mt-1 text-[12.5px] text-gink-64">
                            {when(payment.periodStart)} – {when(payment.periodEnd)}
                          </p>
                        ) : null}
                        {payment.failureReason ? (
                          <p className="mt-1.5 max-w-[46ch] text-[12.5px] leading-[1.55] text-gink-64">
                            {payment.failureReason}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
                        <p className="text-[13.5px] font-semibold tabular-nums">
                          {formatBillMoney(payment.amountPaise)}
                        </p>
                        {payment.receiptId && payment.receipt ? (
                          <Link
                            className="text-[12.5px] text-[var(--p-accent-strong)] underline decoration-[var(--p-line-strong)] underline-offset-2 hover:decoration-[var(--p-accent)]"
                            href={`/dashboard/subscription/receipt/${payment.receiptId}`}
                          >
                            Receipt {payment.receipt}
                          </Link>
                        ) : (
                          <span className="text-[12.5px] text-gink-46">No receipt</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </section>

          <section id="history" className="scroll-mt-28" aria-label="Subscription history">
            <Panel title="History" bodyClassName="p-0">
              {data.history.length === 0 ? (
                <div className="px-5 py-6">
                  <p className="text-[13.5px] font-medium">Nothing has changed yet</p>
                  <p className="mt-1.5 text-[12.5px] leading-[1.6] text-gink-64">
                    Trial activation, plan changes, payments, cancellations and expiries are listed
                    here.
                  </p>
                </div>
              ) : (
                <ol>
                  {data.history.map((event) => (
                    <li
                      key={event.id}
                      className="relative border-b border-hair px-5 py-3.5 pl-10 last:border-0"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute top-[19px] left-5 h-[7px] w-[7px] rounded-full bg-[var(--p-accent)] ring-[3px] ring-[var(--p-accent-soft)]"
                      />
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                        <p className="text-[13px] font-medium">{historyTitle(event.kind, event)}</p>
                        <p className="text-[11.5px] text-gink-46">
                          {whenWithTime(event.occurredAt)}
                        </p>
                      </div>
                      {event.note ? (
                        <p className="mt-1 text-[12.5px] leading-[1.55] text-gink-64">{event.note}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </section>
        </div>

        <section id="ending" className="mt-9 scroll-mt-28" aria-label="Cancellation">
          <Panel
            title="Ending the subscription"
            bodyClassName="px-5 py-5"
            meta={state?.expired || state?.readOnly ? undefined : 'Ends access at the paid-through date'}
          >
            <p className="max-w-[70ch] text-[12.5px] leading-[1.6] text-gink-64">
              Cancellation records that the plan should end at the paid-through date. There is no
              automatic recurring charge to stop. It does not close the account, and it does not
              delete an outlet, an order, a menu or a table: on the effective date every outlet
              becomes read-only and every row stays readable.
            </p>
            {!isOwner ? (
              <p className="mt-4 text-[12.5px] leading-[1.6] text-gink-64">
                Only an owner of this account can change or cancel the plan. You can see everything
                about it here.
              </p>
            ) : state?.cancellation ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <p className="text-[13px]">
                  {state.cancellation.confirmed ? 'Cancelled' : 'Cancellation requested'} ·
                  effective {when(state.cancellation.effectiveAt)}
                </p>
                {!state.cancellation.confirmed ? (
                  <SubmitButton
                    tone="ghost"
                    pendingLabel="Withdrawing…"
                    onClick={() => run(withdrawCancellationAction)}
                  >
                    Keep my subscription
                  </SubmitButton>
                ) : null}
              </div>
            ) : state?.expired || state?.readOnly ? (
              <p className="mt-4 text-[13px] leading-[1.6]">
                Nothing is running on this account, so there is nothing to cancel. Choose a plan
                above to start again.
              </p>
            ) : confirmingCancel ? (
              <div
                className="mt-4 rounded-[var(--p-r-block)] border border-hair-strong bg-accent-soft/60 p-4"
                role="group"
                aria-label="Confirm cancellation"
              >
                <p className="text-[13.5px] font-medium">
                  End the subscription on {when(cancelEndsAt)}?
                </p>
                <ul className="mt-2 space-y-1 text-[12.5px] leading-[1.6] text-gink-64">
                  <li>No further charges after that date.</li>
                  <li>Every outlet becomes read-only; every order, menu and table stays readable.</li>
                  <li>Nothing is deleted. Choosing a plan again switches writing back on.</li>
                </ul>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <SubmitButton
                    tone="danger"
                    pendingLabel="Requesting…"
                    onClick={() => {
                      setConfirmingCancel(false);
                      void run(requestCancellationAction);
                    }}
                  >
                    Yes, end it on {when(cancelEndsAt)}
                  </SubmitButton>
                  <SubmitButton
                    tone="solid"
                    pendingLabel="Keeping…"
                    onClick={() => setConfirmingCancel(false)}
                  >
                    Keep my subscription
                  </SubmitButton>
                </div>
              </div>
            ) : (
              <div className="mt-4">
                <SubmitButton
                  tone="ghost"
                  pendingLabel="Opening…"
                  aria-expanded={confirmingCancel}
                  onClick={() => setConfirmingCancel(true)}
                >
                  Request cancellation
                </SubmitButton>
              </div>
            )}
          </Panel>
        </section>
      </OpsSurface>
    </OwnerPage>
  );
}

/**
 * The focal point: what the account is, whether it works, and how long it has.
 *
 * The trial gets a real span -- two dates and a thin rule between them -- so a
 * half-finished trial looks half finished instead of reading as one of five
 * equal dates on the page.
 */
function StatusPlate({
  data,
  isOwner,
  onRetry,
  onWithdraw,
}: {
  data: SubscriptionScreenData;
  isOwner: boolean;
  onRetry: () => void;
  onWithdraw: () => void;
}) {
  const state = data.state;
  const span = state?.trial.running ? trialSpan(state) : null;
  const tone = statusTone(state);

  return (
    <Card className="relative overflow-hidden">
      <span
        aria-hidden="true"
        className={[
          'absolute inset-x-0 top-0 h-[3px]',
          tone === 'due' ? 'bg-[var(--p-due)]' : 'bg-[var(--p-accent)]',
        ].join(' ')}
      />

      <div className="grid gap-6 px-5 pt-6 pb-5 sm:px-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Tag tone={tone}>{statusWord(state)}</Tag>
            {state && !state.expired ? (
              <span className="text-[11.5px] tracking-[0.02em] text-gink-46">
                {state.canWrite ? 'Answering orders and saving changes' : 'Read-only'}
              </span>
            ) : null}
          </div>

          <h2 className="mt-3 font-display text-[clamp(1.5rem,2.8vw,2.05rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-balance">
            {headline(state)}
          </h2>

          <p className="mt-2.5 max-w-[62ch] text-[13px] leading-[1.65] text-gink-64">
            {statusLine(data)}
          </p>

          {state?.pastDue && state.lastPayment?.failureReason ? (
            <p className="mt-2 max-w-[62ch] text-[12.5px] leading-[1.6] text-[var(--p-due)]">
              {state.lastPayment.failureReason}
            </p>
          ) : null}

          {span && state ? (
            <div className="mt-5 max-w-[420px]">
              <div className="flex items-baseline justify-between gap-3 text-[11.5px] text-gink-46">
                <span>Started {when(state.trial.startedAt)}</span>
                <span className="tabular-nums">
                  {span.left} of {span.total} days left
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Free trial progress"
                aria-valuemin={0}
                aria-valuemax={span.total}
                aria-valuenow={span.left}
                aria-valuetext={`${span.left} of ${span.total} trial days left`}
                className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--p-ink-07)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--p-accent)] transition-[width] duration-500 ease-[var(--o-ease)] motion-reduce:transition-none"
                  style={{ width: `${span.pct}%` }}
                />
              </div>
              <p className="mt-2 text-[11.5px] text-gink-46">
                Ends {when(state.trial.endsAt)} · move to a plan whenever you like
              </p>
            </div>
          ) : state && state.plan !== 'trial' && state.period.startedAt && state.period.expiresAt ? (
            <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12.5px] text-gink-46">
              <span>Paid from {when(state.period.startedAt)}</span>
              <span aria-hidden="true">–</span>
              <span>{when(state.period.expiresAt)}</span>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {state?.pastDue ? (
              !isOwner ? (
                <p className="text-[12.5px] leading-[1.6] text-gink-64">
                  Only an owner of this account can start a new checkout.
                </p>
              ) : data.providerMode !== null ? (
                <SubmitButton tone="solid" pendingLabel="Opening checkout…" onClick={onRetry}>
                  Start a new checkout
                </SubmitButton>
              ) : null
            ) : state?.status === 'cancel_requested' ? (
              isOwner ? (
                <SubmitButton
                  tone="ghost"
                  pendingLabel="Withdrawing…"
                  onClick={onWithdraw}
                >
                  Keep my subscription
                </SubmitButton>
              ) : (
                <p className="text-[12.5px] leading-[1.6] text-gink-64">
                  Only an owner of this account can withdraw a cancellation request.
                </p>
              )
            ) : state?.expired || !state ? (
              isOwner ? (
                <a className={btn('solid', 'sm')} href="#plans">
                  Choose a plan
                </a>
              ) : null
            ) : state.trial.running && isOwner ? (
              <a className={btn('solid', 'sm')} href="#plans">
                Pick a plan
              </a>
            ) : null}
          </div>
        </div>

        <div className="self-start rounded-[var(--p-r-block)] bg-[var(--p-paper-deep)] px-4 py-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Fact label="Price">
              {state?.pricePaise != null ? (
                <>
                  {formatBillMoney(state.pricePaise)}{' '}
                  <span className="text-[11.5px] font-normal text-gink-46">/ month</span>
                </>
              ) : (
                'Free'
              )}
            </Fact>
            <Fact
              label={
                state?.plan === 'trial' ? 'Trial ends' : state?.expired ? 'Ended' : 'Paid until'
              }
            >
              {state?.plan === 'trial' ? when(state.trial.endsAt) : when(state?.period.expiresAt)}
            </Fact>
            <Fact label="Writing">
              {state?.canWrite ? 'Allowed' : 'Read-only until a plan is active'}
            </Fact>
          </dl>

          {/* The outlet allowance as a gauge, not just a number: it is the one
              plan limit an owner is likely to run into this month. */}
          {state && state.outlets.unlimited ? (
            <div className="mt-4 border-t border-hair pt-3">
              <div className="flex items-baseline justify-between gap-3 text-[11.5px] text-gink-46">
                <span>Outlets in use</span>
                <span className="tabular-nums">{state.outlets.used} · unlimited</span>
              </div>
              <p className="mt-1.5 text-[11.5px] text-gink-46">
                This plan has no outlet limit.
              </p>
            </div>
          ) : state && state.outlets.limit ? (
            <div className="mt-4 border-t border-hair pt-3">
              <div className="flex items-baseline justify-between gap-3 text-[11.5px] text-gink-46">
                <span>Outlets in use</span>
                <span className="tabular-nums">
                  {state.outlets.used} of {state.outlets.limit}
                </span>
              </div>
              <div
                role="meter"
                aria-label="Outlet allowance used"
                aria-valuemin={0}
                aria-valuemax={state.outlets.limit}
                aria-valuenow={state.outlets.used}
                className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--p-ink-07)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--p-accent)]"
                  style={{
                    width: `${Math.min(100, Math.round((state.outlets.used / state.outlets.limit) * 100))}%`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-[11.5px] text-gink-46">
                {state.outlets.remaining != null && state.outlets.remaining > 0
                  ? `${state.outlets.remaining} more can be added on this plan`
                  : 'Every outlet on this plan is in use'}
              </p>
            </div>
          ) : null}

          {state?.lastPayment ? (
            <p className="mt-3 border-t border-hair pt-3 text-[11.5px] leading-[1.5] text-gink-64">
              Last payment {formatBillMoney(state.lastPayment.amountPaise)} on{' '}
              {when(state.lastPayment.paidAt)}
              {state.lastPayment.receipt ? ` · ${state.lastPayment.receipt}` : ''}
            </p>
          ) : null}

          <a
            href="/dashboard/settings"
            className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--p-accent-strong)] underline decoration-[var(--p-line-strong)] underline-offset-2 hover:decoration-[var(--p-accent)]"
          >
            Manage outlets in Settings
          </a>
        </div>
      </div>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="m-0 text-[10px] font-bold tracking-[0.14em] text-gink-46 uppercase">
        {label}
      </dt>
      <dd className="m-0 mt-1 text-[13.5px] leading-[1.35] font-semibold tracking-[-0.008em] tabular-nums">
        {children}
      </dd>
    </div>
  );
}

/** One line of history, in the owner's words rather than an enum's. */
function historyTitle(
  kind: string,
  event: {
    fromPlan?: string | null;
    toPlan?: string | null;
    amountPaise?: number | null;
    actor?: string;
    note?: string | null;
  },
): string {
  const money = event.amountPaise ? ` · ${formatBillMoney(event.amountPaise)}` : '';
  switch (kind) {
    case 'trial_granted':
      return 'Trial started';
    case 'trial_denied':
      return 'Trial not available';
    case 'trial_extended':
      return `Trial extended to ${TRIAL_DAYS} days`;
    case 'plan_changed':
      return `Plan changed${event.fromPlan ? ` from ${planName(event.fromPlan)}` : ''} to ${planName(event.toPlan)}`;
    case 'renewed':
      return `Renewed${event.toPlan ? ` on ${planName(event.toPlan)}` : ''}${money}`;
    case 'payment_succeeded':
      return `Payment received${money}`;
    case 'payment_failed':
      return `Payment failed${money}`;
    case 'cancellation_requested':
      return 'Cancellation requested';
    case 'cancellation_withdrawn':
      return 'Cancellation withdrawn';
    case 'cancellation_confirmed':
      return 'Cancellation confirmed';
    case 'expired':
      return 'Subscription ended';
    case 'provider_unavailable':
      return 'Payment provider not available';
    default:
      return kind;
  }
}
