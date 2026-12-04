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

import { btn } from '@/components/owner/kit';
import type { OnboardingStepProps } from './types';

export function FinishStep({ onBack }: OnboardingStepProps) {
  return (
    <section className="overflow-hidden rounded-[24px] border border-[var(--p-line)] bg-[var(--p-card)] shadow-[var(--p-shadow-1)]">
      {/* Shared 3px orange top accent & identical cream header tint as every other step */}
      <span aria-hidden="true" className="block h-[3px] w-full bg-[var(--p-accent)]" />

      <div className="relative overflow-hidden border-b border-[var(--p-line-soft)] bg-[linear-gradient(180deg,var(--ob-tint)_0%,var(--p-card)_100%)] px-6 pt-8 pb-4 text-center sm:px-8">
        <p className="inline-flex items-center gap-2 rounded-full border border-[var(--p-accent-line)] bg-[var(--p-accent-soft)] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--p-accent-deep)]">
          <span aria-hidden="true">✓</span>
          Setup complete
        </p>

        <div className="relative mx-auto mt-4 h-[148px] w-[236px]" aria-hidden="true">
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
            <path d="M104 84c-3-5 3-8 0-13M120 80c-3-5 3-8 0-13M136 84c-3-5 3-8 0-13" stroke="var(--p-accent)" strokeWidth="2" opacity="0.6" />
            <path d="M56 46l6 6M182 44l-6 6M70 88l6-4M176 88l-6-4" stroke="var(--p-accent)" strokeWidth="2" opacity="0.85" />
          </svg>
        </div>
      </div>

      <div className="bg-[var(--p-card)] px-6 pt-6 pb-8 text-center sm:px-8">
        <h2 className="ob-display text-[clamp(1.9rem,6.5vw,2.6rem)] leading-[1.04] font-semibold text-gink">
          All Set!
        </h2>
        <p className="mx-auto mt-2.5 max-w-[40ch] text-[13.5px] leading-[1.62] text-gink-64">
          Your restaurant is ready. Take an order, or change any of this later from settings.
        </p>

        <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--p-line)] bg-[var(--p-card)] px-5 text-[13px] font-semibold text-gink-64 transition-colors duration-150 hover:border-[var(--p-line-strong)] hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)] sm:w-auto"
            >
              <span aria-hidden="true">←</span>
              Review steps
            </button>
          ) : null}
          {/* An anchor, not a scripted push: the last action must work on the
              first frame after hydration and on a slow phone. */}
          <Link href="/dashboard" className={`${btn('accent', 'md')} w-full sm:w-auto`}>
            Go to dashboard
          </Link>
        </div>
      </div>
    </section>
  );
}
