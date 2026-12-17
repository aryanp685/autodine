import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReportsScreen, everyNth } from './ReportsScreen';
import { demoReport, emptyPayload, resolveRange, zeroFillBuckets, type ReportsScreenData } from '@/lib/db/reports';

/**
 * The sales report.
 *
 * The thing worth pinning down is not the markup but the claim: BILLED and
 * COLLECTED are two separate figures and the screen never merges them into one
 * word called "revenue". An owner reading a single number would think a table
 * that has not paid yet has paid.
 */

const TZ = 'Asia/Kolkata';
const NOW = new Date('2026-10-21T12:30:00Z'); // 18:00 in the restaurant

function live(over: Partial<ReportsScreenData['report']> = {}): ReportsScreenData {
  const range = resolveRange('today', TZ, NOW);
  const report = { ...emptyPayload(), buckets: zeroFillBuckets(range, [], TZ, NOW), ...over };

  return {
    restaurantName: 'maddi',
    tagline: null,
    timezone: TZ,
    range,
    report,
    ordersTruncated: false,
  };
}

describe('ReportsScreen', () => {
  it('asks a signed-out visitor to sign in instead of showing fabricated takings', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={{
          ...live(),
          report: { ...emptyPayload(), buckets: zeroFillBuckets(resolveRange('today', TZ, NOW), [], TZ, NOW) },
          blocked: 'signed-out',
        }}
      />,
    );

    expect(html).toContain('Sign in');
    expect(html).not.toContain('Sample report');
  });

  it('labels a sample report as fictional rather than looking like real data', () => {
    const html = renderToStaticMarkup(<ReportsScreen />);
    expect(html).toContain('Sample report');
    expect(html).toContain('fictional sample data');
  });

  it('keeps billed and collected as two labelled figures, never one "revenue"', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          totals: {
            bills: 4,
            cancelled: 0,
            billedPaise: 200_000,
            taxPaise: 30_000,
            discountPaise: 0,
            collectedPaise: 50_000,
            refundedPaise: 0,
            unpaidPaise: 150_000,
            averageBillPaise: 50_000,
          },
        })}
      />,
    );

    expect(html).toContain('Sales');
    expect(html).toContain('Collected');
    expect(html).toContain('Outstanding');
    // ₹2,000.00 billed against ₹500.00 collected, rendered from paise.
    expect(html).toContain('₹2,000');
    expect(html).toContain('₹500');
    expect(html).toContain('₹1,500');
    expect(html.toLowerCase()).not.toContain('revenue today');
  });

  it('shows gross collections above 100% instead of silently clipping the displayed ratio', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          totals: {
            bills: 2,
            cancelled: 0,
            billedPaise: 10_000,
            taxPaise: 0,
            discountPaise: 0,
            collectedPaise: 12_000,
            refundedPaise: 0,
            unpaidPaise: 2_000,
            averageBillPaise: 5_000,
          },
        })}
      />,
    );

    expect(html).toContain('120% of');
    expect(html).toContain('Recorded payments exceed billed sales in this range');
  });

  it('marks a small collection overage as above 100% even when whole-percent rounding would show 100%', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          totals: {
            bills: 2,
            cancelled: 0,
            billedPaise: 10_000,
            taxPaise: 0,
            discountPaise: 0,
            collectedPaise: 10_010,
            refundedPaise: 0,
            unpaidPaise: 500,
            averageBillPaise: 5_000,
          },
        })}
      />,
    );

    expect(html).toContain('&gt;100% of');
    expect(html).toContain('Recorded payments exceed billed sales in this range');
  });

  it('says sales are empty without claiming the ledger and billing sections are empty', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={live()} />);
    expect(html).toContain('Nothing billed in this range yet');
    expect(html).toContain('No bills in this range');
    expect(html).toContain('cancelled orders and any invoices or payment records may still appear');
    expect(html).not.toContain('every block below is empty');
  });

  it('surfaces non-fatal failures in the billing and closing sections', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={{
          ...live(),
          warnings: ['GST summary, channel mix, and bill register are temporarily unavailable.'],
        }}
      />,
    );

    expect(html).toContain('Some report sections could not be loaded.');
    expect(html).toContain('refresh to retry the missing sections');
  });

  it('warns when the ledger list is shorter than the total order count', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={{
          ...live({ totals: { ...emptyPayload().totals, bills: 250 } }),
          ordersTruncated: true,
        }}
      />,
    );
    expect(html).toContain('sales totals cover all 250 billed orders');
  });

  it('counts cancelled rows when deciding whether the order ledger is truncated', () => {
    const orders = [
      {
        id: 'cancelled', code: 'MA-C', placedAt: NOW.toISOString(), prepStatus: 'cancelled',
        paymentStatus: 'failed', subtotalPaise: 0, discountPaise: 0, taxPaise: 0,
        totalPaise: 0, paidPaise: 0, refundedPaise: 0, tableLabel: 'T1',
      },
      {
        id: 'billed', code: 'MA-B', placedAt: NOW.toISOString(), prepStatus: 'served',
        paymentStatus: 'paid', subtotalPaise: 1_000, discountPaise: 0, taxPaise: 0,
        totalPaise: 1_000, paidPaise: 1_000, refundedPaise: 0, tableLabel: 'T2',
      },
    ];
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          orders,
          totals: { ...emptyPayload().totals, bills: 2, cancelled: 1, billedPaise: 2_000 },
        })}
      />,
    );

    expect(html).toContain('Showing the latest 2 of 3 orders');
    expect(html).toContain('sales totals cover all 2 billed orders');
  });

  it('links the exports to the CSV route with the requested range', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={live()} />);
    expect(html).toContain('/dashboard/reports/export?type=orders');
    expect(html).toContain('type=summary');
    expect(html).toContain('type=items');
  });

  it('offers the three ranges and marks the active one', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={live()} />);
    expect(html).toContain('Last 7 days');
    expect(html).toContain('Last 30 days');
    expect(html).toContain('aria-current');
  });

  it('shows a cancelled bill as cancelled, not as a kitchen ticket', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          orders: [
            {
              id: 'o1',
              code: 'MA-X',
              placedAt: '2026-10-21T10:00:00Z',
              prepStatus: 'cancelled',
              paymentStatus: 'pending',
              subtotalPaise: 9_000,
              discountPaise: 0,
              taxPaise: 1_620,
              totalPaise: 10_620,
              paidPaise: 0,
              refundedPaise: 0,
              tableLabel: 'T2',
            },
          ],
          totals: { ...emptyPayload().totals, bills: 1, cancelled: 1 },
        })}
      />,
    );

    expect(html).toContain('Cancelled');
    expect(html).toContain('excluded from every figure');
  });

  it('renders the demo report without throwing', () => {
    const html = renderToStaticMarkup(<ReportsScreen />);
    const range = resolveRange('7d', TZ, NOW);
    expect(demoReport(range, TZ, NOW).buckets).toHaveLength(7);
    expect(html).toContain('Top items');
  });
});

