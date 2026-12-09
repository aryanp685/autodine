import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
  cookies: () => {
    throw new Error('cookies() is request-scoped and unavailable at build time');
  },
  headers: () => {
    throw new Error('headers() is request-scoped and unavailable at build time');
  },
}));

const { default: sitemap } = await import('./sitemap');

describe('sitemap', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('lists the public pages without touching request-scoped APIs', () => {
    vi.stubEnv('SITE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://autodine.example/');
    expect(sitemap().map((entry) => entry.url)).toEqual([
      'https://autodine.example/',
      'https://autodine.example/pricing',
      'https://autodine.example/demo/menu',
      'https://autodine.example/signup',
      'https://autodine.example/terms',
      'https://autodine.example/privacy',
      'https://autodine.example/cookies',
    ]);
  });

  it('gives every entry a timestamp, change frequency, and priority', () => {
    vi.stubEnv('SITE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://autodine.example');
    const entries = sitemap();

    expect(entries).toHaveLength(7);
    for (const entry of entries) {
      expect(entry.lastModified).toBeInstanceOf(Date);
      expect(Number.isNaN((entry.lastModified as Date).getTime())).toBe(false);
      expect(entry.changeFrequency).toBeTruthy();
      expect(entry.priority).toBeGreaterThan(0);
      expect(entry.priority).toBeLessThanOrEqual(1);
    }
    // The homepage outranks the legal pages.
    expect(entries[0]?.priority).toBe(1);
    expect(entries[0]?.priority).toBeGreaterThan(entries.at(-1)?.priority ?? 0);
  });

  it('emits only absolute https URLs', () => {
    vi.stubEnv('SITE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://autodine.example');
    for (const entry of sitemap()) expect(entry.url).toMatch(/^https:\/\/[^/\s]+\//);
  });

  it('falls back to the Vercel production host', () => {
    vi.stubEnv('SITE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'autodine.vercel.app');
    expect(sitemap()[1]?.url).toBe('https://autodine.vercel.app/pricing');
  });

  it('never emits a relative URL, even with no origin configured', () => {
    // A relative <loc> makes Search Console reject the entire file, which
    // silently removes every URL in it from this discovery path.
    vi.stubEnv('SITE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '');
    for (const entry of sitemap()) {
      expect(entry.url, 'sitemap <loc> must be absolute').toMatch(/^https:\/\//);
    }
  });
});
