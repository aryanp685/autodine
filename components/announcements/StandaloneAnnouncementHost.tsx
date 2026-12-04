'use client';

/**
 * Lightweight announcement host for staff-only standalone routes that live
 * outside StaffShell (the counter code display `/dashboard/display`, printable
 * bills `/bill/[id]`, and receipts `/invoice/*`).
 *
 * All overlays carry `print:hidden` so printed bills and invoices stay spotless.
 */

import type { ReactNode } from 'react';
import { GlobalAnnouncementProvider } from './GlobalAnnouncementProvider';
import { AnnouncementToasts } from './AnnouncementInbox';

export function StandaloneAnnouncementHost({
  restaurantId,
  children,
}: {
  restaurantId: string | null;
  children: ReactNode;
}) {
  return (
    <GlobalAnnouncementProvider restaurantId={restaurantId}>
      {children}
      <AnnouncementToasts offsetSidebar={false} />
    </GlobalAnnouncementProvider>
  );
}
