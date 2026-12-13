import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TableVerifyScreen } from '@/components/screens/TableVerifyScreen';
import { isVerifyErrorReason, verifyErrorText } from '@/lib/qr-problem';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadTableAccess } from '@/lib/table-access';
import { parseGuestVerificationMode } from '@/lib/db/guest-verification-mode';
import { isQrToken } from '@/lib/table-session';
import { safeNextPath } from '@/lib/verify-next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Enter the code · AutoDine',
  // A table's card URL names a seat in a restaurant; there is nothing here for
  // a search visitor.
  robots: { index: false, follow: false },
};

/**
 * The six-digit form: /t/<card token>/code.
 *
 * WHY IT IS NO LONGER AT /t/<token>
 *
 * That address is what the QR itself carries, and it now opens the menu. A
 * guest who has just sat down should be reading dishes, not typing digits --
 * the code is asked for at checkout, where it decides whether an order may be
 * written. This page is the place to enter it when the guest arrives another
 * way: an expired session, the "enter the code" button on a gate screen, or a
 * link a member of staff sends them.
 *
 * Already verified at THIS table? Straight back to where they were going.
 * A session for another table in the same restaurant must not skip this
 * card's verification.
 */
export default async function TableVerifyCodePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ e?: string; next?: string; s?: string }>;
}) {
  const { token } = await params;
  const { e, next, s } = await searchParams;

  if (!isQrToken(token)) redirect('/t/problem?r=unreadable');
  if (!isSupabaseConfigured) redirect('/t/problem?r=offline');

  const supabase = await createSupabaseServerClient();
  if (!supabase) redirect('/t/problem?r=offline');

  const { data, error } = await supabase.rpc('public_qr_intro_with_mode', {
    p_public_token: token,
  });

  if (error) {
    console.error('[public_qr_intro_with_mode] unexpected failure', error);
    redirect('/t/problem?r=failed');
  }

  const row = Array.isArray(data) ? data[0] : undefined;

  // No row means the token is not a live card for a table in service, and no
  // code will make it one.
  if (!row) redirect('/t/problem?r=unreadable');

  const destination = safeNextPath(next, row.restaurant_slug);
  const verificationMode = parseGuestVerificationMode(row.guest_verification_mode);

  // The database is asked, not the cookie: a cookie that merely looks
  // unexpired proves nothing. Already holding a live session means there is
  // nothing to type, but only when the database says it is for this exact
  // table. A different table in the same restaurant is not a match.
  const access = await loadTableAccess(row.restaurant_slug);
  const alreadyAtThisTable = access.status === 'verified'
    && access.slug === row.restaurant_slug
    && access.tableLabel === row.table_label;
  if (alreadyAtThisTable) redirect(destination);

  // Scan-only restaurants have no digits to enter. Retry the same live card
  // through its normal GET path, which asks the database to admit or throttle
  // the scan and returns the guest to the safe destination.
  if (verificationMode === 'scan' || verificationMode === 'scan_confirm') {
    redirect(`/t/${encodeURIComponent(token)}?next=${encodeURIComponent(destination)}`);
  }
  if (verificationMode !== 'code') redirect('/t/problem?r=failed');

  return (
    <TableVerifyScreen
      token={token}
      restaurantName={row.restaurant_name}
      tableLabel={row.table_label}
      windowMinutes={Math.max(1, Math.round(row.window_seconds / 60))}
      // Only a path this file already knows survives; see lib/verify-next.ts.
      next={destination}
      {...(isVerifyErrorReason(e)
        ? { error: verifyErrorText(e, s ? Number(s) : null) }
        : {})}
    />
  );
}
