'use client';

/**
 * Phase 2 — the close of the wizard: the reference's "All Set!" moment.
 *
 * The cloche that sat waiting on the welcome card is now lifted off the plate:
 * the same artwork, one beat later, so the two ends of setup read as one story.
 * One action only — "Go to dashboard" — because finishing should hand the owner
 * to their restaurant, not to another checklist.
 */

import Link from 'next/link';

import { btn } from '@/components/owner/chrome';
import type { OnboardingStepProps } from './types';

export function FinishStep(_props: OnboardingStepProps) {
  return (
    <section className="overflow-hidden rounded-[22px] border border-hair bg-card shadow-[var(--p-shadow-1)]">
      <div className="relative overflow-hidden bg-[linear-gradient(180deg,var(--p-paper-deep),#fffdf9)] px-6 pt-9 pb-2 text-center sm:px-8">
        <span aria-hidden="true" className="absolute -left-12 -top-10 size-40 rounded-full bg-[var(--p-accent)] opacity-[0.10]" />
        <span aria-hidden="true" className="absolute -right-6 top-6 size-16 rounded-full border border-[color-mix(in_oklab,var(--p-accent)_28%,transparent)]" />

        <div className="relative mx-auto h-[156px] w-[240px]" aria-hidden="true">
          <svg viewBox="0 0 240 156" className="h-full w-full" fill="none" strokeLinecap="round">
            <ellipse cx="120" cy="132" rx="76" ry="8" fill="var(--p-accent)" opacity="0.14" />
            <path d="M36 130h168" stroke="var(--p-ink-28)" strokeWidth="2" />
            {/* plate with the dish revealed */}
            <ellipse cx="120" cy="118" rx="58" ry="9" stroke="var(--p-ink-64)" strokeWidth="2.2" />
            <ellipse cx="120" cy="114" rx="38" ry="6" fill="var(--p-accent)" opacity="0.18" />
            <path d="M104 110c4-4 10-4 14 0M126 110c4-4 10-4 14 0" stroke="var(--p-accent)" strokeWidth="1.8" />
            {/* the lifted cloche */}
            <path d="M84 64a38 38 0 0 1 72 0" stroke="var(--p-ink-80)" strokeWidth="2.6" />
            <path d="M84 64h72" stroke="var(--p-accent)" strokeWidth="2.6" />
            <circle cx="120" cy="18" r="3.6" fill="var(--p-accent)" />
            <path d="M120 22v6" stroke="var(--p-ink-80)" strokeWidth="2" />
            {/* steam + celebration sparks */}
            <path d="M104 84c-3-5 3-8 0-13M120 80c-3-5 3-8 0-13M136 84c-3-5 3-8 0-13" stroke="var(--p-accent)" strokeWidth="2" opacity="0.55" />
            <path d="M56 46l6 6M182 44l-6 6M70 88l6-4M176 88l-6-4" stroke="var(--p-accent)" strokeWidth="2" opacity="0.8" />
          </svg>
        </div>
      </div>

      <div className="px-6 pt-5 pb-8 text-center sm:px-8">
        <h2 className="font-display text-[clamp(2rem,7vw,2.7rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-gink">
          All Set!
        </h2>
        <p className="mx-auto mt-2.5 max-w-[40ch] text-[13.5px] leading-[1.6] text-gink-64">
          Your restaurant is ready. Take an order, or change any of this later from settings.
        </p>

        <div className="mt-6">
          {/* An anchor, not a scripted push: the last action must work on the
              first frame after hydration and on a slow phone. */}
          <Link href="/dashboard" className={btn('accent', 'md')}>
            Go to dashboard
          </Link>
        </div>
      </div>
    </section>
  );
}
