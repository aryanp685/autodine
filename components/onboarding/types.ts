/**
 * Shared contract for every onboarding step.
 *
 * A step draws its own card and owns its own copy; the wizard supplies the
 * navigation callbacks and the step's place in the sequence. Keeping the props
 * in one place means the wizard can render any step the same way regardless of
 * which one it is, and a step never reads the URL itself.
 */

export type OnboardingStepProps = {
  /** The step's own title from the sequence config. */
  title: string;
  /**
   * Advance to the next step (or, on the last step, leave the wizard). The
   * caller decides what "advance" means so the step itself never reads the URL.
   */
  onContinue: () => void;
  /** Optional handler to move back to the previous step in the sequence. */
  onBack?: () => void;
  /** When true, the step may also be passed over; a Skip button is offered. */
  canSkip: boolean;
  /** Optional skip handler. Supplied whenever `canSkip` is true. */
  onSkip?: () => void;
  /** True on the last step, where "continue" leaves the wizard. */
  isLast: boolean;
  /** One-based position among the setup steps, for the step's own eyebrow. */
  stepNumber?: number;
  /** How many setup steps there are in total (welcome and finish excluded). */
  stepTotal?: number;
  /** True when the server confirmed this setup step is already populated. */
  isComplete?: boolean;
};
