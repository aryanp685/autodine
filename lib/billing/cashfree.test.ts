import { describe, expect, it } from 'vitest';
import {
  CASHFREE_PROVIDER_ID,
  createCashfreeBillingProvider,
  parseCashfreeWebhookPayload,
  signCashfreeWebhookPayload,
  verifyCashfreeWebhookSignature,
} from './cashfree';
import { getBillingProvider } from './provider';
import { PLAN_PRICES } from './catalog';
import { validateBillingEvent } from './webhook';

const SECRET = 'cf-test-secret-0123456789abcdef';
const starter = PLAN_PRICES.find((p) => p.id === 'starter')!;

describe('Cashfree SaaS billing adapter (Rail B)', () => {
  it('fails closed when BILLING_PROVIDER=cashfree is missing credentials', () => {
    expect(getBillingProvider({ BILLING_PROVIDER: CASHFREE_PROVIDER_ID })).toBeNull();
    expect(
      getBillingProvider({
        BILLING_PROVIDER: CASHFREE_PROVIDER_ID,
        BILLING_API_KEY: 'cf_app_123',
      }),
    ).toBeNull();
    expect(
      createCashfreeBillingProvider({
        BILLING_PROVIDER: CASHFREE_PROVIDER_ID,
        BILLING_API_KEY: 'cf_app_123',
        BILLING_WEBHOOK_SECRET: 'too-short',
      }),
    ).toBeNull();
  });

  it('activates only when BILLING_PROVIDER=cashfree and valid credentials are configured', () => {
    const provider = getBillingProvider({
      BILLING_PROVIDER: CASHFREE_PROVIDER_ID,
      BILLING_API_KEY: 'cf_app_123',
      BILLING_WEBHOOK_SECRET: SECRET,
    });
    expect(provider).not.toBeNull();
    expect(provider?.name).toBe('cashfree');
    expect(provider?.mode).toBe('sandbox');
  });

  it('verifies Cashfree Base64 HMAC-SHA256 webhook signatures and rejects stale or tampered payloads', () => {
    const now = new Date('2026-11-20T12:00:00.000Z');
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      event_time: '2026-11-20T12:00:00Z',
      data: {
        order: {
          order_id: 'ad_maddi_1',
          order_amount: starter.rupees,
          order_currency: 'INR',
          order_tags: { restaurant_name: 'maddi', checkout_reference: 'ad_maddi_1', plan: 'starter', months: '1' },
        },
        payment: {
          cf_payment_id: 987654321,
          payment_amount: starter.rupees,
          payment_currency: 'INR',
          payment_time: '2026-11-20T12:00:00Z',
        },
      },
    });

    const { signature, timestamp } = signCashfreeWebhookPayload(rawBody, SECRET, now);

    expect(
      verifyCashfreeWebhookSignature({
        rawBody,
        headers: { 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp },
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: true });

    // Tampered body is refused
    expect(
      verifyCashfreeWebhookSignature({
        rawBody: rawBody.replace(String(starter.rupees), String(starter.rupees + 1)),
        headers: { 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp },
        secret: SECRET,
        now,
      }),
    ).toEqual({ ok: false, reason: 'bad-signature' });

    // Stale (>5 min) webhook is refused
    expect(
      verifyCashfreeWebhookSignature({
        rawBody,
        headers: { 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp },
        secret: SECRET,
        now: new Date(now.getTime() + 10 * 60_000),
      }),
    ).toEqual({ ok: false, reason: 'stale-timestamp' });

    const parsed = parseCashfreeWebhookPayload(JSON.parse(rawBody), rawBody);
    expect(parsed).toMatchObject({
      id: 'cf_pay_987654321',
      restaurantName: 'maddi',
      plan: 'starter',
      amountPaise: starter.paise,
      currency: 'INR',
      status: 'succeeded',
      occurredAt: '2026-11-20T12:00:00Z',
      checkoutReference: 'ad_maddi_1',
      reference: 'ad_maddi_1',
    });
    expect(validateBillingEvent(parsed!)).toEqual({ ok: true });
  });

  it('does not mistake a Cashfree payment id for the exact checkout reference', () => {
    const payload = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_amount: starter.rupees,
          order_currency: 'INR',
          order_tags: { restaurant_name: 'maddi', plan: 'starter', months: '1' },
        },
        payment: {
          cf_payment_id: 987654321,
          payment_amount: starter.rupees,
          payment_currency: 'INR',
        },
      },
    };
    const parsed = parseCashfreeWebhookPayload(payload, JSON.stringify(payload));

    expect(parsed?.checkoutReference).toBeNull();
    expect(parsed?.reference).toBe('cf_pay_987654321');
    expect(validateBillingEvent(parsed!)).toEqual({ ok: false, error: 'missing-checkout-reference' });
  });

  it('rejects a Cashfree event whose order id disagrees with the signed checkout tag', () => {
    const payload = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: 'ad_checkout_one',
          order_amount: starter.rupees,
          order_currency: 'INR',
          order_tags: {
            restaurant_name: 'maddi',
            checkout_reference: 'ad_checkout_two',
            plan: 'starter',
            months: '1',
          },
        },
        payment: { cf_payment_id: 987654322, payment_amount: starter.rupees, payment_currency: 'INR' },
      },
    };

    expect(parseCashfreeWebhookPayload(payload, JSON.stringify(payload))).toBeNull();
  });

  it('sends Cashfree an absolute return_url, because checkout leaves this site', async () => {
    const provider = createCashfreeBillingProvider({
      BILLING_PROVIDER: CASHFREE_PROVIDER_ID,
      CASHFREE_CLIENT_ID: 'cfapp123',
      BILLING_WEBHOOK_SECRET: SECRET,
    });
    expect(provider).not.toBeNull();

    const bodies: Array<Record<string, unknown>> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      return new Response(JSON.stringify({ payment_session_id: 'session_123', order_id: 'ad_checkout_test_1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const request = {
      accountId: 'saffron-and-smoke',
      checkoutReference: 'ad_checkout_test_1',
      plan: 'starter',
      months: 1,
      amountPaise: starter.paise,
      currency: 'INR',
      returnPath: '/dashboard/subscription/welcome/starter?checkout_reference=ad_checkout_test_1',
    } as const;

    try {
      await provider!.createCheckoutSession({ ...request, origin: 'https://new-alpha-five-43.vercel.app' });
      await provider!.createCheckoutSession(request);
    } finally {
      globalThis.fetch = originalFetch;
    }

    const returnUrl = (body: Record<string, unknown>) => (body.order_meta as { return_url: string }).return_url;
    const orderTags = bodies[0].order_tags as Record<string, unknown>;
    const customer = bodies[0].customer_details as Record<string, unknown>;
    expect(bodies[0].order_id).toBe('ad_checkout_test_1');
    expect(orderTags).toMatchObject({
      restaurant_name: 'saffron-and-smoke',
      checkout_reference: 'ad_checkout_test_1',
      plan: 'starter',
      months: '1',
    });
    expect(customer.customer_id).toBe('saffron-and-smoke');

    const returnPath = '/dashboard/subscription/welcome/starter?checkout_reference=ad_checkout_test_1';
    expect(returnUrl(bodies[0])).toBe(`https://new-alpha-five-43.vercel.app${returnPath}`);
    // The exact checkout reference survives the provider request, including
    // the no-origin path used by scripts and tests.
    expect(returnUrl(bodies[1])).toBe(returnPath);
  });

  it('opens the hosted checkout at /order/#session, never the payment-links /forms page', async () => {
    // /forms/<session> is Cashfree's payment-links page: a live buyer landed on
    // "Oops! Invalid form" because the session id is not a link id.
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ payment_session_id: 'session_abc', order_id: 'ad_checkout_test_2' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    const request = {
      accountId: 'saffron-and-smoke',
      checkoutReference: 'ad_checkout_test_2',
      plan: 'starter',
      months: 1,
      amountPaise: starter.paise,
      currency: 'INR',
      returnPath: '/dashboard/subscription',
    } as const;

    try {
      const live = createCashfreeBillingProvider({
        BILLING_PROVIDER: CASHFREE_PROVIDER_ID,
        CASHFREE_CLIENT_ID: 'cfapp123',
        CASHFREE_ENV: 'production',
        BILLING_WEBHOOK_SECRET: SECRET,
      })!;
      const sandbox = createCashfreeBillingProvider({
        BILLING_PROVIDER: CASHFREE_PROVIDER_ID,
        CASHFREE_CLIENT_ID: 'cfapp123',
        CASHFREE_ENV: 'sandbox',
        BILLING_WEBHOOK_SECRET: SECRET,
      })!;

      expect((await live.createCheckoutSession(request)).url).toBe(
        'https://payments.cashfree.com/order/#session_abc'
      );
      expect((await sandbox.createCheckoutSession(request)).url).toBe(
        'https://payments-test.cashfree.com/order/#session_abc'
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
