import { HomeNav } from '@/components/HomeNav';
import { SiteMotion } from '@/components/SiteMotion';
import Link from 'next/link';
import { AuthHandoffLink } from '@/components/AuthHandoffLink';
import { SiteFooter } from '@/components/SiteFooter';
import { inr } from '@/lib/demo-data';
import { BILLING, CAPABILITIES, LIVE, PLANS, outletLimitLabel, planHasFeature } from '@/lib/plans';

const FAQS = [
  { q: 'Can I purchase a plan now?', a: 'No. Paid online checkout is not currently available. The monthly prices are published for reference only; no subscription payment is taken.' },
  { q: 'What happens after the trial?', a: `The trial lasts ${BILLING.trialDays} days and needs no card. It does not turn into a paid plan or charge automatically. When it ends while paid checkout is unavailable, the workspace becomes read-only; existing data stays. Contact us if you need help.` },
  { q: 'What happens to my data if I don’t continue?', a: 'Nothing is deleted when the trial ends. The account becomes read-only, and the rows stay where they are. A restaurant can ask for its account to be closed; the privacy note explains what that means.' },
  { q: 'Are these prices final, and are taxes included?', a: 'Prices shown are reference prices, not a checkout offer. Since online payments are unavailable, no tax or final payable total is currently collected at checkout. Any applicable taxes and total will be disclosed before paid checkout is enabled.' },
  { q: 'Do I need special hardware?', a: 'Use a phone for guest ordering and a compatible browser on a laptop or tablet for staff. Table cards can be printed on ordinary paper. Receipt printing depends on your browser and printer setup.' },
  {
    q: 'Can one account run more than one outlet?',
    a: `One subscription covers the account, not each outlet. During the trial an account can add up to four. Plan outlet limits are ${PLANS.map((plan) => `${plan.name}: ${outletLimitLabel(plan.outlets)}`).join(' · ')}.`,
  },
];

/**
 * The comparison table is the same catalog the product enforces: the labels
 * come from CAPABILITIES, the ticks from planHasFeature(), and the outlet row
 * from the plan itself. Nothing here is typed twice by hand.
 */
const MATRIX_GROUPS = [
  { id: 'core', label: 'In every plan', rows: ['menus', 'qr', 'ordering', 'kitchen', 'cashier', 'reports'] },
  { id: 'growth', label: 'As you grow', rows: ['outlets', 'roles', 'import', 'support'] },
] as const;

const FEATURE_LABEL: Record<string, string> = Object.fromEntries(
  CAPABILITIES.map((capability) => [capability.id, capability.label]),
);
const PLANNED_FEATURES = new Set(
  CAPABILITIES.filter((capability) => capability.state === 'planned').map((capability) => capability.id),
);

const TIMELINE = [
  {
    when: 'Day 0',
    title: 'The trial starts',
    body: 'The account opens with the live features: menus, QR cards, ordering, kitchen workflow, counter tools and reports.',
  },
  {
    when: `Days 1–${BILLING.trialDays}`,
    title: 'Run the whole product',
    body: 'Run the live features and add up to four outlets. No card is asked for and nothing is charged.',
  },
  {
    when: `Day ${BILLING.trialDays + 1}`,
    title: 'Read-only, nothing deleted',
    body: 'When the trial ends without an active paid plan, the workspace becomes read-only. Paid checkout is not currently available; your menu, tables and orders remain saved. Contact us if you need help.',
  },
];

const CAPABILITY_COPY: Record<string, string> = {
  menus: 'Organise dishes, portions, add-ons and prices. Publish updates from the dashboard.',
  qr: 'Give each table a QR card, with short-lived guest sessions for ordering.',
  ordering: 'Guests browse, customise and place an order from their phone. No app to install.',
  kitchen: 'Track tickets and preparation stages. Voice announcements depend on the device and sound settings.',
  cashier: 'Review the bill and record cash, card or UPI at the counter. Print from a compatible browser.',
  reports: 'Review daily sales and item performance, with CSV exports.',
};

const FOCUS = {
  starter: ['A straightforward setup', 'For a single-room restaurant or café: one outlet, everything switched on.'],
  professional: ['A busier service', 'For a full floor with a kitchen team, and up to two outlets on one subscription.'],
  business: ['A larger operation', 'For teams running service across several rooms, with up to four outlets on one subscription.'],
};

/** Public pricing is informational, not a checkout or an entitlement promise.
 * Keep anchors used by the landing page; do not imply unlimited capacity,
 * recommend an unpurchasable tier, or promise an indefinite free account. */
