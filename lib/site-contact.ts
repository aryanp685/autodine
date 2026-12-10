/**
 * The public operator identity, shown on every public page and quoted in the
 * legal documents. One source of truth so the footer and legal pages cannot
 * drift apart.
 */
export const SITE_CONTACT = {
  operator: 'AutoDine (autodine.in)',
  product: 'AutoDine',
  domain: 'autodine.in',
  /**
   * The public contact mailbox, on the site's own domain.
   *
   * It used to be a Gmail address, which is the one thing a person checking a
   * business reads as "not quite real yet" -- and a free mailbox domain cannot
   * be DKIM/DMARC authenticated, so mail sent *from* it lands in spam. Zoho
   * Mail hosts this address on the domain; `autodine.in@gmail.com` still
   * exists and still forwards, but it is no longer what the site publishes.
   */
  email: 'contact@autodine.in',
  line: 'AutoDine (autodine.in)',
  contactLine: 'Contact: contact@autodine.in',
} as const;

/**
 * The one-line factual description of the product, quoted verbatim in the
 * Organization JSON-LD (components/StructuredData.tsx) and on the homepage
 * About section. Search engines and AI assistants summarize a site from its
 * plain text, so this stays a plain statement of name, what it does, and who
 * it is for -- no marketing superlatives, no invented claims.
 */
export const SITE_DESCRIPTION =
  'AutoDine is QR ordering and restaurant management software for Indian restaurants. Guests scan a table QR code to browse the menu and order from their phone; staff run orders, the kitchen board, billing, and payments from one mobile-first dashboard.';

/**
 * Official public profiles of the product, published as `sameAs` in the
 * Organization JSON-LD so search engines and AI assistants can verify that
 * autodine.in and these profiles are the same entity.
 *
 * Only URLs that actually exist belong here. When a new official profile is
 * created (LinkedIn, X, Instagram, YouTube), add its URL -- see
 * docs/seo-launch-checklist.md.
 */
export const BRAND_SAME_AS: ReadonlyArray<string> = [
  'https://github.com/aryanp685/autodine',
];

export const LEGAL_LAST_UPDATED = '4 December 2026';
