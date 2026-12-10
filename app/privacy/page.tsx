import type { Metadata } from 'next';
import { LegalPage, LegalSection } from '@/components/LegalPage';
import { SITE_CONTACT } from '@/lib/site-contact';
import { TRIAL_DAYS } from '@/lib/trial';

export const metadata: Metadata = {
  title: 'Privacy Policy — What Autodine Collects and Why · AutoDine',
  description:
    'How AutoDine (autodine.in) collects, uses, shares, safeguards, and retains restaurant and table-ordering data, plus how to exercise privacy rights.',
  alternates: { canonical: '/privacy' },
  openGraph: { title: 'Privacy Policy — What Autodine Collects and Why · AutoDine', url: '/privacy' },
};

const TOC = [
  { id: 'operator', number: '01', title: 'Operator & scope' },
  { id: 'guest-ordering', number: '02', title: 'Guest table ordering' },
  { id: 'restaurant-account', number: '03', title: 'Restaurant account data' },
  { id: 'consent', number: '04', title: 'Consent & withdrawal' },
  { id: 'payments', number: '05', title: 'Payments & Cashfree' },
  { id: 'processors', number: '06', title: 'Service providers & cookies' },
  { id: 'security', number: '07', title: 'Data security & safeguards' },
  { id: 'retention', number: '08', title: 'Retention, closure & backups' },
  { id: 'rights-grievance', number: '09', title: 'Your rights & grievance desk' },
];

