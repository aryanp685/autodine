import type { Metadata } from 'next';
import { PricingScreen } from '@/components/screens/PricingScreen';
import { PLANS } from '@/lib/plans';
import { inr } from '@/lib/demo-data';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { readPublicRestaurant } from '@/lib/db/public-restaurant';

/**
 * The title and description are the two strings a person reads in a search
 * result, and both were too short to say anything: "Pricing · AutoDine" is 18
 * characters where the result allows ~60, and the description was 108 where
 * Google shows ~155. An 18-character title loses every query the page could
 * rank for -- "qr ordering pricing", "restaurant software cost" -- because the
 * words are not in it.
 *
 * The price is in the title because it is the single most searched thing about
 * a pricing page, and it comes from lib/plans.ts rather than from a literal.
 */
const FROM_PRICE = inr(PLANS[0]?.price ?? 0);

export const metadata: Metadata = {
  title: `AutoDine Pricing — QR Table Ordering from ${FROM_PRICE} a Month`,
  description: `Autodine pricing: Starter ${FROM_PRICE}, Professional ${inr(PLANS[1]?.price ?? 0)}, Business ${inr(PLANS[2]?.price ?? 0)} a month. Table QR ordering, kitchen board and counter billing included.`,
  alternates: { canonical: '/pricing' },
  openGraph: {
    title: `AutoDine Pricing — QR Table Ordering from ${FROM_PRICE} a Month`,
    description: `Starter ${FROM_PRICE}, Professional ${inr(PLANS[1]?.price ?? 0)}, Business ${inr(PLANS[2]?.price ?? 0)} a month. Every plan includes table QR ordering, the kitchen board and counter billing.`,
    url: '/pricing',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'AutoDine pricing — QR ordering and restaurant management for Indian restaurants',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `AutoDine Pricing — from ${FROM_PRICE} a Month`,
    description: `Starter ${FROM_PRICE}, Professional ${inr(PLANS[1]?.price ?? 0)}, Business ${inr(PLANS[2]?.price ?? 0)} a month. Table QR ordering, kitchen board and counter billing included.`,
    images: ['/og-image.jpg'],
  },
};

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  const params = await searchParams;
  const { s } = params;

  let address: string | undefined;
  let phone: string | undefined;
  if (s?.trim()) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data } = await readPublicRestaurant(supabase, s);
      address = data?.address ?? undefined;
      phone = data?.phone ?? undefined;
    }
  }

  return <PricingScreen address={address} phone={phone} />;
}
