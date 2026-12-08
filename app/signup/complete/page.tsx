import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getStaffContextDetailed } from '@/lib/db/staff';
import { homeForRole } from '@/lib/db/team';
import { googleAccountName } from '@/lib/google-auth';
import { createSupabaseServerClient, getSessionUser } from '@/lib/supabase/server';
import { CompleteSignupScreen } from '@/components/screens/CompleteSignupScreen';

export const metadata: Metadata = { title: 'Finish setting up · AutoDine', robots: { index: false, follow: false } };

/**
 * The landing page for a Google owner who has no restaurant yet.
 *
 * It is deliberately reachable only with a live session, and it is idempotent:
 * an owner who already has a workspace (a back button, a second tab, a double
 * submit) is sent to their role's home instead of being asked for a name
 * again.
 */
export default async function CompleteSignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    redirect('/login?error=Sign-in%20is%20not%20available%20yet%3A%20the%20database%20is%20not%20connected.');
  }

  const user = await getSessionUser(supabase);
  if (!user) redirect('/login');

  const staff = await getStaffContextDetailed();
  if (staff.ok) redirect(homeForRole(staff.context.role));
  if (staff.reason === 'unconfigured') {
    redirect('/login?error=Sign-in%20is%20not%20available%20yet%3A%20the%20database%20is%20not%20connected.');
  }

  return (
    <CompleteSignupScreen
      error={error}
      fullName={googleAccountName(user.user_metadata)}
      email={user.email ?? ''}
    />
  );
}
