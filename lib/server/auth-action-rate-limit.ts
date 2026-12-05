import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { ipHash } from '@/lib/ip-hash';
import {
  consumeAuthActionBudget,
  type AuthAction,
  type AuthActionBudgetResult,
} from '@/lib/auth-action-budget';
import type { Database } from '@/lib/db/database';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

/** The salted caller fingerprint the address budget keys off. */
async function callerFingerprint(): Promise<string | null> {
  const salt =
    process.env.QR_VERIFICATION_SECRET || process.env.SUPABASE_SECRET_KEY || 'auth-action-rate-limit';
  try {
    return await ipHash(`auth-action:${salt}`);
  } catch {
    return null;
  }
}

/**
 * Charge one Auth action to this caller.
 *
 * Called from server actions that are about to hand an address to Supabase, so
 * a limiter that cannot answer is not allowed to become an outage: the change
 * returns 'unavailable' and the caller proceeds with a structured warning. The
 * allowance still applies whenever the store answers, and Supabase Auth keeps
 * its own limits underneath.
 */
export async function consumeAuthActionBudgetForCaller(
  action: AuthAction,
  account: string | null = null,
  admin: SupabaseClient<Database> | null = getSupabaseAdmin(),
): Promise<AuthActionBudgetResult> {
  if (!admin) return { allowed: false, reason: 'unavailable', retryAfterSeconds: null };

  const callerHash = await callerFingerprint();
  if (!callerHash) return { allowed: false, reason: 'unavailable', retryAfterSeconds: null };

  return consumeAuthActionBudget(action, account, callerHash, async (key, limit, windowSeconds) => {
    const { data, error } = await admin.rpc('hit_rate_limit', {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) return null;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;
    return { allowed: row.allowed, retryAfterSeconds: row.retry_after_seconds };
  });
}

/**
 * Report a limiter that could not answer. Operators see the fixed kind and the
 * action name only; the address never enters the log.
 */
export function reportAuthActionBudgetUnavailable(action: AuthAction): void {
  console.warn(
    `[autodine:alert] ${JSON.stringify({
      event: 'auth_action_budget_unavailable',
      kind: 'auth_action_budget_unavailable',
      severity: 'warning',
      action,
    })}`,
  );
}
