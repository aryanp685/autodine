/**
 * Pure helpers for the global announcement notification store.
 *
 * Kept separate from React so every behavior is unit-testable without
 * a browser or a database. The provider is a thin wrapper around these.
 */

import type {
  AnnouncementEvent,
  AnnouncementLang,
  WrittenNotification,
  SeenState,
  WaiterAnnouncementEvent,
} from './types';
import { FRESH_ON_LOAD_MS, MAX_NOTIFICATIONS } from './types';
import {
  newOrderText,
  newOrderTextEn,
  newOrderTextHinglish,
  waiterCallAnnouncement,
  waiterCallAnnouncementEn,
  waiterCallAnnouncementHinglish,
} from '@/lib/announce';

/** Normalize ring count to a safe positive integer (>= 1). */
export function normalizeRingCount(ringCount: number | undefined | null): number {
  return typeof ringCount === 'number' && Number.isFinite(ringCount) && ringCount >= 2
    ? Math.floor(ringCount)
    : 1;
}

/**
 * Stable per-ring identity key for a waiter call.
 * Ring #1 keeps the bare `callId` for full backwards compatibility with
 * already-persisted seen-sets; reminders become `<callId>:r<n>` so each
 * fresh guest reminder re-triggers both the top banner and voice alert.
 */
export function waiterEventKey(event: Pick<WaiterAnnouncementEvent, 'callId' | 'ringCount'>): string {
  const ring = normalizeRingCount(event.ringCount);
  return ring > 1 ? `${event.callId}:r${ring}` : event.callId;
}

/** Extract the raw UUID from a voice/notification key (`waiter:<uuid>[:r<n>]`). */
export function extractWaiterCallId(keyOrNotification: string | Pick<WrittenNotification, 'id' | 'callId' | 'kind'>): string | null {
  if (typeof keyOrNotification !== 'string') {
    if (keyOrNotification.callId) return keyOrNotification.callId;
    if (keyOrNotification.kind !== 'waiter') return null;
    return extractWaiterCallId(keyOrNotification.id);
  }
  if (!keyOrNotification.startsWith('waiter:')) return null;
  const rest = keyOrNotification.slice(7);
  const colonIdx = rest.indexOf(':');
  return colonIdx === -1 ? rest : rest.slice(0, colonIdx);
}

/** Build a written notification from an announcement event. */
export function eventToNotification(
  event: AnnouncementEvent,
  lang: AnnouncementLang,
  receivedAt: string,
): WrittenNotification {
  if (event.kind === 'order') {
    const itemsText = event.items
      .map((it) => `${it.qty}x ${it.name}${it.detail ? ` (${it.detail})` : ''}`)
      .join(', ');
    const notePart = event.note?.trim() ? ` Note: ${event.note.trim()}` : '';
    return {
      id: `order:${event.orderId}`,
      kind: 'order',
      table: event.table,
      title:
        lang === 'hi'
          ? `नया ऑर्डर — टेबल ${event.table}`
          : lang === 'hinglish'
            ? `Naya order — Table ${event.table}`
            : `New order — Table ${event.table}`,
      body: `${event.code} · ${itemsText}${notePart}`,
      orderDetails: {
        code: event.code,
        items: event.items.map((it) => ({ qty: it.qty, name: it.name, detail: it.detail })),
        note: event.note,
      },
      createdAt: event.placedAt,
      read: false,
      eventAt: event.eventAt,
      receivedAt,
    };
  }
  // waiter
  const ring = normalizeRingCount(event.ringCount);
  const ringSuffixHi = ring > 1 ? ` (रिमाइंडर #${ring})` : '';
  const ringSuffixEn = ring > 1 ? ` (Reminder #${ring})` : '';
  const ringKey = waiterEventKey(event);
  return {
    id: `waiter:${ringKey}`,
    kind: 'waiter',
    callId: event.callId,
    ringCount: ring,
    resolved: false,
    table: event.table,
    title:
      lang === 'hi'
        ? `वेटर कॉल${ringSuffixHi} — टेबल ${event.table}`
        : `Waiter call${ringSuffixEn} — Table ${event.table}`,
    body:
      lang === 'hi'
        ? `ध्यान दीजिए, टेबल ${event.table} पर वेटर कॉल आया है`
        : lang === 'hinglish'
          ? `Dhyan dijiye, Table ${event.table} pe waiter call aaya hai`
          : `Attention please, Table ${event.table} needs a waiter`,
    createdAt: event.lastCalledAt ?? event.createdAt,
    read: false,
    eventAt: event.eventAt,
    receivedAt,
  };
}

