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

export function setAnalyticsSink(sink: ((event: AnalyticsEvent) => void) | null): void {
  ga4Sink = sink;
}

function emitToGoogleAnalytics(event: AnalyticsEvent): void {
  ga4Sink?.(event);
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
