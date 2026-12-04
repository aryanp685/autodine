import Link from 'next/link';
import { AuthShell } from '@/components/AuthShell';
import { ResendSignupConfirmationForm } from '@/components/ResendSignupConfirmationForm';
import { SignupWelcome } from '@/components/auth/SignupWelcome';

export function SignupConfirmationPendingScreen({
  email,
  linkProblem = false,
}: {
  email: string | null;
  linkProblem?: boolean;
}) {
  return (
    <AuthShell
      sceneLabel="Email confirmation guide"
      tagline={{ line1: 'One Quick Step', line2: 'Before You Step In' }}
      eyebrow="Confirm your email"
      title="Check your inbox"
      showFooterLegal
      lede={
        email ? (
          <>
            If a signup for <strong className="break-all font-medium text-gink">{email}</strong> is waiting for confirmation, look for an AutoDine email. Check spam and junk too. This page cannot confirm delivery.
          </>
        ) : (
          'Enter the address you used to sign up. If a signup is waiting for confirmation, look for an AutoDine email and check spam or junk. This page cannot confirm delivery.'
        )
      }
      action={{ prompt: 'Already confirmed?', label: 'Sign in', href: '/login' }}
      notesTitle="If the link does not work"
      notes={[
        <span key="expired">
          <strong>Expired or already used?</strong> Request another confirmation below, then open the new link in the browser where you made the request.
        </span>,
        <span key="confirmed">
          <strong>Already confirmed?</strong> Return to sign in. This page does not reveal whether an address has an account.
        </span>,
        <span key="waiting">
          <strong>Still waiting?</strong> Check spam or junk. Auth may apply a sending cooldown; wait a few minutes before requesting again.
        </span>,
      ]}
    >
      {linkProblem ? (
        <p role="alert" className="mb-4 rounded-xl border border-[var(--alert)]/30 bg-[var(--alert)]/8 px-3.5 py-3 text-[12.5px] leading-[1.55] text-[var(--alert)]">
          This confirmation link could not be completed. It may be expired or already used. If signup is still pending, request another below; if you have confirmed already, sign in. Nothing is deleted by this page.
        </p>
      ) : null}

      <div className="mb-5 rounded-xl border border-forest/10 bg-forest-soft/50 px-3.5 py-3 text-[12.5px] leading-[1.55] text-gink-64">
        Email confirmation is required before a new account can sign in. No new workspace is created by requesting another confirmation.
      </div>

      <ResendSignupConfirmationForm email={email} />

      <SignupWelcome />

      <p className="mt-5 text-center text-[12px] leading-[1.5] text-gink-46">
        <Link href="/login" className="font-medium text-gink underline decoration-hair-strong underline-offset-2">
          Return to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
