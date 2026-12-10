import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '@/components/LegalPage';
import { CookieSettings } from '@/components/CookieSettings';
import { SITE_CONTACT } from '@/lib/site-contact';
import { CONSENT_MAX_AGE_SECONDS, CONSENT_POLICY_VERSION } from '@/lib/consent-constants';

export const metadata: Metadata = {
  title: 'Cookie Policy — Cookies and Choices at Autodine · AutoDine',
  description:
    'The cookies and local storage AutoDine uses, what the analytics consent choice covers, and how to change or withdraw it.',
  alternates: { canonical: '/cookies' },
  openGraph: { title: 'Cookie Policy — Cookies and Choices at Autodine · AutoDine', url: '/cookies' },
};

const TOC = [
  { id: 'what-we-use', number: '01', title: 'What we use' },
  { id: 'consent-choice', number: '02', title: 'Your consent choice' },
  { id: 'changing-your-choice', number: '03', title: 'Changing your choice' },
  { id: 'third-parties', number: '04', title: 'Third parties' },
  { id: 'contact', number: '05', title: 'Contact' },
];

const CHOICE_MONTHS = Math.round(CONSENT_MAX_AGE_SECONDS / (60 * 60 * 24 * 30));

export default function CookiesPage() {
  return (
    <LegalPage
      activeDoc="privacy"
      kicker="Cookie Policy"
      title="What sits in your browser,"
      titleAccent="and why."
      lede="AutoDine keeps this page honest by listing only what the product actually stores. If a technology is not on this list, it is not used on the site."
      highlights={[
        { label: 'Analytics', value: 'Google Analytics 4, consent-gated' },
        { label: 'Advertising cookies', value: 'None' },
        { label: 'Choice remembered', value: `${CHOICE_MONTHS} months` },
        { label: 'Contact', value: SITE_CONTACT.email },
      ]}
      toc={TOC}
    >
      <LegalSection id="what-we-use" number="01" title="What we use">
        <p>
          AutoDine stores two kinds of things in your browser. Strictly necessary cookies keep your
          signed-in restaurant session working (set by our authentication provider, Supabase) and a
          local record keeps an unfinished guest cart on the device it was made on. Neither is used
          for advertising and neither is shared with anyone beyond what running the service needs.
        </p>
        <p>
          With your consent we also use Google Analytics 4 to understand, in aggregate, which menus
          and flows restaurants and guests use. Analytics data is anonymised at collection
          (IP anonymisation is on) and is never combined with advertising identities.
        </p>
      </LegalSection>

      <LegalSection id="consent-choice" number="02" title="Your consent choice">
        <p>
          Before you decide, no analytics script is loaded and no analytics identifiers are written.
          The choice itself is stored on your device under the key{' '}
          <code>autodine.consent.v{CONSENT_POLICY_VERSION}</code> with the date you decided. Your
          consent stands for about {CHOICE_MONTHS} months, after which we ask again. Rejecting keeps
          the strictly necessary cookies and removes nothing else, because there is nothing else to
          remove.
        </p>
      </LegalSection>

      <LegalSection id="changing-your-choice" number="03" title="Changing your choice">
        <p>
          Your current choice is shown below, and this control works from any page of the site
          (there is also a <strong>Cookie settings</strong> link in the footer). Turn analytics on or
          off at any time; turning it off withdraws consent, stops every event, and removes the
          Google Analytics cookies a previous grant created. The choice is remembered for about{' '}
          {CHOICE_MONTHS} months, after which the banner asks again.
        </p>
        <CookieSettings variant="inline" className="mt-4" />
        <p className="mt-4">
          You can also clear this site&apos;s storage in your browser settings and the banner will
          ask again on your next visit, or email {SITE_CONTACT.email} and we will note your objection
          on the account.
        </p>
      </LegalSection>

      <LegalSection id="third-parties" number="04" title="Third parties">
        <p>
          Google receives analytics events only after you accept. Supabase handles authentication,
          as described in the Privacy Policy. Paid AutoDine subscription checkout is currently
          unavailable, and this website does not load a payment provider for subscription purchases.
          We do not run advertising or data-broker scripts at all.
        </p>
      </LegalSection>

      <LegalSection id="contact" number="05" title="Contact">
        <p>
          Questions about this policy: {SITE_CONTACT.email}. The full data-handling detail,
          retention periods and your rights are in the Privacy Policy.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
