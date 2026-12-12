import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrdersScreen } from './OrdersScreen';
import { counterQueue } from '@/lib/demo-data';
import {
  demoReport,
  resolveRange,
  type ReportOrderRow,
} from '@/lib/db/reports';
import type { OrderLedgerRow, OrdersLedgerScreenData } from '@/lib/db/orders-ledger';

// The server action behind the bar pulls in the Supabase admin client, and the
// outlet switcher needs a router. Neither is what this screen is about.
vi.mock('@/app/auth/actions', () => ({ signOutAction: async () => undefined }));
vi.mock('@/app/orders/actions', () => ({
  toggleOrderKotHandoffAction: async ({ nextStatus }: { nextStatus: 'pending' | 'entered_in_pos' }) => ({
    ok: true,
    status: nextStatus,
    message: 'Saved.',
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined }),
  usePathname: () => '/dashboard/orders',
}));

/**
 * The order ledger.
 *
 * Two claims matter and both have been wrong in this product before: that the
 * rows on screen are the rows the money came from, and that a control which
 * looks like a link out actually leaves the page. The export is a route
 * handler answering with a file, so it has to be an anchor with `download` --
 * a <Link> would try to fetch a page that does not exist and then reload.
 */

const TZ = 'Asia/Kolkata';
const NOW = new Date('2026-10-21T12:30:00Z');

function order(over: Partial<ReportOrderRow> = {}): ReportOrderRow {
  return {
    id: 'o1',
    code: 'MA-1042',
    placedAt: '2026-10-21T10:00:00Z',
    tableLabel: 'T4',
    prepStatus: 'preparing',
    paymentStatus: 'pending',
    subtotalPaise: 80_000,
    discountPaise: 0,
    taxPaise: 4_000,
    totalPaise: 84_000,
    paidPaise: 0,
    refundedPaise: 0,
    ...over,
  };
}

function live(over: { orders?: OrderLedgerRow[] } = {}): OrdersLedgerScreenData {
  return {
    timezone: TZ,
    range: resolveRange('today', TZ, NOW),
    orders: over.orders ?? [order()],
    ordersTruncated: false,
    canViewBill: true,
    canViewFinance: true,
    canExport: true,
  };
}

function cashierData(): OrdersLedgerScreenData {
  return {
    ...live({
      orders: [
        {
          id: 'o1',
          code: 'MA-1042',
          placedAt: '2026-10-21T10:00:00Z',
          tableLabel: 'T4',
          prepStatus: 'preparing',
        },
      ],
    }),
    canViewBill: true,
    canViewFinance: false,
    canExport: false,
  };
}

