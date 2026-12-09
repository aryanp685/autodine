import type { Metadata } from 'next';
import { AuditClient } from './AuditClient';

export const metadata: Metadata = {
  title: 'SEO audit · AutoDine',
  robots: { index: false, follow: false },
};

/**
 * A self-diagnosing SEO page, in the same spirit as /debug/analytics.
 *
 * The reason this exists: "site:autodine.in returns nothing" has about ten
 * possible causes, and every one of them is visible from the deployed site
 * except the ones that live in Search Console. This page reports the ones that
 * live here -- canonical host, robots directives, sitemap validity, structured
 * data, heading structure, image alt coverage -- so a screenshot answers the
 * question instead of a guess.
 */
export default function SeoAuditPage() {
  return <AuditClient />;
}
