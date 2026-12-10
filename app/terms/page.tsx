import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage, LegalSection } from '@/components/LegalPage';
import { SITE_CONTACT } from '@/lib/site-contact';
import { TRIAL_DAYS } from '@/lib/trial';

export const metadata: Metadata = {
  title: 'Terms of Service — Autodine Plans, Billing and Trial · AutoDine',
  description: `Autodine (autodine.in) Terms of Service: the ${TRIAL_DAYS}-day trial, monthly plans, Cashfree billing, refunds, GST and the restaurant owner's responsibilities.`,
  alternates: { canonical: '/terms' },
  openGraph: { title: 'Terms of Service — Autodine Plans, Billing and Trial · AutoDine', url: '/terms' },
};

const TOC = [
  { id: 'operator', number: '01', title: 'Operator & acceptance' },
  { id: 'trial', number: '02', title: 'Free trial' },
  { id: 'plans-prices', number: '03', title: 'Plans & monthly prices' },
  { id: 'taxes-gst', number: '04', title: 'Taxes & applicable GST' },
  { id: 'renewal-cancellation', number: '05', title: 'Billing, renewal & cancellation' },
  { id: 'refunds-failed', number: '06', title: 'Refunds & failed payments' },
  { id: 'orders-payments', number: '07', title: 'Orders & dine-in payments' },
  { id: 'responsibilities', number: '08', title: 'Restaurant owner duties' },
  { id: 'privacy-security', number: '09', title: 'Privacy, security & requests' },
  { id: 'ip-use', number: '10', title: 'IP & permitted use' },
  { id: 'availability-liability', number: '11', title: 'Availability & liability' },
  { id: 'suspension-changes', number: '12', title: 'Termination & changes' },
  { id: 'governing-law', number: '13', title: 'Governing law & contact' },
];

const PLAN_TABLE = [
  { name: 'Starter', price: '₹999 / month', outlets: '1 outlet', fit: 'Single dining room, menu & counter' },
  { name: 'Professional', price: '₹1,999 / month', outlets: 'Up to 2 outlets', fit: 'Full floor, kitchen display & team roles' },
  { name: 'Business', price: '₹3,699 / month', outlets: 'Up to 4 outlets', fit: 'Multi-outlet operations & priority tools' },
] as const;

