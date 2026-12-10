import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { SubscriptionScreen } from './SubscriptionScreen';
import { PLAN_PRICES, RECEIPT_DISCLAIMER } from '@/lib/billing/catalog';
import { PROVIDER_UNAVAILABLE_MESSAGE } from '@/lib/billing/provider';
import type { SubscriptionScreenData } from '@/lib/db/subscription-screen';

/**
 * What the subscription screen says, and to whom.
 *
 * These are not visual tests. They exist because the failures available on this
 * screen are failures of honesty rather than of layout: a button that promises
 * a plan it cannot sell, a manager offered the owner's cancellation, a receipt
 * that reads like a tax invoice, or an expiry notice that makes the owner think
 * their data is gone.
 *
 * Every one of those is a string. So the strings are pinned.
 */
function data(overrides: Partial<SubscriptionScreenData> = {}): SubscriptionScreenData {
  return {
    role: 'owner',
    state: {
      accountId: '11111111-1111-1111-1111-111111111111',
      plan: 'trial',
      planLabel: 'Free trial',
      status: 'trialing',
      pricePaise: null,
      trial: { startedAt: '2026-11-01T00:00:00Z', endsAt: '2026-11-22T00:00:00Z', daysRemaining: 12, running: true },
      period: { startedAt: null, expiresAt: null, endsAt: null },
      cancellation: null,
      outlets: { used: 1, limit: 4, unlimited: false, remaining: 3 },
      canWrite: true,
      readOnly: false,
      pastDue: false,
      expired: false,
      lastPayment: null,
    },
    history: [],
    payments: [],
    catalog: PLAN_PRICES,
    providerMode: null,
    ...overrides,
  };
}

const ownerHtml = renderToStaticMarkup(<SubscriptionScreen data={data()} outlet={null} />);

describe('the subscription screen an owner sees', () => {
  it('prints the approved prices and nothing it invented', () => {
    for (const plan of PLAN_PRICES) {
      expect(ownerHtml).toContain(plan.name);
    }
    expect(ownerHtml).toContain('₹999.00');
    expect(ownerHtml).toContain('₹1,999.00');
    expect(ownerHtml).toContain('₹3,699.00');
    expect(ownerHtml).toContain('4 outlets');
    expect(ownerHtml).not.toContain('₹1.00');
  });

  it('says plainly that nothing can be bought yet, and does not hide it', () => {
    expect(ownerHtml).toContain(PROVIDER_UNAVAILABLE_MESSAGE);
    expect(ownerHtml).not.toContain('Coming soon');
  });

  it('counts the trial down from the date it was activated', () => {
    expect(ownerHtml).toContain('Free trial running');
    expect(ownerHtml).toMatch(/12 days left/);
  });

  it('offers the owner the cancellation, and says what survives it', () => {
    expect(ownerHtml).toContain('Request cancellation');
    // The sentence that matters most on this screen: cancelling is not erasing.
    expect(ownerHtml).toMatch(/does not delete\s+an outlet, an order, a menu or a table/);
  });

  it('lets the owner withdraw a pending cancellation request', () => {
    const html = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          state: {
            ...data().state!,
            status: 'cancel_requested',
            cancellation: {
              requestedAt: '2026-11-02T00:00:00Z',
              effectiveAt: '2026-11-22T00:00:00Z',
              confirmed: false,
            },
          },
        })}
        outlet={null}
      />,
    );

    expect(html).toContain('Cancellation requested');
    expect(html).toContain('Keep my subscription');
  });

  it('never calls a receipt a tax invoice', () => {
    expect(ownerHtml).not.toMatch(/tax invoice/i);
  });
});

describe('the same screen for a manager', () => {
  const managerHtml = renderToStaticMarkup(
    <SubscriptionScreen data={data({ role: 'manager' })} outlet={null} />,
  );

  it('shows them the state of the account', () => {
    // Not knowing the account expires on Friday is the manager's problem too.
    expect(managerHtml).toContain('Free trial running');
    expect(managerHtml).toContain('₹1,999.00');
  });

  it('does not offer them the owner\'s plan or cancellation actions', () => {
    expect(managerHtml).not.toContain('Request cancellation');
    expect(managerHtml).toContain('Owner only');
    expect(managerHtml).toMatch(/Only an owner of this account can change or cancel the plan/);
  });

  it('does not offer a manager the ability to withdraw a pending cancellation', () => {
    const managerHtml = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          role: 'manager',
          state: {
            ...data().state!,
            status: 'cancel_requested',
            cancellation: {
              requestedAt: '2026-11-02T00:00:00Z',
              effectiveAt: '2026-11-22T00:00:00Z',
              confirmed: false,
            },
          },
        })}
        outlet={null}
      />,
    );

    expect(managerHtml).toContain('Cancellation requested');
    expect(managerHtml).not.toContain('Keep my subscription');
    expect(managerHtml).toContain('Only an owner of this account can withdraw a cancellation request.');
  });

});

