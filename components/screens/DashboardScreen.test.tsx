import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/dashboard',
}));

import { Dashboard } from './DashboardScreen';
import { StaffShell } from '@/components/owner/StaffShell';

// The server action pulls in lib/supabase/admin, which imports the
// `server-only` marker package that Next provides at build time and vitest
// does not resolve. The action itself is not what these tests are about.
vi.mock('@/app/auth/actions', () => ({ signOutAction: async () => undefined }));
import type { DashboardScreenData } from '@/lib/db/dashboard-screen';

/**
 * The dashboard is the first screen an owner opens, and everything on it is
 * money. The bug worth never shipping again: `<Money>` used to format paise as
 * if they were rupees, so a live day of Rs 1,557.60 read as Rs 1,55,760 --
 * while the demo rows, which hold rupees, looked perfectly correct.
 */

function live(over: Partial<DashboardScreenData> = {}): DashboardScreenData {
  const orders: DashboardScreenData['orders'] = over.orders ?? [
    {
      id: 'o1',
      code: 'MA-1',
      table: 'T1',
      placedAt: '2026-10-21T10:00:00Z',
      paymentStatus: 'paid',
      prepStatus: 'served',
      totalPaise: 50_740,
    },
  ];
  return {
    restaurantName: 'maddi',
    timezone: 'Asia/Kolkata',
    tagline: null,
    stats: {
      ordersToday: 3,
      revenueTodayPaise: 155_760,
      averageTicketPaise: 51_920,
      openOrders: 1,
    },
    orders,
    pipelineRows: orders.map((order) => ({
      prepStatus: order.prepStatus,
      paymentStatus: order.paymentStatus,
    })),
    topItems: [{ name: 'koko', qty: 2, revenuePaise: 92_000 }],
    activeSessions: [],
    canMarkPaid: true,
    gstMode: 'off',
    hourlyPaise: [0, 0, 155_760],
    ...over,
  };
}

describe('Dashboard money', () => {
  it('divides live paise before printing, so a day is not shown a hundred times over', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);

    expect(html).toContain('₹1,557.60'); // 155,760 paise
    expect(html).not.toContain('₹1,55,760');
  });

  it('prints a live order total at the same scale as the stat cards', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    expect(html).toContain('₹507.40'); // 50,740 paise
  });

  it('converts the demo rows, which hold rupees, on the way in', () => {
    const html = renderToStaticMarkup(<Dashboard />);
    // Demo order A-1042 totals 776 rupees...
    expect(html).toContain('₹776');
    // ...and the top-item list holds 21,574 rupees. If it were read as paise
    // it would render as ₹216, which is the exact failure being guarded.
    expect(html).toContain('₹21,574');
    expect(html).not.toContain('₹216');
  });

  it('links Orders and Reports instead of rendering them as dead text', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    expect(html).toContain('href="/dashboard/orders"');
    expect(html).toContain('href="/dashboard/reports"');
  });

  it('badges the day with every paid order, not only the eight in the table', () => {
    const pipelineRows = Array.from({ length: 12 }, (_, i) => ({
      prepStatus: 'served',
      paymentStatus: i < 9 ? 'paid' : 'pending',
    }));

    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          stats: {
            ordersToday: 12,
            revenueTodayPaise: 600_000,
            averageTicketPaise: 50_000,
            openOrders: 3,
          },
          pipelineRows,
        })}
      />,
    );

    expect(html).toContain('9/12 paid');
    expect(html).not.toContain('1/12 paid');
  });
});

/**
 * The same screen with a restaurant that has not traded yet.
 *
 * Everything here is about the difference between "quiet" and "broken". A new
 * workspace reads zero in all four cards; that is the truth and it stays. What
 * must not happen is the page then saying something false -- claiming a trial
 * that has ended over a paid plan, or leaving four zeros on screen with no next
 * step at all.
 */

