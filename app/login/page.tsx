import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginScreen } from '@/components/screens/LoginScreen';
import { safeLocalPath } from '@/lib/safe-next-path';
import { createSupabaseServerClient, getValidStoredUser } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Sign in · AutoDine' };

/**
 * Where a signed-in visitor goes instead of the form. `next` is untrusted and
 * may name this very page, which would bounce forever, so /login is refused.
 */
function signedInDestination(next: string | undefined): string {
  const target = safeLocalPath(next, '/dashboard');
  return target === '/login' || target.startsWith('/login?') ? '/dashboard' : target;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; notice?: string; next?: string }>;
}) {
  const { error, notice, next } = await searchParams;

  // A visitor who already holds a live session never sees the form: an old tab,
  // a bookmark or a link that lands here would otherwise read as "signed out"
  // while the rest of the browser is signed in.
  const supabase = await createSupabaseServerClient();
  if (supabase && (await getValidStoredUser(supabase))) {
    redirect(signedInDestination(next));
  }

  return <LoginScreen error={error} notice={notice} next={next} />;
}