/**
 * Two things a 30-day range broke on a phone: thirty labels in one card, and
 * an "Outstanding" figure tinted green -- the colour this product uses for
 * "running right now" -- on the one number that means "collect this".
 */
describe('ReportsScreen, the chart axis and the outstanding card', () => {
  it('prints every axis label when there are few buckets', () => {
    expect([0, 1, 2].every((i) => everyNth(3, i))).toBe(true);
  });

  it('thins the axis on a month of bars instead of smearing thirty labels', () => {
    const printed = Array.from({ length: 30 }, (_, i) => everyNth(30, i)).filter(Boolean);
    expect(printed.length).toBeLessThan(12);
    expect(printed.length).toBeGreaterThan(3);
  });

  it('always labels the last bucket, so the axis does not appear to stop early', () => {
    expect(everyNth(30, 29)).toBe(true);
    expect(everyNth(45, 44)).toBe(true);
  });

  it('never prints the tick that would collide with the pinned last label', () => {
    // A 30-day axis printed 28 and 29 side by side as "03 Dec04 Dec".
    expect(everyNth(30, 28)).toBe(false);
    expect(everyNth(45, 43)).toBe(false);
    const printed = Array.from({ length: 30 }, (_, i) => i).filter((i) => everyNth(30, i));
    expect(printed[printed.length - 1]).toBe(29);
    expect(printed).not.toContain(28);
  });

  it('draws every bar even when it drops the label', () => {
    const range = resolveRange('30d', TZ, NOW);
    const buckets = zeroFillBuckets(
      range,
      range.bucket === 'hour' ? [] : [{ key: '2026-10-20 00:00', bills: 2, revenuePaise: 90_000 }],
      TZ,
      NOW,
    );
    const html = renderToStaticMarkup(<ReportsScreen data={live({ buckets })} />);

    expect(buckets.length).toBeGreaterThan(12);
    expect(html.match(/rounded-t-\[3px\]/g)?.length).toBe(buckets.length);
  });

  it('tints Outstanding as money to chase, not as something running', () => {
    const empty = emptyPayload();
    const report = {
      ...empty,
      totals: { ...empty.totals, billedPaise: 50_000, unpaidPaise: 20_000, bills: 1 },
      buckets: zeroFillBuckets(resolveRange('today', TZ, NOW), [], TZ, NOW),
    };
    const html = renderToStaticMarkup(<ReportsScreen data={live(report)} />);
    const card = html.slice(html.indexOf('Outstanding'));

    expect(card).toContain('Order total less recorded payments');
    // The owner surface has its own due colour now: --alert is the guest
    // flow's coral, and a coral wash on warm sand reads pink.
    expect(card.slice(0, 1200)).toContain('var(--p-due)');
  });
});

