'use client';

/**
 * "Continue with Google" and the divider that follows it.
 *
 * A plain form posting to a server action: no popup, no client SDK, no state
 * the page has to keep. On a greasy counter tablet the popup path is the one
 * that ends in a blocked window, and the redirect path works everywhere --
 * including an in-app browser that will not open a new tab.
 *
 * The button is 44px tall and the pending label announces itself through
 * aria-busy, because the Google round trip can take a second on a slow phone.
 */

import { useFormStatus } from 'react-dom';

import { signInWithGoogleAction } from '@/app/auth/google-actions';

function GoogleGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 18 18" className="size-[18px] shrink-0" focusable="false">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.71a5.4 5.4 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.42 0 9 0A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.17 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

function GoogleSubmit() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--auth-eyebrow-border)] bg-white px-5 py-2.5 text-[13.5px] font-semibold text-[var(--p-ink)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--auth-accent)]/45 hover:bg-[var(--auth-accent-soft)]/45 active:scale-[0.995] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[var(--auth-accent-ink)] disabled:cursor-progress disabled:opacity-70 motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <GoogleGlyph />
      <span>{pending ? 'Opening Google…' : 'Continue with Google'}</span>
    </button>
  );
}

export function GoogleAuthButton({ mode, next }: { mode: 'signin' | 'signup'; next?: string }) {
  return (
    <form action={signInWithGoogleAction} className="block">
      <input type="hidden" name="mode" value={mode} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <GoogleSubmit />
    </form>
  );
}

/** "or continue with email" -- the seam between the two ways in. */
export function AuthOrDivider({ label = 'or continue with email' }: { label?: string }) {
  return (
    <div className="my-3.5 flex items-center gap-3" role="separator" aria-label={label}>
      <span aria-hidden="true" className="h-px flex-1 bg-[var(--auth-eyebrow-border)]" />
      <span className="text-[12px] font-medium tracking-[0.02em] text-[var(--p-ink-46)]">{label}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-[var(--auth-eyebrow-border)]" />
    </div>
  );
}
