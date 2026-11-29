'use client';

/**
 * The onboarding wizard shell.
 *
 * The page reads `?step=` and hands this component the step to start on, so a
 * reload or a link a support agent sends lands on the right card. Moving between
 * steps then happens in React state: rewriting the URL with the History API
 * makes Next's router treat it as a navigation and re-render the route from its
 * cache, which emptied the page between cards. The URL therefore names the step
 * you arrived on; the rail and the cards move instantly after that.
 *
 * Welcome and All Set are moments, not tasks, so they carry no progress rail.
 * The rail counts only the four setup steps between them — "Step 1 of 4" is the
 * outlet, not the welcome card a first-time owner cannot fail.
 */

import { useCallback, useEffect, useState } from 'react';
import type { ComponentType } from 'react';

import type { OnboardingProgress, OnboardingStep } from '@/lib/onboarding';
import type { OnboardingStepProps } from './types';
import { FinishStep } from './FinishStep';
import { MenuStep } from './MenuStep';
import { OutletStep } from './OutletStep';
import { StaffStep } from './StaffStep';
import { TablesStep } from './TablesStep';
import { WelcomeStep } from './WelcomeStep';

/* Each step screen is bundled with the wizard. They used to be lazy chunks,
   one download per step -- but a move between steps then waited on a chunk
   that had not been fetched yet, and a slow or failed fetch left the page
   blank with no fallback. The six cards together are small, so they ship
   with the wizard and every move is instant. */
const STEP_COMPONENTS: Record<string, ComponentType<OnboardingStepProps>> = {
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
  const last = steps.length - 1;
  const [active, setActive] = useState(currentIndex);

  // The URL is still the record: the server renders the first step, and each
  // move rewrites `?step=` with history.pushState so a reload or a shared link
  // lands on the same card. Switching locally avoids a server round-trip for a
  // change the client can draw immediately.
  useEffect(() => {
    setActive(currentIndex);
  }, [currentIndex]);

  const indexFromLocation = useCallback(() => {
    const requested = new URLSearchParams(window.location.search).get('step');
    if (!requested) return 0;
    const byId = steps.findIndex((step) => step.id === requested);
    if (byId >= 0) return byId;
    const byNumber = Number(requested);
    return Number.isInteger(byNumber) && byNumber >= 1 && byNumber <= steps.length
      ? byNumber - 1
      : 0;
  }, [steps]);

  useEffect(() => {
    const onPop = () => setActive(indexFromLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [indexFromLocation]);

  const goTo = useCallback(
    (index: number) => {
      setActive(Math.max(0, Math.min(index, last)));
    },
    [last],
  );

  const stepIndex = Math.max(0, Math.min(active, last));
  const current = steps[stepIndex];
  const setupSteps = steps.filter((step) => !MOMENT_STEPS.has(step.component));
  const setupIndex = setupSteps.findIndex((step) => step.id === current.id);
  const isSetupStep = setupIndex >= 0;

  const stepProps: OnboardingStepProps = {
    title: current.title,
    onContinue: () => {
      if (stepIndex === last) {
        window.location.assign('/dashboard');
        return;
      }
      goTo(stepIndex + 1);
    },
    canSkip: current.canSkip,
    onSkip: current.canSkip ? () => goTo(stepIndex + 1) : undefined,
    isLast: stepIndex === last,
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
