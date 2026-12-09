'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  track,
  ga4EventName,
  setAnalyticsSink,
  discardPendingAnalyticsEvents,
  type AnalyticsEvent,
  type AnalyticsEventName,
} from '@/lib/analytics';
import {
  applyConsentSignals,
  clearAnalyticsCookies,
  gtagLoaded,
  isConsentBannerPath,
  loadGoogleAnalytics,
  measurementId,
  readConsent,
  shouldShowConsentBanner,
  writeConsent,
} from '@/lib/analytics-consent';
import { CONSENT_CHANGED_EVENT, CONSENT_OPEN_EVENT } from '@/lib/consent-constants';

export function useAnalytics() {
  const pathname = usePathname();
  const lastPathRef = pathname; // the effect below is the only caller
  useEffect(() => {
    // One page view per path: the GA4 config is created with
    // send_page_view: false, so this is the single sender and a double
    // render of the provider cannot double-count.
    track({ name: 'page_viewed', properties: { path: lastPathRef } });
  }, [lastPathRef]);
  return {
    track: (name: AnalyticsEventName, properties?: Record<string, unknown>) => {
      track({ name, properties });
    },
  };
}

type ConsentChoice = { analytics: boolean } | null;

const GA_WINDOW = () => window as Window & { gtag?: (...args: unknown[]) => void };

function forwardToGtag(event: AnalyticsEvent) {
  const gtag = GA_WINDOW().gtag;
  if (gtagLoaded() && gtag) gtag('event', ga4EventName(event.name), event.properties ?? {});
}

/**
 * The single page_view sender and the GA4 sink lifecycle.
 *
 * Consent drives everything: no answer sends nothing and shows the banner,
 * a refusal sends nothing and stays remembered, a grant loads gtag.js and
 * forwards every later event. A footer or policy-page control can reopen the
 * banner later, and a withdrawal clears the GA cookies the grant created.
 */
export function Analytics() {
  useAnalytics();
  const pathname = usePathname();
  const [choice, setChoice] = useState<ConsentChoice>(null);
  const [resolved, setResolved] = useState(false);
  const [reopened, setReopened] = useState(false);

  useEffect(() => {
    const stored = readConsent();
    if (stored) setChoice({ analytics: stored.analytics });
    setResolved(true);
    const reopen = () => setReopened(true);
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  useEffect(() => {
    const id = measurementId();
    if (!id || !choice?.analytics) return;
    loadGoogleAnalytics(id, true);
    // Every AutoDine event funnels into the gtag queue as its GA4 name; the
    // sink is removed the moment consent is withdrawn.
    setAnalyticsSink(forwardToGtag);

    // send_page_view is false, and `useAnalytics` sends the page view for the
    // path it mounted on -- which, on a first visit, happens before this grant
    // exists. Without this send, a visitor grants on the homepage and gtag is
    // configured with nothing to report: no page_view, no session, nothing in
    // GA4 until they navigate. That is precisely "everything passes but no
    // measurement request ever leaves".
    forwardToGtag({
      name: 'page_viewed',
      properties: { path: window.location.pathname },
    });

    return () => setAnalyticsSink(null);
  }, [choice?.analytics]);

  const decide = (analytics: boolean) => {
    writeConsent(analytics);
    setChoice({ analytics });
    setReopened(false);
    if (analytics) {
      const id = measurementId();
      if (id) {
        loadGoogleAnalytics(id, true);
        setAnalyticsSink(forwardToGtag);
      }
    } else {
      applyConsentSignals(false);
      clearAnalyticsCookies();
      setAnalyticsSink(null);
      // A refusal covers the whole visit, including the page views collected
      // while the banner was unanswered.
      discardPendingAnalyticsEvents();
    }
    window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
  };

  // The banner belongs on the pages a visitor reads before deciding anything.
  // The tag itself does not: `useAnalytics` above and the sink effect next to
  // it must run on every page, or a visitor who granted on the homepage stops
  // being measured the moment they navigate. Returning before those effects is
  // what made every page after the first silent.
  if (!isConsentBannerPath(pathname)) return null;
  if (!shouldShowConsentBanner({ resolved, choice, reopened })) return null;
  return (
    <ConsentBanner
      current={choice}
      onDecide={decide}
      onKeep={choice ? () => setReopened(false) : undefined}
    />
  );
}

function ConsentBanner({
  current,
  onDecide,
  onKeep,
}: {
  current: ConsentChoice;
  onDecide: (analytics: boolean) => void;
  onKeep?: () => void;
}) {
  const returning = current !== null;
  const panel = useRef<HTMLDivElement>(null);

  // The panel is a fixed overlay, so without this the last lines of a page sit
  // underneath it. Reserve exactly its height while it is open.
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const previous = document.body.style.paddingBottom;
    const reserve = () => {
      document.body.style.paddingBottom = `${element.offsetHeight + 24}px`;
    };
    reserve();
    return () => {
      document.body.style.paddingBottom = previous;
    };
  }, [returning]);

  return (
    <div
      ref={panel}
      role="region"
      aria-label="Cookie consent"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && onKeep) onKeep();
      }}
      className="fixed inset-x-3 bottom-3 z-50 rounded-2xl border border-[#E8DCC8] bg-[#FFFBF3] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_18px_40px_-20px_rgba(32,24,14,0.35)] sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[400px]"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-semibold text-[#2C231C]">Cookies on AutoDine</p>
        {onKeep && (
          <button
            type="button"
            onClick={onKeep}
            className="-mt-1 -mr-1 inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-full text-[#6B5F52] transition-colors hover:bg-[#F3E7D6] hover:text-[#2C231C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4530F]"
            aria-label="Close cookie settings"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <p className="mt-1 text-[12.5px] leading-relaxed text-[#4A4038]">
        {returning ? (
          <>
            Analytics is currently <strong>{current.analytics ? 'on' : 'off'}</strong> for this
            browser. You can change that at any time.{' '}
          </>
        ) : (
          <>
            We use anonymous analytics cookies to understand which menus and flows restaurants use.
            Nothing is shared for advertising. Choose “Reject” and only the cookies the site needs to
            work are used.{' '}
          </>
        )}
        <a href="/cookies" className="font-semibold text-[#AC4B06] underline underline-offset-2">
          Cookie Policy
        </a>
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => onDecide(true)}
          className="min-h-[44px] flex-1 rounded-full bg-[#B4530F] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#9C4409] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4530F] disabled:opacity-60"
          disabled={returning && current.analytics}
        >
          {returning ? 'Turn analytics on' : 'Accept analytics'}
        </button>
        <button
          type="button"
          onClick={() => onDecide(false)}
          className="min-h-[44px] flex-1 rounded-full border border-[#DFD1BE] bg-white px-4 text-[13px] font-semibold text-[#2C231C] transition-colors hover:bg-[#FFF7EC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B4530F] disabled:opacity-60"
          disabled={returning && !current.analytics}
        >
          {returning ? 'Turn analytics off' : 'Reject'}
        </button>
      </div>
    </div>
  );
}
