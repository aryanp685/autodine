/** @type {import('next').NextConfig} */
// Refuse to build or start a non-production deployment that is pointed at the
// production Supabase project. See docs/preview-isolation.md.
import { assertBuildIsolation, deployEnvironment } from './scripts/deployment-isolation.mjs';

assertBuildIsolation(process.env);

const nextConfig = {
  reactStrictMode: true,
  // The dev overlay's floating badge sits bottom-left, right on top of the staff
  // rail's foot ("Sign out"), so a preview screenshot shows a stray dark circle
  // and a false overlap. Development only; production never renders it either way.
  devIndicators: false,
  // The browser bundle has no VERCEL_ENV. Inline the deployment's environment so
  // the same isolation rule holds on the client (lib/supabase/env.ts).
  env: {
    NEXT_PUBLIC_AUTODINE_DEPLOY_ENV: deployEnvironment(process.env),
  },

  /*
   * Cross-origin dev requests are allowed from a hosted preview, feature by
   * feature. Next 15.3+ blocks unknown origins by default, so a preview iframe
   * gets a blank page and a "blocked cross-origin request" in the console.
   *
   * The list is configuration, not code: a preview provider that needs its own
   * host adds it to DEV_PREVIEW_ORIGINS (comma separated) instead of editing
   * this file. The default covers the sandbox host the app is developed in;
   * production is unaffected either way, because this setting only applies to
   * `next dev` and a deployed build never calls it.
   */
  allowedDevOrigins: [
    '*.e2b.app',
    '*.vercel.run',
    ...(process.env.DEV_PREVIEW_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  ],

  /**
   * Dish photos can come from the database (menus.items.image_url) rather than
   * from /public, and those are Supabase Storage public URLs. next/image
   * refuses an unlisted remote host at RUNTIME -- the page 500s for that one
   * restaurant and looks fine everywhere else, which is the sort of bug that
   * only shows up after a customer uploads a photo. Local paths under /public
   * need no entry here.
   */
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '**.supabase.co' }],
  },

  /**
   * Server Actions receive uploaded files in the request body.
   *
   * Next's default cap is 1 MB, which is smaller than a phone photo, so every
   * dish-photo upload from a camera would fail with an opaque "Body exceeded"
   * error before the action ran. Upload validators cap files at 4 MB, leaving
   * room for multipart framing under the platform's 4.5 MB function request
   * ceiling. The 6 MB Next limit is a backstop for development and other hosts.
   *
   * This is NOT the size rule: the import and brand upload validators enforce
   * per-kind limits, and Storage enforces its bucket ceiling. This number only
   * decides when the request is rejected at the door.
   */
  experimental: {
    serverActions: { bodySizeLimit: '6mb' },
  },

  /*
   * msedge-tts uses isomorphic-ws which wraps the `ws` package.
   * These are Node.js packages that must not be bundled into the server
   * bundle — Next.js should load them from node_modules at runtime.
   *
   * Top-level `serverExternalPackages` since Next 15; the old
   * `experimental.serverComponentsExternalPackages` spelling is rejected and
   * IGNORED on Next 16 (the build logs "Unrecognized key(s) in object"), so
   * the /api/tts route was silently bundling `ws` anyway.
   */
  serverExternalPackages: ['msedge-tts', 'isomorphic-ws', 'ws'],

  /**
   * One host, one session.
   *
   * The session cookie is host-only — `@supabase/ssr` writes it with no Domain
   * attribute — so `www.autodine.in` and `autodine.in` are two separate sign-ins.
   * An owner signed in on one, opened the other in a new tab, and was asked to
   * log in again with the first tab still signed in. The www name now redirects
   * permanently onto the apex, and the path survives the hop.
   */
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.autodine.in' }],
        destination: 'https://autodine.in/:path*',
        permanent: true,
      },
    ];
  },

  /**
   * Security headers. These used to live in netlify.toml, which this project
   * has never deployed from -- Vercel was reading nothing, so every response
   * went out without them. Declared here they apply to the platform that
   * actually serves the app.
   */
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=()',
          },
        ],
      },
      // The emailed link and the Google callback carry a one-time code in the
      // query string. No referrer may carry it on, no cache may keep it, and no
      // crawler may index the page it lands on.
      {
        source: '/auth/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/login',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/signup/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/forgot-password',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/reset-password',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
};

export default nextConfig;
