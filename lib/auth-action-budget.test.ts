import { describe, expect, it, vi } from 'vitest';

import {
  AUTH_ACTION_BUDGETS,
  authActionBudgetKeys,
  authActionLimitedMessage,
  consumeAuthActionBudget,
  type HitRateLimit,
} from '@/lib/auth-action-budget';

const CALLER = 'caller-fingerprint';

function always(allowed: boolean, retryAfterSeconds = 0): HitRateLimit {
  return async () => ({ allowed, retryAfterSeconds });
}

describe('authActionBudgetKeys', () => {
  it('never puts the email address in the key', () => {
    const keys = authActionBudgetKeys('passwordReset', 'Owner@Example.com', CALLER);
    expect(keys.address).toBe('auth:reset:addr:caller-fingerprint');
    expect(keys.account).not.toBeNull();
    expect(keys.account).not.toContain('@');
    expect(keys.account).not.toContain('Owner');
  });

  it('hashes the account so the same address maps to the same key in any case', () => {
    const a = authActionBudgetKeys('passwordReset', 'Owner@Example.com', CALLER).account;
    const b = authActionBudgetKeys('passwordReset', '  owner@example.com ', CALLER).account;
    expect(a).toBe(b);
  });

  it('keeps the two actions in separate key spaces', () => {
    expect(authActionBudgetKeys('googleStart', null, CALLER).address).toBe(
      'auth:google-start:addr:caller-fingerprint',
    );
    expect(authActionBudgetKeys('passwordReset', null, CALLER).account).toBeNull();
  });
});

describe('consumeAuthActionBudget', () => {
  it('allows a caller inside every allowance', async () => {
    const result = await consumeAuthActionBudget('googleStart', null, CALLER, always(true));
    expect(result).toEqual({ allowed: true });
  });

  it('charges the Google start budget once, keyed to the caller', async () => {
    const hit = vi.fn<HitRateLimit>(always(true));
    await consumeAuthActionBudget('googleStart', null, CALLER, hit);
    expect(hit).toHaveBeenCalledTimes(1);
    const [key, limit, windowSeconds] = hit.mock.calls[0];
    expect(key).toBe('auth:google-start:addr:caller-fingerprint');
    expect(limit).toBe(AUTH_ACTION_BUDGETS.googleStart[0].limit);
    expect(windowSeconds).toBe(AUTH_ACTION_BUDGETS.googleStart[0].windowSeconds);
  });

  it('refuses a reset when the caller budget is spent', async () => {
    const hit = vi.fn<HitRateLimit>(async (key) => ({
      allowed: key.includes(':addr:'),
      retryAfterSeconds: 240,
    }));
    const result = await consumeAuthActionBudget('passwordReset', 'owner@example.com', CALLER, hit);
    expect(hit).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ allowed: false, reason: 'limited', retryAfterSeconds: 240 });
  });

  it('refuses a reset when the account budget is spent and keeps the longer wait', async () => {
    const hit = vi.fn<HitRateLimit>(async (key) =>
      key.includes(':acct:') ? { allowed: false, retryAfterSeconds: 900 } : { allowed: true, retryAfterSeconds: 0 },
    );
    const result = await consumeAuthActionBudget('passwordReset', 'owner@example.com', CALLER, hit);
    expect(result).toEqual({ allowed: false, reason: 'limited', retryAfterSeconds: 900 });
  });

  it('skips the account budget when there is no account to key', async () => {
    const hit = vi.fn<HitRateLimit>(always(true));
    await consumeAuthActionBudget('passwordReset', null, CALLER, hit);
    expect(hit).toHaveBeenCalledTimes(1);
  });

  it('reports an unavailable store instead of pretending the caller was charged', async () => {
    const result = await consumeAuthActionBudget('passwordReset', 'owner@example.com', CALLER, async () => null);
    expect(result).toEqual({ allowed: false, reason: 'unavailable', retryAfterSeconds: null });
  });
});

describe('authActionLimitedMessage', () => {
  it('names a wait and never the address', () => {
    const message = authActionLimitedMessage('passwordReset', 601);
    expect(message).toContain('11 minutes');
    expect(message).not.toContain('@');
  });

  it('keeps a single minute grammatical', () => {
    expect(authActionLimitedMessage('googleStart', 30)).toContain('wait 1 minute');
  });
});
