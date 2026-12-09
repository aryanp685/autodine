import { NextResponse } from 'next/server';

/**
 * Is this deployment actually shipping the Google tag?
 *
 * `NEXT_PUBLIC_*` values are read at request time by the client bundle, so the
 * only honest answer to "is analytics wired up here?" comes from a deployed
 * build: a variable added after the build has no effect on it, and a variable
 * set for a different environment does not apply. Reading it here, server-side,
 * is cheap and does not need a browser.
 *
 * It also catches the failure that looks identical from GA4's side: the tag
 * ships but the Content Security Policy refuses to let it load. That is what
 * /api/health/csp reports, and the two must be read together -- either one
 * saying "blocked" means no GA4 setting will help.
 *
 * Deliberately public and deliberately minimal: the measurement ID is already
 * printed on every page a visitor loads, so exposing it reveals nothing. No
 * secret, no environment dump, no truthy/falsy leakage of other variables.
 */
export const dynamic = 'force-dynamic';

export function GET() {
  const measurementId = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() ?? '';

  return NextResponse.json(
    {
      googleAnalytics: measurementId ? 'configured' : 'missing',
      // The public half of a Measurement ID. Enough to match against the GA4
      // property the operator has open, without publishing a working handle
      // to query the property's own APIs.
      measurementIdPrefix: measurementId ? measurementId.slice(0, 4) : null,
      measurementIdLength: measurementId ? measurementId.length : 0,
      checks: {
        build: 'NEXT_PUBLIC_GA4_MEASUREMENT_ID present in this deployment',
        header: '/api/health/csp -- whether the browser is allowed to load gtag.js',
        browser: 'Docs: docs/analytics-debug.md -- one console block reports the rest',
      },
      /**
       * The third layer, and the one that is invisible from here: a browser
       * that once chose "Reject" stores that choice for ~6 months and does not
       * see the banner again. Nothing is sent from it, the page looks normal,
       * and every other check reads healthy. Run the snippet in
       * docs/analytics-debug.md on that browser to see its stored choice.
       */
      browserConsentNote:
        'A browser that refused analytics stays refused for ~6 months; the banner will not ask again.',
      hint: measurementId
        ? 'A page load should inject gtag.js and, after the visitor accepts analytics, show one active user in GA4 Realtime.'
        : 'Set NEXT_PUBLIC_GA4_MEASUREMENT_ID on this environment, then redeploy.',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