const EMPTY: DashboardScreenData = {
  restaurantName: 'Kings of Kings',
  timezone: 'Asia/Kolkata',
  tagline: 'North Indian, since 1998',
  stats: { ordersToday: 0, revenueTodayPaise: 0, averageTicketPaise: 0, openOrders: 0 },
  orders: [],
  pipelineRows: [],
  topItems: [],
  activeSessions: [],
  canMarkPaid: false,
  gstMode: 'off',
  hourlyPaise: [0, 0, 0],
  access: {
    plan: 'trial',
    status: 'trialing',
    trialEndsAt: '2026-11-01T00:00:00.000Z',
    daysRemaining: 4,
    canWrite: true,
    readOnly: false,
    features: [],
  },
};

describe('Dashboard, live and empty', () => {
  it('says there are no orders yet today instead of dressing up the silence', () => {
    const html = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    expect(html).toContain('No orders yet');
    expect(html).toContain('Nothing sold yet today');
    expect(html).not.toContain('fictional');
  });

  it('keeps the real zeros', () => {
    const html = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    expect(html).toContain('0 open · 0 today');
  });

  it('offers the next step rather than leaving four zeros on screen', () => {
    const html = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    expect(html).toContain('href="/dashboard/tables"');
  });

  it('prints the plan the workspace is actually on', () => {
    const trial = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    expect(trial).toContain('Free trial · 4 days left');
    expect(trial).toContain('during the trial');

    const paid = renderToStaticMarkup(
      <Dashboard
        data={{
          ...EMPTY,
          access: { ...EMPTY.access!, plan: 'professional', status: 'active', daysRemaining: 0 },
        }}
      />,
    );
    expect(paid).toContain('Professional');
    expect(paid).not.toMatch(/during the trial/);
  });

  it('keeps the Cashier dashboard free of billing details and subscription navigation', () => {
    const outlet = {
      outlets: [{ id: 'cashier-restaurant', name: 'Kings of Kings', role: 'cashier' }],
      activeId: 'cashier-restaurant',
    };
    const html = renderToStaticMarkup(
      <StaffShell outlet={outlet} signOut={false}>
        <Dashboard data={{ ...EMPTY, access: null }} outlet={outlet} />
      </StaffShell>,
    );

    // The component receives the same null billing projection as getDashboardScreenData
    // returns for a Cashier, and the real role-aware shell must not add an Owner link.
    expect(html).not.toContain('data-plan-line');
    expect(html).not.toContain('data-subscription-link');
    expect(html).not.toContain('href="/dashboard/subscription"');
    expect(html).not.toContain('href="/pricing"');
    expect(html).not.toContain('href="/dashboard/branding"');
    expect(html).toContain('Total Revenue');
    expect(html).toContain('href="/cashier"');
    expect(html).toContain('href="/dashboard/orders"');
  });

  it('tells a read-only workspace its data is still there', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={{
          ...EMPTY,
          access: {
            ...EMPTY.access!,
            status: 'expired',
            readOnly: true,
            canWrite: false,
            daysRemaining: 0,
          },
        }}
      />,
    );
    expect(html).toContain('read-only');
    expect(html).toMatch(/nothing has been deleted/i);
  });

  it('explains an empty chart instead of drawing a flat line', () => {
    const html = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    expect(html).toContain('No settled payments yet today');
  });

  it('does not print the plan line on a signed-out screen', () => {
    const html = renderToStaticMarkup(<Dashboard data={{ ...EMPTY, blocked: 'signed-out' }} />);
    expect(html).not.toMatch(/during the trial/);
    expect(html).not.toContain('data-plan-line');
  });
});

/**
 * The chart used to be a fixed 520px squiggle with no axis and no reading --
 * and on a phone it hung out of its card. These pin the three things that
 * turned it into information: it fits the card, it names the busy hour, and a
 * day with no money does not answer a question nobody asked.
 */