/**
 * THE REDESIGN
 *
 * The audit found the screen had never been laid out for the question it
 * answers. Four equal stat cards with no lead; a chart with no scale and no
 * accessible description; three hand-drawn note boxes; the same ranked list
 * written twice; and a date picker that loaded BLANK even when the page was
 * showing a custom range — so the control that set the window did not show the
 * window.
 */
describe('Reports, the redesign', () => {
  const BILLS = {
    bills: 8,
    cancelled: 1,
    billedPaise: 650_000,
    taxPaise: 99_000,
    discountPaise: 5_000,
    collectedPaise: 400_000,
    refundedPaise: 0,
    unpaidPaise: 250_000,
    averageBillPaise: 81_250,
  };

  function withBills(over: Partial<ReportsScreenData['report']> = {}) {
    return live({ totals: BILLS as never, ...over });
  }

  it('loads the date picker with the range the page is already showing', () => {
    // A custom range used to load with two empty fields: the owner could read
    // the span in the heading but not in the control that set it, and Apply on
    // an empty form submitted nothing (both fields are required).
    const range = resolveRange('custom', TZ, NOW, { from: '2026-10-01', to: '2026-10-15' });
    const html = renderToStaticMarkup(
      <ReportsScreen data={{ ...live(), range, report: { ...emptyPayload(), buckets: [] } }} />,
    );

    expect(html).toContain('name="from"');
    expect(html).toContain('value="2026-10-01"');
    expect(html).toContain('value="2026-10-15"');
  });

  it('marks the custom window as the active one rather than leaving nothing selected', () => {
    const range = resolveRange('custom', TZ, NOW, { from: '2026-10-01', to: '2026-10-15' });
    const html = renderToStaticMarkup(
      <ReportsScreen data={{ ...live(), range, report: { ...emptyPayload(), buckets: [] } }} />,
    );

    // A tag, not a fourth pill: "Custom" is the state of the two date fields,
    // not a destination someone can navigate to.
    expect(html).toContain('bg-[var(--p-accent-soft)]');
    expect(html).toContain('>Custom</span>');
  });

  it('gives the chart a scale and a description, not thirty silent rectangles', () => {
    const range = resolveRange('7d', TZ, NOW);
    const buckets = zeroFillBuckets(
      range,
      [{ key: '2026-10-21 00:00', bills: 5, revenuePaise: 410_000 }],
      TZ,
      NOW,
    );
    const html = renderToStaticMarkup(<ReportsScreen data={withBills({ buckets })} />);

    // The peak is stated in the panel head...
    expect(html).toContain('Peak ₹4,100');
    // ...and the whole chart is one image for a screen reader.
    expect(html).toMatch(/role="img" aria-label="Sales by (?:day|hour)[^"]*Busiest: [^"]*₹4,100/);
    // The bars themselves are decoration behind that one description.
    expect(html).toContain('aria-hidden="true" class="group');
  });

  it('leads with Sales, because it is the figure the screen is opened for', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={withBills()} />);
    const sales = html.slice(0, html.indexOf('Collected'));

    // The lead card is the only one on the row with the wash behind the figure.
    // It is a flat token now, not a radial blur: at card size a 160px soft
    // circle read as a smudge rather than as light.
    expect(sales).toContain('bg-[var(--p-accent-wash)]');
    // And the other three keep the same weight as each other.
    const rest = html.slice(html.indexOf('Collected'));
    expect(rest.slice(0, 4000)).not.toContain('bg-[var(--p-accent-wash)]');
  });

  it('says the range is empty once at the top, with a way out', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={live()} />);
    // `live()` has zero bills, so the page opens on an honest empty statement
    // instead of five dead blocks with no explanation.
    expect(html).toContain('Nothing billed in this range.');
    expect(html).toContain('Last 7 days');
  });

  it('names each window chip by its range key, not by its state', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={withBills()} />);
    // The chips are what the address bar is driven by; a state-only value
    // ("current"/"other") left nothing stable to address the 7-day chip with.
    expect(html).toContain('data-range="today"');
    expect(html).toContain('data-range="7d"');
    expect(html).toContain('data-range="30d"');
    expect(html).not.toContain('data-range="current"');
  });

  it('draws no note boxes by hand any more', () => {
    const html = renderToStaticMarkup(<ReportsScreen data={withBills()} />);
    expect(html).not.toContain('rounded-[12px] border border-hair bg-card px-4 py-3');
  });
});

