export type AnalyticsEvent = {
  name: AnalyticsEventName;
  properties?: Record<string, unknown>;
  timestamp?: number;
};

export type AnalyticsEventName =
  | 'page_viewed'
  | 'menu_viewed'
  | 'item_added_to_cart'
  | 'order_placed'
  | 'order_paid'
  | 'kitchen_ticket_served'
  | 'waiter_call'
  | 'table_scanned'
  | 'repeat_visit'
  | 'peak_hour'
  | 'item_margin';

export const ANALYTICS_EVENT_NAMES: readonly AnalyticsEventName[] = [
  'page_viewed',
  'menu_viewed',
  'item_added_to_cart',
  'order_placed',
  'order_paid',
  'kitchen_ticket_served',
  'waiter_call',
  'table_scanned',
  'repeat_visit',
  'peak_hour',
  'item_margin',
];

const PII_KEYS: readonly string[] = [
  'guesttoken',
  'guestid',
  'ordercode',
  'orderid',
  'ordernumber',
  'name',
  'phone',
  'gstin',
  'email',
  'address',
  'customer',
];

function normalizeKey(key: string): string {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isPiiKey(key: string): boolean {
  return PII_KEYS.includes(normalizeKey(key));
}

function stripProperties(properties?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!properties) return out;
  for (const [key, value] of Object.entries(properties)) {
    if (isPiiKey(key)) continue;
    out[key] = value;
  }
  return out;
}

/** GA4 event names for the funnel the growth notes measure. AutoDine names stay internal; only the mapping below reaches Google. */
const GA4_EVENT_NAMES: Record<AnalyticsEventName, string> = {
  page_viewed: 'page_view',
  menu_viewed: 'view_item_list',
  item_added_to_cart: 'add_to_cart',
  order_placed: 'purchase',
  order_paid: 'purchase',
  kitchen_ticket_served: 'kitchen_ticket_served',
  waiter_call: 'waiter_call',
  table_scanned: 'qr_scan',
  repeat_visit: 'repeat_visit',
  peak_hour: 'peak_hour',
  item_margin: 'item_margin',
};

export function ga4EventName(name: AnalyticsEventName): string {
  return GA4_EVENT_NAMES[name];
}

function isDemoMode(): boolean {
  const env: Record<string, string | undefined> =
    typeof process !== 'undefined' && process.env ? process.env : {};
  return env.NEXT_PUBLIC_AUTODINE_DEMO_MODE === 'true' || env.AUTODINE_DEMO_MODE === 'true';
}

export function track(event: AnalyticsEvent): void {
  if (!ANALYTICS_EVENT_NAMES.includes(event.name)) return;
  const normalized: AnalyticsEvent = {
    name: event.name,
    properties: stripProperties(event.properties),
    timestamp: event.timestamp ?? Date.now(),
  };
  if (isDemoMode()) {
    // Demo mode keeps its observable log; production sends to GA4 only.
    console.log('[autodine:analytics]', JSON.stringify(normalized));
  }
  emitToGoogleAnalytics(normalized);
}

/**
 * The GA4 sink, wired in by components/Analytics.tsx once consent is granted.
 * Null in demo builds, in tests, and whenever the visitor has not granted
 * analytics storage -- which is what makes a refused consent a full stop
 * rather than a quieter send.
 */
let ga4Sink: ((event: AnalyticsEvent) => void) | null = null;

/**
 * The events that happened before there was anywhere to send them.
 *
 * A first visit fires its `page_viewed` on mount, which is *before* the visitor
 * has answered the consent banner, so no sink is installed yet. Dropping that
 * event meant the landing page view -- the one page view a new visitor is
 * guaranteed to produce -- never reached GA4, and the property could look
 * "no data received" even while the tag worked. They are held here and handed
 * to the sink in order the moment consent installs one.
 *
 * Bounded: a visitor who never answers the banner and keeps navigating must not
 * grow this without limit. The oldest go first; the most recent path is the one
 * worth keeping.
 */
const PENDING_EVENT_LIMIT = 20;
const pendingEvents: AnalyticsEvent[] = [];

export function setAnalyticsSink(sink: ((event: AnalyticsEvent) => void) | null): void {
  ga4Sink = sink;
  if (!sink) return;
  // Flush in the order they happened, then forget them so a later sink change
  // cannot replay anything twice.
  const queued = pendingEvents.splice(0, pendingEvents.length);
  for (const event of queued) sink(event);
}

/** Exposed for tests: the queue must be empty once a sink has taken it. */
export function pendingAnalyticsEventCount(): number {
  return pendingEvents.length;
}

/**
 * Forget the events collected while the visitor had not decided.
 *
 * Called when consent is refused: a refusal is a real answer, so nothing from
 * that visit may be delivered later if the visitor changes their mind -- the
 * grant covers what happens from then on, not what was held back.
 */
export function discardPendingAnalyticsEvents(): void {
  pendingEvents.length = 0;
}

function emitToGoogleAnalytics(event: AnalyticsEvent): void {
  if (ga4Sink) {
    ga4Sink(event);
    return;
  }
  pendingEvents.push(event);
  if (pendingEvents.length > PENDING_EVENT_LIMIT) pendingEvents.shift();
}

export function trackOrderPlaced(_orderId: string, itemCount: number, methodCategory: string): void {
  track({
    name: 'order_placed',
    properties: { item_count: itemCount, method_category: methodCategory },
  });
}

export function trackRepeatVisit(): void {
  track({ name: 'repeat_visit' });
}

export function trackPeakHour(hourBucket: string): void {
  track({
    name: 'peak_hour',
    properties: { hour_bucket: hourBucket },
  });
}

export function trackItemMargin(itemId: string, marginPaise: number): void {
  track({
    name: 'item_margin',
    properties: { item_id: itemId, margin_paise: marginPaise },
  });
}
