import { publicAssetUrl } from '@/lib/storage/assets';

/** Maximum number of custom sliding banners allowed on a guest menu. */
export const MAX_PROMO_BANNERS = 4;

/** Keep optional overlay text concise so banners stay clean on narrow phones. */
export const PROMO_TITLE_MAX = 60;
export const PROMO_SUBTITLE_MAX = 90;

/** Shape stored inside `restaurants.promo_banners` (JSONB array). */
export type StoredPromoBanner = {
  id: string;
  /** Relative Storage path inside `restaurant-assets`, e.g. `<restaurant_id>/banner-<uuid>.jpg`. */
  path: string;
  title?: string;
  subtitle?: string;
};

/** Display-ready slide consumed by `PromoBannerCarousel`. */
export type PromoBannerSlide = {
  id: string;
  imageUrl: string;
  title?: string;
  subtitle?: string;
};

function cleanText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen).trimEnd() : trimmed;
}

function isSafeRelativeAssetPath(path: string, restaurantId?: string): boolean {
  if (!path || path.startsWith('/') || /^https?:\/\//i.test(path)) return false;
  const segments = path.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..')) return false;
  if (restaurantId && segments[0] !== restaurantId) return false;
  return true;
}

/**
 * Parse and sanitise the `restaurants.promo_banners` JSONB column.
 *
 * Invalid rows are skipped instead of crashing the storefront, tenant folder
 * prefixes are enforced whenever `restaurantId` is supplied, and the array is
 * hard-capped at `MAX_PROMO_BANNERS` (4).
 */
export function parseStoredPromoBanners(
  raw: unknown,
  restaurantId?: string,
): StoredPromoBanner[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: StoredPromoBanner[] = [];

  for (const entry of raw) {
    if (out.length >= MAX_PROMO_BANNERS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;

    const record = entry as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const path = typeof record.path === 'string' ? record.path.trim() : '';

    if (!id || id.length > 64 || seen.has(id)) continue;
    if (!isSafeRelativeAssetPath(path, restaurantId)) continue;

    const title = cleanText(record.title, PROMO_TITLE_MAX);
    const subtitle = cleanText(record.subtitle, PROMO_SUBTITLE_MAX);

    seen.add(id);
    out.push({
      id,
      path,
      ...(title ? { title } : {}),
      ...(subtitle ? { subtitle } : {}),
    });
  }

  return out;
}

/** Turn stored JSONB entries into public image slides for the guest menu. */
export function resolvePromoBanners(
  raw: unknown,
  restaurantId?: string,
): PromoBannerSlide[] {
  const stored = parseStoredPromoBanners(raw, restaurantId);
  const slides: PromoBannerSlide[] = [];

  for (const item of stored) {
    const imageUrl = publicAssetUrl(item.path);
    if (!imageUrl) continue;
    slides.push({
      id: item.id,
      imageUrl,
      ...(item.title ? { title: item.title } : {}),
      ...(item.subtitle ? { subtitle: item.subtitle } : {}),
    });
  }

  return slides;
}

/** Move one slide left (`prev`) or right (`next`) without mutating the input. */
export function movePromoBanner(
  list: ReadonlyArray<StoredPromoBanner>,
  slideId: string,
  dir: 'prev' | 'next',
): StoredPromoBanner[] {
  const index = list.findIndex((slide) => slide.id === slideId);
  if (index < 0) return [...list];
  const target = dir === 'prev' ? index - 1 : index + 1;
  if (target < 0 || target >= list.length) return [...list];

  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

/**
 * Rollout tolerance: returns true when PostgreSQL/PostgREST reports that the
 * additive `promo_banners` column has not been applied to this database yet.
 */
export function isMissingPromoBannersColumn(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const message = error.message ?? '';
  if (!/promo_banners/i.test(message)) return false;
  return MISSING_COLUMN_MESSAGE.test(message);
}

/** Wordings PostgreSQL and PostgREST use when a column is not in the schema. */
const MISSING_COLUMN_MESSAGE =
  /column[^\n]*does not exist|could not find the[^\n]*column|undefined[_ ]column/i;

/** Sanitise optional caption fields from an owner upload form. */
export function normalizePromoCaption(input: {
  title?: unknown;
  subtitle?: unknown;
}): { title?: string; subtitle?: string } {
  const title = cleanText(input.title, PROMO_TITLE_MAX);
  const subtitle = cleanText(input.subtitle, PROMO_SUBTITLE_MAX);
  return {
    ...(title ? { title } : {}),
    ...(subtitle ? { subtitle } : {}),
  };
}
