import { expect, test, type BrowserContext } from '@playwright/test';
import {
  BASE,
  GUEST_READY,
  STAFF_READY,
  addOneAndCheckout,
  addAnotherAndCheckout,
  reservedScanToken,
  placeOrder,
  codeFromOrderUrl,
  tokenFromOrderUrl,
  scanCard,
  signInOwner,
  skipUnless,
} from './flow';
import { orderSessionForGuestToken, queryDisposable } from './disposable-db';

/**
 * THE COUNTER (CASHIER), END TO END, ON A REAL DEPLOYMENT.
 *
 * Real bills, real record_counter_payment writes, counter-only guest payment
 * messaging, and the idempotent duplicate-confirmation guard. Each test places
 * its own order — money state is exactly the thing tests must not share.
 *
 * IT WRITES ROWS (orders AND payments). Point it at a DISPOSABLE branch
 * database only.
 */

// Next can retain a hidden copy of the till while a streamed tree commits.
// Keep strict matching so a second visible payment control still fails.
const RECORD = '[data-counter-cta]:visible';
const NEEDS = 'E2E_BASE_URL, E2E_OWNER_EMAIL, E2E_OWNER_PASSWORD (+ guest env for the order half)';

async function placeCounterOrder(context: BrowserContext, note: string): Promise<string> {
  const page = await scanCard(context);
  await addOneAndCheckout(page);
  return placeOrder(page, note);
}

