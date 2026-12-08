'use client';

/**
 * AnnouncementInbox & AnnouncementToasts
 *
 * Written-notification UI — visible on EVERY staff page via StaffShell and
 * StandaloneAnnouncementHost (/dashboard/display, /bill/*, /invoice/*).
 * - Bell icon with unread badge in the top bar
 * - Dropdown list: newest first, table + items + note + time + Mark attended
 * - Large, high-visibility TOP alert banner showing Table No + full order menu
 *   (or Waiter Call + direct "Mark attended" action)
 * - Works even when Sound is OFF (written always delivered)
 */

import { useState, useEffect, useRef, useCallback, useMemo, type CSSProperties } from 'react';
import { useAnnouncementsOptional, type AnnouncementContextValue } from './GlobalAnnouncementProvider';
import { AnnouncementSettings } from './AnnouncementSettings';
import { extractWaiterCallId } from '@/lib/announcements/store';
import type { WrittenNotification } from '@/lib/announcements/types';

const WAITER_BANNER_MS = 45_000;
const MAX_VISIBLE_WAITER_BANNERS = 3;

function KindGlyph({ kind, size = 14 }: { kind: string; size?: number }) {
  if (kind === 'waiter') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8.5a6 6 0 1 0-12 0c0 4.4-1.6 5.5-1.6 5.5h15.2S18 12.9 18 8.5" />
        <path d="M13.7 18.2a2 2 0 0 1-3.4 0" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 3h12l1.5 4.5H4.5L6 3Z" />
      <path d="M5 7.5V21h14V7.5" />
      <path d="M9.5 21v-5.5h5V21" />
    </svg>
  );
}

function BellGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8.5a6 6 0 1 0-12 0c0 4.4-1.6 5.5-1.6 5.5h15.2S18 12.9 18 8.5" />
      <path d="M13.7 18.2a2 2 0 0 1-3.4 0" />
    </svg>
  );
}

function VolumeGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5L6 9H2v6h4l5 4V5Z" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function CheckGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function ClockLabel({ iso }: { iso: number | string }) {
  return (
    <>
      {new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })}
    </>
  );
}

function isTakeawayLabel(table: string | undefined): boolean {
  const trimmed = (table ?? '').trim();
  return trimmed === '' || /^(takeaway|take away|counter|parcel)$/i.test(trimmed);
}

function totalItemCount(n: WrittenNotification): number {
  if (!n.orderDetails?.items?.length) return 0;
  return n.orderDetails.items.reduce((sum, item) => sum + (item.qty || 0), 0);
}

