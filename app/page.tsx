import { Home } from '@/components/screens/HomeScreen';
import { ProductStructuredData } from '@/components/StructuredData';
import { headers } from 'next/headers';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AutoDine · Restaurant QR ordering, kitchen and counter',
  description: 'AutoDine gives guests QR menu ordering at the table and gives staff the kitchen board, counter billing and reports in one dashboard. 21-day trial.',
  alternates: { canonical: '/' },
  /**
   * A page-level `openGraph` REPLACES the layout's rather than merging into it,
   * so every field that should appear on the card has to be repeated here.
   * Omitting `images` is what left the homepage with no og:image at all while
   * every other page had one.
   */
  openGraph: {
    type: 'website',
    siteName: 'AutoDine',
    locale: 'en_IN',
    title: 'AutoDine · Restaurant QR ordering, kitchen and counter',
    description:
      'AutoDine gives guests QR menu ordering at the table and gives staff the kitchen board, counter billing and reports in one dashboard. 21-day trial.',
    url: '/',
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'AutoDine — QR ordering and restaurant management for Indian restaurants',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AutoDine · QR ordering and restaurant management',
    description:
      'Guests scan, order and pay at the counter; the kitchen sees every ticket live. Built for Indian restaurants.',
    images: ['/og-image.jpg'],
  },
};

/**
 * The homepage is the only page that describes the product itself, so it is the
 * only page that emits SoftwareApplication and FAQPage. Both are built from the
 * same arrays the visible copy renders (lib/plans.ts, lib/faq.ts), which is what
 * keeps a rich result eligible: Google requires the answer to be on the page.
 */
export default async function HomePage() {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <>
      <ProductStructuredData nonce={nonce} />
      <Home />
    </>
  );
}
