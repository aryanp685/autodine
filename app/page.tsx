import { Home } from '@/components/screens/HomeScreen';
import { ProductStructuredData } from '@/components/StructuredData';
import { headers } from 'next/headers';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AutoDine · Restaurant QR ordering, kitchen and counter',
  description: 'AutoDine runs QR menu ordering, the kitchen board and the counter in one mobile-first system.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'AutoDine · Restaurant QR ordering, kitchen and counter',
    description: 'AutoDine runs QR menu ordering, the kitchen board and the counter in one mobile-first system.',
    url: '/',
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
