import Link from 'next/link';
import { AuthSubmit } from '@/components/AuthSubmit';
import { AuthShell } from '@/components/AuthShell';
import { AuthField } from '@/components/auth/AuthField';
import { AuthOrDivider, GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { signUpAction } from '@/app/auth/actions';
import { TRIAL_DAYS } from '@/lib/trial';

/** Signup creates a workspace and starts its 21-day trial, not a paid plan. */
export function SignupScreen({ error }: { error?: string }) {
  return (
    <AuthShell
      compactCard
      sceneLabel="Restaurant setup overview"
      tagline={{ line1: 'Build a Smarter', line2: 'Restaurant Business' }}
      eyebrow="Create Your Account"
      title={
        <>
          Get Started with
          <span className="mt-0.5 block text-[var(--auth-accent-ink)]">AutoDine</span>
        </>
      }
      lede={
        <>
          Streamline your restaurant with smart ordering, easy management and powerful analytics.{' '}
          <span className="mt-1 block text-[12.5px] font-medium text-[var(--auth-accent-ink)]">
            {TRIAL_DAYS}-day free trial. No card required.
          </span>
        </>
      }
      action={{ prompt: 'Already have an account?', label: 'Sign in', href: '/login' }}
    >
      {error ? (
        <div
          role="alert"
          className="mb-3.5 flex gap-2.5 rounded-xl border border-[var(--alert)]/25 bg-[var(--alert)]/8 px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[var(--alert)]"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-[var(--alert)] text-[9px] text-white"
          >
            !
          </span>
          <span>{error}</span>
        </div>
      ) : null}

      {/*
        Google first, then email. A Google owner types nothing here: the
        restaurant name and the DPDP consent are collected on the one screen
        that creates the workspace (/signup/complete), after Google has said
        who they are -- so this button never implies the box below was ticked.
      */}
      <GoogleAuthButton mode="signup" />
      <AuthOrDivider />

      <form className="flex flex-col gap-2.5" action={signUpAction}>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <AuthField
            id="signup-name"
            name="fullName"
            label="Full Name"
            autoComplete="name"
            placeholder="Aryan Patel"
            required
            compact
            requiredMessage="Enter your name."
          />

          <AuthField
            id="signup-restaurant"
            name="restaurantName"
            label="Restaurant Name"
            autoComplete="organization"
            placeholder="Saffron & Smoke"
            required
            compact
            requiredMessage="Enter your restaurant's name."
          />
        </div>

        <div className="grid gap-2.5 md:grid-cols-[1.14fr_1fr]">
          <AuthField
            id="signup-email"
            name="email"
            label="Work Email"
            type="email"
            autoComplete="email"
            placeholder="owner@restaurant.in"
            required
            compact
            requiredMessage="Enter the email you want to sign in with."
            invalidMessage="That does not look like an email address."
          />

          <AuthField
            id="signup-phone"
            name="phone"
            label="Mobile number (optional)"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+91 90000 00000"
            compact
          />
        </div>

        <AuthField
          id="signup-password"
          name="password"
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 10 characters"
          minLength={10}
          required
          compact
          requiredMessage="Choose a password."
          showRequirements
        />

        {/*
          NOT pre-ticked, deliberately. A pre-checked consent box is not valid
          consent under India's DPDP Act, which requires consent to be free,
          specific, informed, unconditional and unambiguous.
        */}
        <label className="mt-0.5 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--auth-eyebrow-border)] bg-[var(--auth-field-bg)] px-3 py-2 transition-colors has-[:checked]:border-[var(--auth-accent)]/40 has-[:checked]:bg-[var(--auth-accent-soft)]/50">
          <input
            type="checkbox"
            name="agree"
            required
            className="mt-[2px] size-4 shrink-0 cursor-pointer accent-[var(--auth-accent)]"
          />
          <span className="text-[11.5px] leading-[1.45] text-[var(--p-ink-64)]">
            I agree that my details are used to create this AutoDine account, and I accept the{' '}
            <Link
              href="/terms"
              prefetch={false}
              className="font-medium text-[var(--auth-accent-ink)] transition-colors hover:text-[var(--auth-accent-ink-strong)]"
            >
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link
              href="/privacy"
              prefetch={false}
              className="font-medium text-[var(--auth-accent-ink)] transition-colors hover:text-[var(--auth-accent-ink-strong)]"
            >
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        <AuthSubmit label="Create Account" pendingLabel="Creating your workspace…" />
      </form>
    </AuthShell>
  );
}
