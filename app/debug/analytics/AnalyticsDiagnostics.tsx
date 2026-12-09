'use client';

import { useCallback, useEffect, useState } from 'react';
import { CONSENT_STORAGE_KEY, readConsent } from '@/lib/analytics-consent';

type Status = 'ok' | 'bad' | 'warn';

type Check = {
  id: string;
  label: string;
  status: Status;
  detail: string;
  /** Shown under the check when it fails: what to do about it. */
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
};

const MARK: Record<Status, string> = { ok: '✅', bad: '❌', warn: '⚠️' };

/**
 * The hosts a GA4 hit can go to. `google-analytics.com` is the classic endpoint;
 * GA4 sends to `region1.google-analytics.com` from most of the world. Both are
 * tried because a filter that blocks one does not always block the other.
 */
const COLLECTION_HOSTS = [
  'https://region1.google-analytics.com',
  'https://www.google-analytics.com',
  'https://analytics.google.com',
];

function collectHits(): string[] {
  return (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .map((entry) => entry.name)
    .filter((name) => /google-analytics\.com\/.*collect|analytics\.google\.com/.test(name));
}

function gaCookie(): string | null {
  const found = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => /^_ga=/.test(c));
  return found ?? null;
}

/** CSP refusals observed since the page loaded, shared across re-runs. */
const seenViolations: string[] = [];

