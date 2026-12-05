'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { track, ga4EventName, setAnalyticsSink, type AnalyticsEvent, type AnalyticsEventName } from '@/lib/analytics';
import {
  applyConsentSignals,
  gtagLoaded,
  loadGoogleAnalytics,
  measurementId,
  readConsent,
  writeConsent,
} from '@/lib/analytics-consent';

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

/**
 * The single page_view sender and the GA4 sink lifecycle.
 *
 * Consent drives everything: no answer sends nothing and shows the banner,
 * a refusal sends nothing and stays remembered, a grant loads gtag.js and
 * forwards every later event.
 */
export function Analytics() {
  useAnalytics();
  const [choice, setChoice] = useState<ConsentChoice>(null);
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    const stored = readConsent();
    if (stored) {
      setChoice({ analytics: stored.analytics });
      setAsked(true);
    } else {
      setAsked(false);
    }
  }, []);

  useEffect(() => {
    const id = measurementId();
    if (!id || !choice?.analytics) return;
    loadGoogleAnalytics(id, true);
    // Every AutoDine event funnels into the gtag queue as its GA4 name; the
    // sink is removed the moment consent is withdrawn.
    const sink = (event: AnalyticsEvent) => {
      const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
      if (!gtagLoaded() || !gtag) return;
      gtag('event', ga4EventName(event.name), event.properties ?? {});
    };
    setAnalyticsSink(sink);
    return () => setAnalyticsSink(null);
  }, [choice?.analytics]);

  const decide = (analytics: boolean) => {
    writeConsent(analytics);
    setChoice({ analytics });
    setAsked(true);
    if (analytics) {
      const id = measurementId();
      if (id) {
        loadGoogleAnalytics(id, true);
        setAnalyticsSink((event) => {
          const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
          if (gtagLoaded() && gtag) gtag('event', ga4EventName(event.name), event.properties ?? {});
        });
      }
    } else {
      applyConsentSignals(false);
      setAnalyticsSink(null);
    }
  };

  if (!asked || choice !== null) return null;
  return <ConsentBanner onDecide={decide} />;
}

function ConsentBanner({ onDecide }: { onDecide: (analytics: boolean) => void }) {
  return (
    <div
      role="region"
      aria-label="Cookie consent"
      className="fixed inset-x-3 bottom-3 z-50 rounded-2xl border border-[#E8DCC8] bg-[#FFFBF3] p-4 shadow-[0_18px_40px_-20px_rgba(32,24,14,0.35)] sm:inset-x-auto sm:bottom-4 sm:right-4 sm:max-w-[400px]"
    >
      <p className="text-[13px] font-semibold text-[#2C231C]">Cookies on AutoDine</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-[#4A4038]">
        We use anonymous analytics cookies to understand which menus and flows restaurants use.
        Nothing is shared for advertising. Choose “Reject” and only the cookies the site needs to
        work are used.{' '}
        <a href="/cookies" className="font-semibold text-[#AC4B06] underline underline-offset-2">
          Cookie Policy
        </a>
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => onDecide(true)}
          className="min-h-[44px] flex-1 rounded-full bg-[#B4530F] px-4 text-[13px] font-semibold text-white hover:bg-[#9C4409]"
        >
          Accept analytics
        </button>
        <button
          type="button"
          onClick={() => onDecide(false)}
          className="min-h-[44px] flex-1 rounded-full border border-[#DFD1BE] bg-white px-4 text-[13px] font-semibold text-[#2C231C] hover:bg-[#FFF7EC]"
        >
          Reject
        </button>
      </div>
    </div>
  );
}
