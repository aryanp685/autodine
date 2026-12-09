import { describe, expect, it } from 'vitest';

import generateRobots from './robots';

const robots = await generateRobots();
const rules = Array.isArray(robots.rules) ? robots.rules : [robots.rules];

function ruleFor(userAgent: string) {
  return rules.find((rule) => rule.userAgent === userAgent);
}

describe('robots.txt', () => {
  it('points crawlers at the sitemap with an absolute URL', () => {
    // Absolute, not '/sitemap.xml': Bing and several AI crawlers skip a
    // host-relative Sitemap line without reporting anything.
    expect(robots.sitemap).toMatch(/^https:\/\/.+\/sitemap\.xml$/);
  });

  it('lets the wildcard crawl the marketing pages but not the app', () => {
    const wildcard = ruleFor('*');
    expect(wildcard?.allow).toContain('/');
    const disallowed = String(wildcard?.disallow);
    // Private surfaces must never be crawled or indexed.
    for (const route of ['/dashboard', '/kitchen', '/admin', '/api/']) {
      expect(disallowed, `${route} is crawlable`).toContain(route);
    }
  });

  it('allows the AI crawlers that answer questions about the brand', () => {
    for (const agent of ['Google-Extended', 'GPTBot', 'ClaudeBot', 'PerplexityBot']) {
      const rule = ruleFor(agent);
      expect(rule, `${agent} has no rule`).toBeDefined();
      expect(rule?.allow).toContain('/');
      expect(rule?.disallow, `${agent} must not be blocked`).toBeUndefined();
    }
  });

  it('does not block every crawler with a global disallow', () => {
    expect(JSON.stringify(robots)).not.toMatch(/noindex/);
  });
});
