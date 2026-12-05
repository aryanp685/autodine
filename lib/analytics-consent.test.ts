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
  const appended: HTMLScriptElement[] = [];
  const win = {
    document: {
      createElement: vi.fn(() => ({ src: '', async: false }) as unknown as HTMLScriptElement),
      head: { appendChild: vi.fn((node: HTMLScriptElement) => void appended.push(node)) },
    },
    dataLayer: [] as unknown[],
    gtag: undefined,
  };
  Object.assign(win, { document: win.document });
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
    expect(gtagLoaded(w)).toBe(true);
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