describe('OrdersScreen', () => {
  it('says out loud that the rows are sample data when there is no database', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={null} />);

    expect(html).toContain('Sample ledger');
    expect(html).toContain('fictional sample data');
    // The demo rows are real-looking bills; they must not be dressed as live.
    expect(html).not.toContain('/bill/');
  });

  it('downloads the CSV instead of navigating away from the ledger', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);

    expect(html).toContain('/dashboard/reports/export?type=orders&amp;range=today');
    const exportTag = [...html.matchAll(/<a\b[^>]*>/g)]
      .map((match) => match[0])
      .find((tag) => tag.includes('/dashboard/reports/export'));
    expect(exportTag).toBeDefined();
    expect(exportTag).toContain('download');
  });

  it('keeps the cashier ledger read-only of finance data without breaking order navigation', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={cashierData()} />);

    expect(html).toContain('MA-1042');
    expect(html).toContain('href="/bill/o1"');
    expect(html).toContain('href="/cashier?order=o1"');
    expect(html).toContain('Open at counter');
    expect(html).not.toContain('Order CSV');
    expect(html).not.toContain('Total</th>');
    expect(html).not.toContain('Outstanding</th>');
    expect(html).not.toContain('Pending');
    expect(html).not.toContain('Settled');
    expect(html).not.toContain('₹');
  });

  it('does not send a waiter to the finance-only bill route', () => {
    const data = cashierData();
    data.canViewBill = false;
    data.orders = [order({ prepStatus: 'preparing' })];
    const html = renderToStaticMarkup(<OrdersScreen data={data} />);

    expect(html).toContain('MA-1042');
    expect(html).not.toContain('href="/bill/o1"');
    expect(html).toContain('href="/cashier?order=o1"');
  });

  it('does not offer a waiter counter link for a served ticket outside the active queue', () => {
    const data = cashierData();
    data.canViewBill = false;
    data.orders = [order({ prepStatus: 'served' })];
    const html = renderToStaticMarkup(<OrdersScreen data={data} />);

    expect(html).not.toContain('href="/bill/o1"');
    expect(html).not.toContain('href="/cashier?order=o1"');
  });

  it('ignores a stale cashier settled filter instead of inferring payment state', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={cashierData()} filter="settled" />);

    expect(html).toContain('1 order');
    expect(html).not.toContain('Settled');
  });

  it('keeps the range and the search when a filter is picked', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} filter="open" query="T4" />);

    // Filter chips carry the current range and query forward, so filtering
    // does not silently widen the window the person is looking at.
    expect(html).toContain('href="/dashboard/orders?status=settled&amp;q=T4"');
    expect(html).toContain('href="/dashboard/orders?range=7d&amp;status=open&amp;q=T4"');
  });

  it('marks the chosen filter as current, not only as a colour', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} filter="cancelled" />);

    expect(html).toContain('aria-current="true"');
  });

  it('counts what the header promises over the rows actually listed', () => {
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={live({
          orders: [
            order({ id: 'a', prepStatus: 'new' }),
            order({ id: 'b', prepStatus: 'cancelled' }),
            order({ id: 'c', prepStatus: 'served', paymentStatus: 'paid', paidPaise: 84_000 }),
          ],
        })}
      />,
    );

    // One open, one unsettled (the open one), and the cancelled bill is not
    // counted as money owed.
    expect(html).toContain('1 open · 1 not settled');
    expect(html).toContain('3 orders');
  });

  it('sends a signed-out visitor to sign in rather than showing a ledger', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={{ ...live(), blocked: 'signed-out' }} />);

    expect(html).not.toContain('Order CSV');
    expect(html).not.toContain('MA-1042');
  });

  it('links every live bill somewhere it can be settled', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);

    expect(html).toContain('href="/bill/o1"');
    expect(html).toContain('href="/cashier"');
  });

  it('explains an empty range instead of showing a blank table', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live({ orders: [] })} />);

    expect(html).toContain('No orders in this range.');
  });

  it('has no control that cannot be used', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={null} />);

    // Demo mode used to render buttons that did nothing. Nothing here may pose.
    expect(html).not.toContain('pg__miniBtn');
    for (const match of html.matchAll(/<button\b[^>]*>/g)) {
      expect(match[0]).toMatch(/type="submit"|type="button"|disabled/);
    }
  });

  it('gives a phone the same bill as a card, not a sideways scroll', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);

    // Both shapes are in the DOM and exactly one of them is displayed at any
    // width: a table with seven columns on a phone is a sideways scroll.
    expect(html).toMatch(/<table/);
    expect(html).toMatch(/<ul[^>]*lg:hidden/);
  });

  it('renders the sample report the demo range asks for', () => {
    // Guards the fallback: the demo rows come from demoReport(), and an empty
    // ledger on the marketing preview would read as a broken product.
    const sample = demoReport(resolveRange('7d', TZ, NOW), TZ);
    expect(sample.orders.length).toBeGreaterThan(0);
  });

  it('keeps a custom date range instead of flattening it to today', () => {
    // The range key used to be rewritten to 'today' whenever it was custom,
    // which lit the wrong chip and made Apply look like it had failed.
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={{ ...live(), range: { ...resolveRange('custom', TZ, NOW, { from: '2026-10-03', to: '2026-10-09' }) } }}
        customFrom="2026-10-03"
        customTo="2026-10-09"
      />,
    );

    expect(html).toContain('value="custom"');
    expect(html).toContain('value="2026-10-03"');
    expect(html).toContain('value="2026-10-09"');
    expect(html).toContain('Apply dates');
  });

  it('carries the custom dates through a filter and into the export', () => {
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={{ ...live(), range: resolveRange('custom', TZ, NOW, { from: '2026-10-03', to: '2026-10-09' }) }}
        customFrom="2026-10-03"
        customTo="2026-10-09"
        filter="settled"
      />,
    );

    // Filtering must not widen the window the person is looking at.
    expect(html).toContain('from=2026-10-03');
    expect(html).toContain('to=2026-10-09');
    // And the CSV covers the same dates the screen shows.
    expect(html).toContain('type=orders&amp;range=custom&amp;from=2026-10-03&amp;to=2026-10-09');
  });

  it('sends an unpaid bill to the counter on that ticket, not the queue in general', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);

    expect(html).toContain('/cashier?order=o1');
    expect(html).toContain('Collect');
    // The reference still opens the bill itself; both doors are real.
    expect(html).toContain('/bill/o1');
  });

  it('offers nothing to collect on a settled or cancelled bill', () => {
    const settled = renderToStaticMarkup(
      <OrdersScreen
        data={live({ orders: [order({ paymentStatus: 'paid', paidPaise: 84_000 })] })}
        filter="settled"
      />,
    );
    expect(settled).not.toContain('/cashier?order=');

    const cancelled = renderToStaticMarkup(
      <OrdersScreen data={live({ orders: [order({ prepStatus: 'cancelled' })] })} filter="cancelled" />,
    );
    expect(cancelled).not.toContain('/cashier?order=');
  });

  it('points a sample row only at a ticket the sample counter actually has', () => {
    // The sample ledger and the sample counter are the same six tickets, so a
    // Collect link has to land on one of them. A link built from a fictional
    // id would open some real table's bill at the counter in production.
    const html = renderToStaticMarkup(<OrdersScreen data={null} />);
    const targets = [...html.matchAll(/\/cashier\?order=([^"&]+)/g)].map((m) => decodeURIComponent(m[1]));

    expect(targets.length).toBeGreaterThan(0);
    for (const code of targets) {
      expect(counterQueue.map((ticket) => ticket.id)).toContain(code);
    }
  });
});

/**
 * The ledger after the 2026-10-24 pass. Three things were wrong with it as a
 * page, not as a table: the controls were four different shapes, a column
 * answered "—", and a filter that matched nothing left you with no way back.
 */
describe('OrdersScreen, the ledger as a page', () => {
  const three = () =>
    live({
      orders: [
        order({ id: 'a', prepStatus: 'new' }),
        order({ id: 'b', prepStatus: 'cancelled' }),
        order({ id: 'c', prepStatus: 'served', paymentStatus: 'paid', paidPaise: 84_000 }),
      ],
    });

  it('tells you how many rows each filter would show', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={three()} />);

    // All 3, Open 1 (the new one), Settled 1 (the served and paid one),
    // Cancelled 1. Every count comes from the array the table is drawn from.
    const chip = (label: string) => {
      const at = html.indexOf(`>${label}`);
      const from = html.lastIndexOf('<a', at);
      return html.slice(from, html.indexOf('</a>', at));
    };
    expect(chip('All')).toContain('>3<');
    expect(chip('Open')).toContain('>1<');
    expect(chip('Settled')).toContain('>1<');
    expect(chip('Cancelled')).toContain('>1<');
  });

  it('marks the chosen window as current, in the accent, as a filled pill', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={three()} />);
    // Scoped to the chip row: the rail has a group heading called "Today" too.
    const row = html.slice(html.indexOf('mb-3 flex flex-col gap-2'));
    const today = row.slice(0, row.indexOf('</a>'));

    expect(html).toContain('aria-current="true"');
    // Selected = the accent fill with the on-ink label; unselected = a tint.
    // The deep shade, so the 12.5px label clears 4.5:1 on white (5.2:1).
    expect(today).toContain('bg-[var(--p-accent-deep)]');
    expect(today).toContain('text-[var(--p-on-ink)]');
    expect(today).toContain('rounded-full');
  });

  it('keeps the custom dates behind a summary that opens without JavaScript', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={three()} />);

    expect(html).toContain('<details');
    expect(html).toContain('<summary');
    expect(html).toContain('Custom dates');
  });

  it('holds that summary open while a custom range is the one in force', () => {
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={{ ...live(), range: resolveRange('custom', TZ, NOW, { from: '2026-10-03', to: '2026-10-09' }) }}
        customFrom="2026-10-03"
        customTo="2026-10-09"
      />,
    );

    const details = html.slice(html.indexOf('<details'), html.indexOf('>', html.indexOf('<details')));
    expect(details).toContain('open');
    // And the chip says which days, rather than making you open it to find out.
    expect(html).toContain('2026-10-03 → 2026-10-09');
  });

  it('makes the 100-row window explicit and never describes its counts as range totals', () => {
    const data = { ...three(), ordersTruncated: true };
    const html = renderToStaticMarkup(
      <OrdersScreen data={data} filter="cancelled" query="T9" />,
    );

    expect(html).toContain('Only the most recent 100 orders are loaded for this date range.');
    expect(html).toContain('status counts');
    expect(html).toContain('No matches among the most recent 100 orders loaded.');
    expect(html).toContain('Show all 3 loaded orders');
  });

  it('answers the outstanding column in words, never with a dash', () => {
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={live({
          orders: [
            order({ id: 'paid', paymentStatus: 'paid', paidPaise: 84_000 }),
            order({ id: 'dead', prepStatus: 'cancelled' }),
          ],
        })}
      />,
    );

    expect(html).toContain('Settled');
    expect(html).toContain('Not collectable');
    expect(html).not.toContain('>—<');
  });

  it('gives an empty filter a way back to the full range', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={three()} filter="cancelled" query="T9" />);

    expect(html).toContain('No orders match this filter.');
    expect(html).toContain('Show all 3 in this range');
    expect(html).toContain('href="/dashboard/orders"');
  });

  it('narrows inside a tab, instead of ignoring the search box', () => {
    // The Cancelled branch of the row matcher returned before the query was
    // ever read, so searching on that tab did nothing.
    const html = renderToStaticMarkup(<OrdersScreen data={three()} filter="cancelled" query="T4" />);
    expect(html).toContain('1 order');

    const none = renderToStaticMarkup(<OrdersScreen data={three()} filter="cancelled" query="T9" />);
    expect(none).toContain('No orders match this filter.');
  });

  it('still says plainly when the range itself is empty', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live({ orders: [] })} filter="open" />);

    expect(html).toContain('No orders in this range.');
    // Nothing to go back to, so no invitation to go back to it.
    expect(html).not.toContain('Show all');
  });

  it('uses the same action geometry in the phone card as in the table', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);
    const collects = [...html.matchAll(/<a\b[^>]*>[\s\S]{0,40}Collect/g)].map((m) => m[0]);

    expect(collects.length).toBeGreaterThan(1);
    for (const tag of collects) {
      expect(tag).toContain('h-9 px-4');
      expect(tag).toContain('rounded-full');
    }
  });

  it('draws the sample-data note as the same strip as every other notice', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={null} />);
    const at = html.indexOf('fictional sample data');
    const from = html.lastIndexOf('<div', at);
    // The opening tag only: the status tag inside the strip is a pill, and a
    // pill inside a card is not the thing being tested.
    const opening = html.slice(from, html.indexOf('>', from) + 1);

    expect(opening).toContain('rounded-[var(--p-r-block)]');
    expect(opening).not.toContain('rounded-full');
  });

  it('shows Mode A KOT handoff status and toggles without disrupting the ledger', () => {
    const baseData = live({
      orders: [
        { ...order({ id: 'o-pending', code: 'MA-201', prepStatus: 'served' }), kotHandoffStatus: 'pending' },
        { ...order({ id: 'o-done', code: 'MA-202' }), kotHandoffStatus: 'entered_in_pos' },
      ],
    });
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={{ ...baseData, operatingMode: 'mode_a', posIntegrationName: 'Petpooja' }}
      />,
    );

    expect(html).toContain('Mode A · Alongside Petpooja');
    expect(html).toContain('Of the orders listed, 1 order still needs a POS handoff (pending or failed)');
    expect(html).not.toContain('active order');
    expect(html).toContain('POS handoff');
    expect(html).toContain('Awaiting POS entry');
    expect(html).toContain('Entered in POS');
    // The control is present in the desktop table and in the phone card.
    expect(html.match(/>Mark entered<\/button>/g) ?? []).toHaveLength(2);
    expect(html.match(/>Reset<\/button>/g) ?? []).toHaveLength(2);
  });

  it('counts served and failed handoffs, but excludes cancelled or already-sent orders', () => {
    const data = live({
      orders: [
        { ...order({ id: 'served-pending', prepStatus: 'served' }), kotHandoffStatus: 'pending' },
        { ...order({ id: 'failed', prepStatus: 'preparing' }), kotHandoffStatus: 'webhook_failed' },
        { ...order({ id: 'cancelled', prepStatus: 'cancelled' }), kotHandoffStatus: 'pending' },
        { ...order({ id: 'sent', prepStatus: 'served' }), kotHandoffStatus: 'webhook_sent' },
      ],
    });
    const html = renderToStaticMarkup(
      <OrdersScreen data={{ ...data, operatingMode: 'mode_a' }} />,
    );

    expect(html).toContain('Of the orders listed, 2 orders still need a POS handoff (pending or failed)');
    expect(html).not.toContain('active order');
  });

  it('supports filtering delayed/unacknowledged orders and highlights why they need attention', () => {
    const oldPlaced = new Date(Date.now() - 25 * 60_000).toISOString();
    const recentPlaced = new Date(Date.now() - 2 * 60_000).toISOString();
    const html = renderToStaticMarkup(
      <OrdersScreen
        filter="delayed"
        data={live({
          orders: [
            { ...order({ id: 'o-late', code: 'MA-901', prepStatus: 'new', placedAt: oldPlaced }) },
            { ...order({ id: 'o-ok', code: 'MA-902', prepStatus: 'new', placedAt: recentPlaced }) },
          ],
        })}
      />,
    );
    expect(html).toContain('Delayed / alerts');
    expect(html).toContain('MA-901');
    expect(html).toContain('Waiting to start');
    expect(html).not.toContain('MA-902');
  });

  it('measures the current kitchen stage from its status event, not generic order updates', () => {
    const now = Date.now();
    const placedAt = new Date(now - 90 * 60_000).toISOString();
    const stageChangedAt = new Date(now - 3 * 60_000).toISOString();
    const html = renderToStaticMarkup(
      <OrdersScreen
        filter="delayed"
        data={live({
          orders: [{ ...order({ id: 'recent-stage', prepStatus: 'preparing', placedAt }), stageChangedAt }],
        })}
      />,
    );

    // This order entered its current stage 3 minutes ago, even though it was
    // placed 90 minutes ago. POS handoff and payment updates cannot reset this clock.
    expect(html).toContain('No orders match this filter.');
    expect(html).not.toContain('Cooking slow');
  });

  it('names each stat with the number it shows, not only with its label', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);

    // The count is visible on the card, so it belongs in the link's name. An
    // aria-label that said only "In service" dropped it for anyone reading the
    // link by name -- axe's label-content-name-mismatch.
    expect(html).not.toContain('aria-label="In service"');
    expect(html).toContain('In service</span> <strong');
    expect(html).toContain('open orders</span>');
    expect(html).toContain('delayed or not yet acknowledged</span>');
    expect(html).toContain('settled at the counter</span>');
  });

  it('marks a cancelled ticket with a tint instead of dimming its text below 4.5:1', () => {
    const html = renderToStaticMarkup(
      <OrdersScreen
        data={live({ orders: [order({ id: 'c1', code: 'MA-777', prepStatus: 'cancelled' })] })}
      />,
    );

    expect(html).toContain('MA-777');
    expect(html).toContain('bg-paper-deep');
    // 0.55 opacity put the row's captions at 2.1:1 on paper.
    expect(html).not.toContain('opacity-55');
  });

  it('labels the status chip row so a phone announces what it filters', () => {
    const html = renderToStaticMarkup(<OrdersScreen data={live()} />);

    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Filter orders by status"');
  });
});
