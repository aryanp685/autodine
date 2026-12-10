import { siteOrigin } from '@/lib/site-origin';
import { BRAND_SAME_AS, SITE_CONTACT, SITE_DESCRIPTION } from '@/lib/site-contact';
import { FAQ_ITEMS } from '@/lib/faq';
import { PLANS } from '@/lib/plans';
import type { PublicRestaurantProfile } from '@/lib/db/public-restaurant';

type Props = {
  restaurant?: PublicRestaurantProfile | null;
  nonce?: string | null;
  /**
   * Emit the product and FAQ graphs as well.
   *
   * Only the homepage does. Repeating SoftwareApplication and FAQPage on every
   * page that mounts this component tells a crawler the site is eight copies of
   * the same page, which is the opposite of what a sitemap full of distinct
   * URLs is asking for.
   */
  product?: boolean;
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
    /**
     * The logo Google may show beside a result or a knowledge panel.
     *
     * It was `/brand/autodine-icon.png`, which is 320x259 -- wider than it is
     * tall. Google's logo guidance asks for a square (or near-square) image at
     * least 112x112, and publishes what it uses as the `ImageObject` with its
     * dimensions so the crawler does not have to guess. A non-square file is
     * one of the reasons a result falls back to a globe.
     */
    ...(origin
      ? {
          logo: {
            '@type': 'ImageObject',
            url: `${origin}/icons/icon-512.png`,
            width: 512,
            height: 512,
          },
          image: `${origin}/og-image.jpg`,
        }
      : {}),
    sameAs: [...BRAND_SAME_AS],
    /**
     * The mailbox a search engine or assistant should quote as the way to
     * reach the business. Without it the only contact signal on the page is a
     * `mailto:` link a crawler has to infer from markup; with it, the contact
     * address is a stated fact in the graph.
     */
    ...(origin ? { email: SITE_CONTACT.email } : {}),
    areaServed: { '@type': 'Country', name: 'India' },
    knowsAbout: [
      'QR code table ordering',
      'restaurant management software',
      'kitchen display systems',
      'restaurant billing and GST invoicing',
    ],
  };
}

/**
 * The product, as a schema.org SoftwareApplication.
 *
 * This is what lets a search engine or an assistant answer "what is this
 * product, what does it cost, who is it for" without parsing marketing copy.
 *
 * Two deliberate choices:
 *
 * - `applicationCategory` is BusinessApplication. The product is restaurant
 *   operations software, not a game or a developer tool.
 * - `offers` lists the three real plans at their real prices. Structured data
 *   that disagrees with the pricing page is worse than none: Google reads both,
 *   and a mismatch costs the rich result. `app/constants/plans.ts` is the source.
 */
export function softwareApplicationJsonLd(origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE_CONTACT.product,
    ...(origin ? { url: origin } : {}),
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Restaurant management software',
    operatingSystem: 'Web browser, iOS, Android',
    description: SITE_DESCRIPTION,
    ...(origin ? { image: `${origin}/og-image.jpg` } : {}),
    featureList: [
      'QR code table ordering',
      'Live digital menu with sold-out marking',
      'Kitchen display board',
      'Counter billing and GST receipts',
      'UPI, card and cash payment recording',
      'Sales and order reports',
      'Multi-outlet management',
    ],
    // Three real plans at the real prices in lib/plans.ts, so this can never
    // disagree with /pricing. A price that disagrees is worse than no price.
    offers: PLANS.map((plan) => ({
      '@type': 'Offer',
      name: `${plan.name} plan`,
      price: String(plan.price),
      priceCurrency: 'INR',
      ...(origin ? { url: `${origin}/pricing#plan-${plan.id}` } : {}),
      availability: 'https://schema.org/InStock',
      // Monthly subscription, not a one-off purchase.
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: String(plan.price),
        priceCurrency: 'INR',
        unitCode: 'MON',
      },
    })),
    ...(origin ? { publisher: { '@id': `${origin}/#organization` } } : {}),
  };
}

/**
 * FAQPage, built from the same array the page renders.
 *
 * Google only grants an FAQ rich result when the answer is visible on the page.
 * Rendering and marking up one source is the only way to keep that true after
 * an edit, so `lib/faq.ts` is imported by both.
 */
export function faqPageJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

export default async function StructuredData({ restaurant, nonce, product = false }: Props) {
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
      {product && jsonLd(softwareApplicationJsonLd(origin), nonce)}
      {product && jsonLd(faqPageJsonLd(), nonce)}
    </>
  );
}

/**
 * The homepage-only graphs: the product and its FAQ.
 *
 * Separate from the default export on purpose. The Organization node belongs on
 * every page (it is the brand identity); SoftwareApplication and FAQPage belong
 * on the one page they describe. Emitting them site-wide would tell a crawler
 * every URL is the same page.
 */
export async function ProductStructuredData({ nonce }: { nonce?: string | null }) {
  const origin = await siteOrigin();
  return (
    <>
      {jsonLd(softwareApplicationJsonLd(origin), nonce)}
      {jsonLd(faqPageJsonLd(), nonce)}
    </>
  );
}
