import { Home } from '@/components/screens/HomeScreen';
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

export default function HomePage() {
  return <Home />;
}
