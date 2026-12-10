import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { PlanWelcomeScreen } from '@/components/screens/PlanWelcomeScreen';
import { PLAN_PRICES } from '@/lib/billing/catalog';
import { getSubscriptionScreenData } from '@/lib/db/subscription-screen';
import { getOutletBar } from '@/lib/db/outlet-bar';

export const metadata: Metadata = {
  title: 'Plan checkout · AutoDine',
  robots: { index: false, follow: false },
};

/**
 * The page a payment provider sends the browser back to.
 *
 * It reads subscription and payment history fresh on every request. The
 * checkout start marker is matched against a successful payment for this plan;
 * an already-active plan by itself is not proof that this checkout succeeded.
 */
export const dynamic = 'force-dynamic';

export default async function PlanWelcomePage({
  params,
  searchParams,
}: {
  params: Promise<{ plan: string }>;
  searchParams: Promise<{ checkout_reference?: string | string[] }>;
}) {
  const [{ plan: planId }, query] = await Promise.all([params, searchParams]);
  const checkoutReference = typeof query.checkout_reference === 'string'
    ? query.checkout_reference
    : null;
  const plan = PLAN_PRICES.find((entry) => entry.id === planId);
  if (!plan) notFound();

  const [result] = await Promise.all([getSubscriptionScreenData(getOutletBar)]);
  if (!result.ok) redirect('/login');

  return (
    <PlanWelcomeScreen
      plan={plan}
      data={result.data}
      outlet={result.outlet}
      checkoutReference={checkoutReference}
    />
  );
}
