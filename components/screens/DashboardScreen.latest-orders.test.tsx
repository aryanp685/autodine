import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { Dashboard } from './DashboardScreen';
import type { DashboardOrder, DashboardScreenData } from '@/lib/db/dashboard-screen';

/**
 * "Latest orders" is where an owner reads the day, so the reading has to end in
 * the place that fixes what it shows: the bill for a ticket, the counter for
 * money still owed. Both were plain text before, and the owner had to copy a
 * code into the Orders screen.
 */

function order(over: Partial<DashboardOrder> = {}): DashboardOrder {
  return {
    id: 'o1',
    code: 'MA-1',
    table: 'T1',
    placedAt: '2026-10-21T10:00:00Z',
    paymentStatus: 'paid',
    prepStatus: 'served',
    totalPaise: 50_740,
    ...over,
  };
}

function live(over: Partial<DashboardScreenData> = {}): DashboardScreenData {
  return {
    restaurantName: 'maddi',
    timezone: 'Asia/Kolkata',
    tagline: null,
    stats: { ordersToday: 1, revenueTodayPaise: 50_740, averageTicketPaise: 50_740, openOrders: 0 },
    orders: [order()],
    pipelineRows: [{ prepStatus: 'served', paymentStatus: 'paid' }],
    topItems: [],
    activeSessions: [],
    canMarkPaid: true,
    gstMode: 'off',
    hourlyPaise: [0],
    ...over,
  };
}

describe('Latest orders opens its ticket', () => {
  it('links the order code to that bill', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    expect(html).toContain('href="/bill/o1"');
    expect(html).toContain('open this bill');
  });

  it('offers the counter on the total of a ticket still owed', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={live({ orders: [order({ id: 'o2', code: 'MA-2', paymentStatus: 'pending' })] })} />,
    );
    expect(html).toContain('href="/cashier?order=o2"');
    expect(html).toContain('Collect');
    expect(html).toContain('payment for MA-2');
  });

  it('offers no collect action on a ticket already paid', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    expect(html).not.toContain('Collect');
    expect(html).not.toContain('/cashier?order=');
  });

  it('keeps the till link off a role that cannot take money, but leaves the bill', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          canMarkPaid: false,
          orders: [order({ paymentStatus: 'pending' })],
        })}
      />,
    );
    expect(html).toContain('href="/bill/o1"');
    expect(html).not.toContain('/cashier?order=');
  });

  it('gives a blocked account no link it cannot follow', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={live({ blocked: 'signed-out', orders: [order({ paymentStatus: 'pending' })] })} />,
    );
    expect(html).not.toContain('href="/bill/o1"');
    expect(html).not.toContain('/cashier?order=');
  });

  it('leaves the sample ledger unlinked, because its codes are not real tickets', () => {
    const html = renderToStaticMarkup(<Dashboard data={null} />);
    expect(html).not.toContain('href="/bill/');
    expect(html).not.toContain('/cashier?order=');
  });
});