describe('Reports, the sample range', () => {
  it('obeys the range in the URL instead of always showing seven days', () => {
    // The chips changed the address bar and nothing else in demo mode: a dead
    // control on a screen that is not allowed to have one.
    const month = resolveRange('30d', TZ, NOW);
    const html = renderToStaticMarkup(<ReportsScreen sampleRange={month} />);

    const bars = html.match(/rounded-t-\[3px\]/g) ?? [];
    expect(bars.length).toBe(month.bucket === 'hour' ? 24 : 30);
    expect(html).toContain('fictional sample data');
  });

  it('still calls the numbers fictional, whatever the window', () => {
    const html = renderToStaticMarkup(<ReportsScreen sampleRange={resolveRange('today', TZ, NOW)} />);
    expect(html).toContain('Database not configured.');
  });

  it('points Today at its own range, not at the default window', () => {
    // "Today" used to link to the bare URL, which resolves to seven days: the
    // chip was a dead control that always came back showing the same week.
    const html = renderToStaticMarkup(<ReportsScreen sampleRange={resolveRange('30d', TZ, NOW)} />);
    expect(html).toContain('href="/dashboard/reports?range=today"');
  });

  it('does not present multi-day sample totals as a single-day Z-report', () => {
    const html = renderToStaticMarkup(<ReportsScreen sampleRange={resolveRange('7d', TZ, NOW)} />);
    expect(html).not.toContain('Day-end Z-Report closing');
    expect(html).not.toContain('Expected cash drawer');
    expect(html).toContain('No sample Z-report is shown for a multi-day range');
    expect(html).toContain('GST tax summary');
    expect(html).toContain('60 bills · taxable');
    expect(html).toContain('Bill register');
    expect(html).toContain('derived from the fictional bills above');
  });

  it('shows a sample closing for a one-day window', () => {
    const html = renderToStaticMarkup(<ReportsScreen sampleRange={resolveRange('today', TZ, NOW)} />);
    expect(html).toContain('Day-end Z-Report closing');
    expect(html).toContain('Expected cash drawer');
  });
});

