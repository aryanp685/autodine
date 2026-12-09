import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginScreen } from '@/components/screens/LoginScreen';
import { safeLocalPath } from '@/lib/safe-next-path';
import { isProtectedAppPath } from '@/lib/route-policy';
import { createSupabaseServerClient, getValidStoredUser } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Sign in · AutoDine', robots: { index: false, follow: false } };

const APP_DESTINATION = '/dashboard';

/**
 * Where a signed-in visitor goes instead of the form: the screen they asked
 * for, as long as it is an application screen. `next` is untrusted, so a
 * public page, another sign-in form or anywhere off site falls back to the
 * dashboard — which also means this page can never send the browser back to a
 * form, itself included, so no redirect loop is possible.
 */
function signedInDestination(next: string | undefined): string {
  const target = safeLocalPath(next, APP_DESTINATION);
  const pathname = target.split('?')[0];

  return isProtectedAppPath(pathname) ? target : APP_DESTINATION;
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
