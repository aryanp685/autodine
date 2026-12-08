/**
 * Global Announcement System — Type Definitions
 *
 * Strict scope: ONLY two announcement purposes
 *   1. Customer order details → Staff
 *   2. Customer waiter-call → Staff
 *
 * Every type here is shared between the polling API, the global provider,
 * and the written-notification UI so they cannot drift apart.
 */

import type { MemberRole } from '@/lib/db/database';

/**
 * The three ways a kitchen can hear an order.
 *
 * `hinglish` is Hindi sentence structure with English dish names read as they
 * are printed on the menu ("Table 5, do butter naan, ek half, note: less
 * spicy"), which is how most Indian kitchens actually talk. The voice itself
 * is a Hindi voice -- a Hindi engine reads Latin dish names correctly -- so
 * choosing Hinglish changes the wording, never the voice family.
 */
export type AnnouncementLang = 'hi' | 'en' | 'hinglish';

export type OrderAnnouncementEvent = {
  kind: 'order';
  orderId: string;
  code: string;
  table: string;
  placedAt: string; // ISO
  items: {
    qty: number;
    name: string;
    detail?: string;
    spoken?: string | null;
  }[];
  note?: string | null;
  /** Durable announcement outcome on the order row, if recorded. */
  announcementStatus?: 'announced' | 'failed' | null;
  /** Order `placed_at` / waiter ring timestamp; origin for client latency spans. */
  eventAt: string;
};

export type WaiterAnnouncementEvent = {
  kind: 'waiter';
  callId: string;
  table: string;
  createdAt: string; // ISO
  /** 1-based count; increments when the guest re-rings after the 30s cooldown. */
  ringCount?: number;
  /** Timestamp of the latest ring (equals createdAt for ring #1). */
  lastCalledAt?: string;
  eventAt: string;
};

export type AnnouncementEvent = OrderAnnouncementEvent | WaiterAnnouncementEvent;

/** Role-derived voice claim permissions echoed by the server. */
export type AnnouncementCapabilities = {
  canClaimOrders: boolean;
  canClaimWaiterCalls: boolean;
};

/** Payload from GET /api/staff/announcement-events */
export type AnnouncementEventsResponse = {
  restaurantId: string;
  role?: MemberRole;
  capabilities?: AnnouncementCapabilities;
  /** Currently open waiter-call UUIDs (within the 15-minute active window). */
  openWaiterCallIds?: string[];
  events: AnnouncementEvent[];
  /** Server wall clock at response assembly, for freshness and client clock sync. */
  serverTime: string;
  /** For latency measurement: when the server started handling the request. */
  requestAt: string;
};

/** A written notification shown on every staff page. */
export type WrittenNotification = {
  id: string; // order:<uuid> or waiter:<uuid>[:r<n>]
  kind: 'order' | 'waiter';
  table: string;
  title: string;
  body: string;
  /** Raw waiter-call UUID so any screen can resolve the call directly. */
  callId?: string;
  /** 1-based ring count for waiter calls (>1 indicates a guest reminder). */
  ringCount?: number;
  /** True once a waiter call has been marked attended / auto-closed. */
  resolved?: boolean;
  /** Full order details for the banner and inbox detail view */
  orderDetails?: {
    code: string;
    items: { qty: number; name: string; detail?: string }[];
    note?: string | null;
  };
  createdAt: string; // ISO
  read: boolean;
  /** For latency tracking */
  eventAt: string;
  receivedAt: string; // when client received
};

/** Persisted seen IDs for idempotency */
export type SeenState = {
  orderIds: string[];
  waiterCallIds: string[];
};

/** Settings stored in localStorage, per-restaurant */
export type AnnouncementSettings = {
  soundOn: boolean;
  lang: AnnouncementLang;
  voiceName: string | null;
};

export const DEFAULT_SETTINGS: AnnouncementSettings = {
  soundOn: true,
  lang: 'hi',
  voiceName: null,
};

export const SETTINGS_KEY = (restaurantId: string) => `autodine:announcements:${restaurantId}`;
export const SEEN_KEY = (restaurantId: string) => `autodine:announcements:seen:${restaurantId}`;
export const NOTIFICATIONS_KEY = (restaurantId: string) => `autodine:announcements:notifications:${restaurantId}`;

/**
 * Poll interval: 1 second globally.
 *
 * Staff screens need a newly committed guest order within one polling cycle,
 * while continuing to use the role-scoped event feed rather than publishing
 * sensitive order rows over Realtime.
 */
export const POLL_INTERVAL_MS = 1_000;

/** How long a claimed announcement may be stuck before recovery (2 minutes) */
export const CLAIM_RECOVERY_MS = 2 * 60 * 1000;

/** Open waiter calls older than 15 minutes are considered stale / auto-closed. */
export const WAITER_CALL_STALE_MS = 15 * 60 * 1000;

/** Unannounced events arriving within 90s before page open still alert on mount. */
export const FRESH_ON_LOAD_MS = 90 * 1000;

/** Max written notifications retained */
export const MAX_NOTIFICATIONS = 50;

/** Max time an order is considered "recent" for announcement (30 min) */
export const RECENT_ORDER_WINDOW_MS = 30 * 60 * 1000;
