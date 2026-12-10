/**
 * The choose-a-plan screen an owner meets the day the trial ends.
 *
 * Swagat Warmth, the same as sign-in: cream page, one card, the forest panel
 * with the waiter illustration beside it on a desktop. One decision here —
 * which plan to continue on — and the facts on the card are the catalog's:
 * the same PLANS the pricing page renders, no invented promises.
 *
 * Choosing a plan hands the owner to the subscription screen, which owns the
 * provider checkout. This screen never claims a payment was taken.
 */

'use client';

import Link from 'next/link';
import { useState } from 'react';

import { AuthShell, authButtonClass } from '@/components/AuthShell';
import { AuthPendingBar } from '@/components/auth/AuthPendingBar';
import { BrandMark } from '@/components/BrandMark';
import { BILLING, PLANS } from '@/lib/plans';

export function ChoosePlanScreen({
  restaurantName,
  plan,
  daysRemaining,
  isOwner,
  providerMode,
}: {
  restaurantName: string;
  plan: string;
  daysRemaining: number;
  isOwner: boolean;
  providerMode: 'live' | 'sandbox' | null;
}) {
  const [busyPlan, setBusyPlan] = useState<string | null>(null);

  async function choose(planId: string) {
    setBusyPlan(planId);
    // Hand the decision to the subscription screen, where the checkout lives.
    window.location.href = `/dashboard/subscription?plan=${encodeURIComponent(planId)}#plans`;
  }

  const ended = daysRemaining <= 0;

  return (
    <AuthShell
      sceneLabel={`${restaurantName} plan selection`}
      tagline={{ line1: 'Grow Your Kitchen', line2: 'At Your Own Pace' }}
      eyebrow={`${restaurantName} · Continue`}
      title={ended ? `Your ${BILLING.trialDays} free days are complete` : 'Choose how you want to continue'}
      lede={
        !isOwner
          ? 'Your workspace is read-only after the trial. Only the account owner can choose or activate a plan; ask them to review the options below.'
          : ended
            ? 'Your menu, tables and orders are saved — nothing was deleted while you decided. Choose a plan when paid checkout is available.'
            : `Your free run of everything ends in ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'}. Review the monthly plans for after your ${BILLING.trialDays}-day trial.`
      }
      action={undefined}
      showFooterLegal
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0" data-choose-plans>
        {PLANS.map((p) => {
          const featured = p.id === plan;
          const busy = busyPlan === p.id;
          const cardClass = `group w-full rounded-2xl border px-4 py-4 text-left transition-[border-color,background-color,transform,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            featured
              ? 'border-[var(--auth-accent)]/55 bg-[var(--auth-accent)]/[0.06]'
              : 'border-hair bg-white/70'
          }`;
          const cardContent = (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--auth-heading)]">
                  {p.name}
                  {featured ? (
                    <span className="ml-2 align-middle text-[10px] font-semibold tracking-[0.1em] text-[var(--auth-accent-ink)] uppercase">
                      trial features
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[13.5px] font-semibold text-[var(--auth-heading)]">
                  ₹{p.price.toLocaleString('en-IN')}
                  <span className="text-[11px] font-medium text-gink-46">/mo</span>
                </span>
              </span>
              <span className="mt-1 block text-[12px] leading-[1.55] text-gink-64">
                {p.outlets === null ? 'Unlimited outlets' : `${p.outlets} ${p.outlets === 1 ? 'outlet' : 'outlets'}`} · {p.fit}
              </span>
            </>
          );
          return (
            <li key={p.id}>
              {isOwner && providerMode !== null ? (
                <button
                  type="button"
                  onClick={() => choose(p.id)}
                  disabled={busyPlan !== null}
                  aria-busy={busy}
                  data-plan={p.id}
                  className={`${cardClass} hover:border-[var(--auth-accent)]/40 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--auth-accent-ink)] disabled:cursor-wait motion-reduce:transition-none`}
                >
                  {cardContent}
                </button>
              ) : (
                <div data-plan={p.id} aria-disabled="true" className={`${cardClass} opacity-85`}>
                  {cardContent}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-4 text-[11.5px] leading-[1.6] text-gink-46">
        The trial has the Professional live feature set and allows up to four outlets; paid Professional allows up to two.
      </p>

      <div className="mt-5">
        {busyPlan ? (
          <>
            <AuthPendingBar />
            <span aria-live="polite" className={authButtonClass + ' w-full opacity-90'}>
              <span aria-hidden="true" className="auth-loading-logo">
                <BrandMark size={17} />
              </span>
              <span>Opening {PLANS.find((p) => p.id === busyPlan)?.name}…</span>
              <span aria-hidden="true" className="inline-flex w-4 shrink-0 justify-center">
                <span className="auth-loading-dots">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </span>
          </>
        ) : !isOwner ? (
          <p className="text-[11.5px] leading-[1.6] text-gink-46">
            No plan has been changed. The account owner must make any plan selection or payment decision.
          </p>
        ) : providerMode === null ? (
          <p className="text-[11.5px] leading-[1.6] text-gink-46">
            These monthly prices are for reference. Online checkout is not available, and no payment is taken.
          </p>
        ) : (
          <p className="text-[11.5px] leading-[1.6] text-gink-46">
            Each paid month requires its own checkout. There is no automatic subscription or recurring charge.
          </p>
        )}
      </div>

      <p className="mt-5 border-t border-hair pt-4 text-[11.5px] text-gink-46">
        Questions first?{' '}
        <Link
          href="/pricing"
          className="font-medium text-[var(--auth-accent-ink)] underline-offset-4 transition-colors hover:text-[var(--auth-accent)] hover:underline"
        >
          Compare the plans
        </Link>{' '}
        or read the <Link href="/terms" className="underline underline-offset-4">terms</Link>.
      </p>
    </AuthShell>
  );
}
