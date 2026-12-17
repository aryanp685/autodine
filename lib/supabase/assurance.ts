import type { User } from '@supabase/supabase-js';

export function hasAuthenticator(user?: Pick<User, 'factors'> | null) {
  return user?.factors?.some(f => f.status === 'verified' && f.factor_type === 'totp') ?? false;
}

// Only call with the token authenticated by getUser and that response's factors.
// Cookie session.user, metadata and query parameters are never authoritative.
export function needsAuthenticator(user: Pick<User, 'id' | 'factors'>, verifiedToken?: string) {
  if (!hasAuthenticator(user)) return false;
  try {
    const claims = JSON.parse(Buffer.from(verifiedToken?.split('.')[1] ?? '', 'base64url').toString());
    return claims.sub !== user.id || claims.aal !== 'aal2';
  } catch {
    return true;
  }
}
