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
  { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/cookies', changeFrequency: 'yearly', priority: 0.3 },
];

/* Built at build time, where there is no request: no cookies(), no headers()
   and no database read. */
function configuredOrigin(): string {
  const configured = process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel.replace(/\/+$/, '')}` : '';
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
