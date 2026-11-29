'use client';

/**
 * The onboarding wizard shell.
 *
 * It owns exactly one piece of state — which step is showing — and that lives
 * in the `?step=` URL rather than in React, so a reload, a back-button press and
 * a shared link all land on the same step. The server page validates the
 * requested step against the sequence before this renders; here we only move
 * between steps and draw the progress rail.
 *
 * The six step screens are lazy-loaded: each is a separate chunk pulled in only
 * when it is the active step, so a new owner downloads the wizard, not six
 * screens at once.
 *
 * Welcome and All Set are moments, not tasks, so they carry no progress rail.
 * The rail counts only the four setup steps between them — "Step 1 of 4" is the
 * outlet, not the welcome card a first-time owner cannot fail.
 */

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

import type { OnboardingProgress, OnboardingStep } from '@/lib/onboarding';
import type { OnboardingStepProps } from './types';

/* Each step is its own lazily-fetched chunk, keyed by the config's component
   name. A step the config does not name is rendered as a plain message rather
   than crashing the wizard. */
const WelcomeStep = dynamic(() => import('./WelcomeStep').then((m) => m.WelcomeStep));
const OutletStep = dynamic(() => import('./OutletStep').then((m) => m.OutletStep));
const MenuStep = dynamic(() => import('./MenuStep').then((m) => m.MenuStep));
const TablesStep = dynamic(() => import('./TablesStep').then((m) => m.TablesStep));
const StaffStep = dynamic(() => import('./StaffStep').then((m) => m.StaffStep));
const FinishStep = dynamic(() => import('./FinishStep').then((m) => m.FinishStep));

const STEP_COMPONENTS: Record<string, React.ComponentType<OnboardingStepProps>> = {
  WelcomeStep,
  OutletStep,
  MenuStep,
  TablesStep,
  StaffStep,
  FinishStep,
};

/** The two moments that sit outside the task sequence. */
const MOMENT_STEPS = new Set(['WelcomeStep', 'FinishStep']);

/** Which progress fact backs each setup step, as read by the page. */
const PROGRESS_KEYS: Record<string, keyof OnboardingProgress> = {
  outlet: 'hasOutlet',
  menu: 'hasMenu',
  tables: 'hasTables',
  staff: 'hasStaff',
};

export type OnboardingWizardProps = {
  steps: OnboardingStep[];
  /** Zero-based index of the step to show, already validated by the server. */
  currentIndex: number;
  /** What the restaurant already has; absent in demo mode or on a failed read. */
  progress?: OnboardingProgress;
};

export function OnboardingWizard({ steps, currentIndex, progress }: OnboardingWizardProps) {
  const router = useRouter();
  const last = steps.length - 1;

  const goTo = useCallback(
    (index: number) => {
      // Continue / Skip move within the wizard; the URL stays the source of
      // truth so a reload lands on the same step. `onContinue` handles leaving
      // the wizard on the last step.
      const next = steps[Math.max(0, Math.min(index, last))];
      router.push(`/onboarding?step=${encodeURIComponent(next.id)}`);
    },
    [last, router, steps],
  );

  const current = steps[currentIndex];
  const setupSteps = steps.filter((step) => !MOMENT_STEPS.has(step.component));
  const setupIndex = setupSteps.findIndex((step) => step.id === current.id);
  const isSetupStep = setupIndex >= 0;

  const stepProps: OnboardingStepProps = {
    title: current.title,
    onContinue: () => {
      if (currentIndex === last) {
        router.push('/dashboard');
        return;
      }
      goTo(currentIndex + 1);
    },
    canSkip: current.canSkip,
    onSkip: current.canSkip ? () => goTo(currentIndex + 1) : undefined,
    isLast: currentIndex === last,
    stepNumber: isSetupStep ? setupIndex + 1 : undefined,
    stepTotal: isSetupStep ? setupSteps.length : undefined,
  };

  const ActiveStep = STEP_COMPONENTS[current.component];

  return (
    <div className="mx-auto w-full max-w-2xl">
      {isSetupStep ? (
        <header className="mb-5 sm:mb-7">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--p-accent-strong)]">
                First run
              </p>
              <h1 className="mt-1.5 font-display text-[clamp(1.5rem,4.6vw,1.9rem)] leading-[1.1] font-semibold tracking-[-0.03em] text-gink">
                Set up your restaurant
              </h1>
            </div>
          </div>

          <ol className="mt-4 flex gap-1.5" aria-label="Setup progress">
            {setupSteps.map((step, index) => {
              const done = progress?.[PROGRESS_KEYS[step.id]] === true;
              const state = done || index < setupIndex ? 'complete' : index === setupIndex ? 'current' : 'upcoming';
              return (
                <li key={step.id} className="min-w-0 flex-1" aria-current={state === 'current' ? 'step' : undefined}>
                  <span
                    className={
                      state === 'complete'
                        ? 'block h-1.5 rounded-full bg-[var(--p-accent)]'
                        : state === 'current'
                          ? 'block h-1.5 rounded-full bg-[color-mix(in_oklab,var(--p-accent)_55%,transparent)]'
                          : 'block h-1.5 rounded-full bg-[var(--p-ink-07)]'
                    }
                  />
                  <span
                    className={
                      'mt-2 hidden truncate text-[11.5px] sm:block ' +
                      (state === 'current' ? 'font-semibold text-gink' : 'text-gink-46')
                    }
                  >
                    {step.title}
                    {done ? (
                      <span className="ml-1.5 text-[var(--p-accent-strong)]" aria-label="already set up">
                        ✓
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ol>
        </header>
      ) : null}

      {ActiveStep ? (
        <ActiveStep {...stepProps} />
      ) : (
        <section className="rounded-[22px] border border-hair bg-card p-6 text-[13px] text-gink-64 shadow-[var(--p-shadow-1)]">
          This step has no screen yet.
        </section>
      )}
    </div>
  );
}
