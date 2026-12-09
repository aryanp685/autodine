// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CONSENT_MAX_AGE_SECONDS,
  CONSENT_POLICY_VERSION,
  CONSENT_STORAGE_KEY,
  clearAnalyticsCookies,
  consentModeSignals,
  gtagLoaded,
  isConsentBannerPath,
  loadGoogleAnalytics,
  measurementId,
  readConsent,
  shouldShowConsentBanner,
  writeConsent,
} from './analytics-consent';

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

function fakeWindow(): Window {
  // A minimal Document: createElement, head.appendChild, and the querySelector
  // that `gtagLoaded` uses to tell whether the tag is really in the page.
  const appended: HTMLScriptElement[] = [];
  const isTag = (node: unknown) =>
    Boolean((node as { attrs?: Record<string, string> } | null)?.attrs?.['data-autodine-ga4']);
  const document = {
    createElement: vi.fn(() => {
      const attrs: Record<string, string> = {};
      return {
        src: '',
        async: false,
        attrs,
        setAttribute: (name: string, value: string) => {
          attrs[name] = value;
        },
      } as unknown as HTMLScriptElement;
    }),
    head: {
      appendChild: vi.fn((node: HTMLScriptElement) => {
        appended.push(node);
      }),
    },
    querySelector: vi.fn((selector: string) =>
      selector === 'script[data-autodine-ga4]' && appended.some(isTag) ? appended.find(isTag) : null,
    ),
    cookie: '',
    location: { hostname: 'localhost' },
  };
  const win = { document, dataLayer: [] as unknown[], gtag: undefined };
  Object.assign(win, { document });
  return win as unknown as Window;
}

beforeEach(() => {
  vi.unstubAllEnvs();
});

describe('measurementId', () => {
  it('is null without a configured id, so nothing can send', () => {
    vi.stubEnv('NEXT_PUBLIC_GA4_MEASUREMENT_ID', '');
    expect(measurementId()).toBeNull();
  });

  it('reads the id when set', () => {
    vi.stubEnv('NEXT_PUBLIC_GA4_MEASUREMENT_ID', 'G-ABC1234567');
    expect(measurementId()).toBe('G-ABC1234567');
  });
});

describe('consent storage', () => {
  it('round-trips a refusal with the current policy version', () => {
    const { storage } = fakeStorage();
    writeConsent(false, storage);
    expect(readConsent(storage)).toMatchObject({ analytics: false, version: CONSENT_POLICY_VERSION });
  });

  it('treats a record from an older policy version as no answer', () => {
    const { store, storage } = fakeStorage();
    store.set(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ analytics: true, version: CONSENT_POLICY_VERSION - 1, decidedAt: new Date().toISOString() }),
    );
    expect(readConsent(storage)).toBeNull();
  });

  it('treats a choice older than the max age as no answer', () => {
    const { store, storage } = fakeStorage();
    const stale = new Date(Date.now() - (CONSENT_MAX_AGE_SECONDS + 60) * 1000).toISOString();
    store.set(CONSENT_STORAGE_KEY, JSON.stringify({ analytics: true, version: CONSENT_POLICY_VERSION, decidedAt: stale }));
    expect(readConsent(storage)).toBeNull();
  });

  it('treats a corrupt record as no answer instead of throwing', () => {
    const { store, storage } = fakeStorage();
    store.set(CONSENT_STORAGE_KEY, '{not json');
    expect(readConsent(storage)).toBeNull();
  });
});