describe('Dashboard revenue chart', () => {
  it('names the busiest hour and what it took', () => {
    // Hour 19 is 7-8 pm in the restaurant's zone.
    const html = renderToStaticMarkup(<Dashboard data={live({ hourlyPaise: [0, 10_000, 84_500, 20_000] })} />);

    expect(html).toContain('Busiest hour');
    expect(html).toContain('2–3 am'); // bucket 2, from the hour label table
    expect(html).toContain('₹845'); // 84,500 paise
    // The axis is two ticks, the first and the last hour of trading so far --
    // not a sentence about "every hour to".
    expect(html).toContain('12 am');
    expect(html).toContain('3 am');
    expect(html).not.toContain('Every hour to');
  });

  it('dots the peak and scales with the card instead of a fixed pixel width', () => {
    const html = renderToStaticMarkup(<Dashboard data={live({ hourlyPaise: [0, 10_000, 84_500] })} />);

    expect(html).toContain('viewBox="0 0 520 120"');
    expect(html).toContain('w-full');
    expect(html).toContain('data-peak="true"');
  });

  it('does not name a busiest hour on a day with no settled payments', () => {
    const html = renderToStaticMarkup(<Dashboard data={live({ hourlyPaise: [0, 0, 0] })} />);

    expect(html).not.toContain('Busiest hour');
    expect(html).not.toContain('data-peak');
    expect(html).toContain('No settled payments yet today');
  });

  it('leaves the sample chart unlabelled, because it has no trading day behind it', () => {
    const html = renderToStaticMarkup(<Dashboard />);

    expect(html).toContain('Sample shape');
    expect(html).not.toContain('Busiest hour');
    expect(html).not.toContain('Every hour to');
  });
});

/**
 * The chart drew the shape of the day against its own minimum, so a stretch of
 * quiet hours that varied by two hundred rupees filled the whole card height
 * like a dinner rush. Money on an axis has to start at zero; that is the whole
 * difference between a picture and a reading.
 */
describe('Dashboard chart scale', () => {
  it('stands the line on zero rather than on the smallest hour', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={live({ hourlyPaise: [80_000, 82_000, 81_000] })} />,
    );

    expect(html).toContain('data-baseline="true"');
    expect(html).toContain('data-area="true"');
  });

  it('draws a quiet hour low, which is what the old scale could not do', () => {
    const flat = renderToStaticMarkup(
      <Dashboard data={live({ hourlyPaise: [80_000, 82_000, 81_000] })} />,
    );
    const dying = renderToStaticMarkup(
      <Dashboard data={live({ hourlyPaise: [80_000, 82_000, 1_000] })} />,
    );

    // 80,000 of a 82,000 maximum is 97.5% of the height; 1,000 is 1.2%.
    const yOf = (html: string, i: number) => {
      const pts = html.match(/<polyline points="([^"]+)"/)?.[1] ?? '';
      const pair = pts.split(' ')[i] ?? '';
      return Number(pair.split(',')[1]);
    };
    expect(yOf(flat, 1)).toBeLessThan(10);
    expect(yOf(dying, 1)).toBeLessThan(10);
    // ...and the quiet hour sits near the floor in the second chart only.
    expect(yOf(flat, 2)).toBeLessThan(10);
    expect(yOf(dying, 2)).toBeGreaterThan(110);
  });

  it('labels the value scale so the height of the line reads as money', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={live({ hourlyPaise: [0, 10_000, 84_500] })} />,
    );

    const from = html.indexOf('data-chart-scale');
    expect(from).toBeGreaterThan(-1);
    const scale = html.slice(from, html.indexOf('</div>', from));
    // Top of the axis is the day's peak and the floor is zero: the two numbers
    // every point between them is drawn against.
    expect(scale).toContain('₹845');
    expect(scale).toContain('₹0');
  });

  it('leaves the sample shape without a money axis, since its numbers are invented', () => {
    const html = renderToStaticMarkup(<Dashboard />);

    expect(html).not.toContain('data-chart-scale');
  });
});

/**
 * The top KPI row presents four balanced cards leading with Total Revenue,
 * followed by Total Orders, Active Tables, and Average Ticket.
 */
