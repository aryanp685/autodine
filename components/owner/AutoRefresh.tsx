'use client';

import { useEffect, useState, useRef, useTransition } from 'react';
import { useOnlineStatus } from '@/lib/use-online-status';
import { useRouter } from 'next/navigation';

/**
 * A refresh that nobody has to ask for.
 *
 * THE PROBLEM
 *
 * Every owner screen is server-rendered from a database read. Only the kitchen
 * board ever refreshed itself, because a ticket that arrives late is food that
 * does not get cooked. The overview and the ledger had the same problem in a
 * quieter form: an order placed at 9:14 was invisible on the owner's laptop
 * until they pressed reload or changed a filter -- which is the manual work
 * this product exists to remove.
 *
 * WHAT THIS DOES
 *
 * Calls `router.refresh()` on an interval. That re-runs the Server Component
 * and patches the tree in place, so the filter in the URL, the scroll position
 * and any open menu all survive; a full reload would lose them every minute.
 * It also refreshes once when a background tab comes back into view, so a
 * laptop opened after lunch is not showing the morning.
 *
 * WHAT IT REFUSES TO DO
 *
 *   - Nothing while the tab is hidden: an overnight dashboard should not query
 *     the database every 45 seconds for a screen nobody is looking at.
 *   - Nothing while somebody is typing: re-rendering under a half-typed value
 *     is how a form loses a character and a user stops trusting the screen.
 *   - Nothing in demo mode, and nothing for a signed-out viewer.
 *   - Nothing during server rendering. The router hook is only reached after
 *     mount, inside its own component, so the server pass emits an empty
 *     string and never asks for a router that is not there.
 *
 * The interval is deliberately slow. This is an operator's overview, not a
 * ticker; the kitchen board has its own five-second polling loop for tickets
 * and waiter calls, using role-scoped server reads rather than Realtime.
 */

/** Exported for the test: the whole decision, with no DOM and no hooks. */
export function shouldSkipRefresh(
  doc: { hidden?: boolean; activeElement?: { tagName?: string; isContentEditable?: boolean } | null } | null,
): boolean {
  if (!doc) return true;
  if (doc.hidden) return true;
  const active = doc.activeElement ?? null;
  if (!active) return false;
  if (active.isContentEditable) return true;
  const tag = (active.tagName ?? '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select';
}

/** The loop itself. Mounted only on the client, which is why it may use the router. */
function RefreshLoop({ seconds, snapshot }: { seconds: number; snapshot: number }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const every = Math.max(15, seconds) * 1000;
  const [unconfirmed, setUnconfirmed] = useState<number | null>(null);
  const lastRequest = useRef<number | null>(null);
  const [retrying, startRetry] = useTransition();

  // Only a new server render confirms the read. A browser online event or
  // router.refresh() alone cannot establish that the data was refreshed.
  useEffect(() => {
    const timer = window.setTimeout(() => setUnconfirmed(snapshot), every * 3);
    return () => window.clearTimeout(timer);
  }, [snapshot, every]);

  useEffect(() => {
    if (online === false) setUnconfirmed(snapshot);
  }, [online, snapshot]);

  useEffect(() => {
    const tick = () => {
      if (navigator.onLine === false || shouldSkipRefresh(document)) return;
      const now = performance.now();
      if (lastRequest.current !== null && now - lastRequest.current < 1000) return;
      lastRequest.current = now;
      router.refresh();
    };

    const id = window.setInterval(tick, every);
    window.addEventListener('online', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [every, router]);

  if (online !== false && unconfirmed !== snapshot) return null;
  return (
    <aside className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hair bg-card px-4 py-3 text-sm text-gink print:hidden">
      <div role="status">
        <strong>{online === false ? 'Offline · Updates paused' : 'Waiting for fresh data'}</strong>
        <p>Orders and balances may have changed. Verify the latest details before taking payment.</p>
      </div>
      {online !== false && (
        <button type="button" disabled={retrying} className="min-h-11 rounded-lg border border-hair-strong px-4 font-semibold"
          onClick={() => {
            lastRequest.current = performance.now();
            startRetry(() => router.refresh());
          }}>
          {retrying ? 'Checking…' : 'Refresh now'}
        </button>
      )}
    </aside>
  );
}

export function AutoRefresh({
  enabled,
  seconds = 45,
  snapshot,
}: {
  /** False in demo mode and for a signed-out viewer. */
  enabled: boolean;
  /** Server render marker. Device clocks may differ, so compare only for equality. */
  snapshot: number;
  /** Floor of 15s, so a typo in a call site cannot turn this into a hammer. */
  seconds?: number;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!enabled || !mounted) return null;
  return <RefreshLoop seconds={seconds} snapshot={snapshot} />;
}
