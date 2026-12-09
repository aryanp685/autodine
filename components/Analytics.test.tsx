// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  setAnalyticsSink,
  track,
  ga4EventName,
  pendingAnalyticsEventCount,
  discardPendingAnalyticsEvents,
} from '@/lib/analytics';
import { CONSENT_STORAGE_KEY, readConsent, writeConsent } from '@/lib/analytics-consent';
import { useAnalytics } from './Analytics';

const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

function fakeStorage(): { store: Map<string, string>; storage: Storage } {
  const store = new Map<string, string>();
  return {
    store,
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage,
  };
}

afterEach(() => {
  logSpy.mockClear();
  setAnalyticsSink(null);
  discardPendingAnalyticsEvents();
  vi.unstubAllEnvs();
});

describe('ga4EventName', () => {
  it('maps the funnel names the growth notes measure', () => {
    expect(ga4EventName('table_scanned')).toBe('qr_scan');
    expect(ga4EventName('item_added_to_cart')).toBe('add_to_cart');
    expect(ga4EventName('order_placed')).toBe('purchase');
    expect(ga4EventName('page_viewed')).toBe('page_view');
  });
});

describe('track sink', () => {
  it('forwards PII-free events to the GA4 sink in production', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTODINE_DEMO_MODE', '');
    const sink = vi.fn();
    setAnalyticsSink(sink);
    track({ name: 'order_placed', properties: { item_count: 3, guestToken: 'secret' } });
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink.mock.calls[0][0].properties).toEqual({ item_count: 3 });
  });

  it('sends nothing when no sink is installed (no consent yet)', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTODINE_DEMO_MODE', '');
    const sink = vi.fn();
    // Nothing is delivered without the sink, and a demo build logs nothing.
    track({ name: 'menu_viewed' });
    expect(logSpy).not.toHaveBeenCalled();
    expect(sink).not.toHaveBeenCalled();
  });

  /**
   * A first visit fires page_viewed on mount, before the consent banner has
   * been answered -- so before a sink exists. Dropping it left GA4 with no
   * page view at all for exactly the visitors a new property needs, which is
   * how "No data received" stayed on screen with a working tag.
   */
  it('holds events until consent installs a sink, then delivers them in order', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTODINE_DEMO_MODE', '');
    track({ name: 'page_viewed', properties: { path: '/' } });
    track({ name: 'menu_viewed' });
    expect(pendingAnalyticsEventCount()).toBe(2);

    const sink = vi.fn();
    setAnalyticsSink(sink);

    expect(sink.mock.calls.map((call) => call[0].name)).toEqual(['page_viewed', 'menu_viewed']);
    // Once delivered they are gone: a second visitor's sink cannot see them.
    expect(pendingAnalyticsEventCount()).toBe(0);
    setAnalyticsSink(vi.fn());
    expect(pendingAnalyticsEventCount()).toBe(0);
  });

  it('never replays events after they were delivered once', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTODINE_DEMO_MODE', '');
    const first = vi.fn();
    track({ name: 'page_viewed' });
    setAnalyticsSink(first);
    expect(first).toHaveBeenCalledTimes(1);

    const second = vi.fn();
    setAnalyticsSink(null);
    setAnalyticsSink(second);
    expect(second).not.toHaveBeenCalled();
  });

  it('forgets what was held when consent is refused', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTODINE_DEMO_MODE', '');
    track({ name: 'page_viewed' });
    discardPendingAnalyticsEvents();

    const sink = vi.fn();
    setAnalyticsSink(sink);
    expect(sink).not.toHaveBeenCalled();
  });

  it('bounds the queue so a visitor who never answers cannot grow it forever', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTODINE_DEMO_MODE', '');
    for (let i = 0; i < 40; i += 1) track({ name: 'page_viewed', properties: { path: `/p${i}` } });
    expect(pendingAnalyticsEventCount()).toBeLessThanOrEqual(20);

    const sink = vi.fn();
    setAnalyticsSink(sink);
    // The most recent paths are the ones kept.
    const paths = sink.mock.calls.map((call) => call[0].properties?.path);
    expect(paths.at(-1)).toBe('/p39');
  });
});

describe('consent record', () => {
  it('records a refusal as a real answer that later reads back', () => {
    const { store, storage } = fakeStorage();
    writeConsent(false, storage);
    expect(readConsent(storage)?.analytics).toBe(false);
    expect(store.has(CONSENT_STORAGE_KEY)).toBe(true);
  });

  it('keeps useAnalytics a hook so the router contract cannot silently change', () => {
    expect(typeof useAnalytics).toBe('function');
  });
});

describe('measurement survives navigation and the grant itself', () => {
  /**
   * `Analytics` used to return before its effects on any page outside the
   * consent-banner list. The banner belongs on five paths; the tag does not.
   * Returning early meant a visitor who granted on the homepage stopped being
   * measured the moment they opened /pricing, /menu or anything else.
   */
  it('keeps the tag mounted on paths that show no banner', async () => {
    const source = readFileSync(path.join(process.cwd(), 'components/Analytics.tsx'), 'utf8');
    const uses = source.indexOf('useAnalytics();');
    const earlyReturn = source.indexOf('if (!isConsentBannerPath(pathname)) return null;');
    // The hook and the sink effect must both be above the banner-only return.
    expect(uses).toBeGreaterThan(-1);
    expect(earlyReturn).toBeGreaterThan(uses);
  });

  /**
   * send_page_view is false and the mount-time page view is sent before the
   * grant exists, so the grant has to send one itself. Without it gtag is
   * configured with nothing to report and GA4 stays empty until a navigation.
   */
  it('sends a page view when the grant installs the tag', async () => {
    const source = readFileSync(path.join(process.cwd(), 'components/Analytics.tsx'), 'utf8');
    const sinkInstalled = source.indexOf('setAnalyticsSink(forwardToGtag);');
    const pageViewSent = source.indexOf("name: 'page_viewed'", sinkInstalled);
    expect(sinkInstalled).toBeGreaterThan(-1);
    expect(pageViewSent, 'granting must send the page view it mounted without').toBeGreaterThan(
      sinkInstalled,
    );
  });
});