describe('Dashboard, the figures', () => {
  it('leads with revenue ahead of orders, active tables, and average ticket', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    const rev = html.indexOf('Total Revenue');
    const ord = html.indexOf('Total Orders');
    const tbl = html.indexOf('Active Tables');
    const avg = html.indexOf('Average Ticket');
    expect(rev).toBeGreaterThan(-1);
    expect(rev).toBeLessThan(ord);
    expect(ord).toBeLessThan(tbl);
    expect(tbl).toBeLessThan(avg);
  });

  it('lays out all four KPI cards in the 4-column desktop row with revenue marked first', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);

    expect(html).toContain('data-hero="revenue"');
    expect(html).toContain('xl:grid-cols-4');
    expect(html.match(/class="dash-kpi-card"/g)).toHaveLength(4);
  });

  it('shows truthful live badges on each KPI card and stays calm on a zero day', () => {
    const busy = renderToStaticMarkup(<Dashboard data={live()} />);
    expect(busy).toContain('↑ 1 paid');
    expect(busy).toContain('1/3 paid');

    const quiet = renderToStaticMarkup(
      <Dashboard data={{ ...live(), orders: [], stats: { ordersToday: 0, revenueTodayPaise: 0, averageTicketPaise: 0, openOrders: 0 } }} />,
    );
    expect(quiet).toContain('— 0 paid');
    expect(quiet).toContain('— clear');
  });

  it('wires the hero CTA to the live restaurant menu slug and renders the dynamic QR stand', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={live({ restaurantName: 'The King', restaurantSlug: 'the-king' })} />,
    );
    expect(html).toContain('href="/menu?s=the-king"');
    expect(html).toContain('View Your Restaurant');
    expect(html).toContain('class="dash-qr-brand">The King</span>');
    expect(html).toContain('Scan to Order');
    expect(html).toContain('href="/dashboard/branding"');
    expect(html).toContain('Go to Branding Studio');
  });
});

/**
 * Three strips used to be drawn by hand with three radii, three paddings and
 * three ways of ending in a link.
 */
describe('Dashboard, the notices', () => {
  const strip = (html: string) => {
    const at = html.indexOf('data-plan-line');
    // To the next structural boundary, not a magic 700 characters: the strip
    // grew a status disc and the fixed window stopped reaching "Free trial".
    const end = html.indexOf('aria-label="Today at a glance"', at);
    return at < 0 ? '' : html.slice(at, end < 0 ? undefined : end);
  };

  it('draws the plan line as the same strip as everything else', () => {
    const html = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    const plan = strip(html);
    expect(plan).toContain('rounded-[var(--p-r-block)]');
    expect(plan).toContain('Free trial');
  });

  it('says a read-only workspace is read-only, in the due tone', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={{ ...EMPTY, access: { ...EMPTY.access!, status: 'expired', readOnly: true, canWrite: false } }} />,
    );
    expect(html).toContain('--p-due)_24%');
  });

  it('keeps the preview notice for a workspace with no database', () => {
    const html = renderToStaticMarkup(<Dashboard />);
    expect(html).toContain('Preview mode');
    expect(html).toContain('fictional');
  });
});

/**
 * "Top items" was a list of numbers with no scale: three dishes ranked, and no
 * way to see whether the first outsold the third by one or by a hundred.
 */
describe('Dashboard, top items', () => {
  it('scales each bar against the best seller', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          topItems: [
            { name: 'A', qty: 10, revenuePaise: 100_000 },
            { name: 'B', qty: 5, revenuePaise: 50_000 },
          ],
        })}
      />,
    );

    expect(html).toContain('width:100%');
    expect(html).toContain('width:50%');
  });

  it('leaves the bars out when nothing sold', () => {
    const html = renderToStaticMarkup(<Dashboard data={EMPTY} />);
    expect(html).not.toContain('width:100%');
  });
});

/**
 * The closing paragraph repeated the open-order count a third time and then
 * explained the restaurant clock to a screen that says so under its title.
 */
describe('Dashboard, what it does not repeat', () => {
  it('prints the open count once in the panel and once in the card', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    expect(html.match(/1 open/g) ?? []).toHaveLength(1);
  });

  it('does not tag the chart Live when the page already says it', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    const panel = html.slice(html.indexOf('Revenue today', html.indexOf('data-chart') - 900));
    expect(panel).not.toContain('>Live<');
  });

  it('gives the orders panel a clear pill action linking to the full ledger', () => {
    const html = renderToStaticMarkup(<Dashboard data={live()} />);
    const at = html.indexOf('View All');
    const opening = html.slice(html.lastIndexOf('<a', at), at + 20);
    expect(opening).toContain('href="/dashboard/orders"');
    expect(opening).toContain('dash-view-all');
  });
});