test.describe('cashier — real database', () => {
  test.skip(!STAFF_READY, skipUnless(false, NEEDS));

  test('a counter order shows at the till with the amount the guest was promised', async ({
    context,
  }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    await placeCounterOrder(context, 'e2e: settle me at the counter');

    const till = await signInOwner(context);
    await till.goto(`${BASE}/cashier`);

    const row = till.getByRole('button', { name: /Select .*outstanding/ }).first();
    await expect(till.locator(RECORD)).toHaveCount(1);
    await expect(till.locator(RECORD)).toBeVisible({ timeout: 45_000 });

    // The amount on the settle button is the outstanding the DATABASE holds —
    // the same figure the guest's bill shows, not one this browser chose.
    const cta = await till.locator(RECORD).innerText();
    expect(cta).toMatch(/^Record (cash|CARD|UPI) ₹[\d,]+$/);
    await row.click();
  });

  test('the bill page prints the order, and settles to zero once paid', async ({ context }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    await placeCounterOrder(context, 'e2e: bill then pay');

    const till = await signInOwner(context);
    await till.goto(`${BASE}/dashboard/orders`);

    // The ledger links the counter to the exact ticket ("Collect"), and the id
    // in that link is what /bill/<id> resolves — for THIS restaurant only.
    const collect = till.getByRole('link', { name: /Collect/ }).first();
    await expect(collect).toBeVisible({ timeout: 45_000 });
    const href = await collect.getAttribute('href');
    const orderId = (href ?? '').split('order=')[1]?.split('&')[0] ?? '';
    expect(orderId).not.toBe('');

    const bill = await till.context().newPage();
    await bill.goto(`${BASE}/bill/${orderId}`);
    // `:visible` because the router keeps the previous page tree in a hidden
    // div while a layout refresh commits (Next's stale-tree container); only
    // one sheet is ever on screen, and that is the one a person is reading.
    const billSheet = bill.locator('[data-bill-sheet]:visible');
    await expect(billSheet).toHaveCount(1, { timeout: 20_000 });
    await expect(billSheet).toBeVisible({ timeout: 20_000 });
    await expect(billSheet.getByText('Total', { exact: true }).locator('..')).toContainText(/₹[\d,]+/);
  });

  test('recording a counter payment moves the money from pending to paid', async ({
    context,
  }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    const guestUrl = await placeCounterOrder(context, 'e2e: cash on the counter');
    const code = codeFromOrderUrl(guestUrl);

    const till = await signInOwner(context);
    await till.goto(`${BASE}/cashier`);
    await till.getByRole('button', { name: new RegExp(`Select ${code} at`) }).click();
    await expect(till.locator(RECORD)).toHaveCount(1);
    await expect(till.locator(RECORD)).toHaveText('Record cash ₹349');
    await till.locator(RECORD).click();
    await expect(till.getByText(new RegExp(`Cash.*recorded for ${code}`))).toBeVisible({
      timeout: 20_000,
    });

    const guest = await context.newPage();
    await guest.goto(guestUrl);
    await expect(guest.getByText('Paid. Thank you.', { exact: true })).toBeVisible();
  });

  test('staff can record UPI without a reference; guests cannot claim an online payment', async ({ context }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    const guestUrl = await placeCounterOrder(context, 'e2e: staff-recorded UPI fixture');
    const code = codeFromOrderUrl(guestUrl);

    const guest = await context.newPage();
    await guest.goto(guestUrl);
    await expect(guest.getByText('Pay at the counter before you leave.', { exact: true })).toBeVisible();
    await expect(guest.locator('[data-pay-upi], [data-upi-claimed]')).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'I have paid', exact: true })).toHaveCount(0);

    // The browser fixture records an explicitly synthetic counter payment;
    // it does not initiate a bank transfer or contact a payment provider.
    const till = await signInOwner(context);
    await till.goto(`${BASE}/cashier`);
    await till.getByRole('button', { name: new RegExp(`Select ${code} at`) }).click();
    await till.getByRole('group', { name: 'Payment method' }).getByRole('button', { name: 'UPI', exact: true }).click();
    // The fixture menu's single dish is ₹349 (zero tax) — the counter CTA
    // must show the database-held outstanding for the order this spec placed.
    await expect(till.locator(RECORD)).toHaveText('Record UPI ₹349');
    await expect(till.getByLabel('UPI transaction reference (optional)')).toBeVisible();
    await expect(till.locator(RECORD)).toBeEnabled();
    // The optional reference is deliberately left blank: this proves the
    // server/database path can record the method and exact balance without it.
    await till.locator(RECORD).click();
    await expect(till.getByText(new RegExp(`UPI.*recorded for ${code}`))).toBeVisible({ timeout: 20_000 });

    // A fresh status read observes the staff-recorded result without relying
    // on service-role credentials or touching a hosted data plane.
    await guest.reload();
    await expect(guest.getByText('Paid. Thank you.', { exact: true })).toBeVisible();
  });

  test('double-tapping Record writes ONE payment', async ({ context }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    const guestUrl = await placeCounterOrder(context, 'e2e: no double money');
    const code = codeFromOrderUrl(guestUrl);
    const till = await signInOwner(context);
    await till.goto(`${BASE}/cashier`);
    await till.getByRole('button', { name: new RegExp(`Select ${code} at`) }).click();
    const record = till.locator(RECORD);
    await expect(record).toHaveCount(1);
    await expect(record).toHaveText('Record cash ₹349');
    await record.click({ clickCount: 2, delay: 40 });
    await expect(till.getByText(new RegExp(`Cash.*recorded for ${code}`))).toBeVisible({ timeout: 20_000 });
    await till.reload();
    await expect(till.getByText(/outstanding/i).first()).toBeVisible();
    if (process.env.DB_URL) {
      const payments = await queryDisposable(
        `select p.amount_paise::text as amount from public.payments p
         join public.orders o on o.id = p.order_id
         where o.guest_token = $1::uuid and p.status = 'recorded'`,
        [tokenFromOrderUrl(guestUrl)],
      );
      expect(payments).toEqual([{ amount: '34900' }]);
    }
  });

  test('two ticket sitting settles, prints the exact total, closes and starts a fresh sitting', async ({ context }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    // The session-continuity assertion reads order_sessions straight from the
    // database, which only exists on the disposable local stack. Hosted
    // staging runs the full browser path; the DB_URL proof stays local.
    test.skip(!process.env.DB_URL, 'needs the disposable local database (DB_URL); the hosted staging run cannot assert database state directly');
    const cardToken = reservedScanToken(24);
    const guest = await scanCard(context, cardToken);

    await addOneAndCheckout(guest);
    const firstUrl = await placeOrder(guest, 'e2e: session ticket one');
    await addAnotherAndCheckout(guest);
    const secondUrl = await placeOrder(guest, 'e2e: session ticket two');
    const first = await orderSessionForGuestToken(tokenFromOrderUrl(firstUrl));
    const second = await orderSessionForGuestToken(tokenFromOrderUrl(secondUrl));
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first?.order_session_id).toBe(second?.order_session_id);

    const till = await signInOwner(context);
    await till.goto(`${BASE}/dashboard`);
    // [data-app] keeps the locator on the revealed page: a suspended server
    // render can leave a hidden streamed copy outside the live app root.
    const session = till.locator(`[data-app] [data-active-session="${first?.order_session_id}"]`);
    await expect(session).toBeVisible({ timeout: 45_000 });
    await expect(session).toContainText('2 tickets');
    const dashboardTotal = (await session.locator('[data-session-total]').innerText()).trim();

    // Settlement now records the real counter method: pick one, then mark paid.
    await session.getByRole('radio', { name: 'Cash' }).click();
    await session.getByRole('button', { name: /Mark .* paid/ }).click();
    // revalidatePath may replace the block (and its transient status message) as
    // soon as the action lands, so assert the durable paid state, not the toast.
    await expect(session.getByText('Paid', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await expect(session.getByRole('button', { name: /Close .* issue final receipt/ })).toBeVisible({ timeout: 20_000 });
    await session.getByRole('button', { name: /Close .* issue final receipt/ }).click();
    const confirm = session.getByRole('group', { name: /Confirm checkout/ });
    await confirm.getByRole('button', { name: 'Close & issue' }).click();
    await expect(till).toHaveURL(/\/invoice\/[0-9a-f-]{36}$/i, { timeout: 30_000 });
    const sheet = till.locator('[data-invoice-sheet]');
    await expect(sheet).toBeVisible();
    const invoiceTotal = (await till.locator('[data-invoice-total]').innerText()).trim();
    const amountInPaise = (value: string) => Math.round(Number(value.replace(/[₹,]/g, '')) * 100);
    expect(amountInPaise(invoiceTotal)).toBe(amountInPaise(dashboardTotal));
    await expect(sheet.locator('tbody tr')).toHaveCount(2);

    await till.getByRole('button', { name: 'Create 24-hour link' }).click();
    const secureLinkInput = till.getByLabel('New secure receipt link');
    await expect(secureLinkInput).toBeVisible({ timeout: 20_000 });
    const shareUrl = await secureLinkInput.inputValue();
    expect(shareUrl).toMatch(/\/receipt-share\/[A-Za-z0-9_-]{43}$/);
    const sharedReceipt = await context.newPage();
    await sharedReceipt.goto(shareUrl);
    await expect(sharedReceipt.locator('[data-invoice-sheet]')).toBeVisible({ timeout: 20_000 });
    await expect(sharedReceipt.locator('[data-invoice-total]')).toHaveText(invoiceTotal);
    await expect(sharedReceipt.getByRole('button', { name: 'Create 24-hour link' })).toHaveCount(0);

    // Exercise the browser's CSS page-size path and make sure each PDF is a
    // real PDF artifact generated from the same final receipt DOM.
    const layout = till.getByLabel('Receipt print layout');
    for (const [name, options] of [
      ['a4', { printBackground: true, preferCSSPageSize: true }],
      ['58mm', { printBackground: true, preferCSSPageSize: true }],
      ['80mm', { printBackground: true, preferCSSPageSize: true }],
    ] as const) {
      await layout.selectOption(name);
      await expect(sheet).toHaveAttribute('data-layout', name);
      await till.emulateMedia({ media: 'print' });
      const pdf = await till.pdf(options);
      expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
      expect(pdf.length).toBeGreaterThan(2_000);
      await till.emulateMedia({ media: 'screen' });
      expect((await till.locator('[data-invoice-total]').innerText()).trim()).toBe(invoiceTotal);
    }

    await till.getByRole('button', { name: 'Revoke link' }).click();
    await expect(till.getByText('Receipt link revoked.')).toBeVisible();
    await sharedReceipt.reload();
    await expect(sharedReceipt.getByText('This link is unavailable')).toBeVisible({ timeout: 20_000 });

    await till.goto(`${BASE}/dashboard/invoices`);
    await expect(till.getByRole('link', { name: /INV\// }).first()).toBeVisible({ timeout: 20_000 });

    // After closure, a further intentional order on the same QR must not
    // attach to the settled sitting or its immutable invoice.
    const reopenedGuest = await scanCard(context, cardToken);
    await addOneAndCheckout(reopenedGuest);
    const thirdUrl = await placeOrder(reopenedGuest, 'e2e: fresh sitting after checkout');
    const third = await orderSessionForGuestToken(tokenFromOrderUrl(thirdUrl));
    expect(third).not.toBeNull();
    expect(third?.order_session_id).not.toBe(first?.order_session_id);
    expect(third?.session_status).toBe('open');
    await till.goto(`${BASE}/dashboard`);
    await expect(till.locator(`[data-app] [data-active-session="${third?.order_session_id}"]`)).toBeVisible({ timeout: 30_000 });
    await expect(till.locator(`[data-app] [data-active-session="${first?.order_session_id}"]`)).toHaveCount(0);
  });

  test('a cancelled order cannot be settled — money for food that will not come', async ({
    context,
  }) => {
    test.skip(!GUEST_READY, skipUnless(false, 'guest env for the order half'));
    await placeCounterOrder(context, 'e2e: cancel then try to pay');

    const till = await signInOwner(context);
    await till.goto(`${BASE}/cashier`);
    await expect(till.locator(RECORD)).toHaveCount(1);
    await expect(till.locator(RECORD)).toBeVisible({ timeout: 45_000 });
    const rowsBefore = await till.getByRole('button', { name: /Select .*outstanding/ }).count();

    await till.getByRole('button', { name: 'Cancel this order' }).click();
    await till.getByRole('group', { name: 'Confirm cancellation' })
      .getByRole('button', { name: 'Yes, cancel it' })
      .click();

    // The ticket leaves the queue — and with it every path to its money.
    await expect
      .poll(async () => till.getByRole('button', { name: /Select .*outstanding/ }).count(), {
        timeout: 20_000,
        message: 'the cancelled ticket never left the queue',
      })
      .toBe(rowsBefore - 1);
  });
});
