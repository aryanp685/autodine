import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Home } from './HomeScreen';
import { PricingScreen } from './PricingScreen';
import { BILLING, PLANS } from '@/lib/plans';
import { TRIAL_DAYS } from '@/lib/trial';
import { BRAND_SAME_AS, SITE_DESCRIPTION } from '@/lib/site-contact';

/**
 * The marketing pages' claims, pinned.
 *
 * These are not visual tests. They exist because the two things this pair of
 * pages got wrong were claims, not pixels:
 *
 *   1. A sample-menu detour in place of showing the product. It is gone, and
 *      nothing here may bring it back.
 *   2. Counts typed by hand into headlines ("Six things work. Three do not."),
 *      which stay true only until somebody edits one of the lists. They are
 *      derived now, and this asserts the derivation.
 */
const home = renderToStaticMarkup(<Home />);
const pricing = renderToStaticMarkup(<PricingScreen />);


describe('home', () => {
  it('does not offer a sample menu', () => {
    expect(home).not.toContain('/demo/menu');
    expect(home).not.toContain('sample menu');
  });

  it('shows the product instead, as three real screens', () => {
    expect(home).toContain('data-tour-panel');
    expect(home.match(/data-tour-panel/g)?.length).toBe(3);
    expect(home).toMatch(/Three screens, in\s*<em[^>]*>service order\.<\/em>/);
  });

  it('gives the problem section a named landmark and three readable cards', () => {
    const section = home.match(/<section[^>]*id="why"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('aria-labelledby="problem-heading"');
    expect(section).toContain('bg-ink');
    expect(section.match(/<h3/g)).toHaveLength(3);
    expect(section).toContain('The menu is on paper');
    expect(section).toContain('Orders are carried, not sent');
    expect(section).toContain('The bill comes last');
    expect(section).toContain('data-stagger');
    expect(section).toContain('motion-safe:hover:');
    expect(section).not.toContain('text-plum');
  });

  it('renders the 4-step scan-to-service showcase with accessible, non-interactive mockups', () => {
    const section = home.match(/<section[^>]*id="how"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('aria-labelledby="how-heading"');
    expect(section).toContain('From Scan to Service');
    expect(section).toContain('4 Simple Steps.');
    expect(section.match(/data-service-step=/g)).toHaveLength(4);
    expect(section).toContain('aria-label="Restaurant service in four steps"');
    expect(section.match(/<h3/g)).toHaveLength(4);
    for (const title of [
      'Scan the QR Code',
      'Browse the Menu',
      'Place Your Order',
      'Enjoy Your Meal',
    ]) {
      expect(section).toContain(title);
    }
    expect(section).toContain('No App Download');
    expect(section).toContain('Safe &amp; Secure');
    expect(section).toContain('Faster Service');
    expect(section).toContain('Smart Restaurant');
    expect(section).toContain('No app download. No hassle. Just great food.');
    expect(section).toContain('lg:grid-cols-4');
    expect(section).toContain('motion-safe:hover:');
    expect(section).not.toContain('<button');
    expect(section).not.toContain('text-plum');
  });

  it('omits the removed dark hand-off loop band and 3D rotating ring', () => {
    expect(home).not.toContain('data-loop');
    expect(home).not.toContain('AD-1042');
    expect(home).not.toContain('data-product-scene');
  });

  it('plays the sample menu in the hero as an honest, tappable preview', () => {
    const section = home.match(/<section[^>]*data-hero[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('data-menu-demo');
    expect(section).toContain('aria-label="Interactive demo of the guest menu"');
    expect(section.match(/data-menu-dish/g)).toHaveLength(3);
    expect(section).toContain('aria-pressed="true"');
    expect(section).toContain('Butter Chicken');
    expect(section).toContain('Paneer Tikka');
    expect(section).toContain('Masala Pasta');
    expect(section).toContain('Sample order');
    expect(section).toContain('Live demo · sample dishes and prices');
    expect(section).not.toMatch(/pay now|pay online|checkout/i);
  });

  it('keeps product mockups clean and decorative controls out of the tab order', () => {
    const section = home.match(/<section[^>]*id="screens"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('aria-labelledby="screens-heading"');
    expect(section.match(/data-tour-panel/g)).toHaveLength(3);
    expect(section.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(3);
    expect(section).not.toContain('<button');
    expect(section).toContain('Counter bill');
    expect(section).toContain('Recorded as paid');
    expect(section).toContain('Outstanding');
    expect(section).toContain('motion-safe:hover:');
    expect(section).toContain('href="/signup"');
    expect(section).toContain('focus-visible:outline-offset-4');
    expect(section).not.toContain('text-plum');
  });

  it('shows four practical product benefits without unsupported promises or fake controls', () => {
    const section = home.match(/<section[^>]*id="product"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('aria-labelledby="features-heading"');
    expect(section.match(/data-product-benefit/g)).toHaveLength(4);
    expect(section.match(/<h3/g)).toHaveLength(4);
    for (const role of ['For your guests','For the kitchen','For the menu manager','For the counter']) expect(section).toContain(role);
    expect(section).toContain('href="/#screens"');
    expect(section).toContain('motion-safe:hover:');
    expect(section).toContain('data-stagger');
    expect(section).not.toContain('<button');
    expect(section).not.toMatch(/instantly|same second|unlimited|Works for every room|text-plum/);
  });

  it('states in plain text what AutoDine is, so search and AI can summarize it', () => {
    const section = home.match(/<section[^>]*id="about"[\s\S]*?<\/section>/)?.[0] ?? '';
    expect(section).toContain('aria-labelledby="about-heading"');
    expect(section).toContain('<h2');
    // The exact product name and the audience, in readable HTML -- never an image.
    expect(section).toContain('AutoDine');
    expect(section).toContain(SITE_DESCRIPTION);
    expect(section).toContain('Indian restaurants');
    expect(section).not.toContain('<img');
  });

  it('links the official profiles it claims in structured data', () => {
    for (const url of BRAND_SAME_AS) {
      expect(home, `${url} is in sameAs but not linked`).toContain(url);
    }
  });

  it('finishes the landing palette, status distinction and accessible footer', () => {
    const tail = home.slice(home.indexOf('id="product"'));
    expect(tail).not.toContain('text-plum');
    expect(tail).not.toContain('bg-grass');
    expect(tail).not.toContain('Recommended');
    expect(tail).toContain('bg-forest text-white');
    expect(tail).toContain('href="/privacy"');
    expect(tail).toContain('href="/terms"');
    expect(tail).not.toContain('ink="#f7f3ea"');
    expect(home).toContain('data-menu-demo');
  });

  it('drops the trust and status sections and links billing questions to pricing', () => {
    expect(home).not.toContain('id="trust"');
    expect(home).not.toContain('id="status"');
    expect(home).not.toContain('href="/#status"');
    expect(home).not.toContain('things work.');
    expect(home).toContain(`Start ${TRIAL_DAYS}-day trial`);
    expect(home).toContain('href="/pricing#questions"');
    expect(home).toContain(BILLING.note);
  });

  it('links every plan card to that plan, not to the top of pricing', () => {
    expect(home).toContain('href="/pricing#plan-starter"');
    expect(home).toContain('href="/pricing#plan-professional"');
    expect(home).toContain('href="/pricing#plan-business"');
  });

  it('indexes the sections once', () => {
    expect(home.match(/data-section-rail/g)).toHaveLength(1);
    for (const id of ['how', 'screens', 'product', 'pricing']) {
      expect(home).toContain(`href="#${id}"`);
    }
  });
});

describe('pricing', () => {
  it('does not offer a sample menu', () => {
    expect(pricing).not.toContain('/demo/menu');
  });

  it('does not put a buy button on a plan', () => {
    // The only action on the page is creating an account; no card carries a
    // "Choose" or "Buy" control, because nothing is for sale.
    expect(pricing).not.toMatch(/Choose (Starter|Professional|Business)/);
    expect(pricing).not.toMatch(/>Buy/);
  });

  it('marks plan prices as reference-only and says checkout is unavailable', () => {
    expect(pricing).toContain('prices for reference · checkout unavailable');
    expect(pricing).toContain('paid checkout is not currently available');
    expect(pricing).toContain('no online subscription payment is taken');
    expect(pricing).toContain('Reference price · checkout unavailable');
    expect(pricing).not.toContain('billed through Cashfree');
    expect(pricing).not.toContain('Cashfree checkout');
  });

  it('compares the catalog the product enforces, not a second list', () => {
    const start = pricing.indexOf('id="compare"');
    const end = pricing.indexOf('aria-labelledby="included-heading"');
    const section = pricing.slice(start, end);
    expect(section).toContain('aria-labelledby="compare-heading"');
    expect(section.match(/data-matrix-row/g)).toHaveLength(10);
    for (const plan of PLANS) expect(section).toContain(`data-matrix-plan="${plan.id}"`);
    expect(section).toContain('Outlets on one account');
    // Every plan is bounded now (1 / 2 / 4), so the matrix states numbers and
    // no plan can promise "Unlimited".
    expect(section).not.toContain('Unlimited');
    expect(section).toContain('4 outlets');
    expect(section).toContain('Not included');
    expect(section).not.toContain('Recommended');
    expect(section).toContain(`What the ${BILLING.trialDays} days look like`);
    expect(section).toContain('Read-only, nothing deleted');
    expect(section).toContain('Features marked planned are not currently available');
    expect(section).not.toMatch(/Choose|Buy now/);
  });

  it('answers the questions a buyer actually asks', () => {
    expect(pricing).toContain('What happens to my data if I don’t continue?');
    expect(pricing).toContain('Are these prices final, and are taxes included?');
    expect(pricing).toContain('Can one account run more than one outlet?');
    expect(pricing.match(/name="pricing-faq"/g)).toHaveLength(6);
  });

  it('does not promise unlimited usage or indefinite free access', () => {
    expect(pricing).not.toContain('Unlimited orders');
    expect(pricing).not.toContain('Nothing is metered');
    expect(pricing).not.toContain('Free while the product is in preview');
    expect(pricing).toContain('read-only');
    expect(pricing).toContain(`${TRIAL_DAYS}-day trial`);
    expect(pricing).not.toContain('Which plan fits');
    expect(pricing).not.toContain('Recommended');
    for (const plan of [{id:'starter'},{id:'professional'},{id:'business'}]) expect(pricing).toContain(`id="plan-${plan.id}"`);
  });
});

describe('the marketing step sections', () => {
  /**
   * These two sections shipped broken: their markup used `.flow`, `.flow__step`
   * and `.flow__steps`, which are the guest ordering flow's own class names in
   * styles/guest.css. That file loads later, so on the live site the four steps
   * were drawn as progress-bar segments and their text overflowed on top of
   * itself. lib/style-scopes.test.ts guards the stylesheets; this guards the
   * markup that has to use the prefixed names.
   */
  it('never borrows the guest flow’s class names', () => {
    // The home page is Tailwind now, so the specific `pflow__` prefix that
    // replaced `.flow` here no longer exists. What still has to hold -- and is
    // the reason this test was written -- is that no marketing markup uses the
    // guest flow's own names, because styles/guest.css loads after this page
    // and used to redraw the four steps as progress-bar segments.
    for (const html of [home, pricing]) {
      expect(html).not.toContain('class="flow');
      expect(html).not.toMatch(/class="[^"]*\bflow__/);
    }
  });
});