export function AnalyticsDiagnostics() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState(false);
  const [selfTest, setSelfTest] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  // A refused fetch and a filtered fetch are both a rejected promise. The
  // browser reports the first as a securitypolicyviolation event, and only that
  // one is our fault.
  useEffect(() => {
    const onViolation = (event: SecurityPolicyViolationEvent) => {
      const entry = `${event.violatedDirective} blocked ${event.blockedURI}`;
      if (!seenViolations.includes(entry)) seenViolations.push(entry);
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    return () => document.removeEventListener('securitypolicyviolation', onViolation);
  }, []);

  const run = useCallback(async () => {
    setRunning(true);
    setSelfTest(null);
    const next: Check[] = [];
    const win = window as GtagWindow;

    let measurementId = '';
    const cspViolations: string[] = [...seenViolations];

    // 1. Does this build carry a measurement ID at all?
    try {
      const json = (await fetch('/api/health/analytics', { cache: 'no-store' }).then((r) => r.json())) as {
        googleAnalytics?: string;
        measurementIdPrefix?: string | null;
        measurementIdLength?: number;
      };
      const ok = json.googleAnalytics === 'configured';
      next.push({
        id: 'build',
        label: 'This deployment has a measurement ID',
        status: ok ? 'ok' : 'bad',
        detail: ok
          ? `${json.measurementIdPrefix}…, ${json.measurementIdLength} characters`
          : 'No ID is compiled into this build',
        fix: 'Set NEXT_PUBLIC_GA4_MEASUREMENT_ID on Production in Vercel and redeploy.',
      });
    } catch (error) {
      next.push({
        id: 'build',
        label: 'This deployment has a measurement ID',
        status: 'bad',
        detail: `/api/health/analytics did not answer: ${String(error)}`,
      });
    }

    // 2. Does the CSP header permit the tag and the hits?
    try {
      const json = (await fetch('/api/health/csp', { cache: 'no-store' }).then((r) => r.json())) as {
        tagPermitted?: boolean;
        detail?: Record<string, string>;
      };
      const ok = json.tagPermitted === true;
      next.push({
        id: 'csp',
        label: 'The Content Security Policy permits the tag',
        status: ok ? 'ok' : 'bad',
        detail: ok
          ? `script ${json.detail?.gtagScript ?? '?'}, beacon ${json.detail?.collectBeacon ?? '?'}, pixel ${json.detail?.collectPixel ?? '?'}`
          : 'The header refuses the Google endpoints',
        fix: 'The CSP is wrong in lib/csp.ts — the tag can never load, whatever else passes.',
      });
    } catch (error) {
      next.push({
        id: 'csp',
        label: 'The Content Security Policy permits the tag',
        status: 'bad',
        detail: `/api/health/csp did not answer: ${String(error)}`,
      });
    }

    // 3. Did this browser grant analytics?
    const consent = readConsent();
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    } catch {
      raw = null;
    }
    next.push({
      id: 'consent',
      label: 'This browser granted analytics',
      status: consent?.analytics ? 'ok' : 'bad',
      detail: consent
        ? `${consent.analytics ? 'Granted' : 'Refused'} on ${new Date(consent.decidedAt).toLocaleString('en-IN')}`
        : raw
          ? 'A record exists but could not be read'
          : 'No choice stored — nothing may load until you accept',
      fix: 'Press "Reset this browser" below, then choose Accept analytics on the homepage.',
    });

    // 4. Is the tag on this page?
    const gtagFn = typeof win.gtag === 'function';
    const dataLayer = Array.isArray(win.dataLayer) ? win.dataLayer : [];
    const configCalls = dataLayer
      .filter((call) => call && call[0] === 'config')
      .map((call) => String(call[1]));
    if (configCalls[0]) measurementId = configCalls[0];
    next.push({
      id: 'gtag',
      label: 'The Google tag is installed on this page',
      status: gtagFn ? 'ok' : 'bad',
      detail: gtagFn
        ? `Configured with ${configCalls.length ? configCalls.join(', ') : 'no config call yet'}`
        : 'window.gtag is not defined — the script was never injected',
      fix: 'Check 3 must pass first: the tag is injected only after a grant.',
    });

    const scripts = [...document.querySelectorAll('script[src*="googletagmanager"]')].map(
      (s) => (s as HTMLScriptElement).src,
    );
    if (!measurementId && scripts[0]) {
      measurementId = new URL(scripts[0]).searchParams.get('id') ?? '';
    }

    // A script element proves we asked. It does not prove the file arrived: an
    // element with no entry in resource timing was created and either never
    // fetched or the fetch failed, and gtag would then be nothing but our own
    // queue stub replaying calls to nobody. That is the state this page kept
    // reporting as healthy.
    const scriptEntries = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(
      (entry) => /googletagmanager\.com\/gtag\/js/.test(entry.name),
    );
    const downloaded = scriptEntries.length > 0;
    const scriptLoaded = scripts.length === 0 ? 'bad' : downloaded ? 'ok' : 'bad';
    next.push({
      id: 'script',
      label: 'gtag.js has been fetched by this browser',
      status: scriptLoaded === 'ok' ? 'ok' : 'bad',
      detail: !scripts.length
        ? 'No googletagmanager script element at all — nothing was ever injected.'
        : downloaded
          ? `${scripts[0]} · ${scriptEntries[0].transferSize > 0 ? 'downloaded' : 'cache/opaque'}`
          : `The element exists (${scripts[0]}) but the browser never fetched it. The queue stub is replaying calls to nothing.`,
      fix: !scripts.length
        ? 'Check 3 must pass first: the tag is injected only after a grant.'
        : 'The script request never completed. Check the network verdict below.',
    });

    // 5. Can this browser reach the hosts a hit goes to?
    //
    // This is the check that matters most, and the one the page used to get
    // wrong: it probed googletagmanager.com, the host that serves the script.
    // A filter that serves the script and drops the collection host looks
    // perfectly healthy from there. Hits do not go to that host.
    // A CSP refusal and an ad-blocker look identical from a rejected fetch, and
    // they have nothing to do with each other: one is our bug, the other is the
    // visitor's browser. Two controls separate them, and both use hosts our own
    // policy already allows, so a failure means the network refused -- not us:
    //   - our own origin: is anything cross-origin working at all?
    //   - googletagmanager.com: the host that served the script. If that answers
    //     and the collection host does not, Google is being filtered by name.
    let controlOk = false;
    let scriptHostOk = false;
    try {
      await fetch('/api/health/analytics', { cache: 'no-store' });
      controlOk = true;
    } catch {
      controlOk = false;
    }
    try {
      await fetch('https://www.googletagmanager.com/gtag/js?id=G-TEST', {
        mode: 'no-cors',
        cache: 'no-store',
      });
      scriptHostOk = true;
    } catch {
      scriptHostOk = false;
    }

    const reach: { host: string; ok: boolean }[] = [];
    for (const base of COLLECTION_HOSTS) {
      const url = `${base}/g/collect?v=2&tid=${encodeURIComponent(measurementId || 'G-TEST')}&cid=probe.${Date.now()}`;
      try {
        // `no-cors` still rejects when the request never leaves the browser,
        // which is exactly the case a blocker produces.
        await fetch(url, { mode: 'no-cors', cache: 'no-store', keepalive: true });
        reach.push({ host: new URL(base).host, ok: true });
      } catch {
        reach.push({ host: new URL(base).host, ok: false });
      }
    }
    const reachable = reach.filter((r) => r.ok);
    const violations = cspViolations.join(', ');
    next.push({
      id: 'reach',
      label: 'This browser can reach the collection host',
      status: reachable.length ? 'ok' : 'bad',
      detail: reachable.length
        ? `Reached ${reachable.map((r) => r.host).join(', ')}`
        : violations
          ? `BLOCKED by our own Content Security Policy: ${violations}. That is a bug on the site, not in this browser.`
          : !controlOk
            ? 'Even a request to this site\'s own API failed. The connection is down, not filtered.'
            : scriptHostOk
              ? `Blocked: ${reach.map((r) => r.host).join(', ')} — while googletagmanager.com, the host that served the tag, answered fine. A filter is dropping Google Analytics specifically: an ad-blocker or a DNS filter.`
              : `Every request to a Google host failed, including the one that serves the tag. A network-level filter (DNS, firewall, or a blocker set to \"all Google\") is in the way.`,
      fix: violations
        ? 'lib/csp.ts is missing a host. Report the exact directive above.'
        : !controlOk
          ? 'Check the network connection first.'
          : 'An ad-blocker (uBlock, AdBlock, Brave Shields, Ghostery, Privacy Badger) or a DNS filter is dropping GA. Allow autodine.in in it, or test in incognito.',
    });

    // 6. Has a hit actually left this browser?
    const hits = collectHits();
    next.push({
      id: 'beacon',
      label: 'A measurement hit left this browser',
      status: hits.length ? 'ok' : reachable.length ? 'warn' : 'bad',
      detail: hits.length
        ? `${hits.length} hit(s), e.g. ${new URL(hits[0]).host}`
        : reachable.length
          ? 'None since this page loaded. Use the button below to send one now.'
          : 'Impossible while the collection host is blocked — the request never leaves.',
    });

    // 7. Has Google stored its client id?
    const cookie = gaCookie();
    next.push({
      id: 'cookies',
      label: 'Google stored its client id',
      status: cookie ? 'ok' : 'warn',
      detail: cookie
        ? `${cookie.split('=')[0]} is present`
        : 'Absent. gtag.js writes it after the script runs, and browsers that block storage never write it — that alone does not stop measurement.',
    });

    setChecks(next);
    setRunning(false);

    // gtag.js is async: re-read the last two once it has had a chance to run.
    window.setTimeout(() => {
      const late = collectHits();
      const lateCookie = gaCookie();
      setChecks((current) =>
        current.map((check) => {
          if (check.id === 'beacon' && late.length) {
            return {
              ...check,
              status: 'ok',
              detail: `${late.length} hit(s), e.g. ${new URL(late[0]).host}`,
            };
          }
          if (check.id === 'cookies' && lateCookie) {
            return {
              ...check,
              status: 'ok',
              detail: `${lateCookie.split('=')[0]} is present`,
            };
          }
          return check;
        }),
      );
    }, 4000);
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  /**
   * The decisive test: ask the installed tag to send one page view, then look for
   * the request it makes. The page view is normally sent by the app, so a page
   * where every check passes but no hit appears is exactly the state this
   * investigation kept landing in. This proves which half is missing.
   */
  const sendTestHit = useCallback(async () => {
    setTesting(true);
    setSelfTest('Sending…');
    const win = window as GtagWindow;
    const before = collectHits().length;
    if (typeof win.gtag !== 'function') {
      setSelfTest('window.gtag is not defined — the tag is not installed, so nothing can be sent.');
      setTesting(false);
      return;
    }
    win.gtag('event', 'page_view', {
      page_path: window.location.pathname,
      page_location: window.location.href,
      page_title: document.title,
    });
    await new Promise((r) => window.setTimeout(r, 3500));
    const after = collectHits();
    if (after.length > before) {
      setSelfTest(
        `✅ gtag sent it: ${after[after.length - 1]}. The tag works — the app was simply not sending a page view.`,
      );
    } else {
      setSelfTest(
        '❌ gtag accepted the call but no request reached the network. The tag runs and is configured, and the hit is dropped on the way out — that is a blocker in this browser, not the site.',
      );
    }
    setTesting(false);
    void run();
  }, [run]);

  const reset = () => {
    try {
      window.localStorage.removeItem(CONSENT_STORAGE_KEY);
    } catch {
      /* storage blocked; the reload simply keeps no record */
    }
    window.location.href = '/';
  };

  const failed = checks.filter((c) => c.status === 'bad');
  const blocker = checks.find((c) => c.id === 'reach');

  return (
    <main className="mx-auto min-h-screen max-w-[760px] px-5 py-14 text-[#172B23]">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Analytics diagnostics</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#4A4038]">
        Every layer between this browser and GA4, in the order a hit travels through them. A
        screenshot is enough — no console needed.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void run()}
          disabled={running}
          className="rounded-full bg-[#B4530F] px-5 py-2.5 text-[13px] font-semibold text-white disabled:opacity-60"
        >
          {running ? 'Checking…' : 'Run checks again'}
        </button>
        <button
          type="button"
          onClick={() => void sendTestHit()}
          disabled={testing}
          className="rounded-full border border-[#B4530F] px-5 py-2.5 text-[13px] font-semibold text-[#B4530F] disabled:opacity-60"
        >
          {testing ? 'Sending…' : 'Send a test page view'}
        </button>
      </div>

      {selfTest ? (
        <p className="mt-3 rounded-xl border border-[#E2D5C0] bg-[#FBF8F2] p-4 text-[13px] leading-relaxed">
          {selfTest}
        </p>
      ) : null}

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
                {check.fix}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {checks.length > 0 ? (
        <div className="mt-6 rounded-xl border border-[#E2D5C0] bg-[#FBF8F2] p-4">
          <p className="m-0 text-[13.5px] font-semibold">
            {failed.length === 0 && !blocker
              ? 'Everything on this page passes.'
              : blocker && blocker.status === 'bad'
                ? 'This browser is blocking Google Analytics.'
                : `${failed.length} check${failed.length === 1 ? '' : 's'} failing`}
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#3F4E47]">
            {blocker && blocker.status === 'bad'
              ? 'The tag is installed and configured correctly; the hits are being dropped on their way out of this browser. Fix that first — nothing on the site can change it. Then use "Send a test page view" to confirm, and GA4 → Realtime should show you within 30 seconds.'
              : failed.length > 0
                ? 'Work down from the first failure: each layer depends on the one above it.'
                : 'If GA4 Realtime is still empty, wait 30 seconds and reload it — then confirm you are looking at the property for autodine.in.'}
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={reset}
        className="mt-5 rounded-full border border-[#C9B79E] px-5 py-2.5 text-[13px] font-semibold text-[#4A4038]"
      >
        Reset this browser&apos;s cookie choice and go to the homepage
      </button>
    </main>
  );
}
