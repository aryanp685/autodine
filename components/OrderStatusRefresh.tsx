'use client';

/** Refresh only when the server's order state changes. An unchanged status
 * must not replace props under unsaved guest edits. New/editable orders still
 * need polling: the kitchen can start or cancel them at any moment. */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createStatusPoller, type PollerPhase } from '@/lib/order-status-poller';
import { readOrderStatus } from '@/components/GuestLiveStatus';
import { guestStatus } from '@/lib/guest-order-status';
import type { OrderStatusSnapshot } from '@/lib/guest-order-status';

export function OrderStatusRefresh({ slug, code, token, status, awaitingConfirmation, paymentStatus }: {
  slug: string; code: string; token: string;
  status: OrderStatusSnapshot['status']; awaitingConfirmation: boolean;
  paymentStatus: OrderStatusSnapshot['paymentStatus'];
}) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  const [phase, setPhase] = useState<PollerPhase | 'missing'>('idle');
  useEffect(() => {
    let alive = true;
    let refreshing = false;
    const poller = createStatusPoller({
      request: () => readOrderStatus({ slug, code, token }),
      isHidden: () => document.visibilityState === 'hidden' || navigator.onLine === false,
      onState: state => {
        if (alive) setPhase(state.phase === 'live' && state.failures > 0 ? 'reconnecting' : state.phase);
      },
      onMissing: () => { if (alive) setPhase('missing'); },
      onSnapshot: next => {
        if (!alive || refreshing) return;
        if (next.status !== status || next.awaitingConfirmation !== awaitingConfirmation || next.paymentStatus !== paymentStatus) {
          refreshing = true;
          router.refresh();
        }
      },
      // A counter-paid order sits at `served` while the bill is still
      // `pending`, and the ladder calls that terminal. The invite rides the
      // payment flip, so the loop must live until the money side settles too.
      shouldStop: snap => {
        if (snap.status === 'cancelled') return true;
        return guestStatus({ prepStatus: snap.status, awaitingConfirmation: snap.awaitingConfirmation }).terminal
          && snap.paymentStatus !== 'pending';
      },
    });
    const onVisible = () => { if (document.visibilityState === 'visible') poller.pollNow(); };
    const onOffline = () => setOffline(true);
    const onOnline = () => {
      setOffline(false);
      setPhase(current => current === 'missing' || current === 'stopped' ? current : 'checking');
      poller.pollNow();
    };
    setOffline(navigator.onLine === false);
    window.addEventListener('offline', onOffline);
    poller.start();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      alive = false;
      poller.stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [router, slug, code, token, status, awaitingConfirmation, paymentStatus]);

  if (phase === 'stopped') return null;
  if (phase === 'missing') {
    return <p role="status" className="text-center text-xs text-gink-64">Tracking unavailable. Check with the counter before ordering again.</p>;
  }
  if (offline || phase === 'reconnecting') {
    return (
      <p role="status" className="text-center text-xs text-gink-64">
        {offline ? 'Offline · Updates paused.' : 'Reconnecting · Retrying automatically.'} Showing the last known order status.
      </p>
    );
  }
  return (
    <p role="status" className="inline-flex items-center gap-1.5 text-[11px] text-gink-46">
      {phase === 'live' && <span
        aria-hidden="true"
        className="g-live-dot size-1.5 rounded-full"
        style={{ backgroundColor: 'var(--g-ok)' }}
      />}
      {phase === 'live' ? 'Live · Status updates on its own' : 'Status updates on its own'}
    </p>
  );
}