/**
 * Privacy Policy for AutoDine (autodine.in).
 *
 * Avoids unverified technical guarantees (no blanket security, cryptography,
 * database-internal, zero-script, or indefinite-retention promises) while
 * accurately explaining data handling, third-party processors, consent
 * withdrawal, account closure, backups, and verification procedures.
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      activeDoc="privacy"
      kicker="Privacy Policy"
      title="How we handle data,"
      titleAccent="and your choices."
      lede="This Privacy Policy explains what information AutoDine (autodine.in) collects when restaurants operate their workspace or guests place table orders, how it is used and protected, and how you can access, correct, or request removal of your data."
      highlights={[
        { label: 'Operator', value: SITE_CONTACT.operator },
        { label: 'Guest access', value: 'Table session & link token' },
        { label: 'Billing partner', value: 'Processed via Cashfree' },
        { label: 'Privacy contact', value: SITE_CONTACT.email },
      ]}
      toc={TOC}
    >
      <LegalSection
        id="operator"
        number="01"
        title="Operator & scope"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="4" />
            <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
          </svg>
        }
      >
        <p>
          AutoDine is operated by <strong className="font-semibold text-[#102E24]">{SITE_CONTACT.operator}</strong>.
          This policy applies to restaurant owners, authorized staff, visitors to our website, and
          dine-in guests accessing QR menus or placing table orders through AutoDine.
        </p>
        <p>
          For any privacy question, data request, or grievance, write to{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>. Where a restaurant uses
          AutoDine for its guests, that restaurant manages its own menu, orders, and counter
          interactions; AutoDine processes operational order data on the restaurant&rsquo;s behalf
          to provide the platform.
        </p>
      </LegalSection>

      <LegalSection
        id="guest-ordering"
        number="02"
        title="Guest table ordering"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7" rx="1.2" />
            <rect x="14" y="3" width="7" height="7" rx="1.2" />
            <rect x="3" y="14" width="7" height="7" rx="1.2" />
            <path d="M14 14h3v3h-3zM20 14v6h-6" />
          </svg>
        }
      >
        <p>
          Guests are not required to create an AutoDine account to browse a menu or submit a table
          order. Table ordering uses the scanned table session, any verification code displayed at
          the venue, and a token-based order link so the guest can view or update their active
          order. Because anyone holding that link may be able to view the order status, please do
          not share your active order link publicly.
        </p>
        <p>
          When an order is placed, AutoDine records the selected dishes, prices at the time of
          ordering, quantities, add-ons, table label, timestamps, order status updates, and any
          special instructions typed by the guest (for example, dietary or spice notes) so kitchen
          and counter staff can prepare and serve the meal.
        </p>
        <p>
          We do not ask guests to submit sensitive personal details inside table order notes. Any
          optional feedback or notes typed by a guest are shared with the restaurant fulfilling the
          order.
        </p>
      </LegalSection>

      <LegalSection
        id="restaurant-account"
        number="03"
        title="Restaurant account data & handling"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 10h16l-1.2-5.2A1.5 1.5 0 0 0 17.34 4H6.66A1.5 1.5 0 0 0 5.2 4.8L4 10Z" />
            <path d="M5 10v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9" />
            <path d="M9.5 20v-5.5h5V20" />
          </svg>
        }
      >
        <p>
          When a restaurant creates and runs an AutoDine workspace, we collect and store the
          information entered by the owner or authorized staff, including:
        </p>
        <ul>
          <li>
            <strong className="font-semibold text-[#102E24]">Account &amp; contact details:</strong>{' '}
            owner name, work email address, optional mobile number, and invited staff email
            addresses and workspace roles.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Business &amp; venue details:</strong>{' '}
            restaurant and outlet names, addresses, contact numbers, optional GSTIN, tax rates,
            invoice preferences, and logos.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Operational data:</strong> menus,
            categories, pricing, dish photographs, table labels/QR assignments, guest orders, bills,
            reports, and staff-recorded payment logs.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Subscription records:</strong> selected
            plan tier, trial dates, subscription status, billing references, and receipts.
          </li>
        </ul>
        <p>
          We use this data solely to create and authenticate your workspace, operate QR ordering,
          kitchen and counter workflows, generate bills and operational reports, manage trial and
          subscription access, send essential transactional messages (such as email confirmations,
          password resets, invitations, and billing receipts), troubleshoot issues, and comply with
          applicable law. Account passwords are handled by our authentication provider (Supabase
          Auth) and are not displayed in plaintext inside AutoDine.
        </p>
      </LegalSection>

      <LegalSection
        id="consent"
        number="04"
        title="Consent & how to withdraw it"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4" />
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
        }
      >
        <p>
          During account registration, the consent checkbox is left unchecked by default so that
          your agreement to our collection and use of account details is explicit and informed,
          aligned with India&rsquo;s Digital Personal Data Protection Act, 2023 (DPDP Act).
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">How to withdraw consent:</strong> You may
          withdraw your consent at any time by sending an email to{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a> from the email address
          registered to your AutoDine account, with the subject line{' '}
          <em>&ldquo;Consent Withdrawal Request&rdquo;</em> and your restaurant name.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Analytics cookies:</strong> The site uses
          Google Analytics 4 only after you accept the cookie banner (see the{' '}
          <a href="/cookies" className="font-semibold underline underline-offset-2">Cookie Policy</a>).
          Refusing keeps the strictly necessary session cookies and sends no analytics events; the
          choice itself is stored on your device, never on our servers, and stands for about six
          months before we ask again.
        </p>
        <p>
          After verifying your identity as the account holder, we will stop processing personal data
          that relies on your consent. Please note that withdrawing consent for core account data
          means we may no longer be able to provide active access to your AutoDine workspace, and
          withdrawal does not affect the lawfulness of prior processing or records we must retain
          under applicable tax, billing, or legal requirements.
        </p>
      </LegalSection>

      <LegalSection
        id="payments"
        number="05"
        title="Payments & Cashfree’s role"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2.5" />
            <path d="M2 10h20" />
            <path d="M6 15h4" />
          </svg>
        }
      >
        <p>
          <strong className="font-semibold text-[#102E24]">Guest dine-in payments:</strong> Where a
          restaurant collects payment for food and beverages at the counter (such as cash, card, or
          UPI), that transaction is settled directly between the guest and the restaurant (and their
          respective bank or payment app). Authorized staff may record the payment method, amount,
          and timestamp inside AutoDine for workspace bookkeeping. Those counter entries reflect
          staff confirmation and are not bank verifications. AutoDine does not store guest card
          numbers or bank credentials.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">
            AutoDine subscription payments (Cashfree):
          </strong>{' '}
          When a restaurant subscribes to a paid AutoDine plan, online checkout and payment
          processing are handled by <strong className="font-semibold text-[#102E24]">Cashfree Payments</strong>,
          an independent third-party payment gateway. Your payment instrument details (such as card,
          UPI ID, or net-banking credentials) are collected and processed by Cashfree under its own
          privacy policy and security standards. AutoDine receives transaction metadata from
          Cashfree — such as order ID, payment status, plan tier, amount paid, timestamp, and
          receipt reference — solely to activate your subscription, handle billing support, and
          maintain tax and accounting records.
        </p>
      </LegalSection>

      <LegalSection
        id="processors"
        number="06"
        title="Service providers, logs & data minimization"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="4" width="20" height="6" rx="2" />
            <rect x="2" y="14" width="20" height="6" rx="2" />
            <path d="M6 7h.01M6 17h.01" />
          </svg>
        }
      >
        <p>
          We do not sell restaurant or guest personal data to third-party data brokers or
          advertisers. To run, host, and support AutoDine, limited data is processed by third-party
          infrastructure and service providers acting on our behalf, including:
        </p>
        <ul>
          <li>
            <strong className="font-semibold text-[#102E24]">Supabase:</strong> managed database
            hosting, user authentication, and file storage (for menus, logos, and dish photos).
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Cashfree Payments:</strong> processing
            restaurant plan subscription transactions and sending webhook confirmations.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Cloud &amp; web hosting providers:</strong>{' '}
            serving the application, routing requests, protecting against abuse, and maintaining
            operational reliability.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Google (Analytics 4):</strong>{' '}
            aggregate, anonymised product measurement — loaded only after the cookie banner is
            accepted, with IP anonymisation on and no advertising signals (see the{' '}
            <a href="/cookies" className="font-semibold underline underline-offset-2">Cookie Policy</a>).
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Transactional email providers:</strong>{' '}
            delivering account verification emails, password reset links, and important service
            notices.
          </li>
        </ul>
        <p>
          Like most web services, AutoDine and its hosting providers use essential cookies or local
          browser storage (for sign-in sessions, active table sessions, and cart state) and may
          generate routine server, security, or diagnostic logs (such as IP address, browser type,
          request path, and timestamps) to keep the service working reliably and prevent abuse.
        </p>
        <p>
          We may also disclose information where required by applicable law, court order, or valid
          regulatory request, or to protect the rights, safety, and integrity of AutoDine, our
          merchants, or users.
        </p>
      </LegalSection>

      <LegalSection
        id="security"
        number="07"
        title="Data security & safeguards"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
        }
      >
        <p>
          We implement reasonable administrative, technical, and organizational safeguards designed
          to protect account and workspace data against unauthorized access, accidental loss,
          alteration, or disclosure. These measures include encrypted transport (HTTPS/TLS),
          managed password authentication, account-scoped access controls, role-based staff
          permissions, and restricted operator access.
        </p>
        <p>
          However, no method of electronic transmission or cloud storage is completely immune to
          risk. While we work to protect your information using commercially reasonable practices,
          we cannot guarantee absolute security. Restaurant owners are also responsible for using
          strong, unique passwords, safeguarding shared kitchen/counter devices, and removing
          departed staff members promptly.
        </p>
      </LegalSection>

      <LegalSection
        id="retention"
        number="08"
        title="Retention, trial expiry & account closure"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        }
      >
        <p>
          <strong className="font-semibold text-[#102E24]">Active accounts:</strong> Restaurant data
          is retained for as long as the account remains active and needed to provide AutoDine.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">When a trial ends:</strong> New accounts
          start with a {TRIAL_DAYS}-day trial. If a trial or paid subscription expires without
          renewal, the workspace typically moves to a restricted read-only state so the owner can
          review past records, export needed information, or subscribe to a plan. Expired accounts
          are not guaranteed to be kept indefinitely — long-inactive accounts may be archived or
          permanently removed after reasonable prior notice to the registered owner email address.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">
            What happens when you close your account:
          </strong>{' '}
          An owner may request account closure at any time by emailing{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>. Once ownership is
          verified, active access for the owner and staff is disabled, QR table links for the venue
          are deactivated, and live workspace records — including restaurant profile details, menus,
          uploaded dish photos/logos, table entries, staff memberships, and operational order
          history — are queued for deletion or irreversible anonymization. We recommend exporting
          any bills or reports you need before closing your account, as deleted workspace data
          cannot be recovered.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">
            Post-closure retention &amp; backups:
          </strong>{' '}
          Deletion from primary production systems is generally completed within{' '}
          <strong className="font-semibold text-[#102E24]">30 days</strong> of verified account
          closure. Residual copies inside automated infrastructure backups and disaster-recovery
          snapshots are isolated from active use and automatically overwritten in rolling backup
          cycles (typically within{' '}
          <strong className="font-semibold text-[#102E24]">30 to 90 days</strong>). Certain limited
          records — such as subscription invoices, GST/tax documentation, Cashfree payment
          references, dispute records, and security logs — may be retained longer where required by
          applicable Indian tax, accounting, fraud-prevention, or legal obligations.
        </p>
      </LegalSection>

      <LegalSection
        id="rights-grievance"
        number="09"
        title="Your rights, verification & grievance contact"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <path d="m4 7 8 6 8-6" />
          </svg>
        }
      >
        <p>
          Subject to applicable Indian law (including the DPDP Act), account holders and individuals
          whose personal data we hold may request:
        </p>
        <ul>
          <li>
            <strong className="font-semibold text-[#102E24]">Access:</strong> confirmation of what
            personal data is stored and a summary or copy of it.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Correction &amp; updating:</strong>{' '}
            fixing inaccurate, incomplete, or outdated account details (many details can also be
            edited directly inside your AutoDine dashboard).
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Consent withdrawal:</strong> revoking
            consent for processing as described in Section 04.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Erasure / deletion:</strong> closing
            your account and deleting personal data no longer required for legal or billing
            purposes.
          </li>
        </ul>
        <p>
          <strong className="font-semibold text-[#102E24]">Request &amp; verification process:</strong>{' '}
          Email our Privacy &amp; Grievance Contact at{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a> ({SITE_CONTACT.operator})
          from your registered owner email address, stating your restaurant name and the specific
          request. Before disclosing, altering, or deleting any workspace records, we verify that
          the requester is authorized for that account (and may ask for additional confirmation such
          as recent invoice details or in-account checks). We aim to acknowledge requests promptly
          and resolve them within a reasonable timeframe in accordance with applicable Indian law.
        </p>
        <p>
          If you are a dine-in guest with a question about an order or bill at a specific
          restaurant, please contact that restaurant directly first; if you still need assistance,
          you may email <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>.
        </p>
        <p>
          We may update this Privacy Policy periodically as the product or legal requirements
          evolve. The &ldquo;Last updated&rdquo; date at the top reflects the latest revision, and
          material changes will be communicated via our website or registered account email.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