describe('consentModeSignals', () => {
  it('never grants the ad signals even with analytics granted', () => {
    expect(consentModeSignals(true)).toEqual({
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  });
});

describe('loadGoogleAnalytics', () => {
  it('injects gtag.js, denies consent first, then grants analytics', () => {
    const w = fakeWindow();
    loadGoogleAnalytics('G-ABC1234567', true, w);

    const win = w as unknown as { gtag: (...args: unknown[]) => void; dataLayer: unknown[] };
    expect(typeof win.gtag).toBe('function');
    // Replay the queued calls the way gtag.js does and read them back.
    const calls: unknown[][] = [];
    const gtag = (...args: unknown[]) => calls.push(args);
    for (const queued of win.dataLayer) gtag(...(queued as unknown[]));
    expect(calls[0][0]).toBe('js');
    expect(calls[1]).toEqual([
      'consent',
      'default',
      { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' },
    ]);
    expect(calls[2][0]).toBe('consent');
    expect((calls[2][2] as Record<string, string>).analytics_storage).toBe('granted');
    expect(calls[3][0]).toBe('config');
    expect(calls[3][1]).toBe('G-ABC1234567');
  });

  it('is idempotent: a loaded gtag is never loaded twice', () => {
    const w = fakeWindow();
    loadGoogleAnalytics('G-ABC1234567', true, w);
    expect(gtagLoaded(w.document)).toBe(true);
    const head = (w.document as unknown as { head: { appendChild: ReturnType<typeof vi.fn> } }).head;
    loadGoogleAnalytics('G-ABC1234567', true, w);
    expect(head.appendChild).toHaveBeenCalledTimes(1);
  });
});

describe('isConsentBannerPath', () => {
  it('asks on the public site and the policy pages', () => {
    for (const path of ['/', '/pricing', '/cookies', '/privacy', '/terms', '/cookies/']) {
      expect(isConsentBannerPath(path)).toBe(true);
    }
  });

  it('stays off the staff app and the guest ordering flow, where it would cover the buttons people tap', () => {
    for (const path of ['/dashboard', '/dashboard/kitchen', '/m/t/abc', '/menu', '/login', '/bill/x']) {
      expect(isConsentBannerPath(path)).toBe(false);
    }
    expect(isConsentBannerPath(null)).toBe(false);
  });
});

describe('shouldShowConsentBanner', () => {
  it('shows the banner once storage has been read and no choice is stored', () => {
    expect(shouldShowConsentBanner({ resolved: true, choice: null, reopened: false })).toBe(true);
  });

  it('stays hidden until the stored choice has been read (no hydration flash)', () => {
    expect(shouldShowConsentBanner({ resolved: false, choice: null, reopened: false })).toBe(false);
  });

  it('hides after a decision, and shows again when a page control reopens it', () => {
    expect(shouldShowConsentBanner({ resolved: true, choice: { analytics: false }, reopened: false })).toBe(false);
    expect(shouldShowConsentBanner({ resolved: true, choice: { analytics: false }, reopened: true })).toBe(true);
  });
});

describe('clearAnalyticsCookies', () => {
  it('expires GA cookies and leaves unrelated ones alone', () => {
    document.cookie = '_ga=GA1.1.123; path=/';
    document.cookie = '_gid=abc; path=/';
    document.cookie = 'autodine.consent=keep; path=/';
    clearAnalyticsCookies(document);
    const names = document.cookie.split(';').map((part) => part.split('=')[0].trim());
    expect(names).not.toContain('_ga');
    expect(names).not.toContain('_gid');
    expect(names).toContain('autodine.consent');
  });
});

describe('the queue can never silently swallow a call', () => {
  /**
   * The bug this pins: `gtagLoaded` used to answer "already loaded" as soon as
   * `window.gtag` existed -- which our own queue stub does. Combined with a
   * caller that re-runs on every consent change, the second call returned
   * before re-sending `config`, so the tag was configured with nothing to
   * report and every later event went into a queue nobody was draining.
   */
  it('installs the tag when only a queue stub is present', () => {
    const w = fakeWindow();
    // A page that already has a stub, as one that granted and then re-rendered.
    (w as unknown as { gtag: unknown }).gtag = () => {};
    expect(gtagLoaded(w.document)).toBe(false);

    loadGoogleAnalytics('G-ABC1234567', true, w);
    expect(gtagLoaded(w.document)).toBe(true);
  });

  it('sends config again on a second load, because a re-render must not lose it', () => {
    const w = fakeWindow();
    loadGoogleAnalytics('G-ABC1234567', true, w);
    loadGoogleAnalytics('G-ABC1234567', true, w);
    const layer = (w as unknown as { dataLayer: unknown[][] }).dataLayer;
    const configs = layer.filter((call) => call[0] === 'config');
    expect(configs.length, 'config must be re-sent so a stale queue is refreshed').toBe(2);
    const scripts = layer.length;
    expect(scripts).toBeGreaterThan(0);
  });

  it('queues rather than discards when nothing has drained the layer yet', () => {
    const w = fakeWindow();
    loadGoogleAnalytics('G-ABC1234567', true, w);
    const layer = (w as unknown as { dataLayer: unknown[][] }).dataLayer;
    expect(layer.map((c) => c[0])).toEqual(['js', 'consent', 'consent', 'config']);
  });
});