describe('Reports, the sample window in the past', () => {
  it('draws sample trade inside a custom window that has already ended', () => {
    // The sample bills are placed relative to `now`. Fed the wall clock, a
    // custom window in the past drew an empty chart -- the sample claiming no
    // trade on the days it had itself invented.
    const past = resolveRange('custom', TZ, NOW, { from: '2026-10-01', to: '2026-10-10' });
    const html = renderToStaticMarkup(<ReportsScreen sampleRange={past} />);

    expect(html.match(/rounded-t-\[3px\]/g)?.length).toBe(10);
    expect(html).not.toContain('Nothing billed in this range yet');
  });

  it('renders Billing Spec v2.0 Day-end Z-Report, GST summary, channel mix, and bill register', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={{
          ...live(),
          dayClosing: {
            businessDate: '2026-10-21',
            timezone: TZ,
            grossSalesPaise: 500_000,
            discountPaise: 25_000,
            chargesPaise: 15_000,
            taxPaise: 23_333,
            netBilledPaise: 490_000,
            cashCollectedPaise: 120_000,
            upiCollectedPaise: 250_000,
            cardCollectedPaise: 100_000,
            otherCollectedPaise: 0,
            cashRefundedPaise: 20_000,
            totalRefundedPaise: 20_000,
            expectedCashDrawerPaise: 100_000,
            issuedInvoices: 14,
            voidedInvoices: 1,
            cancelledOrders: 2,
            openUnpaidOrders: 3,
          },
          billingSummary: {
            gstSummary: [
              {
                mode: 'regular',
                rateBps: 500,
                bills: 14,
                taxablePaise: 466_667,
                cgstPaise: 11_667,
                sgstPaise: 11_666,
                totalPaise: 490_000,
              },
            ],
            channels: [
              { channel: 'dine_in', orders: 10, billedPaise: 350_000 },
              { channel: 'takeaway', orders: 4, billedPaise: 140_000 },
            ],
            adjustments: {
              discountPaise: 25_000,
              complimentaryCount: 1,
              serviceChargePaise: 10_000,
              packagingChargePaise: 5_000,
              deliveryChargePaise: 0,
              roundOffPaise: 0,
              refundedPaise: 20_000,
              voidedInvoices: 1,
              duplicateReprints: 2,
            },
            billRegister: [
              {
                id: 'inv-1',
                invoiceNumber: 'INV/26-27/000014',
                documentType: 'gst_tax_invoice',
                status: 'issued',
                issuedAt: '2026-10-21T12:00:00Z',
                tableLabel: 'T4',
                totalPaise: 42_000,
                taxPaise: 2_000,
                discountPaise: 0,
                printCount: 2,
              },
            ],
          },
        }}
      />,
    );

    expect(html).toContain('Day-end Z-Report closing');
    expect(html).toContain('Expected cash drawer');
    expect(html).toContain('GST tax summary');
    expect(html).toContain('Regular 5%');
    // The split is stated, not collapsed into one "CGST + SGST" sum: an owner
    // filing the return needs each half on its own line.
    expect(html).toContain('CGST ₹116.67');
    expect(html).toContain('SGST ₹116.66');
    expect(html).toContain('Channel mix');
    expect(html).toContain('Service charge');
    expect(html).toContain('Packaging charge');
    expect(html).toContain('Delivery charge');
    expect(html).toContain('Voided invoices');
    expect(html).toContain('orders use placement time');
    expect(html).toContain('recorded payments use recorded time');
    expect(html).toContain('refund rows use creation time');
    expect(html).toContain('refunds use payment-row creation time');
    expect(html).toContain('duplicate reprints use reprint time');
    expect(html).toContain('Duplicate reprints');
    expect(html).toContain('Bill register');
    expect(html).toContain('Copies logged');
    expect(html).toContain('lifetime audit records, not confirmation that paper printed');
    expect(html).toContain('INV/26-27/000014');
  });

  it('labels the database-capped bill register while keeping summary totals range-wide', () => {
    const data = live();
    data.billingSummary = {
      gstSummary: [],
      channels: [],
      adjustments: {
        discountPaise: 0,
        complimentaryCount: 0,
        serviceChargePaise: 0,
        packagingChargePaise: 0,
        deliveryChargePaise: 0,
        roundOffPaise: 0,
        refundedPaise: 0,
        voidedInvoices: 0,
        duplicateReprints: 0,
      },
      billRegister: Array.from({ length: 200 }, (_, index) => ({
        id: `invoice-${index}`,
        invoiceNumber: `INV-${index}`,
        documentType: 'receipt',
        status: 'issued',
        issuedAt: NOW.toISOString(),
        tableLabel: null,
        totalPaise: 100,
        taxPaise: 0,
        discountPaise: 0,
        printCount: 0,
      })),
    };

    const html = renderToStaticMarkup(<ReportsScreen data={data} />);

    expect(html).toContain('Latest 200 documents · summary totals cover the full range');
  });

  it('totals the ledger from every bill, not from the rows it happens to show', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          orders: [
            {
              id: 'o1',
              code: 'MA-X',
              placedAt: '2026-10-21T10:00:00Z',
              prepStatus: 'served',
              paymentStatus: 'paid',
              subtotalPaise: 9_000,
              discountPaise: 0,
              taxPaise: 1_620,
              totalPaise: 10_620,
              paidPaise: 10_620,
              refundedPaise: 0,
              tableLabel: 'T2',
            },
          ],
          totals: {
            ...emptyPayload().totals,
            bills: 40,
            billedPaise: 400_000,
            collectedPaise: 300_000,
            unpaidPaise: 100_000,
            averageBillPaise: 10_000,
          },
        })}
      />,
    );

    // The footer names the billed total separately from the capped order rows.
    expect(html).toContain('Sales totals for 40 billed orders');
    expect(html).toContain('1 of 40 total orders shown as rows');
    expect(html).toContain('₹4,000');
    expect(html).toContain('₹1,000');
  });

  it('computes item shares against all item-line sales, not billed totals', () => {
    const html = renderToStaticMarkup(
      <ReportsScreen
        data={live({
          topItems: [{ name: 'Paneer Tikka', qty: 12, revenuePaise: 60_000 }],
          categories: [{ name: 'All dishes', qty: 20, revenuePaise: 100_000 }],
          totals: {
            ...emptyPayload().totals,
            bills: 3,
            billedPaise: 120_000,
            averageBillPaise: 40_000,
          },
        })}
      />,
    );

    expect(html).toContain('Paneer Tikka');
    // ₹600 is 60% of ₹1,000 in line sales, not 50% of ₹1,200 billed.
    expect(html).toContain('Share of all item-line sales');
    expect(html).toContain('60%');
    expect(html).not.toContain('50%');
  });
});
