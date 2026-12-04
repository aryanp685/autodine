'use client';

/**
 * The card every setup step draws.
 *
 * Welcome and All Set are moments; the four steps between them are tasks. They
 * share one shell so the sequence reads as one place: a cream header band with
 * the step number and the task's own heading, a short list of what the task
 * covers, and the actions — Continue, the real dashboard screen where the work
 * lives, and Skip on steps that can be left for later.
 *
 * Nothing here writes anything. The wizard is a guide over the dashboard's own
 * forms, and the note at the foot of each card says so rather than pretending
 * this screen saved a record it did not.
 */

import type { ReactNode } from 'react';
import Link from 'next/link';

import type { OnboardingStepProps } from './types';

export type StepShellProps = OnboardingStepProps & {
  /** One sentence on what the task is and why it matters. */
  lede: string;
  /** Clean 24px icon matching the step domain, shown inside a warm orange tile. */
  icon: ReactNode;
  /** What the step covers, one line each — shown as a numbered list. */
  points: { title: string; note: string }[];
  /** The primary dashboard screen where this task is actually done. */
  action: { href: string; label: string };
  /** Optional connected setup destination (e.g. Branding, Menu import). */
  secondaryAction?: { href: string; label: string };
  /** A quiet footnote; defaults to the "nothing is saved here" note. */
  note?: string;
};

export function StepShell({
  title,
  lede,
  icon,
  stepNumber,
  stepTotal,
  isComplete,
  onContinue,
  onBack,
  canSkip,
  onSkip,
  isLast,
  points,
  action,
  secondaryAction,
  note = 'This step is a guide — your restaurant is saved in the dashboard, so leaving here loses nothing.',
}: StepShellProps) {
  const label = stepNumber && stepTotal ? `Step ${stepNumber} of ${stepTotal}` : 'Set up';

  return (
    <section className="relative overflow-hidden rounded-[24px] border border-[var(--p-line)] bg-[var(--p-card)] shadow-[var(--p-shadow-1)]">
      {/* Shared 3px orange top accent across every onboarding card */}
      <span aria-hidden="true" className="block h-[3px] w-full bg-[var(--p-accent)]" />

      {/* Consistent subtle warm-cream header band matching Welcome & Finish */}
      <div className="relative overflow-hidden border-b border-[var(--p-line-soft)] bg-[linear-gradient(180deg,var(--ob-tint)_0%,var(--p-card)_100%)] px-5 pt-6 pb-5 sm:px-8 sm:pt-7 sm:pb-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-[14px] border border-[var(--p-accent-line)] bg-[var(--p-accent-soft)] text-[var(--p-accent-strong)]"
            >
              {icon}
            </span>
            <div>
              <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--p-accent-deep)]">
                {label}
              </p>
              <h2 className="ob-display mt-0.5 text-[clamp(1.45rem,4.8vw,1.95rem)] leading-[1.1] font-semibold text-gink">
                {title}
              </h2>
            </div>
          </div>

          {isComplete ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--p-line)] bg-[var(--p-live-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--p-live)]">
              <span aria-hidden="true">✓</span>
              Ready
            </span>
          ) : null}
        </div>

        <p className="mt-3.5 max-w-[52ch] text-[13.5px] leading-[1.62] text-gink-64">
          {lede}
        </p>
      </div>

      {/* Crisp white content body */}
      <div className="bg-[var(--p-card)] px-5 py-6 sm:px-8 sm:py-7">
        <ul className="grid gap-3">
          {points.map((point, index) => (
            <li
              key={point.title}
              className="flex items-start gap-3.5 rounded-[16px] border border-[var(--p-line)] bg-[var(--p-paper)] px-4 py-3.5 transition-colors duration-150 hover:border-[var(--p-accent-line)]"
            >
              <span
                aria-hidden="true"
                className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border border-[var(--p-accent-line)] bg-[var(--p-accent-soft)] text-[10.5px] font-bold tabular-nums text-[var(--p-accent-deep)]"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] leading-snug font-semibold text-gink">{point.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-[1.55] text-gink-64">{point.note}</span>
              </span>
            </li>
          ))}
        </ul>

        {/* Connected dashboard form links */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[var(--p-line-soft)] pt-5">
          <Link
            href={action.href}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-[var(--p-line-strong)] bg-[var(--p-card)] px-4 py-2 text-[13px] font-semibold text-gink transition-colors duration-150 hover:border-[var(--p-accent)] hover:bg-[var(--p-accent-soft)] hover:text-[var(--p-accent-deep)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)]"
          >
            {action.label}
            <span aria-hidden="true" className="text-[var(--p-accent)]">↗</span>
          </Link>
          {secondaryAction ? (
            <Link
              href={secondaryAction.href}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-[var(--p-line)] bg-[var(--p-paper)] px-4 py-2 text-[13px] font-medium text-gink-64 transition-colors duration-150 hover:border-[var(--p-accent-line)] hover:text-[var(--p-accent-deep)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)]"
            >
              {secondaryAction.label}
              <span aria-hidden="true" className="text-[var(--p-accent-strong)]">↗</span>
            </Link>
          ) : null}
        </div>

        {/* Focused single-task step navigation */}
        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--p-line)] bg-[var(--p-card)] px-4 text-[13px] font-semibold text-gink-64 transition-colors duration-150 hover:border-[var(--p-line-strong)] hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)] sm:w-auto"
              >
                <span aria-hidden="true">←</span>
                Back
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            {canSkip && onSkip ? (
              <button
                type="button"
                onClick={onSkip}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-full px-4 text-[13px] font-semibold text-gink-64 transition-colors duration-150 hover:bg-[var(--p-accent-soft)] hover:text-[var(--p-accent-deep)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)] sm:w-auto"
              >
                Skip for now
              </button>
            ) : null}
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--p-accent)] px-6 text-[13.5px] font-semibold text-[var(--p-on-accent)] shadow-[var(--p-shadow-1)] transition-colors duration-150 hover:bg-[var(--p-accent-strong)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)] sm:w-auto"
            >
              {isLast ? 'Finish' : 'Continue'}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>

        <p className="mt-4 text-[11.5px] leading-relaxed text-gink-46">{note}</p>
      </div>
    </section>
  );
}
