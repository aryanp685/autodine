'use client';

/**
 * Google Analytics 4 behind Consent Mode v2.
 *
 * WHY THIS EXISTS
 *
 * AutoDine's analytics previously emitted to the console in demo mode and did
 * nothing in production, so there was no measurement and nothing to consent
 * to. This file is the production sink, and it is built around three rules the
 * privacy notes require:
 *
 * 1. Nothing loads before consent. The gtag script is injected only after the
 *    visitor grants analytics_storage, and Consent Mode defaults are denied
 *    before that (so even a reload mid-choice sends no cookies).
 * 2. A refusal is a real signal, not an absence. It is remembered in
 *    localStorage with a version and a date, so the banner does not return on
 *    every page and the choice can be audited and re-asked when the policy
 *    version changes.
 * 3. The measurement ID never reaches a build that has none: without
 *    NEXT_PUBLIC_GA4_MEASUREMENT_ID the whole module is inert, which is also
 *    what keeps demo and preview environments from sending anything.
 */

import {
  CONSENT_MAX_AGE_SECONDS,
  CONSENT_POLICY_VERSION,
  CONSENT_STORAGE_KEY,
} from '@/lib/consent-constants';

/**
 * Re-exported for client components. The plain values live in
 * `lib/consent-constants.ts` because a `'use client'` module imported by a
 * server page hands back client references, and `NaN` came from arithmetic on
 * one of them. Bump `CONSENT_POLICY_VERSION` there when the consent text or the
 * purpose list changes; re-asks everyone.
 */
export { CONSENT_MAX_AGE_SECONDS, CONSENT_POLICY_VERSION, CONSENT_STORAGE_KEY };

export type ConsentState = {
  analytics: boolean;
  version: number;
  decidedAt: string;
};

export type ConsentModeSignals = {
  analytics_storage: 'granted' | 'denied';
  ad_storage: 'granted' | 'denied';
  ad_user_data: 'granted' | 'denied';
  ad_personalization: 'granted' | 'denied';
};

type ConsentStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function measurementId(): string | null {
  const id = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim();
  return id ? id : null;
}

function validState(value: unknown): ConsentState | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<ConsentState>;
  if (typeof candidate.analytics !== 'boolean') return null;
  if (candidate.version !== CONSENT_POLICY_VERSION) return null;
  if (typeof candidate.decidedAt !== 'string' || Number.isNaN(Date.parse(candidate.decidedAt))) {
    return null;
  }
  const age = (Date.now() - Date.parse(candidate.decidedAt)) / 1000;
  if (!Number.isFinite(age) || age < 0 || age > CONSENT_MAX_AGE_SECONDS) return null;
  return { analytics: candidate.analytics, version: CONSENT_POLICY_VERSION, decidedAt: candidate.decidedAt };
}

/** The stored choice, or null when this visitor has not decided (or must re-decide). */
export function readConsent(storage?: ConsentStorage): ConsentState | null {
  try {
    const raw = (storage ?? window.localStorage).getItem(CONSENT_STORAGE_KEY);
    return raw ? validState(JSON.parse(raw)) : null;
  } catch {
    // A corrupt or blocked record is the same as no answer: ask again.
    return null;
  }
}

