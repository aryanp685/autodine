'use client';

/**
 * Phase 2 — the wizard's opening card.
 *
 * The reference's Swagat room, shrunk to one card: cream paper, forest ink, a
 * saffron sun and a cloche waiting on the pass. It draws the same cloche the
 * signup splash lifts, so the first thing an owner sees after confirming their
 * inbox is the same artwork they just left.
 *
 * One action only — "Get started" — because a welcome screen that offers three
 * doors is a menu, not a welcome. The action is a GET form to `?step=outlet`
 * with a submit button, so it is an action rather than a link and still works
 * before the page hydrates; once hydrated it takes over as a local step change,
 * so nothing navigates and the card cannot be left behind by a reload.
 */

import { btn } from '@/components/owner/kit';
import type { OnboardingStepProps } from '@/components/onboarding/types';

export function WelcomeStep({ onContinue }: Pick<OnboardingStepProps, 'onContinue'>) {
  return (
    <section className="overflow-hidden rounded-[22px] border border-hair bg-card shadow-[var(--p-shadow-1)]">
      <div className="relative overflow-hidden bg-[linear-gradient(180deg,#fffdf9,var(--p-paper-deep))] px-6 pt-8 pb-2 sm:px-8">
        <span aria-hidden="true" className="absolute -right-10 -top-12 size-40 rounded-full bg-[var(--p-accent)] opacity-[0.12]" />
        <span aria-hidden="true" className="absolute -right-2 -top-4 size-24 rounded-full border border-[color-mix(in_oklab,var(--p-accent)_30%,transparent)]" />

        <p className="relative text-[10.5px] font-semibold uppercase tracking-[0.22em] text-[var(--p-accent-strong)]">
          Autodine · Swagat
        </p>

        <div className="relative mx-auto mt-5 h-[148px] w-[236px]" aria-hidden="true">
          <svg viewBox="0 0 236 148" className="h-full w-full" fill="none" strokeLinecap="round">
            <ellipse cx="118" cy="126" rx="78" ry="8" fill="var(--p-accent)" opacity="0.14" />
            <path d="M34 124h168" stroke="var(--p-ink-28)" strokeWidth="2" />
            <path d="M62 122h112" stroke="var(--p-ink-46)" strokeWidth="2.2" />
            <path d="M74 96a44 44 0 0 1 88 0" stroke="var(--p-ink-80)" strokeWidth="2.6" />
            <path d="M74 96h88" stroke="var(--p-accent)" strokeWidth="2.6" />
            <circle cx="118" cy="38" r="4" fill="var(--p-accent)" />
            <path d="M118 42v7" stroke="var(--p-ink-80)" strokeWidth="2.2" />
            <path d="M96 96a22 22 0 0 1 44 0" stroke="var(--p-ink-28)" strokeWidth="1.6" />
            <path
              d="M100 26c-3-5 3-8 0-13M118 20c-3-5 3-8 0-13M136 26c-3-5 3-8 0-13"
              stroke="var(--p-accent)"
              strokeWidth="2"
              opacity="0.65"
            />
            <path d="M186 58q10-12 22-8q-2 8-10 11q9 1 13 7q-12 6-22-1q-5-4-3-9Z" fill="var(--p-accent)" opacity="0.9" />
          </svg>
        </div>
      </div>

      <div className="px-6 pt-5 pb-7 sm:px-8">
        <h2 className="font-display text-[clamp(1.6rem,5.6vw,2.05rem)] leading-[1.08] font-semibold tracking-[-0.025em] text-gink">
          Welcome to your new kitchen.
        </h2>
        <p className="mt-2.5 max-w-[42ch] text-[13.5px] leading-[1.6] text-gink-64">
          A few short steps and you are ready to take orders: your outlet, your menu, your tables
          and your staff. Everything can be changed later from settings.
        </p>

        <form action="/onboarding" method="get" className="mt-6 flex flex-wrap items-center gap-4">
          <input type="hidden" name="step" value="outlet" />
          <button
            type="submit"
            className={btn('accent', 'md')}
            onClick={(event) => {
              event.preventDefault();
              onContinue();
            }}
          >
            Get started
          </button>
          <span className="text-[11.5px] text-gink-46">About 3 minutes</span>
        </form>

        <ol className="mt-7 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-hair pt-5 sm:grid-cols-4">
          {['Outlet', 'Menu', 'Tables', 'Staff'].map((label, index) => (
            <li key={label} className="flex min-w-0 items-center gap-2 text-[12px] text-gink-64">
              <span
                aria-hidden="true"
                className="grid size-5 shrink-0 place-items-center rounded-full border border-hair bg-[var(--p-paper)] text-[10px] font-semibold tabular-nums text-gink-46"
              >
                {index + 1}
              </span>
              <span className="truncate">{label}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
