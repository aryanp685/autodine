import type { MetadataRoute } from 'next';

/**
 * The sitemap.
 *
 * Every entry must be an absolute URL on the canonical host. A relative `/pricing`
 * makes Search Console reject the file outright, and a sitemap that is rejected
 * discovers nothing.
 *
 * Only pages that are (a) public, (b) crawlable, and (c) actually reachable by a
 * logged-out visitor belong here. Listing a page that redirects to /login is the
 * single most common way a sitemap poisons a crawl budget.
 */

type PublicRoute = {
  path: string;
  /** Ordered by how much the page matters for discovery. */
  priority: number;
  changeFrequency: 'weekly' | 'monthly' | 'yearly';
};

const PUBLIC_ROUTES: readonly PublicRoute[] = [
  { path: '/', priority: 1, changeFrequency: 'weekly' },
  { path: '/pricing', priority: 0.9, changeFrequency: 'monthly' },
  { path: '/terms', priority: 0.3, changeFrequency: 'yearly' },
  { path: '/privacy', priority: 0.3, changeFrequency: 'yearly' },
  { path: '/cookies', priority: 0.3, changeFrequency: 'yearly' },
];

/*
 * Two deliberate omissions:
 *
 * /signup   robots.ts disallows it (an auth flow, not a landing page), and
 *           listing a disallowed URL makes Search Console report "Submitted URL
 *           blocked by robots.txt" -- a warning that costs trust for no traffic.
 *
 * /demo/menu is crawlable but is NOT a destination the marketing pages link to:
 * it exists as the guest screen's preview, and the homepage deliberately shows
 * the product itself rather than a sample-menu detour. Submitting it would ask
 * Google to rank a page the site refuses to point at.
 */

/**
 * The origin, resolved the same way `app/layout.tsx` resolves `metadataBase`.
 * A build with no configuration still emits valid absolute URLs, because an
 * invalid sitemap is worse than a sitemap pointing at the production domain.
 */
function configuredOrigin(): string {
  const configured = process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, '')}`;
  return 'https://autodine.in';
}

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = configuredOrigin();
  const lastModified = new Date();
  return PUBLIC_ROUTES.map(({ path, priority, changeFrequency }) => ({
    url: `${origin}${path}`,
    lastModified,
    changeFrequency,
    priority,
  }));
}
