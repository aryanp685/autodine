import type { ReactNode } from 'react';
import { StandaloneAnnouncementHost } from '@/components/announcements/StandaloneAnnouncementHost';
import { getOutletBar } from '@/lib/db/outlet-bar';

export default async function InvoiceLayout({ children }: { children: ReactNode }) {
  const outlet = await getOutletBar();
  return (
    <StandaloneAnnouncementHost restaurantId={outlet?.activeId ?? null}>
      {children}
    </StandaloneAnnouncementHost>
  );
}
