import Link from 'next/link';
import { AuthSubmit } from '@/components/AuthSubmit';
import { AuthShell } from '@/components/AuthShell';
import { AuthField } from '@/components/auth/AuthField';
import { completeGoogleSignupAction } from '@/app/auth/google-actions';
import { signOutAction } from '@/app/auth/actions';
import { TRIAL_DAYS } from '@/lib/trial';

/**
 * The one screen between a Google identity and a working workspace.
 *
 * Google tells us who the owner is and which mailbox they own; it cannot tell
 * us the name of their restaurant, and AutoDine must not invent one -- the
 * name is the guest menu's title and its address. So it is asked here, once,
 * with the consent checkbox that email signup already carries. The email is
 * shown, not editable: it is the identity Google just verified, and changing
 * it here would promise an account that does not exist.
 */
export function CompleteSignupScreen({
  error,
  fullName,
  email,
}: {
  error?: string;
  fullName: string;
  email: string;
}) {
  return (
    <AuthShell
      compactCard
      sceneLabel="Restaurant setup overview"
      tagline={{ line1: 'One Step From', line2: 'Your Own Menu' }}
      eyebrow="Almost There"
      title={
        <>
          Name Your
          <span className="mt-0.5 block text-[var(--auth-accent-ink)]">Restaurant</span>
        </>
      }
      lede={
        <>
          Signed in as <span className="font-medium text-[var(--auth-heading)]">{email}</span>. This name becomes your
          guest menu and its link.{' '}
          <span className="mt-1 block text-[12.5px] font-medium text-[var(--auth-accent-ink)]">
            {TRIAL_DAYS}-day free trial starts today. No card required.
          </span>
        </>
      }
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

      <form className="flex flex-col gap-2.5" action={completeGoogleSignupAction}>
        <AuthField
          id="complete-name"
          name="fullName"
          label="Your Name"
          autoComplete="name"
          placeholder="Aryan Patel"
          defaultValue={fullName}
          required
          compact
          requiredMessage="Enter your name."
        />

        <div className="grid gap-2.5 md:grid-cols-[1.14fr_1fr]">
          <AuthField
            id="complete-restaurant"
            name="restaurantName"
            label="Restaurant Name"
            autoComplete="organization"
            placeholder="Saffron & Smoke"
            required
            compact
            requiredMessage="Enter your restaurant's name."
          />

          <AuthField
            id="complete-phone"
            name="phone"
            label="Mobile number (optional)"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+91 90000 00000"
            compact
          />
        </div>

        {/*
          NOT pre-ticked, exactly as on /signup: a pre-checked box is not valid
          consent under India's DPDP Act.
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

        <AuthSubmit label="Create my restaurant" pendingLabel="Setting up your restaurant…" />
      </form>

      <form action={signOutAction} className="mt-3 text-center">
        <button
          type="submit"
          className="min-h-11 rounded-lg px-3 text-[12px] font-medium text-[var(--p-ink-46)] underline-offset-2 transition-colors hover:text-[var(--auth-accent-ink)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--auth-accent-ink)]"
        >
          Use a different Google account
        </button>
      </form>
    </AuthShell>
  );
}