export default function TermsPage() {
  return (
    <LegalPage
      activeDoc="terms"
      kicker="Terms of Service"
      title="Clear terms for"
      titleAccent="running with AutoDine."
      lede="These Terms of Service govern your access to and use of AutoDine (autodine.in), including the free trial, paid monthly subscriptions processed through Cashfree, restaurant responsibilities, and legal terms under Indian law."
      highlights={[
        { label: 'Operator', value: SITE_CONTACT.operator },
        { label: 'Free trial', value: `${TRIAL_DAYS} days, no card required` },
        { label: 'Monthly plans', value: '₹999 · ₹1,999 · ₹3,699' },
        { label: 'Governing law', value: 'Laws of India' },
      ]}
      toc={TOC}
    >
      <LegalSection
        id="operator"
        number="01"
        title="Operator & acceptance of terms"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="4" />
            <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
          </svg>
        }
      >
        <p>
          AutoDine is built and operated by{' '}
          <strong className="font-semibold text-[#102E24]">{SITE_CONTACT.operator}</strong>. The
          official contact channel for merchant support, billing inquiries, legal notices, privacy
          requests, and grievances is{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>.
        </p>
        <p>
          By creating an account, onboarding a restaurant, subscribing to a plan, or using any
          AutoDine service, you confirm that you are authorized to bind the restaurant or business
          entity you represent and agree to these Terms alongside our{' '}
          <Link href="/privacy">Privacy Policy</Link>. If you do not agree, do not use the service.
        </p>
      </LegalSection>

      <LegalSection
        id="trial"
        number="02"
        title="Free trial"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2.5" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
        }
      >
        <p>
          Eligible new restaurant accounts receive a{' '}
          <strong className="font-semibold text-[#102E24]">{TRIAL_DAYS}-day free trial</strong>{' '}
          measured from account activation by our server clock. No payment card is required to start
          the trial. Trial availability covers the product capabilities enabled for trial accounts;
          an existing account retains its recorded trial end date and may not restart an expired
          trial by creating duplicate accounts.
        </p>
        <p>
          When your trial ends without an active paid subscription, the workspace transitions to a
          restricted read-only state: new orders and menu/record edits are paused while existing
          records remain viewable so you can evaluate, export needed data, or choose a plan.
          Inactive expired accounts are not guaranteed indefinite retention and may be archived or
          removed after reasonable prior notice to your registered email address.
        </p>
      </LegalSection>

      <LegalSection
        id="plans-prices"
        number="03"
        title="Subscription plans & monthly prices"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 4h12M6 9h12M6 14l8.5 6M6 14h3a4 4 0 0 0 0-10" />
          </svg>
        }
      >
        <p>
          AutoDine offers three monthly subscription tiers in Indian Rupees (INR). One subscription
          applies at the account level and covers outlets up to the selected plan&rsquo;s allowance:
        </p>

        <div className="my-2 overflow-hidden rounded-2xl border border-[#ECE2D4] bg-[#FAF7EF]/60">
          <div className="divide-y divide-[#ECE2D4]">
            {PLAN_TABLE.map((plan) => (
              <div
                key={plan.name}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div>
                  <p className="text-[14px] font-bold text-[#102E24]">
                    {plan.name}{' '}
                    <span className="ml-1.5 text-[12px] font-medium text-[#68726C]">
                      · {plan.outlets}
                    </span>
                  </p>
                  <p className="text-[12.5px] text-[#526058]">{plan.fit}</p>
                </div>
                <p className="shrink-0 text-[15px] font-bold text-[#C95D0A]">{plan.price}</p>
              </div>
            ))}
          </div>
        </div>

        <p>
          Plan features, capabilities, and outlet limits are enforced according to your active
          subscription state. Moving to a lower plan does not immediately delete existing outlets,
          but restricts adding new outlets beyond the lower tier&rsquo;s allowance and limits access
          to higher-tier features.
        </p>
      </LegalSection>

      <LegalSection
        id="taxes-gst"
        number="04"
        title="Taxes & applicable GST on subscriptions"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2-3-2Z" />
            <path d="M8 9h8M8 13h6" />
          </svg>
        }
      >
        <p>
          Listed monthly subscription prices are stated in Indian Rupees (INR). Where Goods and
          Services Tax (GST) or other statutory taxes apply under Indian law, the applicable tax
          amount and final payable total are shown clearly prior to payment confirmation at
          checkout, and reflected on your payment receipt or invoice.
        </p>
        <p>
          If you require your business GSTIN to appear on eligible subscription billing records,
          ensure your accurate GSTIN and billing details are updated in your workspace settings
          before completing checkout.
        </p>
        <p>
          Separately, restaurant owners are solely responsible for configuring, collecting,
          reporting, and remitting all GST, FSSAI, municipal, and other taxes applicable to food,
          beverages, and services sold to their guests.
        </p>
      </LegalSection>

      <LegalSection
        id="renewal-cancellation"
        number="05"
        title="Subscription billing, renewal & cancellation"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
        }
      >
        <p>
          <strong className="font-semibold text-[#102E24]">Payment processor (Cashfree):</strong>{' '}
          Paid AutoDine subscriptions are billed inside the application through{' '}
          <strong className="font-semibold text-[#102E24]">Cashfree Payments</strong>. Public
          marketing and pricing pages do not charge your account directly. By completing checkout,
          you also agree to comply with Cashfree&rsquo;s applicable payment authorization and verification
          rules.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Billing cycle &amp; renewal:</strong>{' '}
          Subscriptions are billed in advance for each monthly period (or other period explicitly
          selected at checkout). If your checkout uses an active recurring mandate/auto-renewal, it
          continues each month unless cancelled before the renewal date. If your plan uses manual
          renewal, you are responsible for renewing before the current expiry date inside your
          dashboard to avoid read-only interruption.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Cancellation:</strong> You may cancel
          your subscription before the next billing cycle from your subscription settings (where
          available) or by emailing{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a> from your registered
          owner email with your restaurant name. Cancellation stops future billing; your workspace
          retains paid access through the end of the current paid period, after which it enters a
          read-only state.
        </p>
      </LegalSection>

      <LegalSection
        id="refunds-failed"
        number="06"
        title="Refund policy & failed Cashfree payments"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
          </svg>
        }
      >
        <p>
          <strong className="font-semibold text-[#102E24]">Refunds:</strong> Because every new
          account receives a {TRIAL_DAYS}-day free trial to evaluate AutoDine before paying,
          completed subscription fees are generally{' '}
          <strong className="font-semibold text-[#102E24]">non-refundable</strong> and non-prorated
          for partial billing periods or unused days once activated. Exceptions apply where:
        </p>
        <ul>
          <li>A verified duplicate payment was charged for the same billing period.</li>
          <li>An erroneous charge occurred due to a confirmed billing defect on AutoDine.</li>
          <li>A refund is expressly required under applicable Indian law.</li>
        </ul>
        <p>
          Approved refunds are returned to the original payment method via Cashfree and are subject
          to standard banking and payment-network settlement timelines (typically 5–10 business
          days after approval).
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">
            Failed, pending, or reversed Cashfree payments:
          </strong>{' '}
          A subscription is activated or renewed only after Cashfree confirms successful payment. If
          a transaction fails, times out, is cancelled, or is later reversed/charged back, the plan
          will not activate (or may be reverted/paused pending resolution). If funds are debited
          from your UPI, card, or bank account for a failed transaction, they are usually reversed
          automatically by your bank or Cashfree. If the debit is not resolved within 5–7 business
          days, write to <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a> with your
          registered email, restaurant name, payment date, and Cashfree order or transaction ID.
        </p>
      </LegalSection>

      <LegalSection
        id="orders-payments"
        number="07"
        title="Guest orders & dine-in payments"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path d="m9 14 2 2 4-4" />
          </svg>
        }
      >
        <p>
          Table orders are calculated from the dish identifiers, quantities, prices, and tax rates
          configured in the restaurant&rsquo;s own workspace when the order is placed. Table
          verification codes help link an order to a physical table session, though they confirm
          access to the table code rather than a guest&rsquo;s personal identity.
        </p>
        <p>
          Where guests settle bills directly with the restaurant (cash, card, or UPI at the
          counter), AutoDine does not handle or guarantee collection of guest funds. A guest order
          remains unpaid in the dashboard until authorized staff verify receipt and record payment.
          Disputes over food quality, billing items, tips, or separate payment transfers are between
          the restaurant and the guest.
        </p>
      </LegalSection>

      <LegalSection
        id="responsibilities"
        number="08"
        title="Restaurant owner responsibilities"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="m16 11 2 2 4-4" />
          </svg>
        }
      >
        <p>As a restaurant owner or operator using AutoDine, you are solely responsible for:</p>
        <ul>
          <li>
            <strong className="font-semibold text-[#102E24]">Menu &amp; pricing accuracy:</strong>{' '}
            ensuring all dish names, descriptions, portion sizes, prices, add-ons, tax rates,
            veg/non-veg indicators, and allergen information are accurate and kept up to date.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Order accuracy &amp; fulfillment:</strong>{' '}
            reviewing incoming kitchen tickets, verifying unusual or high-value table orders before
            preparation, managing stock availability, preparing food safely, and handling guest
            cancellations or refunds.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Account &amp; staff security:</strong>{' '}
            maintaining the confidentiality of owner and staff credentials, granting appropriate
            role permissions, and promptly revoking access when a team member leaves.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Regulatory compliance:</strong> holding
            all required licenses and complying with applicable Indian laws, including FSSAI food
            safety regulations, GST invoicing rules, consumer protection laws, and truthful display
            of charges.
          </li>
          <li>
            <strong className="font-semibold text-[#102E24]">Uploaded content:</strong> ensuring
            you hold rights or permission to publish any logos, text, or dish photographs uploaded
            to AutoDine.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="privacy-security"
        number="09"
        title="Privacy, data security & verification"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
        }
      >
        <p>
          How we collect, process, retain, and delete personal and workspace data — including the
          roles of Supabase, Cashfree, and infrastructure providers — is governed by our{' '}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
        <p>
          We maintain reasonable administrative and technical safeguards to help protect workspace
          data, but no online platform can promise absolute security. Requests for data access,
          correction, consent withdrawal, or account deletion must be sent to{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a> and are subject to
          ownership verification before action is taken.
        </p>
      </LegalSection>

      <LegalSection
        id="ip-use"
        number="10"
        title="Intellectual property & permitted use"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2 2 7l10 5 10-5-10-5Z" />
            <path d="m2 17 10 5 10-5" />
            <path d="m2 12 10 5 10-5" />
          </svg>
        }
      >
        <p>
          All rights, title, and interest in the AutoDine platform — including software code,
          interface design, workflows, branding, trademarks, logos, and documentation — belong to{' '}
          {SITE_CONTACT.operator} or its licensors. Subject to compliance with these Terms and
          payment of applicable fees, AutoDine grants you a limited, non-exclusive,
          non-transferable, revocable license to use the service internally to run your restaurant
          outlets.
        </p>
        <p>
          You retain ownership of your restaurant&rsquo;s content (menus, descriptions, logos, dish
          photos, and business records). You grant AutoDine a limited license to host, store, copy,
          display, and process that content solely as necessary to provide, maintain, and support
          the service.
        </p>
        <p>You agree not to:</p>
        <ul>
          <li>
            Copy, modify, resell, sublicense, rent, or mirror AutoDine for third parties without
            written permission.
          </li>
          <li>
            Reverse engineer, decompile, scrape, overload, probe, or attempt unauthorized access to
            AutoDine systems or another restaurant&rsquo;s workspace.
          </li>
          <li>
            Use AutoDine to publish unlawful, misleading, infringing, defamatory, or harmful
            content, or to facilitate fraud.
          </li>
        </ul>
      </LegalSection>

      <LegalSection
        id="availability-liability"
        number="11"
        title="Availability, disclaimers & limitation of liability"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
          </svg>
        }
      >
        <p>
          We strive to keep AutoDine dependable for day-to-day restaurant operations, but the
          service relies on cloud infrastructure, third-party providers (such as Supabase and
          Cashfree), mobile networks, and each venue&rsquo;s own internet connection and hardware.
          Temporary interruptions may occur for scheduled updates, emergency maintenance, security
          fixes, or upstream outages. Unless agreed separately in writing, AutoDine does not
          guarantee uninterrupted, error-free access or a specific uptime SLA.
        </p>
        <p>
          Before relying on AutoDine for peak live service, restaurants should test menus, QR cards,
          kitchen/counter screens, and backup manual ordering procedures on their own phones,
          tablets, and network.
        </p>
        <p>
          AutoDine is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis. To
          the fullest extent permitted by applicable Indian law, {SITE_CONTACT.operator} disclaims
          all implied warranties (including merchantability, fitness for a particular purpose, and
          non-infringement) and is not liable for any indirect, incidental, special, punitive, or
          consequential damages — including lost revenue, lost profits, spoiled inventory, guest
          disputes, or local connectivity failures. To the extent liability cannot be excluded,
          AutoDine&rsquo;s total aggregate liability arising out of or relating to these Terms or
          the service will not exceed the subscription fees actually paid by you to AutoDine during
          the three (3) months immediately preceding the event giving rise to the claim.
        </p>
      </LegalSection>

      <LegalSection
        id="suspension-changes"
        number="12"
        title="Account suspension, termination & changes"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
            <path d="M12 8v4" />
            <path d="M12 16h.01" />
          </svg>
        }
      >
        <p>
          <strong className="font-semibold text-[#102E24]">Suspension or termination by AutoDine:</strong>{' '}
          We may restrict, suspend, or terminate access to an account if we reasonably determine
          that: (a) subscription fees remain overdue or a payment is reversed/disputed without
          resolution; (b) these Terms or permitted-use rules have been breached; (c) the account
          poses a security, abuse, or fraud risk; or (d) suspension is required by law or payment
          partner rules. Where practicable, we will give notice to the registered email address.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Termination by you:</strong> You may stop
          using AutoDine or request permanent account closure at any time by writing to{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>. Account closure and
          post-closure retention/backup timelines are detailed in Section 08 of our{' '}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">
            Changes to subscription prices &amp; terms:
          </strong>{' '}
          We may update subscription pricing, plan features, or these Terms from time to time.
          Price changes apply only prospectively to future billing cycles and will not alter a
          period you have already paid for. We will provide reasonable advance notice of material
          pricing or Terms updates (via our website, in-app notice, or registered email). Continued
          use of AutoDine after the effective date constitutes acceptance of the updated Terms. If
          you disagree with an update, you may cancel before it takes effect.
        </p>
      </LegalSection>

      <LegalSection
        id="governing-law"
        number="13"
        title="Governing law, disputes & grievance contact"
        icon={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="m12 3 8 4v5c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V7l8-4Z" />
            <path d="M9 12h6" />
          </svg>
        }
      >
        <p>
          These Terms are governed by and construed in accordance with the{' '}
          <strong className="font-semibold text-[#102E24]">laws of India</strong>, without regard
          to conflict-of-law principles.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Informal resolution first:</strong>{' '}
          Before initiating formal legal proceedings, both parties agree to attempt to resolve any
          dispute, billing issue, or concern in good faith by notifying our support and grievance
          desk at <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a> with relevant
          account and transaction details.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Jurisdiction:</strong> Subject to
          applicable law, any dispute that cannot be resolved amicably within 30 days of written
          notice shall be subject to the exclusive jurisdiction of the competent courts in India.
        </p>
        <p>
          <strong className="font-semibold text-[#102E24]">Legal &amp; grievance contact:</strong>{' '}
          {SITE_CONTACT.operator} · Email:{' '}
          <a href={`mailto:${SITE_CONTACT.email}`}>{SITE_CONTACT.email}</a>. Requests relating to a
          specific account must be sent from the registered owner email address or include
          verifiable account proof so we can protect your business records.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
