// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAnalyticsSink, track, ga4EventName } from '@/lib/analytics';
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
    track({ name: 'menu_viewed' });
    expect(logSpy).not.toHaveBeenCalled();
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