describe('Dashboard active table sessions', () => {
  const session = {
    id: 'session-1',
    table: 'T6',
    openedAt: '2026-11-07T10:00:00.000Z',
    orderCount: 2,
    orderCodes: ['A-1001', 'A-1002'],
    items: [
      { ticketCode: 'A-1001', name: 'Paneer Tikka', quantity: 2, variant: 'Half', addons: ['Extra mint'] },
      { ticketCode: 'A-1002', name: 'Butter Naan', quantity: 1, variant: null, addons: [] },
    ],
    totalPaise: 42000,
    paidPaise: 10000,
    outstandingPaise: 32000,
    paidAt: null,
  };

  it('shows one table card with the consolidated balance and a single mark-paid tick', () => {
    const html = renderToStaticMarkup(<Dashboard data={live({ activeSessions: [session] })} />);
    expect(html).toContain('aria-label="Active table sessions"');
    expect(html).toContain('T6');
    expect(html).toContain('A-1001, A-1002');
    expect(html).toContain('Session session-1');
    expect(html).toContain('2 × Paneer Tikka');
    expect(html).toContain('Half · Extra mint');
    expect(html).toContain('Butter Naan');
    expect(html).toContain('Session total');
    expect(html).toContain('Outstanding');
    expect(html).toContain('data-mark-session-paid="session-1"');
    expect(html).toContain('Mark T6 paid');
    expect(html).toContain('Settle the outstanding balance before closing this table.');
    expect(html).not.toContain('data-checkout-session="session-1"');
    // Since the method-aware settlement, the card asks how the guest actually
    // paid instead of settling with a generic manual marker.
    expect(html).toContain('aria-label="How did the T6 guest pay?"');
    expect(html).toContain('data-mark-method="cash"');
    expect(html).toContain('data-mark-method="upi"');
  });

  it('does not expose a write action when the role or trial gate cannot write', () => {
    const html = renderToStaticMarkup(
      <Dashboard data={live({ activeSessions: [session], canMarkPaid: false })} />,
    );
    expect(html).toContain('T6');
    expect(html).not.toContain('data-mark-session-paid');
  });

  it('shows settled status and timestamp without offering another payment tick', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          activeSessions: [{ ...session, paidPaise: 42000, outstandingPaise: 0, paidAt: '2026-11-07T10:42:00Z' }],
        })}
      />,
    );
    expect(html).toContain('>Paid<');
    expect(html).toContain('Paid 4:12 pm');
    expect(html).not.toContain('data-mark-session-paid');
    expect(html).toContain('data-checkout-session="session-1"');
  });

  it('surfaces delayed or unacknowledged orders in the Order reliability & delays panel', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          orderHealth: {
            totalChecked: 2,
            flaggedCount: 1,
            delayedCount: 1,
            unacknowledgedCount: 0,
            criticalCount: 1,
            flaggedOrders: [
              {
                orderId: 'ord-late-1',
                code: 'MA-901',
                tableLabel: 'T4',
                prepStatus: 'new',
                needsAttention: true,
                isDelayed: true,
                severity: 'critical',
                elapsedMinutes: 22,
                stageElapsedMinutes: 22,
                reasons: [{ kind: 'kitchen_stall_new', severity: 'critical', label: 'Waiting to start · 22m' }],
                summary: 'Waiting to start · 22m',
              },
            ],
          },
        })}
      />,
    );
    expect(html).toContain('Order reliability &amp; delays');
    expect(html).toContain('MA-901');
    expect(html).toContain('Waiting to start · 22m');
    expect(html).toContain('/dashboard/orders?status=delayed');
    expect(html).toContain('/bill/ord-late-1');
  });
});

