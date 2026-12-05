import { createHash } from 'node:crypto';

/**
 * How often one caller may start an Auth action that sends mail or bounces the
 * browser to Google.
 *
 * Sign-in already has its own allowance (lib/sign-in-attempt-budget.ts) because
 * a wrong password is the thing being counted there. These are different
 * actions with different abuse stories:
 *
 *   google-start — every click is a request to Supabase Auth and, from there, a
 *                  redirect to Google. A page that reloads in a loop or a
 *                  script hammering the form neither signs anybody in nor costs
 *                  a password check, but it does spend the project's Auth
 *                  quota. 20 starts in 10 minutes is far more than a person
 *                  retrying a blocked popup needs.
 *   password-reset — each allowed request sends an email. The address budget is
 *                  what stops one machine filling many inboxes; the account
 *                  budget stops a single inbox being filled from many machines.
 *                  Both are generous for a real person who mistyped their own
 *                  address once.
 *
 * Keys are hashed the same way sign-in keys are, so the rate-limit table never
 * holds an address.
 */
export const AUTH_ACTION_BUDGETS = {
  googleStart: [{ subject: 'address', limit: 20, windowSeconds: 600 }],
  passwordReset: [
    { subject: 'address', limit: 5, windowSeconds: 3600 },
    { subject: 'account', limit: 3, windowSeconds: 3600 },
  ],
} as const;

export type AuthAction = keyof typeof AUTH_ACTION_BUDGETS;

export type AuthActionBudgetResult =
  | { allowed: true }
  | { allowed: false; reason: 'limited'; retryAfterSeconds: number }
  | { allowed: false; reason: 'unavailable'; retryAfterSeconds: null };

/** One atomic bump of a counter key. Null means the store could not answer. */
export type HitRateLimit = (
  key: string,
  limit: number,
  windowSeconds: number,
) => Promise<{ allowed: boolean; retryAfterSeconds: number } | null>;

const KEY_PREFIX: Record<AuthAction, string> = {
  googleStart: 'auth:google-start',
  passwordReset: 'auth:reset',
};

export function authActionBudgetKeys(
  action: AuthAction,
  account: string | null,
  addressFingerprint: string,
): { address: string; account: string | null } {
  const prefix = KEY_PREFIX[action];
  return {
    address: `${prefix}:addr:${addressFingerprint}`,
    account: account
      ? `${prefix}:acct:${createHash('sha256').update(account.trim().toLowerCase()).digest('hex')}`
      : null,
  };
}

export async function consumeAuthActionBudget(
  action: AuthAction,
  account: string | null,
  addressFingerprint: string,
  hit: HitRateLimit,
): Promise<AuthActionBudgetResult> {
  const keys = authActionBudgetKeys(action, account, addressFingerprint);
  let retryAfterSeconds = 0;

  for (const budget of AUTH_ACTION_BUDGETS[action]) {
    const key = budget.subject === 'address' ? keys.address : keys.account;
    if (!key) continue;
    const outcome = await hit(key, budget.limit, budget.windowSeconds);
    if (!outcome) return { allowed: false, reason: 'unavailable', retryAfterSeconds: null };
    if (!outcome.allowed) retryAfterSeconds = Math.max(retryAfterSeconds, outcome.retryAfterSeconds);
  }

  return retryAfterSeconds > 0 ? { allowed: false, reason: 'limited', retryAfterSeconds } : { allowed: true };
}

function waitPhrase(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

/** A sentence that says the same thing whatever account was typed. */
export function authActionLimitedMessage(action: AuthAction, retryAfterSeconds: number): string {
  const wait = waitPhrase(retryAfterSeconds);
  return action === 'googleStart'
    ? `Too many Google sign-in attempts. Please wait ${wait} and try again, or use your email and password.`
    : `Too many reset emails have been requested. Wait ${wait}, then try again.`;
}