export function writeConsent(
  analytics: boolean,
  storage?: ConsentStorage,
): ConsentState {
  const state: ConsentState = {
    analytics,
    version: CONSENT_POLICY_VERSION,
    decidedAt: new Date().toISOString(),
  };
  try {
    (storage ?? window.localStorage).setItem(CONSENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or disabled; the choice then lives for this page only.
  }
  return state;
}

/** Consent Mode v2 signals. Only analytics is ever granted by this banner; ad signals stay denied because AutoDine runs no ad features. */
export function consentModeSignals(analytics: boolean): ConsentModeSignals {
  return {
    analytics_storage: analytics ? 'granted' : 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  };
}

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

/**
 * Install the gtag queue, once, without ever discarding a call.
 *
 * gtag.js drains `dataLayer` when it loads. Our job is only to queue; the real
 * script replaces nothing and reads the array as it is.
 *
 * This used to install a stub that pushed into dataLayer *only while the sink
 * was installed*, and was then left in place afterwards. The sink is uninstalled
 * whenever consent state re-runs, so the page ended up holding a `gtag` function
 * that silently threw every call away -- including the page_view sent at the
 * moment of granting. Everything looked configured and nothing was ever sent.
 * A queue that is always present cannot have that failure.
 */
function ensureQueue(win: GtagWindow): void {
  win.dataLayer = win.dataLayer || [];
  if (typeof win.gtag === 'function') return;
  win.gtag = function gtag(...args: unknown[]) {
    win.dataLayer!.push(args);
  };
}

/**
 * True when the gtag.js *script element* is already in the page.
 *
 * This deliberately does not ask whether `window.gtag` exists. We install a
 * queue stub ourselves, so `window.gtag` is a function from the moment we
 * document.write our own queue -- asking that question answered "already
 * loaded" before the script had ever been requested, and the second call
 * returned early leaving the page with a queue and no gtag.js.
 */
export function gtagLoaded(doc: Document = document): boolean {
  return Boolean(doc.querySelector('script[data-autodine-ga4]'));
}

/** Inject gtag.js with denied defaults, then set the granted signals. Idempotent. */
export function loadGoogleAnalytics(measurement: string, analytics: boolean, w: Window = window): void {
  const win = w as GtagWindow;
  ensureQueue(win);

  const already = gtagLoaded(w.document);
  if (!already) {
    const script = w.document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurement)}`;
    // A handle for `gtagLoaded`, and a way to tell our tag from any other.
    script.setAttribute('data-autodine-ga4', measurement);
    w.document.head.appendChild(script);
  }

  win.gtag!('js', new Date());
  win.gtag!('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  win.gtag!('consent', 'update', consentModeSignals(analytics));
  win.gtag!('config', measurement, { anonymize_ip: true, send_page_view: false });
}

/** Update Consent Mode signals for a changed choice. */
export function applyConsentSignals(analytics: boolean, w: Window = window): void {
  const win = w as GtagWindow;
  if (!win.gtag) return;
  win.gtag('consent', 'update', consentModeSignals(analytics));
}

/**
 * Expire the GA cookies a previous grant left behind. Withdrawing consent must
 * not leave the identifiers sitting in the browser even though gtag is denied.
 * Best effort: cookie deletion can only affect the current path/domain, which
 * is where gtag writes them.
 */
export function clearAnalyticsCookies(doc: Document = document): void {
  const names = doc.cookie
    .split(';')
    .map((part) => part.split('=')[0]?.trim())
    .filter((name): name is string => Boolean(name));
  for (const name of names) {
    if (!/^_(ga|gid|gat)/.test(name)) continue;
    doc.cookie = `${name}=; Max-Age=0; path=/`;
    try {
      doc.cookie = `${name}=; Max-Age=0; path=/; domain=${doc.location.hostname}`;
    } catch {
      // Some hosts refuse a domain-scoped delete; the path-scoped one above stands.
    }
  }
}

/**
 * Whether the consent banner belongs on screen.
 *
 * The banner shows when the stored choice has been read and there is none, and
 * again whenever a page control asks to change the choice. Before the read
 * finishes it stays hidden so the server markup and the first client render
 * agree. This is a named function because a regression here once meant the
 * banner could never appear at all (the unresolved branch hid it too).
 */
/**
 * Routes that ask for cookie consent.
 *
 * The banner belongs on the pages a visitor reads before deciding anything: the
 * public site and the policy pages. It is deliberately absent from the staff
 * app and from the guest ordering flow, where a fixed overlay sat on top of the
 * buttons people tap ("Place order", counter settlement) and swallowed the
 * clicks. Nothing is lost by that: analytics only loads after a grant, so pages
 * outside this list send nothing to measure and have nothing to ask for.
 */
const CONSENT_BANNER_PATHS = ['/', '/pricing', '/cookies', '/privacy', '/terms'];

export function isConsentBannerPath(pathname: string | null): boolean {
  if (!pathname) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return CONSENT_BANNER_PATHS.includes(path);
}

export function shouldShowConsentBanner(input: {
  resolved: boolean;
  choice: { analytics: boolean } | null;
  reopened: boolean;
}): boolean {
  if (!input.resolved) return false;
  return input.reopened || input.choice === null;
}