describe('Dashboard kitchen pipeline', () => {
  it('counts every ticket into one stage, and the four stages add up to the day', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          orders: [
            { id: 'o1', code: 'MA-1', table: 'T1', placedAt: '2026-10-21T10:00:00Z', paymentStatus: 'pending', prepStatus: 'new', totalPaise: 1000 },
            { id: 'o2', code: 'MA-2', table: 'T2', placedAt: '2026-10-21T10:05:00Z', paymentStatus: 'paid', prepStatus: 'preparing', totalPaise: 2000 },
            { id: 'o3', code: 'MA-3', table: 'T3', placedAt: '2026-10-21T10:10:00Z', paymentStatus: 'paid', prepStatus: 'ready', totalPaise: 3000 },
            { id: 'o4', code: 'MA-4', table: 'T4', placedAt: '2026-10-21T10:15:00Z', paymentStatus: 'paid', prepStatus: 'served', totalPaise: 4000 },
          ],
        })}
      />,
    );
    expect(html).toContain('Kitchen pipeline');
    expect(html).toContain('3 tickets still open');
    // Every stage is drawn once per ticket that sits in it, and the legend
    // carries the same number the bar's width is built from.
    for (const stage of ['new', 'preparing', 'ready', 'served']) {
      expect(html, `${stage} segment`).toContain(`data-stage="${stage}"`);
    }
    expect(html).toContain('Served');
    expect(html).toContain('>1</span>');
  });

  it('stays off a day with no tickets, because an empty bar is not a quiet day', () => {
    const html = renderToStaticMarkup(<Dashboard data={live({ orders: [] })} />);
    expect(html).not.toContain('Kitchen pipeline');
  });

  it('draws the demo band from the same five rows the demo table lists', () => {
    const html = renderToStaticMarkup(<Dashboard data={null} />);
    expect(html).toContain('Kitchen pipeline');
    // The sample rows are New, Preparing, Ready, Served, Ready: four still
    // open, five tickets in all.
    expect(html).toContain('4 tickets still open');
    // Ready holds two of the five; the legend carries that number.
    expect(html).toContain('>2</span>');
  });

  it('does not present a counter-due bill as paid in the demo ledger', () => {
    const html = renderToStaticMarkup(<Dashboard data={null} />);
    // PaymentPill labels the pending state "Counter due"; the two unpaid
    // sample rows must carry it instead of the sage "Paid" pill.
    expect(html.match(/Counter due<\/span>/g)).toHaveLength(2);
  });
});

describe('Dashboard demo KPI consistency', () => {
  /*
   * Active Tables and the counter-due badge are derived directly from the
   * sample rows rather than hardcoded to zero, so the KPI row and the ledger
   * below it never disagree.
   */
  it('reads active tables and unpaid bills off the same rows the ledger lists', () => {
    const html = renderToStaticMarkup(<Dashboard data={null} />);
    const tblStart = html.indexOf('Active Tables');
    const tblSlice = html.slice(tblStart, tblStart + 400);
    // Five sample tickets, one already Served: four tables still seated, two due.
    expect(tblSlice).toContain('>4</span>');
    expect(tblSlice).toContain('2 due');
  });

  it('counts only open tickets in the demo "Recent orders" meta', () => {
    const html = renderToStaticMarkup(<Dashboard data={null} />);
    // Four open of the five listed -- the fifth row is marked Served.
    expect(html).toContain('4 open · 2 awaiting counter payment');
    expect(html).not.toContain('5 open');
  });

  it('renders item count when provided on a live order', () => {
    const html = renderToStaticMarkup(
      <Dashboard
        data={live({
          orders: [
            {
              id: 'o1',
              code: 'MA-1',
              table: 'T1',
              itemCount: 2,
              placedAt: '2026-10-21T10:00:00Z',
              paymentStatus: 'paid',
              prepStatus: 'served',
              totalPaise: 50_740,
            },
          ],
        })}
      />,
    );
    expect(html).toContain('2 items');
  });
});

it('distinguishes payment count from settled order count and shows exact method totals', () => {
  const html = renderToStaticMarkup(<Dashboard data={live({ collections: [
    { method: 'Cash', count: 1, amountPaise: 100000 },
    { method: 'UPI', count: 2, amountPaise: 55760 },
  ] })} />);
  expect(html).toContain('3 payments');
  expect(html).toContain('Before refunds');
  expect(html).toContain('₹557.60');
});