export function AnnouncementInbox() {
  const ctx = useAnnouncementsOptional();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'inbox' | 'settings'>('inbox');
  const [confirmClear, setConfirmClear] = useState(false);
  const [resolveErrors, setResolveErrors] = useState<Record<string, string>>({});

  // Escape closes the panel; closing it drops a half-finished "Clear all?"
  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      setView('inbox');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // A half-pressed "Clear all?" reverts on its own so it never sits armed
  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  if (!ctx) return null;

  const { notifications, unreadCount, markRead, markAllRead, clearAll, dismiss, resolveWaiterCall } = ctx;
  const resolvingCallIds = ctx.resolvingCallIds ?? {};

  const canResolveWaiterCall = typeof resolveWaiterCall === 'function';

  const handleResolve = async (callId: string) => {
    if (!canResolveWaiterCall) return;
    setResolveErrors((prev) => {
      if (!prev[callId]) return prev;
      const next = { ...prev };
      delete next[callId];
      return next;
    });
    const result = await resolveWaiterCall(callId);
    if (!result.ok && result.error) {
      setResolveErrors((prev) => ({ ...prev, [callId]: result.error! }));
    }
  };

  return (
    <div className="relative print:hidden">
      <button
        type="button"
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative grid size-11 shrink-0 place-items-center rounded-full border border-hair bg-card text-gink-64 transition-[background-color,color,box-shadow,transform] duration-150 ease-[var(--o-ease)] hover:-translate-y-px hover:bg-paper-deep hover:text-gink hover:shadow-[var(--p-shadow-1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] active:translate-y-0 sm:size-9"
      >
        <BellGlyph />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--p-accent)] px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-[var(--p-card)]">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* Backdrop */}
          <button
            type="button"
            aria-label="Close notifications"
            className="fixed inset-0 z-40 bg-transparent"
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-label="Announcement notifications"
            className="fixed inset-x-3 top-[64px] z-50 overflow-hidden rounded-[16px] border border-hair-strong bg-card shadow-[var(--p-shadow-2)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[408px]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-hair px-4 py-3">
              {view === 'settings' ? (
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setView('inbox')}
                    aria-label="Back to notifications"
                    className="-ml-1 grid size-7 shrink-0 place-items-center rounded-full text-gink-64 transition-colors hover:bg-gink-07 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                  </button>
                  <h2 className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-gink">
                    Sound &amp; language
                  </h2>
                </div>
              ) : (
                <div className="flex items-baseline gap-2">
                  <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-gink">
                    Notifications
                  </h2>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[var(--p-accent-soft)] px-2 py-[2px] text-[10.5px] font-semibold text-[var(--p-accent-strong)]">
                      {unreadCount} new
                    </span>
                  )}
                </div>
              )}

              {view === 'inbox' ? (
                <div className="flex shrink-0 items-center gap-0.5">
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      disabled={unreadCount === 0}
                      className="rounded-full px-2 py-1 text-[11.5px] font-medium text-gink-64 transition-colors hover:bg-gink-07 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      Mark all read
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirmClear) {
                          setConfirmClear(true);
                          return;
                        }
                        clearAll();
                        setConfirmClear(false);
                      }}
                      aria-label={confirmClear ? 'Confirm clear all notifications' : 'Clear all notifications'}
                      className={[
                        'rounded-full px-2 py-1 text-[11.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]',
                        confirmClear
                          ? 'bg-[var(--p-accent)] text-white hover:opacity-90'
                          : 'text-gink-64 hover:bg-gink-07 hover:text-gink',
                      ].join(' ')}
                    >
                      {confirmClear ? 'Clear all?' : 'Clear all'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setView('settings')}
                    aria-label="Announcement settings"
                    className="ml-0.5 grid size-7 place-items-center rounded-full text-gink-64 transition-colors hover:bg-gink-07 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5 2 2 0 1 1-4 0 1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H10a1.7 1.7 0 0 0 1-1.5 2 2 0 1 1 4 0 1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1 2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.5 1Z" />
                    </svg>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="grid size-7 shrink-0 place-items-center rounded-full text-gink-46 transition-colors hover:bg-gink-07 hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              )}
            </div>

            {view === 'settings' && (
              <div className="max-h-[62vh] overflow-auto overscroll-contain bg-paper-deep/40 p-3">
                <AnnouncementSettings />
              </div>
            )}

            <div hidden={view !== 'inbox'} className="max-h-[56vh] overflow-auto overscroll-contain">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                  <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-paper-deep text-gink-46">
                    <BellGlyph />
                  </span>
                  <p className="max-w-[240px] text-[11.5px] leading-relaxed text-gink-46">
                    <span className="font-medium text-gink">All quiet.</span> New orders and
                    waiter calls will land here.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-hair">
                  {notifications.map((n) => {
                    const callId = n.kind === 'waiter' ? extractWaiterCallId(n) : null;
                    const busy = Boolean(callId && resolvingCallIds[callId]);
                    const errText = callId ? resolveErrors[callId] : undefined;

                    return (
                      <li
                        key={n.id}
                        data-notification-id={n.id}
                        className={[
                          'group relative flex gap-3 px-4 py-3.5 transition-colors',
                          !n.read
                            ? 'bg-[color-mix(in_oklab,var(--p-accent-soft)_34%,transparent)]'
                            : 'hover:bg-paper-deep/60',
                        ].join(' ')}
                      >
                        <span
                          aria-hidden="true"
                          className={[
                            'mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px]',
                            n.kind === 'waiter'
                              ? 'bg-[color-mix(in_oklab,var(--p-live)_12%,transparent)] text-[var(--p-live)]'
                              : 'bg-[color-mix(in_oklab,var(--p-accent)_10%,transparent)] text-[var(--p-accent-strong)]',
                          ].join(' ')}
                        >
                          <KindGlyph kind={n.kind} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-semibold leading-snug tracking-[-0.005em] text-gink">
                              {n.title}
                            </p>
                            <span className="shrink-0 pt-0.5 text-[10.5px] tabular-nums text-gink-46">
                              <ClockLabel iso={n.createdAt} />
                            </span>
                          </div>
                          <p className="mt-0.5 text-[12px] leading-snug text-gink-64">{n.body}</p>
                          {n.orderDetails && (
                            <div className="mt-2 rounded-[9px] border border-hair bg-paper-deep/70 px-3 py-2">
                              <p className="text-[11px] font-semibold tracking-[0.04em] text-gink uppercase">
                                {n.orderDetails.code}
                              </p>
                              <ul className="mt-1 space-y-0.5">
                                {n.orderDetails.items.map((it, idx) => (
                                  <li key={idx} className="text-[11.5px] leading-snug text-gink-64">
                                    <span className="font-medium tabular-nums text-gink">{it.qty}×</span> {it.name}
                                    {it.detail ? ` · ${it.detail}` : ''}
                                  </li>
                                ))}
                              </ul>
                              {n.orderDetails.note && (
                                <p className="mt-1.5 border-l-2 border-[var(--p-accent)] pl-2 text-[11.5px] italic leading-snug text-gink-64">
                                  “{n.orderDetails.note}”
                                </p>
                              )}
                            </div>
                          )}
                          {errText ? (
                            <p role="alert" className="mt-1.5 text-[11px] font-medium text-[var(--p-accent-strong)]">
                              {errText}
                            </p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-2.5">
                            <span className="text-[10.5px] font-medium tracking-[0.06em] text-gink-46 uppercase">
                              {n.kind === 'order' ? 'Order' : 'Waiter call'}
                            </span>
                            {n.kind === 'waiter' && n.resolved && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--p-live)_14%,transparent)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--p-live)]">
                                <CheckGlyph size={11} />
                                Attended
                              </span>
                            )}
                            {n.kind === 'waiter' && callId && !n.resolved && canResolveWaiterCall && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleResolve(callId)}
                                className="inline-flex items-center gap-1 rounded-full bg-[var(--p-live)] px-2.5 py-0.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                              >
                                <CheckGlyph size={11} />
                                {busy ? 'Clearing…' : 'Mark attended'}
                              </button>
                            )}
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => markRead(n.id)}
                                className="text-[10.5px] font-semibold text-[var(--p-accent-strong)] transition-opacity hover:opacity-70"
                              >
                                Mark read
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => dismiss(n.id)}
                              className="ml-auto text-[10.5px] font-medium text-gink-46 opacity-0 transition-opacity hover:text-gink group-hover:opacity-100 focus-visible:opacity-100"
                              aria-label={`Dismiss ${n.title}`}
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                        {!n.read && (
                          <span aria-hidden="true" className="absolute left-1.5 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-[var(--p-accent)]" />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Top notification banner stack: surfaces newly arrived orders (with big Table
 * badge + full order menu list + note) and waiter calls (with direct "Mark
 * attended" resolution) across every active staff screen.
 *
 * Uses client `receivedAt` (immune to server clock skew) and tracks shown IDs
 * instead of `notifications.length` so alerts never stop after reaching the
 * 50-item inbox cap.
 */
export function AnnouncementToasts({ offsetSidebar = true }: { offsetSidebar?: boolean }) {
  const ctx = useAnnouncementsOptional();
  if (!ctx) return null;
  return <AnnouncementToastsInner ctx={ctx} offsetSidebar={offsetSidebar} />;
}

function AnnouncementToastsInner({
  ctx,
  offsetSidebar,
}: {
  ctx: AnnouncementContextValue;
  offsetSidebar: boolean;
}) {
  const { notifications, settings, voiceAvailable, gestured, enableSound, resolveWaiterCall } = ctx;
  const resolvingCallIds = ctx.resolvingCallIds ?? {};
  const pendingVoiceCount = ctx.pendingVoiceCount ?? 0;
  const completedOrderIds = ctx.completedOrderIds ?? [];
  const completedOrderIdSet = useMemo(() => new Set(completedOrderIds), [completedOrderIds]);
  const activeAnnouncementId = ctx.activeAnnouncementId ?? null;

  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const [bannerErrors, setBannerErrors] = useState<Record<string, string>>({});
  const mountedAtRef = useRef<number>(Date.now());
  const shownIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const hideToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setVisibleIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : prev));
  }, []);

  // Track genuinely new arrivals. Order banners are lifecycle-driven: they
  // stay until the provider reports completed speech, not for a fixed timer.
  useEffect(() => {
    const newcomers: WrittenNotification[] = [];
    for (const n of notifications) {
      if (shownIdsRef.current.has(n.id)) continue;
      if (n.kind === 'waiter' && n.resolved) {
        shownIdsRef.current.add(n.id);
        continue;
      }
      if (n.kind === 'order' && completedOrderIdSet.has(n.id.slice('order:'.length))) {
        shownIdsRef.current.add(n.id);
        continue;
      }
      const receivedMs = Date.parse(n.receivedAt || n.createdAt);
      if (!Number.isNaN(receivedMs) && receivedMs >= mountedAtRef.current) {
        shownIdsRef.current.add(n.id);
        newcomers.push(n);
      } else {
        // Restored persisted history from before mount — never replay as a banner
        shownIdsRef.current.add(n.id);
      }
    }

    if (newcomers.length > 0) {
      // Bound shownIdsRef size for long-running kiosk displays
      if (shownIdsRef.current.size > 400) {
        const keep = new Set(notifications.map((n) => n.id));
        shownIdsRef.current = keep;
      }

      const freshIds = newcomers.map((n) => n.id);
      const activeMap = new Map(notifications.map((n) => [n.id, n]));
      setVisibleIds((prev) => {
        const merged = [...freshIds, ...prev.filter((id) => !freshIds.includes(id))];
        const orderIds = merged.filter((id) => {
          const item = activeMap.get(id);
          return item?.kind === 'order' && !completedOrderIdSet.has(item.id.slice('order:'.length));
        });
        const waiterIds = merged.filter((id) => {
          const item = activeMap.get(id);
          return item?.kind === 'waiter' && !item.resolved;
        }).slice(0, MAX_VISIBLE_WAITER_BANNERS);
        const visible = [...orderIds, ...waiterIds];
        const keep = new Set(visible);
        for (const id of merged) {
          if (keep.has(id)) continue;
          const timer = timersRef.current.get(id);
          if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(id);
          }
        }
        return visible;
      });

      for (const n of newcomers.filter((item) => item.kind === 'waiter').slice(0, MAX_VISIBLE_WAITER_BANNERS)) {
        if (n.kind !== 'waiter') continue;
        const prevTimer = timersRef.current.get(n.id);
        if (prevTimer) clearTimeout(prevTimer);
        const timer = setTimeout(() => {
          timersRef.current.delete(n.id);
          setVisibleIds((prev) => prev.filter((id) => id !== n.id));
        }, WAITER_BANNER_MS);
        timersRef.current.set(n.id, timer);
      }
    }

    // Auto-clear resolved waiter calls and successfully announced orders
    // (including orders completed by the elected speaker on another device).
    setVisibleIds((prev) => {
      if (prev.length === 0) return prev;
      const activeMap = new Map(notifications.map((n) => [n.id, n]));
      const filtered = prev.filter((id) => {
        const item = activeMap.get(id);
        if (!item) return false;
        if (item.kind === 'waiter' && item.resolved) return false;
        if (item.kind === 'order' && completedOrderIdSet.has(item.id.slice('order:'.length))) return false;
        return true;
      });
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [notifications, completedOrderIdSet]);

  // Clear all timers on unmount
  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const timer of map.values()) clearTimeout(timer);
      map.clear();
    };
  }, []);

  const canResolveWaiterCall = typeof resolveWaiterCall === 'function';

  const handleResolveBanner = async (n: WrittenNotification, callId: string) => {
    if (!canResolveWaiterCall) return;
    setBannerErrors((prev) => {
      if (!prev[n.id]) return prev;
      const next = { ...prev };
      delete next[n.id];
      return next;
    });
    const res = await resolveWaiterCall(callId);
    if (res.ok) {
      hideToast(n.id);
    } else if (res.error) {
      setBannerErrors((prev) => ({ ...prev, [n.id]: res.error! }));
    }
  };

  const toShow = visibleIds
    .map((id) => notifications.find((n) => n.id === id))
    .filter((n): n is WrittenNotification => Boolean(n)
      && !(n!.kind === 'waiter' && n!.resolved)
      && !(n!.kind === 'order' && completedOrderIdSet.has(n!.id.slice('order:'.length))));

  const showUnlockChip = Boolean(settings.soundOn && !gestured && (voiceAvailable || pendingVoiceCount > 0));

  if (toShow.length === 0 && !showUnlockChip) return null;

  return (
    <div
      data-surface="owner"
      data-announcement-top-stack=""
      aria-live="assertive"
      className={[
        'pointer-events-none fixed top-3 right-3 left-3 z-[60] flex max-h-[calc(100dvh-3rem)] flex-col items-center gap-3 overflow-y-auto overscroll-contain print:hidden',
        offsetSidebar ? 'md:right-5 md:left-[260px]' : '',
      ].join(' ')}
    >
      {showUnlockChip && (
        <button
          type="button"
          data-voice-unlock=""
          onClick={enableSound}
          className={[
            'pointer-events-auto inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12.5px] font-semibold shadow-[var(--p-shadow-1)] transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]',
            pendingVoiceCount > 0
              ? 'border-[var(--p-accent)] bg-[var(--p-accent)] text-white'
              : 'border-hair-strong bg-card/95 text-gink backdrop-blur-sm hover:bg-paper-deep',
          ].join(' ')}
        >
          <VolumeGlyph size={14} />
          {pendingVoiceCount > 0
            ? `Tap to play ${pendingVoiceCount} pending voice alert${pendingVoiceCount > 1 ? 's' : ''}`
            : 'Tap anywhere to enable automatic voice alerts'}
        </button>
      )}

      {toShow.map((n) => {
        const takeaway = isTakeawayLabel(n.table);
        const callId = n.kind === 'waiter' ? extractWaiterCallId(n) : null;
        const busy = Boolean(callId && resolvingCallIds[callId]);
        const ringCount = n.ringCount && n.ringCount > 1 ? n.ringCount : 1;
        const itemCount = totalItemCount(n);
        const errText = bannerErrors[n.id];

        if (n.kind === 'waiter') {
          return (
            <div
              key={n.id}
              role="alert"
              data-announcement-toast={n.id}
              data-announcement-kind="waiter"
              className="toast-drop-in pointer-events-auto relative w-full max-w-[640px] overflow-hidden rounded-[18px] border-2 border-[var(--p-live)] bg-card shadow-[var(--p-shadow-2)]"
            >
              <div aria-hidden="true" className="h-1.5 w-full bg-[var(--p-live)]" />
              <div className="flex flex-col gap-3.5 bg-[color-mix(in_oklab,var(--p-live)_8%,var(--p-card))] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-4">
                <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
                  <div className="flex shrink-0 flex-col items-center justify-center rounded-[14px] bg-[var(--p-live)] px-4 py-2.5 text-white shadow-[var(--p-shadow-1)]">
                    <span className="text-[10px] font-bold tracking-[0.14em] uppercase opacity-90">
                      Table
                    </span>
                    <span className="mt-0.5 text-[24px] leading-none font-extrabold tracking-[-0.02em] tabular-nums sm:text-[28px]">
                      {n.table}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold tracking-[0.11em] text-[var(--p-live)] uppercase">
                        <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-[var(--p-live)]" />
                        <KindGlyph kind="waiter" size={14} />
                        Waiter Call
                      </span>
                      {ringCount > 1 && (
                        <span className="rounded-full bg-[var(--p-live)] px-2 py-0.5 text-[10.5px] font-bold tracking-[0.04em] text-white uppercase">
                          Reminder #{ringCount}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[16px] leading-snug font-bold tracking-[-0.01em] text-gink sm:text-[18px]">
                      {n.body}
                    </p>
                    <p className="mt-0.5 text-[12px] tabular-nums text-gink-46">
                      <ClockLabel iso={n.createdAt} />
                    </p>
                    {errText ? (
                      <p className="mt-1 text-[12px] font-medium text-[var(--p-accent-strong)]">
                        {errText}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-stretch">
                  {callId && canResolveWaiterCall && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveBanner(n, callId)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--p-live)] px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-live)] disabled:opacity-60 sm:flex-none"
                    >
                      <CheckGlyph size={14} />
                      {busy ? 'Clearing…' : 'Mark attended'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => hideToast(n.id)}
                    className="inline-flex min-h-9 items-center justify-center rounded-full border border-hair-strong bg-card px-3.5 py-1.5 text-[12.5px] font-medium text-gink-64 transition-colors hover:bg-paper-deep hover:text-gink"
                  >
                    Hide
                  </button>
                </div>
              </div>
              <span
                aria-hidden="true"
                style={{ '--toast-duration': `${WAITER_BANNER_MS / 1000}s` } as CSSProperties}
                className="toast-life absolute inset-x-0 bottom-0 h-[3px] origin-left bg-[var(--p-live)]/75"
              />
            </div>
          );
        }

        // Order notification banner — large, prominent, full order menu visible
        return (
          <div
            key={n.id}
            role="status"
            data-announcement-toast={n.id}
            data-announcement-kind="order"
            className="toast-drop-in pointer-events-auto relative w-full max-w-[640px] overflow-hidden rounded-[18px] border-2 border-[var(--p-accent)] bg-card shadow-[var(--p-shadow-2)]"
          >
            <div aria-hidden="true" className="h-1.5 w-full bg-[var(--p-accent)]" />
            {/* Header strip with giant Table badge + Order code */}
            <div className="flex items-center justify-between gap-3 border-b border-hair bg-[color-mix(in_oklab,var(--p-accent-soft)_65%,var(--p-card))] px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex shrink-0 flex-col items-center justify-center rounded-[13px] bg-[var(--p-accent)] px-3.5 py-2 text-white shadow-[var(--p-shadow-1)] sm:px-4">
                  <span className="text-[9.5px] font-bold tracking-[0.14em] uppercase opacity-90">
                    {takeaway ? 'Order' : 'Table'}
                  </span>
                  <span className="mt-0.5 text-[21px] leading-none font-extrabold tracking-[-0.02em] tabular-nums sm:text-[25px]">
                    {takeaway ? 'Takeaway' : n.table}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold tracking-[0.11em] text-[var(--p-accent-strong)] uppercase">
                      <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-[var(--p-accent)]" />
                      <KindGlyph kind="order" size={13} />
                      New Order
                    </span>
                    {n.orderDetails?.code && (
                      <span className="rounded-[7px] border border-hair-strong bg-card px-2 py-0.5 font-mono text-[12px] font-bold tracking-[0.03em] text-gink">
                        {n.orderDetails.code}
                      </span>
                    )}
                    {itemCount > 0 && (
                      <span className="rounded-full bg-paper-deep px-2 py-0.5 text-[11px] font-semibold tabular-nums text-gink-64">
                        {itemCount} {itemCount === 1 ? 'item' : 'items'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[13.5px] font-semibold text-gink sm:text-[14.5px]">
                    {n.title}
                    <span className="ml-2 text-[11.5px] font-normal tabular-nums text-gink-46">
                      <ClockLabel iso={n.createdAt} />
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => hideToast(n.id)}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-hair bg-card text-[17px] leading-none text-gink-64 transition-colors hover:bg-paper-deep hover:text-gink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
                aria-label={n.title ? `Hide the “${n.title}” alert` : 'Hide this alert'}
              >
                ×
              </button>
            </div>

            {/* Full structured order menu */}
            <div className="px-4 py-3 sm:px-5 sm:py-3.5">
              {n.orderDetails && n.orderDetails.items.length > 0 ? (
                <>
                  <ul
                    data-announcement-order-items=""
                    className="max-h-[38vh] divide-y divide-hair overflow-y-auto overscroll-contain"
                  >
                    {n.orderDetails.items.map((it, idx) => (
                      <li key={idx} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0">
                        <span className="mt-0.5 inline-flex min-w-[38px] shrink-0 items-center justify-center rounded-[8px] bg-[var(--p-accent-soft)] px-2 py-0.5 text-[14px] font-bold tabular-nums text-[var(--p-accent-strong)] sm:text-[15px]">
                          {it.qty}×
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] leading-snug font-semibold text-gink sm:text-[16.5px]">
                            {it.name}
                          </p>
                          {it.detail ? (
                            <p className="mt-0.5 text-[12.5px] leading-snug font-medium text-gink-64 sm:text-[13px]">
                              {it.detail}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {n.orderDetails.note?.trim() ? (
                    <div className="mt-3 rounded-[10px] border-l-[3px] border-[var(--p-accent)] bg-paper-deep/80 px-3.5 py-2 text-[13px] leading-snug font-medium text-gink sm:text-[13.5px]">
                      <span className="mr-1.5 text-[11px] font-bold tracking-[0.06em] text-[var(--p-accent-strong)] uppercase">
                        Note:
                      </span>
                      “{n.orderDetails.note.trim()}”
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-[14.5px] leading-relaxed font-medium text-gink">{n.body}</p>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-hair bg-paper-deep/40 px-4 py-2 sm:px-5">
              <span className="text-[11.5px] font-medium text-gink-46">
                {takeaway ? 'Takeaway order' : `Table ${n.table}`}
                {n.orderDetails?.code ? ` · ${n.orderDetails.code}` : ''}
              </span>
              <span
                role="status"
                data-announcement-progress={activeAnnouncementId === n.id ? 'active' : 'waiting'}
                className="ml-auto text-[11.5px] font-medium text-gink-46"
              >
                {activeAnnouncementId === n.id ? 'Announcement in progress' : 'Waiting for announcement'}
              </span>
              <button
                type="button"
                onClick={() => hideToast(n.id)}
                className="rounded-full border border-hair-strong bg-card px-3.5 py-1 text-[12px] font-semibold text-gink transition-colors hover:bg-paper-deep"
              >
                Got it
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
