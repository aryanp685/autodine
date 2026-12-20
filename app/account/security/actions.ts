'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

type Request =
  | { action: 'others' | 'start' }
  | { action: 'cancel'; factorId: string }
  | { action: 'verify' | 'remove'; factorId: string; code: string };

type Result =
  | { status: 'failed' | 'invalid' | 'ok' | 'unconfirmed' }
  | { status: 'setup'; setup: { id: string; qr: string; secret: string } };

// This action is reachable before MFA is complete. Only a challenge for
// this user's own factor may advance an existing password-only session.
export async function accountSecurityAction(request: Request): Promise<Result> {
  const failed = { status: 'failed' } as const;
  const client = await createSupabaseServerClient();
  if (!client || !request || typeof request !== 'object') return failed;
  const { auth } = client;
  const { data: { user }, error } = await auth.getUser();
  if (error || !user) return failed;
  const factors = user.factors?.filter(f => f.factor_type === 'totp') ?? [];
  const enrolled = factors.some(f => f.status === 'verified');
  if (request.action === 'others') {
    if (enrolled) {
      const assurance = await auth.mfa.getAuthenticatorAssuranceLevel();
      if (assurance.data?.currentLevel !== 'aal2') return failed;
    }
    const result = await auth.signOut({ scope: 'others' });
    if (result.error) return failed;
    const sessions = await client.rpc('account_sessions');
    if (sessions.error || !sessions.data?.some(s => s.is_current)) return { status: 'unconfirmed' };
    return sessions.data.some(s => !s.is_current) ? { status: 'unconfirmed' } : { status: 'ok' };
  }
  if (request.action === 'start') {
    if (enrolled) return failed;
    const sessions = await client.rpc('account_sessions');
    if (sessions.error || !sessions.data?.some(s => s.is_current)) return failed;
    const result = await auth.mfa.enroll({ factorType: 'totp', issuer: 'AutoDine' });
    if (result.error) return failed;
    const { id, totp } = result.data;
    return { status: 'setup', setup: { id, qr: totp.qr_code, secret: totp.secret } };
  }
  if (!('factorId' in request)) return failed;
  const factorId = request.factorId;
  const factor = factors.find(f => f.id === factorId);
  if (!factor) return failed;
  if (request.action === 'cancel') {
    if (factor.status !== 'unverified') return failed;
    return (await auth.mfa.unenroll({ factorId })).error ? failed : { status: 'ok' };
  }
  if (request.action !== 'verify' && request.action !== 'remove') return failed;
  if (factor.status !== 'verified' && (enrolled || request.action === 'remove')) return failed;
  if (typeof request.code !== 'string' || !/^[0-9]{6}$/.test(request.code)) return { status: 'invalid' };
  if (factor.status === 'unverified') {
    const sessions = await client.rpc('account_sessions');
    if (sessions.error || !sessions.data?.some(s => s.is_current)) return failed;
  }
  const verified = await auth.mfa.challengeAndVerify({ factorId, code: request.code });
  if (verified.error) return { status: 'invalid' };
  if (request.action === 'remove' && (await auth.mfa.unenroll({ factorId })).error) return failed;
  return { status: 'ok' };
}