export function PricingScreen({
  address,
  phone,
}: {
  address?: string;
  phone?: string;
} = {}) {
  return (
    <div className="public-landing min-h-screen bg-ink text-cream antialiased">
      <HomeNav activePricing />
      <main id="pricing-content">
        <header className="relative overflow-hidden px-5 pt-14 pb-12 sm:px-8 sm:pt-20 sm:pb-16">
          <div aria-hidden="true" className="pointer-events-none absolute -top-36 right-[-8%] size-[540px] rounded-full bg-[radial-gradient(circle,rgba(232,117,22,0.08)_0%,transparent_70%)]" />
          <div className="relative mx-auto max-w-[1116px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#F4D6B8] bg-[#FFF1E3] px-3.5 py-1.5 text-[10.5px] font-bold tracking-[0.14em] text-[#AC4B06] uppercase">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
              Pricing
            </p>
            <div className="mt-6 grid gap-7 md:grid-cols-[1.2fr_0.8fr] md:items-end md:gap-16">
              <div>
                <h1 data-reveal className="display max-w-[15ch] text-[clamp(40px,5.8vw,70px)] leading-[1.03] font-bold tracking-[-0.035em] text-[#172B23] text-balance">Good service.<br /><span className="text-brass-strong">A clearer price.</span></h1>
                <p className="mt-6 max-w-[42ch] text-[16px] leading-relaxed text-mute">From the first scan to the final bill. Simple monthly pricing for your restaurant.</p>
              </div>
              <div data-reveal className="rounded-[24px] border border-[#ECE2D4] bg-white p-6 shadow-[0_12px_28px_-16px_rgba(62,46,28,0.12)]">
                <p className="flex items-center gap-2 text-[12px] font-semibold text-[#AC4B06]"><span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />{BILLING.trialDays}-day free trial · no card needed</p>
                <p className="mt-3 text-[14px] leading-relaxed text-mute">Create your account and run your service during the trial. Paid checkout is not currently available, and no subscription payment is taken.</p>
                <AuthHandoffLink href="/signup" className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-full bg-brass px-5 text-[13px] font-semibold text-cream shadow-[0_10px_22px_-12px_rgba(232,117,22,0.7)] transition-colors hover:bg-brass-strong">Start your trial <span aria-hidden="true">↗</span></AuthHandoffLink>
              </div>
            </div>
          </div>
        </header>

        <section id="plans" aria-labelledby="plans-heading" className="px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-[1116px]">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
              <h2 id="plans-heading" className="display text-[25px] font-semibold tracking-[-0.025em] text-[#172B23] sm:text-[31px]">One product. Room to grow.</h2>
              <p className="text-[12px] text-mute">One account-level plan · prices for reference · checkout unavailable</p>
            </div>
            <div data-pricing-grid className="grid gap-5 md:grid-cols-3">
              {PLANS.map((plan, index) => (
                <article
                  id={`plan-${plan.id}`}
                  data-pricing-card
                  data-plan-id={plan.id}
                  key={plan.id}
                  className={`public-card scroll-mt-24 rounded-[24px] border bg-white p-6 motion-safe:transition-[box-shadow,border-color,transform] motion-safe:duration-300 motion-safe:hover:-translate-y-0.5 sm:p-7 ${
                    plan.recommended
                      ? 'border-[#E87516]/60 shadow-[0_20px_44px_-28px_rgba(232,117,22,0.38)] ring-1 ring-[#E87516]/12'
                      : 'border-[#ECE2D4] shadow-[0_8px_24px_-14px_rgba(62,46,28,0.1)] hover:border-[#DFCFB9] hover:shadow-[0_18px_36px_-22px_rgba(62,46,28,0.16)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="display text-[20px] font-semibold tracking-[-0.015em] text-[#172B23]">{plan.name}</h3>
                    <span aria-hidden="true" className="tnum text-[11.5px] font-semibold text-brass/75">0{index + 1}</span>
                  </div>
                  <p className="mt-2 min-h-12 text-[13px] leading-relaxed text-mute">{plan.fit}</p>
                  <p className="mt-7 flex flex-wrap items-baseline gap-2"><span className="display tnum text-[42px] leading-none font-bold tracking-[-0.03em] text-[#172B23]">{inr(plan.price)}</span><span className="text-[12px] text-mute">/ month</span></p>
                  <p data-plan-outlets className="mt-2 text-[12.5px] font-semibold text-[#AC4B06]">
                    {plan.outlets === null
                      ? 'Unlimited outlets'
                      : `${plan.outlets} ${plan.outlets === 1 ? 'outlet' : 'outlets'}`}
                  </p>
                  <div data-draw aria-hidden="true" className="my-7 h-px origin-left bg-gradient-to-r from-[#E87516]/35 via-[#ECE2D4] to-transparent" />
                  <p className="text-[13px] font-semibold text-[#172B23]">{FOCUS[plan.id][0]}</p>
                  <p className="mt-2 min-h-12 text-[13px] leading-relaxed text-mute">{FOCUS[plan.id][1]}</p>
                  <p className="mt-6 text-[10px] font-semibold tracking-[0.12em] text-mute-dim uppercase">Reference price · checkout unavailable</p>
                </article>
              ))}
            </div>
            <p className="mt-5 max-w-[70ch] text-[12px] leading-relaxed text-mute">One plan covers the whole account. These published prices are for reference only: paid checkout is not currently available and no online subscription payment is taken.</p>
          </div>
        </section>

        <section id="compare" aria-labelledby="compare-heading" className="px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-[1116px]">
            <div data-draw aria-hidden="true" className="mb-10 h-px origin-left bg-gradient-to-r from-[#ECE2D4] via-[#E87516]/25 to-transparent" />
            <div className="grid gap-6 md:grid-cols-[0.8fr_1.2fr] md:items-end md:gap-16">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full border border-[#F4D6B8] bg-[#FFF1E3] px-3.5 py-1.5 text-[10.5px] font-bold tracking-[0.14em] text-[#AC4B06] uppercase">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
                  Compare
                </p>
                <h2 id="compare-heading" className="display mt-4 max-w-[16ch] text-[clamp(30px,4vw,42px)] leading-[1.08] font-semibold tracking-[-0.03em] text-[#172B23]">The same core.<br /><em className="font-normal italic text-brass-strong">Room to grow.</em></h2>
              </div>
              <p className="max-w-[46ch] text-[14px] leading-relaxed text-mute">Every plan runs the same ordering, kitchen and counter workflow. The difference is how many rooms, roles and tools sit around it.</p>
            </div>

            <div className="mt-9 hidden rounded-[24px] border border-[#ECE2D4] bg-white px-6 py-4 shadow-[0_8px_24px_-16px_rgba(62,46,28,0.1)] md:block">
              <table className="w-full table-fixed border-collapse text-left">
                <caption className="sr-only">Features and limits by plan</caption>
                <colgroup>
                  <col />
                  {PLANS.map((plan) => <col key={plan.id} className="w-[18%]" />)}
                </colgroup>
                <thead className="sticky top-[64px] z-10">
                  <tr>
                    <th scope="col" className="border-b border-[#ECE2D4] bg-white py-3.5 pr-4 align-bottom text-[10px] font-semibold tracking-[0.16em] text-mute uppercase">Included</th>
                    {PLANS.map((plan) => (
                      <th key={plan.id} scope="col" data-matrix-plan={plan.id} className="border-b border-[#ECE2D4] bg-white px-3 py-3.5 text-center">
                        <span className="block text-[13.5px] font-semibold text-[#172B23]">{plan.name}</span>
                        <span className="mt-0.5 block text-[11px] font-normal text-mute">{inr(plan.price)} / month</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                {MATRIX_GROUPS.map((group) => (
                  <tbody key={group.id}>
                    <tr>
                      <th scope="rowgroup" colSpan={4} className="pt-6 pb-2 text-[10px] font-bold tracking-[0.16em] text-[#AC4B06] uppercase">{group.label}</th>
                    </tr>
                    {group.rows.map((row) => (
                      <tr key={row} data-matrix-row className="border-t border-[#F1E8DA]">
                        <th scope="row" className="py-3.5 pr-4 text-[13px] leading-snug font-medium text-[#172B23]">
                          {row === 'outlets' ? 'Outlets on one account' : FEATURE_LABEL[row]}
                        </th>
                        {PLANS.map((plan) => {
                          if (row === 'outlets') {
                            const limit = plan.outlets;
                            return (
                              <td key={plan.id} className="px-3 py-3.5 text-center text-[12.5px] font-semibold text-[#172B23]">
                                <span aria-hidden="true">{limit === null ? 'Unlimited' : limit}</span>
                                <span className="sr-only">{outletLimitLabel(limit)}</span>
                              </td>
                            );
                          }
                          if (PLANNED_FEATURES.has(row)) {
                            return (
                              <td key={plan.id} className="px-3 py-3.5 text-center text-[11.5px] font-medium text-mute-dim">
                                <span>Planned</span>
                                <span className="sr-only"> — not currently available</span>
                              </td>
                            );
                          }
                          const included = planHasFeature(plan.id, row);
                          return (
                            <td key={plan.id} className="px-3 py-3.5 text-center">
                              {included ? (
                                <>
                                  <span aria-hidden="true" className="text-[13px] font-bold text-brass">✓</span>
                                  <span className="sr-only">Included</span>
                                </>
                              ) : (
                                <>
                                  <span aria-hidden="true" className="text-[13px] text-mute-dim">—</span>
                                  <span className="sr-only">Not included</span>
                                </>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>

            <div className="mt-8 rounded-[20px] border border-[#ECE2D4] bg-white p-5 md:hidden">
              <p className="text-[10px] font-bold tracking-[0.16em] text-[#AC4B06] uppercase">Where the plans differ</p>
              <ul className="mt-3 divide-y divide-[#F1E8DA] border-y border-[#F1E8DA]">
                {(['outlets', 'roles', 'import', 'support'] as const).map((row) => {
                  const value = row === 'outlets'
                    ? PLANS.map((plan) => `${plan.name} ${plan.outlets === null ? 'unlimited' : plan.outlets}`).join(' · ')
                    : PLANNED_FEATURES.has(row)
                      ? 'Planned · not currently available'
                      : PLANS.filter((plan) => planHasFeature(plan.id, row)).map((plan) => plan.name).join(' · ');
                  return (
                    <li key={row} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3.5">
                      <span className="text-[12.5px] font-medium text-[#172B23]">{row === 'outlets' ? 'Outlets on one account' : FEATURE_LABEL[row]}</span>
                      <span className="text-[12px] text-mute">{value}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-[11.5px] leading-relaxed text-mute-dim">
                Live in every plan — {LIVE.map((capability) => capability.label.toLowerCase()).join(', ')}. Features marked planned are not currently available.
              </p>
            </div>
            <p className="mt-5 max-w-[70ch] text-[12px] leading-relaxed text-mute">Live features and outlet limits are read from the same catalog the product enforces. Items marked planned are not currently available.</p>

            <section aria-labelledby="trial-heading" className="mt-10 rounded-[24px] border border-[#ECE2D4] bg-[linear-gradient(180deg,#FFFFFF_0%,#FAF3E8_100%)] p-6 shadow-[0_10px_28px_-18px_rgba(62,46,28,0.12)] sm:mt-12 sm:p-8">
              <div className="grid gap-7 lg:grid-cols-[0.75fr_1.25fr] lg:items-start lg:gap-14">
                <div>
                  <p className="text-[11px] font-bold tracking-[0.16em] text-[#AC4B06] uppercase">After signup</p>
                  <h3 id="trial-heading" className="display mt-3 max-w-[17ch] text-[clamp(22px,2.6vw,30px)] leading-[1.12] font-semibold tracking-[-0.025em] text-[#172B23]">What the {BILLING.trialDays} days look like.</h3>
                  <p className="mt-3 max-w-[34ch] text-[13.5px] leading-relaxed text-mute">The trial includes the Professional feature set and up to four outlets. Paid Professional allows two. No card is needed, and the trial never auto-converts or charges.</p>
                  <AuthHandoffLink href="/signup" className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-full bg-brass px-5 text-[13px] font-semibold text-cream shadow-[0_10px_22px_-12px_rgba(232,117,22,0.7)] transition-colors hover:bg-brass-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass">Start the trial <span aria-hidden="true">↗</span></AuthHandoffLink>
                </div>
                <ol className="grid gap-6 sm:grid-cols-3 sm:gap-4">
                  {TIMELINE.map((step) => (
                    <li key={step.when} className="border-t-2 border-[#E87516]/35 pt-4">
                      <span className="display text-[12.5px] italic text-[#AC4B06]">{step.when}</span>
                      <h4 className="mt-2 text-[14px] font-semibold text-[#172B23]">{step.title}</h4>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-mute">{step.body}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          </div>
        </section>

        <section aria-labelledby="included-heading" className="relative px-5 py-14 sm:px-8 sm:py-18">
          <div className="relative mx-auto grid max-w-[1116px] gap-9 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
            <div data-reveal>
              <p className="inline-flex items-center gap-2 rounded-full border border-[#F4D6B8] bg-[#FFF1E3] px-3.5 py-1.5 text-[10.5px] font-bold tracking-[0.14em] text-[#AC4B06] uppercase">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
                The essentials
              </p>
              <h2 id="included-heading" className="display mt-4 max-w-[15ch] text-[clamp(30px,4vw,42px)] leading-[1.08] font-semibold tracking-[-0.03em] text-[#172B23]">Built around your service.</h2>
              <p className="mt-4 max-w-[35ch] text-[14px] leading-relaxed text-mute">Explore the core workflow during your trial, from setting up your menu to recording payments.</p>
            </div>
            <div data-stagger className="grid gap-4 sm:grid-cols-2">
              {LIVE.map(capability => (
                <div key={capability.id} className="rounded-[20px] border border-[#ECE2D4] bg-white p-5 shadow-[0_6px_18px_-14px_rgba(62,46,28,0.1)]">
                  <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#172B23]">
                    <span aria-hidden="true" className="text-brass">↗</span>
                    {capability.label}
                  </h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-mute">{CAPABILITY_COPY[capability.id]}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="questions" aria-labelledby="questions-heading" className="px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto grid max-w-[1116px] gap-8 md:grid-cols-[0.8fr_1.2fr] md:gap-20">
            <h2 id="questions-heading" data-reveal className="display text-[32px] leading-tight font-semibold tracking-[-0.03em] text-[#172B23]">Before you start.</h2>
            <div className="divide-y divide-[#ECE2D4] border-y border-[#ECE2D4]">
              {FAQS.map(item => <details name="pricing-faq" key={item.q} className="group py-5"><summary className="flex min-h-6 cursor-pointer list-none items-center justify-between gap-5 text-[14px] font-semibold text-[#172B23] transition-colors hover:text-brass-strong marker:hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass">{item.q}<span aria-hidden="true" className="text-xl text-brass motion-safe:transition-transform group-open:rotate-45">+</span></summary><p className="mt-3 max-w-[58ch] text-[13px] leading-relaxed text-mute">{item.a}</p></details>)}
            </div>
          </div>
          {/*
           * Internal links, and the one thing a pricing page must answer that
           * a table of numbers cannot: what the product actually does. Each
           * target is a section of the homepage that exists, so a crawler
           * follows a real anchor and a reader lands on the answer.
           */}
          <div className="mx-auto mt-10 max-w-[1116px] border-t border-[#ECE2D4] pt-7">
            <p className="text-[13px] font-semibold text-[#172B23]">Still comparing?</p>
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px]">
              <li>
                <Link href="/#faq" className="text-brass-strong underline decoration-[#C9B79C] underline-offset-2 hover:text-[#9C4409]">
                  What Autodine is, in plain answers
                </Link>
              </li>
              <li>
                <Link href="/#how" className="text-brass-strong underline decoration-[#C9B79C] underline-offset-2 hover:text-[#9C4409]">
                  How table ordering works
                </Link>
              </li>
              <li>
                <Link href="/#screens" className="text-brass-strong underline decoration-[#C9B79C] underline-offset-2 hover:text-[#9C4409]">
                  The guest menu, kitchen board and counter
                </Link>
              </li>
            </ul>
          </div>
        </section>
        <section className="px-5 pb-12 sm:px-8 sm:pb-16">
          <div className="mx-auto flex max-w-[1116px] flex-col items-start justify-between gap-6 rounded-[24px] border border-[#E6D6BE] bg-[linear-gradient(135deg,#FFFBF5_0%,#F6EADC_100%)] px-7 py-9 text-[#172B23] shadow-[0_14px_34px_-22px_rgba(62,46,28,0.16)] sm:flex-row sm:items-center sm:px-10">
            <div>
              <h2 className="display text-[clamp(26px,3vw,36px)] font-semibold tracking-[-0.025em]">See how it fits your restaurant.</h2>
              <p className="mt-2 text-[14px] leading-relaxed text-mute">Start with a {BILLING.trialDays}-day trial — no card, nothing automatic.</p>
            </div>
            <AuthHandoffLink href="/signup" className="inline-flex min-h-12 shrink-0 items-center gap-4 rounded-full bg-brass px-6 text-[13.5px] font-semibold text-cream shadow-[0_12px_24px_-12px_rgba(232,117,22,0.72)] transition-colors hover:bg-brass-strong">Create account <span aria-hidden="true">↗</span></AuthHandoffLink>
          </div>
        </section>
      </main>
      <SiteFooter note="Table QR ordering and restaurant operations." scope="Published monthly plan prices for reference; paid checkout is unavailable." fineRight="Made for restaurant service" address={address} phone={phone} />
      <SiteMotion />
    </div>
  );
}
