import { siteOrigin } from '@/lib/site-origin';
import { BRAND_SAME_AS, SITE_DESCRIPTION } from '@/lib/site-contact';
import type { PublicRestaurantProfile } from '@/lib/db/public-restaurant';

type Props = {
  restaurant?: PublicRestaurantProfile | null;
  nonce?: string | null;
};

/**
 * JSON-LD inside a <script> must not be able to close that tag.
 *
 * The payload carries owner-written text (restaurant name, address), so a name
 * containing `</script>` would otherwise end the block and inject markup into
 * the public menu page. Escaping these five characters keeps the JSON valid --
 * each becomes a JSON escape, not a literal -- so parsers see the same values.
 */
const JSON_LD_ESCAPES: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

export function jsonLdMarkup(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => JSON_LD_ESCAPES[character] ?? character);
}

function jsonLd(value: unknown, nonce: string | null | undefined) {
  return (
    <script
      type="application/ld+json"
      nonce={nonce ?? undefined}
      dangerouslySetInnerHTML={{ __html: jsonLdMarkup(value) }}
    />
  );
}

/**
 * The brand's Organization identity: name, what it does, its logo, and its
 * official profiles (`sameAs`). This is what lets search engines and AI
 * assistants match autodine.in to the AutoDine brand and summarize it.
 *
 * `origin` is the request's absolute origin; without it the URL-bearing
 * fields are omitted rather than emitted as relative paths, because schema
 * consumers require absolute URLs.
 */
export function organizationJsonLd(origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'AutoDine',
    slogan: 'Scan. Order. Enjoy.',
    description: SITE_DESCRIPTION,
    ...(origin ? { url: origin } : {}),
    ...(origin ? { logo: `${origin}/brand/autodine-icon.png` } : {}),
    sameAs: [...BRAND_SAME_AS],
    areaServed: { '@type': 'Country', name: 'India' },
    knowsAbout: [
      'QR code table ordering',
      'restaurant management software',
      'kitchen display systems',
      'restaurant billing and GST invoicing',
    ],
  };
}

export default async function StructuredData({ restaurant, nonce }: Props) {
  const origin = await siteOrigin();
  const organization = organizationJsonLd(origin);

  const restaurantJsonLd = restaurant
    ? {
        '@context': 'https://schema.org',
        '@type': 'Restaurant',
        name: restaurant.name,
        ...(origin ? { url: `${origin}/menu?s=${restaurant.slug}` } : {}),
        ...(restaurant.phone ? { telephone: restaurant.phone } : {}),
        ...(restaurant.address
          ? { address: { '@type': 'PostalAddress', streetAddress: restaurant.address } }
          : {}),
      }
    : null;

  return (
    <>
      {jsonLd(organization, nonce)}
      {restaurantJsonLd && jsonLd(restaurantJsonLd, nonce)}
    </>
  );
}
