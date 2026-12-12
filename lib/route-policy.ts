/**
 * Which screens a visitor may open without signing in.
 *
 * WHY AN ALLOWLIST
 *
 * `proxy.ts` used to carry a list of protected prefixes -- dashboard, kitchen,
 * cashier, bill, kot -- and every other address was open. That list was written
 * when those were the only owner screens, and it drifted: `/onboarding`
 * rendered its wizard to a signed-out visitor in a database-backed
 * deployment, and `/signup/complete` and `/admin/*` were left to whatever the
 * page happened to do. A list of what is private has to be extended by every
 * person who adds a screen, and nobody remembers.
 *
 * This list says the opposite: only the screens named here are reachable
 * without a session, and a screen added tomorrow is private by default. The
 * owner's rule is "no screen without signing in, and forcing a URL shows the
 * login page" -- fail-closed is the only way to keep that true.
 *
 * WHAT IS PUBLIC, AND WHY
 *
 *   marketing     /, /pricing, /terms, /privacy, /cookies
 *   sign-in       /login, /forgot-password, /reset-password, /signup,
 *                 /signup/confirmation-pending
 *   guest service /menu/* (the table token is the credential), /join/*,
 *                 /t/* (a scan that could not start, and the "card is
 *                 damaged" help), /receipt-share/* (a receipt the restaurant
 *                 chose to share by its own token)
 *   identity      /auth/* (the OAuth callback and confirmation links have to
 *                 work before there is a session)
 *   preview       /design, /demo/menu (sample data, no database read)
 *   diagnostics   /debug/* -- self-diagnosing pages that report what a browser
 *                 can see for itself (analytics consent, SEO tags). They read
 *                 no database and hold no secret, and they are only useful to
 *                 somebody who can open them: requiring a session to find out
 *                 why a signed-out visitor is not being measured defeats the
 *                 question. Both are `robots: noindex, nofollow`.
 *
 * Everything else -- /dashboard/*, /kitchen, /cashier, /kot/*, /bill/*,
 * /invoice/*, /onboarding, /choose-plan, /signup/complete, /admin/* -- needs
 * a session, including `/dashboard/display`, the counter tablet.
 */

/** Screens reachable without a session, matched exactly. */
const PUBLIC_SCREENS: readonly string[] = [
  '/login',
  '/forgot-password',
  '/reset-password',
  '/signup',
  '/signup/confirmation-pending',
  '/pricing',
  '/terms',
  '/privacy',
  '/cookies',
  '/design',
  '/demo/menu',
  // The social card is fetched by crawlers, which have no session.
  '/opengraph-image',
  // Diagnostics. Public by design: see the note above. noindex, nofollow.
  '/debug/analytics',
  '/debug/seo',
  '/debug/email',
];

/** Subtrees reachable without a session; the token in the URL is the credential. */
const PUBLIC_PREFIXES: readonly string[] = [
  '/menu',
  '/join',
  '/t',
  '/receipt-share',
  '/auth',
];

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * A request for a file (an icon, a font, a photograph, robots.txt) is not a
 * screen. The proxy sees every path except /api and /_next, so without this a
 * signed-out visitor's landing page would load without its images.
 */
function isAssetRequest(pathname: string): boolean {
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  return last.includes('.');
}

/** True when this path may be rendered without a session. */
export function isPublicPath(pathname: string): boolean {
  if (pathname === '/') return true;
  if (isAssetRequest(pathname)) return true;
  if (PUBLIC_SCREENS.includes(pathname)) return true;
  return PUBLIC_PREFIXES.some((prefix) => under(pathname, prefix));
}

/**
 * True when this path is an application screen that requires a session.
 * `/` is the landing page and is handled separately by the proxy.
 */
export function isProtectedAppPath(pathname: string): boolean {
  return pathname !== '/' && !isPublicPath(pathname);
}
