'use client';

import { useCallback, useEffect, useState } from 'react';
import { CONSENT_STORAGE_KEY, readConsent } from '@/lib/analytics-consent';

type Status = 'ok' | 'bad' | 'warn' | 'unknown';

type Check = {
  id: string;
  label: string;
  status: Status;
  detail: string;
  /** Shown as a numbered next step when this check is the one failing. */
  fix?: string;
};

type GtagWindow = Window & {
  dataLayer?: unknown[][];
  gtag?: (...args: unknown[]) => void;
};

const STYLE: Record<Status, string> = {
  ok: 'border-[#2E7D5B]/40 bg-[#EFF7F2]',
  bad: 'border-[#B3261E]/40 bg-[#FDF0EF]',
  warn: 'border-[#B4530F]/40 bg-[#FFF6EC]',
  unknown: 'border-[#C9B79E]/50 bg-[#FBF8F2]',
};

const MARK: Record<Status, string> = { ok: '✅', bad: '❌', warn: '⚠️', unknown: '…' };

export function AnalyticsDiagnostics() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [reachable, setReachable] = useState<string>('checking');
  const [running, setRunning] = useState(false);

  const run = useCallback(async () => {
    setRunning(true);
    const next: Check[] = [];
    const win = window as GtagWindow;

    // 1. Does the deployment carry a measurement ID?
    let buildOk = false;
    let idPrefix = '';
    let idLength = 0;
    try {
      const json = (await fetch('/api/health/analytics', { cache: 'no-store' }).then((r) => r.json())) as {
        googleAnalytics?: string;
        measurementIdPrefix?: string | null;
        measurementIdLength?: number;
      };
      buildOk = json.googleAnalytics === 'configured';
      idPrefix = json.measurementIdPrefix ?? '';
      idLength = json.measurementIdLength ?? 0;
      next.push({
        id: 'build',
        label: 'Deployment ships a measurement ID',
        status: buildOk ? 'ok' : 'bad',
        detail: buildOk ? `ID prefix ${idPrefix}…, ${idLength} characters` : 'No ID in this build',
        fix: 'Set NEXT_PUBLIC_GA4_MEASUREMENT_ID on Production in Vercel, then redeploy.',
      });
    } catch (error) {
      next.push({
        id: 'build',
        label: 'Deployment ships a measurement ID',
        status: 'unknown',
        detail: `Could not read /api/health/analytics: ${String(error)}`,
      });
    }

    // 2. Does the header permit the tag?
    try {
      const json = (await fetch('/api/health/csp', { cache: 'no-store' }).then((r) => r.json())) as {
        tagPermitted?: boolean;
      };
      const ok = json.tagPermitted === true;
      next.push({
        id: 'csp',
        label: 'Content Security Policy allows the Google tag',
        status: ok ? 'ok' : 'bad',
        detail: ok ? 'gtag.js, collect beacon and pixel hosts are allowed' : 'The header refuses it',
        fix: 'Deploy the current build: lib/csp.ts must allow googletagmanager.com.',
      });
    } catch (error) {
      next.push({
        id: 'csp',
        label: 'Content Security Policy allows the Google tag',
        status: 'unknown',
        detail: `Could not read /api/health/csp: ${String(error)}`,
      });
    }

    // 3. What did this browser decide, and does it cover this visit?
    const consent = readConsent();
    const raw = (() => {
      try {
        return window.localStorage.getItem(CONSENT_STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    next.push({
      id: 'consent',
      label: 'This browser allowed analytics',
      status: consent?.analytics ? 'ok' : raw ? 'bad' : 'warn',
      detail: consent
        ? `${consent.analytics ? 'Allowed' : 'Refused'} on ${new Date(consent.decidedAt).toLocaleString('en-IN')}`
        : raw
          ? 'A record exists but could not be read'
          : 'No choice stored for this browser',
      fix: 'Press "Reset this browser" below, then choose Accept analytics.',
    });

    // 4. Did the script actually get injected, and was it configured?
    const dataLayer = Array.isArray(win.dataLayer) ? win.dataLayer : [];
    const configCalls = dataLayer.filter((a) => a && a[0] === 'config').map((a) => String(a[1]));
    const gtagLoaded = typeof win.gtag === 'function';
    next.push({
      id: 'gtag',
      label: 'The Google tag loaded on this page',
      status: gtagLoaded ? 'ok' : 'bad',
      detail: gtagLoaded
        ? `Configured with ${configCalls.length ? configCalls.join(', ') : 'no config call yet'}`
        : 'window.gtag is not defined — the script was never injected',
      fix: 'Allowed consent is required first (check above).',
    });

    // 5. Which script URL is on the page?
    const scripts = [...document.querySelectorAll('script[src*="googletagmanager"]')].map(
      (s) => (s as HTMLScriptElement).src,
    );
    next.push({
      id: 'script',
      label: 'A gtag.js script tag exists',
      status: scripts.length ? 'ok' : 'bad',
      detail: scripts.length ? scripts[0] : 'No googletagmanager script on this page',
    });

    // 6. Did Google write its own cookie?
    //
    // This is the last thing to happen, and it happens asynchronously: gtag.js
    // has to download and run before it sets _ga. Checking immediately after
    // load reports "none" on a perfectly healthy page. It is also not a
    // failure even when it never appears -- a visitor whose browser blocks
    // storage is still being measured -- so this is a warning at worst and
    // says which of the two it is.

    // 7. Did a measurement request actually leave the browser?
    //
    // Everything above can pass while nothing is sent: gtag configures itself,
    // then sends its first hit on its own schedule. Resource timing is the only
    // in-page evidence that a beacon reached the network at all -- not that
    // Google accepted it, but that the browser tried.
    const beaconHosts = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .map((entry) => entry.name)
      .filter((name) => /google-analytics\.com|analytics\.google\.com|googletagmanager\.com\/g\//.test(name));
    next.push({
      id: 'beacon',
      label: 'A measurement request left this browser',
      status: beaconHosts.length ? 'ok' : 'warn',
      detail: beaconHosts.length
        ? `${beaconHosts.length} request(s), e.g. ${new URL(beaconHosts[0]).host}`
        : 'None yet. The first hit is sent shortly after config; reload this page once analytics is allowed.',
    });

    // 8. Can this network reach the host the BEACON goes to?
    //
    // The previous version probed googletagmanager.com -- the host that serves
    // the script. The hits go somewhere else entirely (region1.google-
    // analytics.com and friends), and a network filter that blocks the second
    // is easy to install and impossible to see from here. That is exactly the
    // shape of "the tag loaded, everything passes, nothing is ever measured".
    const beaconProbe = [
      'https://region1.google-analytics.com/g/collect?v=2&tid=G-FEFHYC684E&cid=probe',
      'https://www.google-analytics.com/g/collect?v=2&tid=G-FEFHYC684E&cid=probe',
    ];
    const beaconResults: string[] = [];
    for (const url of beaconProbe) {
      try {
        await fetch(url, { mode: 'no-cors', cache: 'no-store' });
        beaconResults.push(`ok ${new URL(url).host}`);
        break;
      } catch {
        beaconResults.push(`BLOCKED ${new URL(url).host}`);
      }
    }
    try {
      await fetch('https://www.googletagmanager.com/gtag/js?id=G-FEFHYC684E', {
        mode: 'no-cors',
        cache: 'no-store',
      });
      setReachable(beaconResults.every((r) => r.startsWith('ok')) ? 'yes' : `partial: ${beaconResults.join('; ')}`);
    } catch (error) {
      setReachable(`BLOCKED (script host): ${String(error)}`);
    }

    setChecks(next);
    setRunning(false);

    // gtag.js is async; give it time to download and set its cookies, then
    // report what actually happened rather than what was true at t=0.
    for (const delay of [1500, 4000]) {
      window.setTimeout(() => {
        const gaCookies = document.cookie
          .split(';')
          .map((c) => c.trim())
          .filter((c) => /^_ga/.test(c));
        const cookieCheck: Check = {
          id: 'cookies',
          label: 'Google wrote its own cookie',
          status: gaCookies.length ? 'ok' : 'warn',
          detail: gaCookies.length
            ? `${gaCookies[0].split('=')[0]} — the tag ran and stored its client id`
            : 'None yet. The tag ran without it, which is normal when the browser blocks storage; measurement still happens.',
        };
        setChecks((current) => [...current.filter((c) => c.id !== 'cookies'), cookieCheck]);
      }, delay);
    }
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  const reset = () => {
    try {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
      window.localStorage.removeItem('autodine.consent.v1');
    } catch {
      /* storage blocked: the reload still re-asks nothing, but nothing leaks */
    }
    window.location.href = '/';
  };

  const failing = checks.filter((c) => c.status === 'bad');

  return (
    <main className="mx-auto min-h-screen max-w-[760px] px-5 py-14 text-[#172B23]">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Analytics diagnostics</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#4A4038]">
        This page checks, in order, every layer between the site and GA4. A screenshot of
        it is enough to identify the cause — no console needed.
      </p>

      <button
        type="button"
        onClick={() => void run()}
        disabled={running}
        className="mt-5 rounded-full bg-[#B4530F] px-5 py-2.5 text-[13px] font-semibold text-white disabled:opacity-60"
      >
        {running ? 'Checking…' : 'Run checks again'}
      </button>

      <div className="mt-6 space-y-3">
        {checks.map((check, index) => (
          <div key={check.id} className={`rounded-xl border p-4 ${STYLE[check.status]}`}>
            <p className="m-0 flex items-start gap-2 text-[13.5px] font-semibold">
              <span aria-hidden="true">{MARK[check.status]}</span>
              <span>
                {index + 1}. {check.label}
              </span>
            </p>
            <p className="mt-1.5 ml-6 break-words text-[13px] leading-relaxed text-[#3F4E47]">
              {check.detail}
            </p>
            {check.status === 'bad' && check.fix ? (
              <p className="mt-1.5 ml-6 text-[13px] leading-relaxed font-medium text-[#B3261E]">
                Fix: {check.fix}
              </p>
            ) : null}
          </div>
        ))}

        <div
          className={`rounded-xl border p-4 ${
            reachable === 'yes'
              ? STYLE.ok
              : reachable === 'checking'
                ? STYLE.unknown
                : STYLE.bad
          }`}
        >
          <p className="m-0 flex items-start gap-2 text-[13.5px] font-semibold">
            <span aria-hidden="true">
              {reachable === 'yes' ? '✅' : reachable === 'checking' ? '…' : '❌'}
            </span>
            <span>7. This network can reach Google</span>
          </p>
          <p className="mt-1.5 ml-6 break-words text-[13px] leading-relaxed text-[#3F4E47]">
            {reachable === 'yes'
              ? 'googletagmanager.com responded'
              : reachable === 'checking'
                ? 'Checking…'
                : `${reachable}. An ad-blocker, Brave Shields, a DNS filter or this Wi-Fi is blocking Google. The site cannot work around that.`}
          </p>
        </div>
      </div>

      {checks.length > 0 ? (
        <div className="mt-6 rounded-xl border border-[#E2D5C0] bg-[#FBF8F2] p-4">
          <p className="m-0 text-[13.5px] font-semibold">
            {failing.length === 0 && reachable === 'yes'
              ? 'Everything on this page passes. If GA4 Realtime is still empty, wait 30 seconds and reload it — then confirm you are in the right GA account.'
              : `${failing.length} check${failing.length === 1 ? '' : 's'} failing`}
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-3 rounded-full border border-[#DFD1BE] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#2C231C]"
          >
            Reset this browser&apos;s cookie choice and go to the homepage
          </button>
        </div>
      ) : null}
    </main>
  );
}
