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
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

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
  const [direction, setDirection] = useState<1 | -1>(1);
  const reduceMotion = useReducedMotion();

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
      const clamped = Math.max(0, Math.min(index, last));
      setDirection(clamped >= active ? 1 : -1);
      setActive(clamped);
    },
    [active, last],
  );

  const stepIndex = Math.max(0, Math.min(active, last));
  const current = steps[stepIndex];
  const setupSteps = steps.filter((step) => !MOMENT_STEPS.has(step.component));
  const setupIndex = setupSteps.findIndex((step) => step.id === current.id);
  const isSetupStep = setupIndex >= 0;
  const currentProgressKey = PROGRESS_KEYS[current.id];

  const stepProps: OnboardingStepProps = {
    title: current.title,
    onContinue: () => {
      if (stepIndex === last) {
        window.location.assign('/dashboard');
        return;
      }
      goTo(stepIndex + 1);
    },
    onBack: stepIndex > 0 ? () => goTo(stepIndex - 1) : undefined,
    canSkip: current.canSkip,
    onSkip: current.canSkip ? () => goTo(stepIndex + 1) : undefined,
    isLast: stepIndex === last,
    stepNumber: isSetupStep ? setupIndex + 1 : undefined,
    stepTotal: isSetupStep ? setupSteps.length : undefined,
    isComplete: currentProgressKey ? progress?.[currentProgressKey] === true : undefined,
  };

  const ActiveStep = STEP_COMPONENTS[current.component];
  const completedCount = setupSteps.filter((step) => progress?.[PROGRESS_KEYS[step.id]] === true).length;

  return (
    <div className="mx-auto w-full max-w-[680px]">
      {isSetupStep ? (
        <header className="mb-5 sm:mb-7">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-[var(--p-accent-line)] bg-[var(--p-accent-soft)] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--p-accent-deep)]">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--p-accent)]" />
                First run
              </p>
              <h1 className="ob-display mt-2.5 text-[clamp(1.5rem,4.6vw,1.95rem)] leading-[1.1] font-semibold text-gink">
                Set up your restaurant
              </h1>
            </div>
            <p className="text-[12.5px] font-medium tabular-nums text-gink-46">
              {completedCount > 0
                ? `${completedCount} of ${setupSteps.length} ready`
                : `Step ${setupIndex + 1} of ${setupSteps.length}`}
            </p>
          </div>

          <ol className="mt-5 grid grid-cols-4 gap-2 sm:gap-2.5" aria-label="Setup progress">
            {setupSteps.map((step, index) => {
              const targetIdx = steps.findIndex((s) => s.id === step.id);
              const done = progress?.[PROGRESS_KEYS[step.id]] === true;
              const isCurrent = index === setupIndex;
              const isPast = index < setupIndex;
              const state = isCurrent ? 'current' : done || isPast ? 'complete' : 'upcoming';

              return (
                <li key={step.id} className="min-w-0" aria-current={isCurrent ? 'step' : undefined}>
                  <button
                    type="button"
                    onClick={() => goTo(targetIdx)}
                    className="group block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--p-accent)]"
                  >
                    <span
                      className={
                        state === 'current'
                          ? 'block h-2 rounded-full bg-[var(--p-accent)] transition-colors duration-200'
                          : state === 'complete'
                            ? 'block h-2 rounded-full bg-[var(--p-accent)] opacity-70 transition-opacity duration-200 group-hover:opacity-100'
                            : 'block h-2 rounded-full bg-[var(--p-line)] transition-colors duration-200 group-hover:bg-[var(--p-line-strong)]'
                      }
                    />
                    <span
                      className={
                        'mt-2 flex items-center gap-1.5 text-[11.5px] transition-colors duration-150 ' +
                        (isCurrent
                          ? 'font-semibold text-[var(--p-accent-deep)]'
                          : state === 'complete'
                            ? 'font-medium text-gink-64 group-hover:text-gink'
                            : 'text-gink-46 group-hover:text-gink-64')
                      }
                    >
                      <span className="truncate">{step.title}</span>
                      {done ? (
                        <span
                          className="shrink-0 text-[10.5px] font-bold text-[var(--p-accent)]"
                          aria-label="already set up"
                        >
                          ✓
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </header>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={current.id}
          initial={reduceMotion ? false : { opacity: 0, x: direction * 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: direction * -14 }}
          transition={
            reduceMotion
              ? { duration: 0.01 }
              : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
          }
        >
          {ActiveStep ? (
            <ActiveStep {...stepProps} />
          ) : (
            <section className="rounded-[24px] border border-[var(--p-line)] bg-[var(--p-card)] p-6 text-[13px] text-gink-64 shadow-[var(--p-shadow-1)]">
              This step has no screen yet.
            </section>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
