import { MetadataRoute } from 'next';

/**
 * AI crawlers get the same access as Googlebot: the public marketing pages
 * are meant to be read and summarized by AI assistants (Google AI Mode,
 * ChatGPT, Claude, Perplexity). The wildcard rule below already allows
 * them; these explicit entries exist so the intent is visible in the file
 * rather than implied, and so a future edit to the wildcard cannot silently
 * shut AI discovery off.
 */
const AI_CRAWLERS: ReadonlyArray<string> = [
  'Google-Extended', // Google AI Mode / Gemini
  'GPTBot', // ChatGPT training + browsing
  'ChatGPT-User', // ChatGPT user-triggered fetches
  'ClaudeBot', // Claude
  'anthropic-ai', // Anthropic
  'PerplexityBot', // Perplexity
  'Perplexity-User', // Perplexity user-triggered fetches
  'Meta-ExternalAgent', // Meta AI
  'Applebot-Extended', // Apple Intelligence
  'cohere-ai', // Cohere
];

/**
 * The sitemap's absolute URL.
 *
 * robots.txt permits a host-relative `Sitemap:` line, and Google honours it.
 * Other consumers are less forgiving: Bing, Yandex and several AI crawlers only
 * accept an absolute URL, and they skip the line silently when it is relative.
 * An absolute URL works for everyone, so it is what we publish.
 */
function sitemapUrl(): string {
  const configured = process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const origin = configured
    ? configured.replace(/\/+$/, '')
    : process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim().replace(/\/+$/, '')}`
      : 'https://autodine.in';
  return `${origin}/sitemap.xml`;
}

const generateRobots = async (): Promise<MetadataRoute.Robots> => ({
  rules: [
    ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: ['/'] })),
    {
      userAgent: '*',
      allow: ['/'],
      disallow: [
        '/dashboard',
        '/kitchen',
        '/admin',
        '/invoice',
        '/orders',
        '/bill',
        '/api/',
        '/auth',
        '/login',
        '/signup',
        '/forgot-password',
        '/reset-password',
        '/join',
        '/t',
        // The live guest menu. It is session-gated, so a crawler only ever
        // sees the "scan a table QR" gate; the public, crawlable version of
        // that screen is /demo/menu.
        '/menu',
      ],
    },
  ],
  sitemap: sitemapUrl(),
});

export { generateRobots };
export default generateRobots;
