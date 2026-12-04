import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_PROMO_BANNERS,
  isMissingPromoBannersColumn,
  movePromoBanner,
  normalizePromoCaption,
  parseStoredPromoBanners,
} from './promo-banners';

describe('promo-banners', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('caps parsed banners at MAX_PROMO_BANNERS (4) and skips malformed entries', () => {
    const raw = [
      null,
      'bad',
      { id: '', path: 'r1/banner-0.jpg' },
      { id: 'dup', path: 'r1/banner-1.jpg', title: '  Weekend   Special  ' },
      { id: 'dup', path: 'r1/banner-dup.jpg' },
      { id: 'cross-tenant', path: 'r2/banner-evil.jpg' },
      { id: 'traversal', path: 'r1/../r2/banner.jpg' },
      { id: 'http', path: 'https://evil.example/banner.jpg' },
      { id: 's2', path: 'r1/banner-2.webp' },
      { id: 's3', path: 'r1/banner-3.png', subtitle: 'Fresh off the grill' },
      { id: 's4', path: 'r1/banner-4.jpg' },
      { id: 's5', path: 'r1/banner-5.jpg' },
    ];

    const parsed = parseStoredPromoBanners(raw, 'r1');
    expect(parsed).toHaveLength(MAX_PROMO_BANNERS);
    expect(parsed.map((b) => b.id)).toEqual(['dup', 's2', 's3', 's4']);
    expect(parsed[0].title).toBe('Weekend Special');
    expect(parsed[1].title).toBeUndefined();
    expect(parsed[2].subtitle).toBe('Fresh off the grill');
  });

  it('resolves public asset URLs inside restaurant-assets', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co');
    const { resolvePromoBanners } = await import('./promo-banners');
    const slides = resolvePromoBanners(
      [{ id: 'b1', path: 'r1/banner-abc.jpg', title: 'Royal Biryani' }],
      'r1',
    );
    expect(slides).toEqual([
      {
        id: 'b1',
        imageUrl: 'https://demo.supabase.co/storage/v1/object/public/restaurant-assets/r1/banner-abc.jpg',
        title: 'Royal Biryani',
      },
    ]);
  });

  it('reorders slides safely without mutating the source list', () => {
    const start = [
      { id: 'a', path: 'r1/a.jpg' },
      { id: 'b', path: 'r1/b.jpg' },
      { id: 'c', path: 'r1/c.jpg' },
    ];
    expect(movePromoBanner(start, 'b', 'prev').map((s) => s.id)).toEqual(['b', 'a', 'c']);
    expect(movePromoBanner(start, 'b', 'next').map((s) => s.id)).toEqual(['a', 'c', 'b']);
    expect(movePromoBanner(start, 'a', 'prev').map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(movePromoBanner(start, 'c', 'next').map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(movePromoBanner(start, 'missing', 'next').map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(start.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('detects missing-column errors from PostgreSQL and PostgREST', () => {
    expect(isMissingPromoBannersColumn({ code: '42703', message: 'column restaurants.promo_banners does not exist' })).toBe(true);
    expect(isMissingPromoBannersColumn({ code: 'PGRST204', message: "Could not find the 'promo_banners' column" })).toBe(true);
    expect(isMissingPromoBannersColumn({ code: '42703', message: 'column restaurants.other does not exist' })).toBe(false);
    expect(isMissingPromoBannersColumn({ code: '42501', message: 'permission denied' })).toBe(false);
    expect(isMissingPromoBannersColumn(null)).toBe(false);
  });

  it('normalises and trims optional captions', () => {
    expect(normalizePromoCaption({ title: '   ', subtitle: '  Hot & fresh  ' })).toEqual({
      subtitle: 'Hot & fresh',
    });
    const longTitle = 'A'.repeat(100);
    expect(normalizePromoCaption({ title: longTitle }).title).toHaveLength(60);
  });
});
