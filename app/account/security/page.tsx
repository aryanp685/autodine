import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signOutAction } from '@/app/auth/actions';
import { safeLocalPath } from '@/lib/safe-next-path';
import { isProtectedAppPath } from '@/lib/route-policy';
import { needsAuthenticator } from '@/lib/supabase/assurance';
import { SUPABASE_URL } from '@/lib/supabase/env';
import { readStoredSession } from '@/lib/supabase/session';
import { createSupabaseServerClient, getValidStoredUser } from '@/lib/supabase/server';
import { AccountSecurity } from './AccountSecurity';

export const metadata = { title: 'Account security · AutoDine', robots: { index: false, follow: false } };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ next?: string; setup?: string }> }) {
  const client = await createSupabaseServerClient();
  if (!client) return <main className="p-6">Account security requires a connected account.</main>;
  const user = await getValidStoredUser(client);
  if (!user) redirect('/login?next=/account/security');
  const session = readStoredSession((await cookies()).getAll(), SUPABASE_URL);
  const challenge = needsAuthenticator(user, session?.accessToken);
  const { next, setup } = await searchParams;
  const target = safeLocalPath(next, '/dashboard');
  const factors = user.factors?.filter((f) => f.factor_type === 'totp' && f.status === 'verified')
    .map((f) => ({ id: f.id, label: f.friendly_name || 'Authenticator' })) ?? [];
  const sessions = challenge ? null : (await client.rpc('account_sessions')).data;

  return (
    <main data-surface="owner" className="min-h-dvh bg-paper px-4 py-10 text-gink">
      <div className="mx-auto max-w-lg space-y-5">
        <p className="text-xs font-semibold uppercase tracking-widest">AutoDine · Account</p>
        <h1 className="text-2xl font-semibold">{challenge ? 'Verify your sign-in' : 'Account security'}</h1>
        {setup === 'required' && !factors.length && (
          <p role="status" className="text-sm">Owner and manager access requires two-step verification.
            Set up an authenticator below, then return to the dashboard.</p>
        )}
        <AccountSecurity
          challenge={challenge}
          factors={factors}
          sessions={sessions}
          destination={isProtectedAppPath(target.split('?')[0]) || target.startsWith('/join/') || target === '/reset-password' ? target : '/dashboard'}
        />
        <div className="flex justify-between text-sm">
          {!challenge && <Link className="underline" href="/dashboard">Back to dashboard</Link>}
          <form action={signOutAction}><button type="submit" className="underline">Sign out</button></form>
        </div>
      </div>
    </main>
  );
}
