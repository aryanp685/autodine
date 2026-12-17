import type { Metadata } from 'next';
import { AutoRefresh } from '@/components/owner/AutoRefresh';
import { KotScreen } from '@/components/screens/KotScreen';
import { getKotScreenData } from '@/lib/db/kot';
import { getOutletBar } from '@/lib/db/outlet-bar';

export const metadata: Metadata = {
  title: 'KOT · AutoDine',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function KotPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const params = await searchParams;
  const day = params.day === 'all' ? 'all' : 'today';

  const [data, outlet] = await Promise.all([
    getKotScreenData({ day }),
    getOutletBar(),
  ]);

  return (
    <>
      <AutoRefresh snapshot={Date.now()} enabled={data.live && !data.blocked} seconds={15} />
      <KotScreen data={data} outlet={outlet} day={day} />
    </>
  );
}