describe('when the account has expired', () => {
  const expired = renderToStaticMarkup(
    <SubscriptionScreen
      data={data({
        state: {
          ...data().state!,
          status: 'expired',
          plan: 'starter',
          pricePaise: 99900,
          expired: true,
          canWrite: false,
          readOnly: true,
          trial: { startedAt: '2026-09-01T00:00:00Z', endsAt: '2026-09-22T00:00:00Z', daysRemaining: 0, running: false },
        },
      })}
      outlet={null}
    />,
  );

  it('says the subscription ended, and that nothing was deleted', () => {
    expect(expired).toContain('Subscription ended');
    expect(expired).toMatch(/nothing has been deleted/i);
  });

  it('says writing is read-only rather than leaving the owner to discover it', () => {
    expect(expired).toContain('Read-only until a plan is active');
  });
});

describe('when a payment has failed', () => {
  const pastDue = renderToStaticMarkup(
    <SubscriptionScreen
      data={data({
        state: {
          ...data().state!,
          status: 'past_due',
          plan: 'professional',
          pricePaise: 199900,
          pastDue: true,
          trial: { startedAt: null, endsAt: null, daysRemaining: 0, running: false },
          period: { startedAt: '2026-10-01T00:00:00Z', expiresAt: '2026-11-01T00:00:00Z', endsAt: '2026-11-01T00:00:00Z' },
          lastPayment: {
            amountPaise: 199900,
            status: 'failed',
            paidAt: '2026-10-01T00:00:00Z',
            receipt: null,
            failureReason: 'The bank declined the charge.',
          },
        },
      })}
      outlet={null}
    />,
  );

  it('blames the payment, not the owner, and says the account still works', () => {
    expect(pastDue).toContain('Payment failed');
    expect(pastDue).toContain('The bank declined the charge.');
    expect(pastDue).toMatch(/Everything keeps working until/);
    expect(pastDue).toContain('new one-time checkout');
    expect(pastDue).toContain('no automatic retry or charge');
  });
});

describe('when the subscription is stopping', () => {
  it('stops offering the cancellation once the subscription has ended', () => {
    const html = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          state: {
            ...data().state!,
            plan: 'starter',
            planLabel: 'Starter',
            status: 'expired',
            trial: { startedAt: null, endsAt: null, daysRemaining: 0, running: false },
            period: { startedAt: '2026-10-01T00:00:00Z', expiresAt: '2026-11-01T00:00:00Z', endsAt: '2026-11-01T00:00:00Z' },
            canWrite: false,
            readOnly: true,
            expired: true,
          },
        })}
        outlet={null}
      />,
    );
    // Nothing is running, so there is nothing to cancel: the database would
    // refuse it, and the screen does not offer what it cannot do.
    expect(html).not.toContain('Request cancellation');
    expect(html).toContain('Nothing is running on this account, so there is nothing to cancel.');
  });

  it('reads a confirmed cancellation inside the paid period as running, not ended', () => {
    const html = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          state: {
            ...data().state!,
            plan: 'professional',
            planLabel: 'Professional',
            status: 'cancelled',
            pricePaise: 199900,
            trial: { startedAt: null, endsAt: null, daysRemaining: 0, running: false },
            period: { startedAt: '2026-11-01T00:00:00Z', expiresAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' },
            cancellation: { requestedAt: '2026-11-10T00:00:00Z', effectiveAt: '2026-12-01T00:00:00Z', confirmed: true },
            canWrite: true,
            readOnly: false,
            expired: false,
          },
        })}
        outlet={null}
      />,
    );
    expect(html).toContain('Cancelled');
    expect(html).not.toContain('Subscription ended');
    // A confirmed cancellation cannot be withdrawn -- the provider ended it.
    expect(html).not.toContain('Keep my subscription</button>');
  });
});

describe('a receipt', () => {
  // The disclaimer lives on the receipt page itself; what is asserted here is
  // that the one constant exists and names the difference.
  it('says it is not a GST tax invoice', () => {
    expect(RECEIPT_DISCLAIMER).toMatch(/not a GST tax invoice/i);
    expect(RECEIPT_DISCLAIMER).toMatch(/no tax registration number/i);
  });
});

