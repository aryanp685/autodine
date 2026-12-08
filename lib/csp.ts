/**
 * The Content Security Policy, built per request.
 *
 * WHY A NONCE
 *
 * The page carries exactly one hand-written inline script (the motion flag in
 * app/layout.tsx) and Next.js writes its own inline runtime. A hash would have
 * to be recomputed for every flight-data payload; a nonce is minted per
 * request, handed to the renderer (see proxy.ts), and is the pattern Next.js
 * documents. Scripts without the nonce are refused — there is no
 * 'unsafe-inline' for script-src here, and adding one would make the policy
 * decorative.
 *
 * WHAT IS LOOSENED, AND WHY ONLY THAT
 *
 * `style-src 'unsafe-inline'`: React renders `style="…"` attributes (the QR
 * wrappers, the venue card theming) and no nonce can ride along on an
 * attribute. Styles are not a script execution surface; scripts stay strict.
 *
 * WHAT IS ALLOWED BY NAME
 *
 *   the Supabase origin    auth, data and realtime (wss) for every screen
 *   Google Analytics 4     the gtag.js script plus the collect endpoints,
 *                          only when a measurement ID is configured
 *
 * No payment-provider origin or frame is allowed: guest checkout is
 * pay-at-counter only and no reviewed provider-iframe flow is shipped.
 *
 * Everything else is 'self'. object-src 'none' and base-uri 'self' close the
 * plugin and <base> tricks; frame-ancestors 'self' matches the existing
 * X-Frame-Options.
 */

export type CspInput = {
  /** Fresh, per request. */
  nonce: string;
  /** NEXT_PUBLIC_SUPABASE_URL; empty in demo mode. */
  supabaseUrl?: string | null;
  /**
   * NEXT_PUBLIC_GA4_MEASUREMENT_ID. Present means the build ships the Google
   * tag, so the policy must let it load; absent means nothing should be
   * allowed to phone home, and the policy stays shut.
   */
  gaMeasurementId?: string | null;
  /**
   * True only for a development server. React's dev build calls eval() to
   * rebuild call stacks and refuses to hydrate without it, so a production
   * policy applied to `next dev` leaves every page inert. Production never
   * sets this, and the test suite asserts as much.
   */
  dev?: boolean;
};

/** Only an https origin survives; anything else is simply left out. */
function httpsOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Google Analytics 4 hosts.
 *
 * `www.googletagmanager.com` serves gtag.js; the `google-analytics.com` and
 * `analytics.google.com` hosts receive the beacons (and the doubleclick one is
 * where GA's own paid-media collection lives). GA also picks a regional collect
 * host, so the leading wildcard covers `region1.google-analytics.com` and
 * friends without listing each region.
 */
const GA_SCRIPT_HOSTS = ['https://www.googletagmanager.com'];
const GA_CONNECT_HOSTS = [
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://*.googletagmanager.com',
];
const GA_IMG_HOSTS = ['https://*.google-analytics.com', 'https://*.googletagmanager.com'];

export function buildCsp({ nonce, supabaseUrl, gaMeasurementId, dev = false }: CspInput): string {
  const supabase = httpsOrigin(supabaseUrl);
  const googleAnalytics = Boolean(gaMeasurementId?.trim());

  const scriptSrc = ["'self'", `'nonce-${nonce}'`];
  // React's development build eval()s to reconstruct call stacks; without it
  // the app never hydrates. Production keeps the strict policy.
  if (dev) scriptSrc.push("'unsafe-eval'");
  // Allow loopback origins for the optional local AutoDine Print Bridge
  // (127.0.0.1 / localhost only — never arbitrary LAN or remote http://).
  const connectSrc = [
    "'self'",
    'http://127.0.0.1:*',
    'http://localhost:*',
    'https://127.0.0.1:*',
    'https://localhost:*',
  ];
  const imgSrc = ["'self'", 'data:', 'blob:'];
  // Kitchen TTS fetches an MP3 and plays it through an object URL. Keep blob:
  // scoped to media instead of relying on default-src (which correctly blocks it).
  const mediaSrc = ["'self'", 'blob:'];

  if (supabase) {
    imgSrc.push(supabase);
    connectSrc.push(supabase, supabase.replace('https://', 'wss://'));
  }

  // Only a build that actually ships the tag gets the allowance. Without this
  // the browser refused gtag.js and every beacon silently: the consent banner
  // appeared, the visitor accepted, and nothing was ever measured -- the exact
  // shape of a "No data received" property with a correct measurement ID.
  if (googleAnalytics) {
    scriptSrc.push(...GA_SCRIPT_HOSTS);
    connectSrc.push(...GA_CONNECT_HOSTS);
    imgSrc.push(...GA_IMG_HOSTS);
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    // React style attributes have no nonce mechanism; scripts stay strict.
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc.join(' ')}`,
    `media-src ${mediaSrc.join(' ')}`,
    "font-src 'self'",
    `connect-src ${connectSrc.join(' ')}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
    "form-action 'self'",
  ].join('; ');
}
