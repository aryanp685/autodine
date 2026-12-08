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
  sitemap: '/sitemap.xml',
});

export { generateRobots };
export default generateRobots;
