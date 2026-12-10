import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import StructuredData from '@/components/StructuredData';
import { Analytics } from '@/components/Analytics';
import { SiteLoader } from '@/components/SiteLoader';
import { SplashCounter } from '@/components/SplashCounter';
import './globals.css';

/**
 * The absolute origin every relative metadata URL resolves against.
 *
 * Same precedence as the sitemap's configuredOrigin (app/sitemap.ts): an
 * explicit SITE_URL wins, then the production project domain. A build with
 * neither still gets a valid absolute URL (the request host is unknown at
 * module scope), so metadataBase never becomes an invalid relative URL.
 */
function siteOrigin(): string {
  const configured = process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel.replace(/\/+$/, '')}` : 'https://autodine.in';
}

/**
 * Google Search Console ownership verification, by HTML tag.
 *
 * Search Console issues a token per property; pasting it into the
 * GOOGLE_SITE_VERIFICATION env var (Vercel project settings) publishes the
 * `<meta name="google-site-verification">` tag on every page, so ownership
 * can be verified without a code change. Unset in every environment that
 * has not claimed the property, and the tag is simply absent then.
 */
const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  ...(googleSiteVerification ? { verification: { google: googleSiteVerification } } : {}),
  /**
   * A plain string, not `{ default }`: Next requires a `template` alongside a
   * default, and a template appends the brand a second time ("Pricing · AutoDine
   * · AutoDine"). Every page publishes its own fully branded title instead.
   */
  title: 'AutoDine — QR ordering and restaurant management',
  /**
   * 152 characters. The previous one was 175 and Google truncated it mid-word
   * in the one place the text is read by a person deciding whether to click.
   */
  description:
    'AutoDine is QR ordering and restaurant management for Indian restaurants. Guests scan, order and pay at the counter; the kitchen sees every ticket live.',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: 'AutoDine',
    locale: 'en_IN',
    url: '/',
    title: 'AutoDine — QR ordering and restaurant management',
    description:
      'Guests scan and order, then pay at the counter while the kitchen board announces new tickets in Hindi.',
    /**
     * A static 1200x630 card, so the image is the same on every platform and
     * costs one request. `app/opengraph-image.tsx` still renders a per-page
     * fallback for pages that do not set their own.
     */
    images: [
      {
        url: '/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'AutoDine — QR ordering and restaurant management for Indian restaurants',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AutoDine — QR ordering and restaurant management',
    description:
      'Guests scan and order, then pay at the counter while the kitchen board announces new tickets in Hindi.',
    images: ['/og-image.jpg'],
  },
  /**
   * Explicit, because the default is `index: true, follow: true` only until
   * something sets it otherwise, and a single careless page-level override
   * would then silently deindex the site. Stated here so it is visible.
   */
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  manifest: '/manifest.webmanifest',
  applicationName: 'AutoDine',
  /**
   * iOS reads this and nothing else: it ignores the manifest's icons, so the
   * home-screen icon on an iPhone comes from here or it is a grey screenshot
   * of the page. `appleWebApp` is what makes the launched app open without
   * Safari's chrome once it IS installed.
   */
  /**
   * Icons.
   *
   * `/favicon.ico` first, and it is the one that was missing. Google shows a
   * result's favicon at 16px in the SERP, and its guidance is to put the file
   * at the site root: a site with no root favicon gets a generic globe, which
   * is what every autodine.in result looked like. Without this file the browser
   * also has to guess, and the guess is usually a broken-image placeholder.
   *
   * The .ico carries 16/32/48/64/128/256 so the tab, the bookmark bar, the
   * taskbar pin and a desktop shortcut each get a size that was drawn for it
   * rather than a downscale of one image.
   */
  icons: {
    icon: [
      // Vector first: browsers that understand it render the exact mark at any
      // size. The .ico stays for everything older, including Google's crawler.
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    // iOS never reads the manifest, and ignores an SVG. 180px is what it wants.
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon.ico'],
  },
  appleWebApp: {
    capable: true,
    title: 'AutoDine',
    statusBarStyle: 'default',
  },
  formatDetection: { telephone: false },
};

/**
 * The viewport.
 *
 * `viewportFit: cover` is the one line that matters on a phone: without it
 * `env(safe-area-inset-*)` evaluates to 0 and the docked action bar sits
 * underneath the home indicator. The guest stylesheet already reserves space
 * for those insets in seven places -- they were simply never switched on.
 *
 * `maximumScale` is deliberately NOT set. Pinch-zoom stays available: a menu
 * with prices is exactly the kind of page somebody zooms, and disabling it to
 * make an app feel more native is an accessibility regression, not a feature.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fbf6ee',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The per-request CSP nonce (proxy.ts). Empty outside the proxy — the
  // script still runs, the policy simply is not being enforced on that path.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    // The inline script above adds .motion before hydration. React must not
    // treat that intentional pre-hydration class as a mismatch and throw the
    // server tree away.
    <html lang="en" suppressHydrationWarning>
      <head>
        <StructuredData nonce={nonce} />
        {/*
          Marks the document as "animation is safe to prepare for" before the
          first paint.

          The CSS only hides [data-anim] elements when <html> has .motion, and
          only this script adds that class. So if JavaScript is disabled or
          fails to run, the class is never added, nothing is ever hidden, and
          the page renders complete and readable. Equally, if the visitor has
          asked their OS for reduced motion, the class is withheld and no
          element is hidden or animated.

          It has to be inline and blocking: if it ran after paint, the browser
          would show the content first and then hide it to animate it back in,
          which is a visible flash.
        */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html:
              "(function(){var d=document.documentElement;" +
              "if(!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: no-preference)').matches))return;" +
              "d.classList.add('motion');" +
              // Repeat visit: hide the first-visit splash before its first
              // paint so it never flashes. The splash itself unmounts too.
              "try{if(window.sessionStorage.getItem('autodine.splash.seen'))d.classList.add('splash-seen')}catch(e){}" +
              // Fail open. The hiding rule is the only thing standing between a
              // visitor and a blank page, and it depends on a client component
              // mounting. If HomeMotion never reports in (a hydration error, a
              // chunk that 404s, an extension that blocks the bundle), dropping
              // .motion makes every staged element visible again -- un-animated,
              // but readable, which is the right way to lose.
              "setTimeout(function(){if(!d.hasAttribute('data-motion-ready'))d.classList.remove('motion')},4000);" +
              // And fail open on the veil. The splash is server-rendered and
              // opaque, and only a mounted client ever lifts it -- so if the
              // bundle never mounts (a blocked chunk, a hydration that never
              // commits), every tap lands on the veil and nothing opens: the
              // sidebar looks dead. If no SplashCounter reported in by the
              // deadline, drop the veil so the page stays usable.
              "setTimeout(function(){if(!d.hasAttribute('data-splash-live'))d.classList.add('splash-stalled')},6000)})()",
          }}
        />
      </head>
      <body>
        {/* [data-app] scopes every rule in styles/design-system.css to the product. */}
        {/* The cart is not mounted here any more. It is keyed by restaurant,
            so it belongs to the page that knows which restaurant this is --
            see the /menu routes. */}
        <div data-app>{children}</div>
        {/* Signature splash: server-rendered so the veil is on the first
            paint. Repeat visits never see it (pre-paint CSS hide + unmount). */}
        <SplashCounter />
        {/* Slow-load loader for the rest of the app (late routes). */}
        <SiteLoader />
        {/* Privacy-conscious page-view tracking (path only). No-op unless demo mode. */}
        <Analytics />
      </body>
    </html>
  );
}
