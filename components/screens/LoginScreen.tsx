import Link from 'next/link';
import { LoginSubmit } from '@/components/LoginSubmit';
import { AuthShell } from '@/components/AuthShell';
import { AuthField } from '@/components/auth/AuthField';
import { AuthOrDivider, GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { signInAction } from '@/app/auth/actions';

/**
 * Sign in.
 *
 * The first screen a returning owner sees: two clean icon-prefixed inputs, a
 * direct password recovery link, and one bold AutoDine orange CTA floating
 * beside the warm sunlit chef illustration.
 */
export function LoginScreen({ error, notice, next }: { error?: string; notice?: string; next?: string }) {
  return (
    <AuthShell
      sceneLabel="Restaurant workspace overview"
      tagline={{ line1: 'Build a Smarter', line2: 'Restaurant Business' }}
      eyebrow="Welcome Back"
      title={
        <>
          Sign in to your
          <span className="mt-0.5 block text-[var(--auth-accent-ink)]">restaurant</span>
        </>
      }
      lede="Streamline your restaurant with smart ordering, easy management and powerful analytics."
      action={{ prompt: 'New to AutoDine?', label: 'Create account', href: '/signup' }}
    >
      {notice ? (
        <div
          role="status"
          className="mb-4 flex gap-2.5 rounded-xl border border-[var(--auth-accent)]/25 bg-[var(--auth-accent-soft)] px-3.5 py-3 text-[12.5px] leading-[1.55] text-[var(--p-ink-64)]"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-forest text-[9px] text-white"
          >
            i
          </span>
          <span>{notice}</span>
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="mb-4 flex gap-2.5 rounded-xl border border-[var(--alert)]/25 bg-[var(--alert)]/8 px-3.5 py-3 text-[12.5px] leading-[1.55] text-[var(--alert)]"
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

      <GoogleAuthButton mode="signin" next={next} />
      <AuthOrDivider />

      <form className="flex flex-col gap-4" action={signInAction}>
        {next && <input type="hidden" name="next" value={next} />}

        <AuthField
          id="login-email"
          name="email"
          label="Work Email"
          type="email"
          autoComplete="email"
          placeholder="owner@restaurant.in"
          required
          requiredMessage="Enter the email address you signed up with."
          invalidMessage="That does not look like an email address."
        />

        <AuthField
          id="login-password"
          name="password"
          label="Password"
          labelRight={
            <Link
              href="/forgot-password"
              className="font-medium text-[var(--auth-accent-ink)] transition-colors hover:text-[var(--auth-accent-ink-strong)]"
            >
              Reset your password
            </Link>
          }
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          required
          requiredMessage="Enter your password."
        />

        <LoginSubmit />

        <p className="mt-1 text-center text-[11.5px] leading-[1.55] text-[var(--p-ink-46)]">
          By signing in, you agree to our{' '}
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
        </p>
      </form>
    </AuthShell>
  );
}