describe('the plate and the plan cards', () => {
  it('draws the trial as a span of days, matching the server count', () => {
    // 1 Nov to 22 Nov is 21 days; the server says 12 of them are left. The rule
    // must show that, not a decorative bar of an invented length.
    expect(ownerHtml).toContain('role="progressbar"');
    expect(ownerHtml).toContain('aria-valuenow="12"');
    expect(ownerHtml).toContain('aria-valuemax="21"');
    expect(ownerHtml).toContain('12 of 21 days left');
  });

  it('lists what each plan switches on, from the approved entitlement map', () => {
    // Professional and Business import menus; Starter does not.
    expect(ownerHtml).toContain('Menus and dish editing');
    expect(ownerHtml.match(/Menu import/g)).toHaveLength(2);
  });

  it('marks the current plan and recommendation while keeping checkout gated', () => {
    const paid = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          state: {
            ...data().state!,
            plan: 'starter',
            planLabel: 'Starter',
            status: 'active',
            pricePaise: 99900,
            trial: { startedAt: null, endsAt: null, daysRemaining: 0, running: false },
            period: {
              startedAt: '2026-11-01T00:00:00Z',
              expiresAt: '2026-12-01T00:00:00Z',
              endsAt: null,
            },
          },
        })}
        outlet={null}
      />,
    );

    expect(paid).toContain('Current');
    expect(paid).toContain('Recommended');
    expect(paid).toContain('On this plan');
    expect(paid).toContain('Checkout unavailable');
    expect(paid).not.toContain('role="progressbar"');
  });
});

describe('selected plan handoff', () => {
  it('highlights a valid plan query target in the subscription screen', () => {
    const html = renderToStaticMarkup(
      <SubscriptionScreen data={data()} outlet={null} requestedPlan="business" />,
    );

    expect(html).toContain('>Selected<');
    expect(html).toContain('Business');
    expect(html).toContain('Checkout unavailable');
  });

  it('ignores an unknown plan query target', () => {
    const html = renderToStaticMarkup(
      <SubscriptionScreen data={data()} outlet={null} requestedPlan="enterprise" />,
    );

    expect(html).not.toContain('data-selected-plan="true"');
    expect(html).not.toContain('>Selected<');
  });
});

describe('a paid account with no payment provider', () => {
  it('does not claim a trial is running just because it cannot take a payment', () => {
    const paid = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          state: {
            ...data().state!,
            plan: 'professional',
            planLabel: 'Professional',
            status: 'active',
            trial: { startedAt: null, endsAt: null, daysRemaining: 0, running: false },
            period: {
              startedAt: '2026-11-01T00:00:00Z',
              expiresAt: '2026-12-01T00:00:00Z',
              endsAt: null,
            },
          },
        })}
        outlet={null}
      />,
    );

    expect(paid).not.toContain(PROVIDER_UNAVAILABLE_MESSAGE);
    expect(paid).toContain('a plan cannot be changed or paid for from this page');
  });
});

describe('the account facts beside the plate', () => {
  it('speaks a payment status in words, not the database enum', () => {
    const withPayments = renderToStaticMarkup(
      <SubscriptionScreen
        data={data({
          payments: [
            {
              id: 'p1',
              amountPaise: 199900,
              planLabel: 'Professional',
              plan: 'professional',
              currency: 'INR',
              provider: 'cashfree',
              providerReference: 'ad_payment_1',
              paidAt: '2026-11-01T09:12:00Z',
              periodStart: '2026-11-01T00:00:00Z',
              periodEnd: '2026-12-01T00:00:00Z',
              failureReason: null,
              status: 'succeeded',
              receiptId: 'r1',
              receipt: 'AD-0001',
            },
            {
              id: 'p2',
              amountPaise: 199900,
              planLabel: 'Professional',
              plan: 'professional',
              currency: 'INR',
              provider: 'cashfree',
              providerReference: null,
              paidAt: '2026-10-01T09:12:00Z',
              periodStart: null,
              periodEnd: null,
              failureReason: 'The bank declined the charge.',
              status: 'failed',
              receiptId: null,
              receipt: null,
            },
          ],
        })}
        outlet={null}
      />,
    );
    expect(withPayments).toContain('>Paid<');
    expect(withPayments).toContain('>Failed<');
    expect(withPayments).not.toContain('succeeded');
  });

  it('gauges outlet usage against the plan limit, and links to where outlets are added', () => {
    expect(ownerHtml).toContain('role="meter"');
    expect(ownerHtml).toContain('aria-valuenow="1"');
    expect(ownerHtml).toContain('aria-valuemax="4"');
    expect(ownerHtml).toContain('3 more can be added on this plan');
    expect(ownerHtml).toContain('href="/dashboard/settings"');
  });

  it('offers in-page navigation to every part of the page it actually renders', () => {
    for (const id of ['overview', 'plans', 'payments', 'history', 'ending']) {
      expect(ownerHtml).toContain(`href="#${id}"`);
      expect(ownerHtml).toContain(`id="${id}"`);
    }
  });
});