/** Build voice text for an event, using actual order data — never invented. */
export function eventToVoiceText(
  event: AnnouncementEvent,
  lang: AnnouncementLang,
): string {
  if (event.kind === 'order') {
    const items = event.items.map((it) => ({
      qty: it.qty,
      name: it.name,
      detail: it.detail,
      spoken: it.spoken ?? null,
    }));
    if (lang === 'hi') {
      return newOrderText(event.table, items, event.note);
    }
    if (lang === 'hinglish') {
      return newOrderTextHinglish(event.table, items, event.note);
    }
    return newOrderTextEn(event.table, items, event.note);
  }
  if (lang === 'hi') {
    return waiterCallAnnouncement(event.table);
  }
  if (lang === 'hinglish') {
    return waiterCallAnnouncementHinglish(event.table);
  }
  return waiterCallAnnouncementEn(event.table);
}

/**
 * Split first-load events into historical items to silence vs. brand-new
 * unannounced items that arrived right before mount/reload and should still
 * alert staff immediately.
 */
export function splitInitialPollEvents(
  events: AnnouncementEvent[],
  seen: SeenState,
  nowMs: number,
  freshWindowMs: number = FRESH_ON_LOAD_MS,
): { historical: AnnouncementEvent[]; fresh: AnnouncementEvent[] } {
  const unseen = filterUnseenEvents(events, seen);
  const historical: AnnouncementEvent[] = [];
  const fresh: AnnouncementEvent[] = [];

  for (const event of unseen) {
    const eventMs = Date.parse(event.eventAt);
    const isWithinWindow = !Number.isNaN(eventMs) && nowMs - eventMs <= freshWindowMs;
    if (!isWithinWindow) {
      historical.push(event);
      continue;
    }
    if (event.kind === 'waiter') {
      // Feed only returns waiter calls that are pending or have a stale claim.
      fresh.push(event);
      continue;
    }
    // Only surface orders whose durable announcement has not already completed.
    if (event.announcementStatus == null) {
      fresh.push(event);
    } else {
      historical.push(event);
    }
  }

  return { historical, fresh };
}

/** Deduplicate events against seen state — exactly one announcement per event/ring. */
export function filterUnseenEvents(
  events: AnnouncementEvent[],
  seen: SeenState,
): AnnouncementEvent[] {
  const seenOrderIds = new Set(seen.orderIds);
  const seenWaiterIds = new Set(seen.waiterCallIds);
  return events.filter((e) => {
    if (e.kind === 'order') return !seenOrderIds.has(e.orderId);
    return !seenWaiterIds.has(waiterEventKey(e));
  });
}

/** Update seen state with new events. */
export function updateSeenWithEvents(
  seen: SeenState,
  events: AnnouncementEvent[],
): SeenState {
  const orderIds = [...seen.orderIds];
  const waiterCallIds = [...seen.waiterCallIds];
  const orderSet = new Set(orderIds);
  const waiterSet = new Set(waiterCallIds);
  for (const e of events) {
    if (e.kind === 'order' && !orderSet.has(e.orderId)) {
      orderIds.push(e.orderId);
      orderSet.add(e.orderId);
    } else if (e.kind === 'waiter') {
      const key = waiterEventKey(e);
      if (!waiterSet.has(key)) {
        waiterCallIds.push(key);
        waiterSet.add(key);
      }
    }
  }
  // Cap at 500 entries to avoid unbounded growth
  return {
    orderIds: orderIds.slice(-500),
    waiterCallIds: waiterCallIds.slice(-500),
  };
}

/** Remove one event from the seen set so a later poll can retry its claim. */
export function releaseSeenEvent(seen: SeenState, event: AnnouncementEvent): SeenState {
  if (event.kind === 'order') {
    return { ...seen, orderIds: seen.orderIds.filter((id) => id !== event.orderId) };
  }
  const key = waiterEventKey(event);
  return { ...seen, waiterCallIds: seen.waiterCallIds.filter((id) => id !== key) };
}

