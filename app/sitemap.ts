import type { MetadataRoute } from 'next';

type PublicRoute = {
  path: string;
  changeFrequency: 'weekly' | 'monthly' | 'yearly';
  priority: number;
};

/* Only the public marketing pages are listed. Restaurant menus are reached
   by scanning a table QR, so they stay out of the sitemap on purpose. */
const PUBLIC_ROUTES: ReadonlyArray<PublicRoute> = [
  { path: '/', changeFrequency: 'weekly', priority: 1 },
  { path: '/pricing', changeFrequency: 'monthly', priority: 0.8 },
  // The public, crawlable version of the guest menu: it is a live demo of the
  // product rather than a session-gated table session, so a crawler sees real
  // menu markup instead of the "scan a table QR" gate.
  { path: '/demo/menu', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/cookies', changeFrequency: 'yearly', priority: 0.3 },
];

/* Built at build time, where there is no request: no cookies(), no headers()
   and no database read. */
/**
 * The origin every sitemap URL is built from.
 *
 * The last branch used to return an empty string, which made every entry a
 * relative path ("/pricing"). A sitemap <loc> MUST be absolute; Search Console
 * rejects the whole file when it is not, and a rejected sitemap means none of
 * the URLs in it are discovered this way at all. The production domain is a
 * correct fallback, so there is no case in which an invalid file is served.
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
  // One build timestamp for every entry: the sitemap is regenerated on each
  // deploy, so "last modified" is the deploy that published this build.
  const lastModified = new Date();
  return PUBLIC_ROUTES.map(({ path, changeFrequency, priority }) => ({
    url: `${origin}${path}`,
    lastModified,
    changeFrequency,
    priority,
  }));
}
