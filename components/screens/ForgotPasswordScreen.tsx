import { AuthSubmit } from '@/components/AuthSubmit';
import { AuthShell } from '@/components/AuthShell';
import { AuthField } from '@/components/auth/AuthField';
import { requestPasswordResetAction } from '@/app/auth/actions';

/**
 * Ask for a reset link.
 *
 * Says the same thing for every address, because a form that answers "no such
 * account" is a free way to find out which restaurants use AutoDine. The one
 * honest exception is a rate limit -- see requestPasswordResetAction.
 */
export function ForgotPasswordScreen({ error, notice }: { error?: string; notice?: string }) {
  return (
    <AuthShell
      sceneLabel="Account recovery guide"
      tagline={{ line1: 'A Fresh Password,', line2: 'Same Workspace' }}
      eyebrow="Account recovery"
      title="Reset your password"
      lede="Enter your account email. If it has an AutoDine account, we’ll send a reset link."
      action={{ prompt: 'Remembered it?', label: 'Sign in', href: '/login' }}
      showFooterLegal
    >
      {notice ? (
        <div
          role="status"
          className="mb-4 rounded-[10px] border border-[var(--p-accent)]/25 bg-accent-soft px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-gink-64"
        >
          {notice}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-[10px] border border-[var(--alert)]/30 bg-[var(--alert)]/8 px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[var(--alert)]"
        >
          {error}
        </div>
      ) : null}

      <form className="flex flex-col gap-4" action={requestPasswordResetAction}>
        <AuthField
          id="forgot-email"
          name="email"
          label="Work Email"
          type="email"
          autoComplete="email"
          placeholder="owner@restaurant.in"
          required
          requiredMessage="Enter your account email."
          invalidMessage="That does not look like an email address."
        />

        <AuthSubmit label="Send reset link" pendingLabel="Sending reset link…" />

        <p className="rounded-xl border border-[var(--auth-eyebrow-border)] bg-[var(--auth-field-bg)] p-3.5 text-[12px] leading-relaxed text-[var(--p-ink-64)]">
          The link is single-use and expires in an hour. Open it in this browser — a link asked for
          here will not work on a different device.
        </p>
      </form>
    </AuthShell>
  );
}
