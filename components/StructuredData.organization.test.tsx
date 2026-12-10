import { describe, expect, it } from 'vitest';

import { organizationJsonLd } from './StructuredData';
import { BRAND_SAME_AS, SITE_DESCRIPTION } from '@/lib/site-contact';

describe('Organization JSON-LD', () => {
  const organization = organizationJsonLd('https://autodine.example');

  it('states the brand name, description, and audience search engines summarize', () => {
    expect(organization['@type']).toBe('Organization');
    expect(organization.name).toBe('AutoDine');
    expect(organization.description).toBe(SITE_DESCRIPTION);
    expect(organization.areaServed).toEqual({ '@type': 'Country', name: 'India' });
  });

  it('publishes absolute logo and site URLs on the request origin', () => {
    expect(organization.url).toBe('https://autodine.example');
    // A square ImageObject with declared dimensions: Google reads width/height
    // rather than decoding the file, and a non-square logo is one reason a
    // result falls back to a generic globe.
    const logo = organization.logo as { '@type': string; url: string; width: number; height: number };
    expect(logo['@type']).toBe('ImageObject');
    expect(logo.url).toBe('https://autodine.example/icons/icon-512.png');
    expect(logo.width).toBe(logo.height);
    expect(logo.width).toBeGreaterThanOrEqual(112);
  });

  it('omits URL fields entirely when the origin is unknown', () => {
    const anonymous = organizationJsonLd('');
    // A relative `url` is invalid schema and worse than none.
    expect(anonymous).not.toHaveProperty('url');
    expect(anonymous).not.toHaveProperty('logo');
    // SameAs and the descriptive fields do not depend on the request.
    expect(anonymous.sameAs).toEqual([...BRAND_SAME_AS]);
    expect(anonymous.description).toBe(SITE_DESCRIPTION);
  });

  it('lists only official profiles, each an absolute https URL', () => {
    expect(BRAND_SAME_AS.length).toBeGreaterThan(0);
    for (const url of BRAND_SAME_AS) expect(url).toMatch(/^https:\/\/[^/\s]+\/.+/);
  });
});