/**
 * Add notifications, deduplicated by id, capped at MAX_NOTIFICATIONS.
 * When a guest re-rings an existing waiter call, earlier rings for that same
 * `callId` are replaced by the fresh reminder notification so the inbox stays
 * clean while the new notification `id` still triggers a fresh top banner.
 */
export function addNotifications(
  existing: WrittenNotification[],
  newcomers: WrittenNotification[],
): WrittenNotification[] {
  const existingIds = new Set(existing.map((n) => n.id));
  const toAdd = newcomers.filter((n) => !existingIds.has(n.id));
  if (toAdd.length === 0) return existing;

  const refreshedWaiterCallIds = new Set<string>();
  for (const n of toAdd) {
    if (n.kind === 'waiter') {
      const cid = extractWaiterCallId(n);
      if (cid) refreshedWaiterCallIds.add(cid);
    }
  }

  const prunedExisting =
    refreshedWaiterCallIds.size === 0
      ? existing
      : existing.filter((n) => {
          if (n.kind !== 'waiter') return true;
          const cid = extractWaiterCallId(n);
          return !cid || !refreshedWaiterCallIds.has(cid);
        });

  // Newest first
  return [...toAdd, ...prunedExisting].slice(0, MAX_NOTIFICATIONS);
}

/** Mark matching waiter-call notifications as attended/resolved and read. */
export function markWaiterCallResolved(
  notifications: WrittenNotification[],
  callId: string,
): WrittenNotification[] {
  let changed = false;
  const next = notifications.map((n) => {
    if (n.kind !== 'waiter') return n;
    if (extractWaiterCallId(n) !== callId) return n;
    if (n.resolved && n.read) return n;
    changed = true;
    return { ...n, resolved: true, read: true };
  });
  return changed ? next : notifications;
}

/**
 * Sync local waiter-call notifications against the server's currently open
 * call UUIDs so resolving a call on one screen marks it attended everywhere.
 */
export function syncOpenWaiterCalls(
  notifications: WrittenNotification[],
  openCallIds: Iterable<string>,
): WrittenNotification[] {
  const openSet = new Set(openCallIds);
  let changed = false;
  const next = notifications.map((n) => {
    if (n.kind !== 'waiter' || n.resolved) return n;
    const cid = extractWaiterCallId(n);
    if (!cid || openSet.has(cid)) return n;
    changed = true;
    return { ...n, resolved: true };
  });
  return changed ? next : notifications;
}

/** Whether a speech failure reason looks like a browser autoplay / gesture block. */
export function isAutoplayBlockedReason(reason: string | undefined | null): boolean {
  if (!reason) return false;
  return /notallowed|not allowed|blocked|gesture|user didn't interact|did not start before timeout/i.test(reason);
}

/** Mark a notification as read. */
export function markRead(
  notifications: WrittenNotification[],
  id: string,
): WrittenNotification[] {
  return notifications.map((n) => (n.id === id ? { ...n, read: true } : n));
}

/** Mark all as read. */
export function markAllRead(notifications: WrittenNotification[]): WrittenNotification[] {
  return notifications.map((n) => ({ ...n, read: true }));
}

/** Count unread. */
export function unreadCount(notifications: WrittenNotification[]): number {
  return notifications.filter((n) => !n.read).length;
}

/** Measure elapsed time from event creation to a caller-supplied lifecycle timestamp. */
export function measureLatencyMs(eventAt: string, nowMs: number): number {
  const eventMs = new Date(eventAt).getTime();
  if (Number.isNaN(eventMs)) return -1;
  return nowMs - eventMs;
}

/**
 * Check if an announcement is stale and eligible for recovery.
 * A claimed waiter call that hasn't been marked announced/failed within
 * CLAIM_RECOVERY_MS may be re-claimed by another device.
 */
export function isStaleClaim(claimedAt: string | null | undefined, nowMs: number, recoveryMs: number): boolean {
  if (!claimedAt) return false;
  const claimedMs = new Date(claimedAt).getTime();
  if (Number.isNaN(claimedMs)) return false;
  return nowMs - claimedMs > recoveryMs;
}
