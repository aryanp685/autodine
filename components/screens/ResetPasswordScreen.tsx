import Link from 'next/link';
import { AuthSubmit } from '@/components/AuthSubmit';
import { AuthShell, authButtonClass } from '@/components/AuthShell';
import { updatePasswordAction } from '@/app/auth/actions';
import { MIN_PASSWORD } from '@/lib/password';
import { Field, inputClass } from '@/components/owner/chrome';

/**
 * Choose a new password, on the session the emailed link created.
 *
 * Two states, and which one is shown comes from the server, not from a guess:
 * a live session gets the form, no session gets an explanation and a way to
 * ask again. A form that renders and then fails on submit would look like the
 * password was wrong rather than the link.
 */
export function ResetPasswordScreen({ email, error }: { email: string | null; error?: string }) {
  const alert = error ? (
    <div
      role="alert"
      className="mb-4 rounded-[10px] border border-[var(--alert)]/30 bg-[var(--alert)]/8 px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[var(--alert)]"
    >
      {error}
    </div>
  ) : null;

  if (!email) {
    return (
      <AuthShell
        sceneLabel="Password recovery overview"
        tagline={{ line1: 'A Clear Way Back', line2: 'To Your Kitchen' }}
        eyebrow="Account recovery"
        title="This reset link has expired"
        lede="Request a new link from this browser."
        action={{ prompt: 'Changed your mind?', label: 'Sign in', href: '/login' }}
        showFooterLegal
      >
        {alert}

        <Link className={`${authButtonClass} w-full`} href="/forgot-password">
          Send a new reset link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      sceneLabel="Password recovery overview"
      tagline={{ line1: 'Keep Your Workspace', line2: 'Safe & Yours' }}
      eyebrow="Account recovery"
      title="Choose a new password"
      lede={
        <>
          For <strong className="break-all font-medium text-gink">{email}</strong>. This signs out
          every other device.
        </>
      }
      action={{ prompt: 'Changed your mind?', label: 'Sign in', href: '/login' }}
      showFooterLegal
    >
      {alert}

      <form className="flex flex-col gap-4" action={updatePasswordAction}>
        <Field
          label="New password"
          htmlFor="reset-password"
          hint={`At least ${MIN_PASSWORD} characters. Use a unique password.`}
        >
          <input
            id="reset-password"
            className={inputClass}
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder={`At least ${MIN_PASSWORD} characters`}
            minLength={MIN_PASSWORD}
            required
          />
        </Field>

        <Field label="Repeat the new password" htmlFor="reset-confirmation">
          <input
            id="reset-confirmation"
            className={inputClass}
            name="confirmation"
            type="password"
            autoComplete="new-password"
            placeholder="Type it once more"
            minLength={MIN_PASSWORD}
            required
          />
        </Field>

        <AuthSubmit label="Save the new password" pendingLabel="Saving your password…" />
        <p className="rounded-xl border border-forest/10 bg-forest-soft/50 p-3.5 text-[12.5px] leading-relaxed text-gink-64">Saving updates your account password and ends other active sessions. You may need to sign in again on your other devices.</p>
      </form>
    </AuthShell>
  );
}
