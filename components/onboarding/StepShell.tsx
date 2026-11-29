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

import Link from 'next/link';

import { btn } from '@/components/owner/kit';
import type { OnboardingStepProps } from './types';

export type StepShellProps = OnboardingStepProps & {
  /** One sentence on what the task is and why it matters. */
  lede: string;
  /** What the step covers, one line each — shown as a numbered list. */
  points: { title: string; note: string }[];
  /** The dashboard screen where this task is actually done. */
  action: { href: string; label: string };
  /** A quiet footnote; defaults to the "nothing is saved here" note. */
  note?: string;
};

export function StepShell({
  title,
  lede,
  stepNumber,
  stepTotal,
  onContinue,
  canSkip,
  onSkip,
  isLast,
  points,
  action,
  note = 'This step is a guide — your restaurant is saved in the dashboard, so leaving here loses nothing.',
}: StepShellProps) {
  const label = stepNumber && stepTotal ? `Step ${stepNumber} of ${stepTotal}` : 'Set up';

  return (
    <section className="overflow-hidden rounded-[22px] border border-hair bg-card shadow-[var(--p-shadow-1)]">
      <div className="relative overflow-hidden border-b border-hair bg-[linear-gradient(180deg,#fffdf9,var(--p-paper-deep))] px-5 pt-7 pb-6 sm:px-8 sm:pt-8 sm:pb-7">
        <span aria-hidden="true" className="absolute -right-12 -top-14 size-40 rounded-full bg-[var(--p-accent)] opacity-[0.07]" />
        <span aria-hidden="true" className="absolute right-12 top-4 size-16 rounded-full border border-[color-mix(in_oklab,var(--p-accent)_22%,transparent)]" />

        <p className="relative flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--p-accent-strong)]">
          <span aria-hidden="true" className="h-px w-6 bg-[var(--p-accent)] opacity-60" />
          {label}
        </p>

        <h2 className="relative mt-3 font-display text-[clamp(1.55rem,5.2vw,2.05rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-gink">
          {title}
        </h2>
        <p className="relative mt-2.5 max-w-[48ch] text-[13.5px] leading-[1.65] text-gink-64">
          {lede}
        </p>
      </div>

      <div className="px-5 py-6 sm:px-8 sm:py-7">
        <ul className="grid gap-2.5">
          {points.map((point, index) => (
            <li key={point.title} className="flex items-start gap-3.5 rounded-2xl border border-hair bg-[var(--p-paper-veil)] px-4 py-3.5">
              <span
                aria-hidden="true"
                className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-[var(--p-accent-soft)] text-[10.5px] font-semibold tabular-nums text-[var(--p-accent-strong)]"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-snug font-semibold text-gink">{point.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-[1.55] text-gink-64">{point.note}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <button type="button" className={`${btn('accent', 'md')} w-full sm:w-auto`} onClick={onContinue}>
            {isLast ? 'Finish' : 'Continue'}
          </button>
          <Link href={action.href} className={`${btn('ghost', 'md')} w-full sm:w-auto`}>
            {action.label}
            <span aria-hidden="true" className="text-gink-46">↗</span>
          </Link>
          {canSkip && onSkip ? (
            <button type="button" className={`${btn('quiet', 'md')} w-full sm:ml-auto sm:w-auto`} onClick={onSkip}>
              Skip for now
            </button>
          ) : null}
        </div>

        <p className="mt-4 text-[11.5px] leading-relaxed text-gink-46">{note}</p>
      </div>
    </section>
  );
}
