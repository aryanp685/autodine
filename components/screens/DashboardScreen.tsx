import { rupeesToPaise } from '@/lib/money';
import type { OutletBar } from '@/lib/outlets';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { dashboardStats, recentOrders, restaurant, sparkline, topItems } from '@/lib/demo-data';
import { Money, PaymentPill, Sparkline } from '@/components/ui';
import { SignInPrompt } from '@/components/SignInPrompt';
import { ChartMotion } from '@/components/owner/ChartMotion';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { AutoRefresh } from '@/components/owner/AutoRefresh';
import {
  BtnLink,
  Empty,
  OwnerPage,
  Notice,
  Panel,
  Tag,
  TableWrap,
  SectionHead,
} from '@/components/owner/chrome';
import type { DashboardScreenData } from '@/lib/db/dashboard-screen';
import { MarkSessionPaidButton } from '@/components/owner/MarkSessionPaidButton';
import { CloseSessionButton } from '@/components/owner/CloseSessionButton';
import { accessSummary, planSentence } from '@/lib/access';
import {
  calendarLabelInZone,
  clockTimeInZone,
  hourInZone,
  hourLabel,
  hourRangeLabel,
  RESTAURANT_TIME_ZONE,
} from '@/lib/db/time';

/**
 * 'refunded' reads as paid here for the same reason it does on the kitchen
 * board: money did move, and badging it "payment failed" would tell the owner
 * a guest never paid when in fact they were paid back afterwards.
 */
function paymentState(status: string): 'paid' | 'pending' | 'failed' {
  if (status === 'pending') return 'pending';
  if (status === 'failed') return 'failed';
  return 'paid';
}

/** Anything unrecognised falls back to 'new' rather than rendering nothing. */
function prepState(status: string): 'new' | 'preparing' | 'ready' | 'served' {
  if (status === 'preparing' || status === 'ready' || status === 'served') return status;
  return 'new';
}

/** Sample row helper: "Counter due" is money still owed, never settled. */
function demoPaymentState(payment: string): 'paid' | 'pending' | 'failed' {
  return payment === 'Counter due' ? 'pending' : paymentState(payment);
}

/** Sample item counts paired strictly with demo preview orders in lib/demo-data.ts. */
const DEMO_ORDER_ITEM_COUNTS: Record<string, number> = {
  'A-1042': 3,
  'A-1041': 5,
  'A-1040': 3,
  'A-1039': 2,
  'A-1038': 3,
};

/**
 * Build a smooth cubic wave path from an optional data series for the subtle
 * bottom accent inside each KPI card. Keeps flat/zero days calm near the floor.
 */
function kpiWavePaths(
  series: number[] | null,
  fallback: number[],
): { stroke: string; fill: string } {
  const width = 260;
  const height = 44;
  const hasReal = Boolean(series && series.length >= 2 && series.some((v) => v > 0));
  const raw = hasReal && series ? series : fallback;
  const max = Math.max(...raw, 1);

  const pts = raw.map((val, idx) => {
    const x = raw.length === 1 ? 0 : (idx / (raw.length - 1)) * width;
    const norm = hasReal ? val / max : val / 100;
    const y = height - 6 - norm * (hasReal ? 26 : 18);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  if (pts.length < 2) {
    return {
      stroke: `M 0 ${height - 8} L ${width} ${height - 8}`,
      fill: `M 0 ${height - 8} L ${width} ${height - 8} L ${width} ${height} L 0 ${height} Z`,
    };
  }

  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cx = Number(((prev.x + curr.x) / 2).toFixed(1));
    d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  const fill = `${d} L ${width} ${height} L 0 ${height} Z`;
  return { stroke: d, fill };
}

/** Deterministic decorative QR matrix for the hero tabletop stand mockup. */
const QR_GRID_SIZE = 21;
const QR_FINDER_CELLS = (r: number, c: number): boolean | null => {
  const inBox = (br: number, bc: number) => {
    const dr = r - br;
    const dc = c - bc;
    if (dr < 0 || dr > 6 || dc < 0 || dc > 6) return null;
    if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
    if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
    return false;
  };
  return inBox(0, 0) ?? inBox(0, 14) ?? inBox(14, 0);
};
const QR_MODULES: Array<{ x: number; y: number }> = (() => {
  const out: Array<{ x: number; y: number }> = [];
  for (let r = 0; r < QR_GRID_SIZE; r += 1) {
    for (let c = 0; c < QR_GRID_SIZE; c += 1) {
      // Leave a tidy 5x5 centre recess for the small crown/mark badge.
      if (r >= 8 && r <= 12 && c >= 8 && c <= 12) continue;
      // Quiet separator around the three finder patterns.
      const sepTopLeft = r <= 7 && c <= 7 && (r === 7 || c === 7);
      const sepTopRight = r <= 7 && c >= 13 && (r === 7 || c === 13);
      const sepBotLeft = r >= 13 && c <= 7 && (r === 13 || c === 7);
      if (sepTopLeft || sepTopRight || sepBotLeft) continue;

      const finder = QR_FINDER_CELLS(r, c);
      if (finder !== null) {
        if (finder) out.push({ x: c, y: r });
        continue;
      }
      if (r === 6 || c === 6) {
        if ((r + c) % 2 === 0) out.push({ x: c, y: r });
        continue;
      }
      const hash = ((r * 37 + c * 17 + r * c * 7) ^ (r * 13)) & 15;
      if (hash % 2 === 0 || hash === 3) out.push({ x: c, y: r });
    }
  }
  return out;
})();

export function Dashboard({
  data,
  outlet,
}: {
  data?: DashboardScreenData | null;
  /** Which outlet is open, for the switcher in the rail. */
  outlet?: OutletBar | null;
}) {
  const live = Boolean(data);
  const blocked = data?.blocked;
  const canCollect = Boolean(data?.canMarkPaid);
  const stats = data?.stats;

  const activeRole =
    outlet?.outlets.find((entry) => entry.id === outlet.activeId)?.role ?? null;
  const canManageBranding =
    !activeRole || activeRole === 'owner' || activeRole === 'manager';

  const venueName = live ? (data?.restaurantName ?? '') : restaurant.name;
  const timezone = data?.timezone;

  // The greeting follows the restaurant's own timezone clock, not UTC.
  const now = new Date();
  const localHour = hourInZone(timezone ?? RESTAURANT_TIME_ZONE, now);
  const greeting =
    localHour < 12 ? 'Good Morning' : localHour < 17 ? 'Good Afternoon' : 'Good Evening';
  const venueClock = clockTimeInZone(timezone ?? RESTAURANT_TIME_ZONE, now);
  const venueDate = calendarLabelInZone(timezone ?? RESTAURANT_TIME_ZONE, now);

  // Real storefront menu link using the already-loaded restaurant slug.
  const storefrontHref =
    live && data?.restaurantSlug
      ? `/menu?s=${encodeURIComponent(data.restaurantSlug)}`
      : '/menu';

  const itemRows: Array<{ name: string; qty: number; revenuePaise: number }> =
    live && data
      ? data.topItems
      : topItems.map((t) => ({
          name: t.name,
          qty: t.sold,
          revenuePaise: rupeesToPaise(t.revenue),
        }));
  const topQty = itemRows.reduce((max, t) => Math.max(max, t.qty), 1);

  const chartable = live && data ? data.hourlyPaise.length >= 2 : true;
  const hourly = live && data ? data.hourlyPaise : sparkline;
  const chartHasValue = hourly.some((v) => v > 0);
  const peakIndex = hourly.reduce((best, value, i) => (value > hourly[best] ? i : best), 0);
  const hasPeak = (hourly[peakIndex] ?? 0) > 0;

  const orders = live ? (data?.orders ?? []) : [];

  const pipelineRows = live
    ? (data?.pipelineRows ?? [])
    : recentOrders.map((order) => ({
        prepStatus: order.state.toLowerCase(),
        paymentStatus: demoPaymentState(order.payment),
      }));

  const stageOrder = [
    { key: 'new' as const, label: 'New' },
    { key: 'preparing' as const, label: 'Preparing' },
    { key: 'ready' as const, label: 'Ready' },
    { key: 'served' as const, label: 'Served' },
  ];
  const stageCounts = pipelineRows.reduce(
    (acc, order) => {
      acc[prepState(order.prepStatus)] += 1;
      return acc;
    },
    { new: 0, preparing: 0, ready: 0, served: 0 },
  );
  const stageTotal = pipelineRows.length;
  const waitingOnKitchen = stageCounts.new + stageCounts.preparing + stageCounts.ready;

  const paymentCount = data?.collections?.reduce((sum, group) => sum + group.count, 0);
  const settledBills = pipelineRows.filter(
    (order) => paymentState(order.paymentStatus) === 'paid',
  ).length;
  const revenuePerHour =
    chartable && hourly.length > 0 && stats
      ? Math.round(stats.revenueTodayPaise / hourly.length)
      : null;

  const demoTables = recentOrders
    .filter((order) => order.state.toLowerCase() !== 'served')
    .map((order) => order.table);
  const openTables = live
    ? (data?.activeSessions.length ?? 0)
    : new Set(demoTables).size;
  const unsettled = live
    ? (data?.activeSessions.filter((s) => s.outstandingPaise > 0) ?? [])
    : recentOrders
        .filter((order) => demoPaymentState(order.payment) === 'pending')
        .map((order) => ({ outstandingPaise: rupeesToPaise(order.total) }));
  const demoOpenOrders = recentOrders.filter(
    (o) => o.state.toLowerCase() !== 'served',
  ).length;

  const demoRevValue = dashboardStats.find((s) => s.label === 'Revenue today')?.value ?? '₹0';
  const demoOrdValue = dashboardStats.find((s) => s.label === 'Orders today')?.value ?? '0';
  const demoAvgValue = dashboardStats.find((s) => s.label === 'Average ticket')?.value ?? '₹0';

  const revWave = kpiWavePaths(
    chartable && chartHasValue ? hourly : null,
    [16, 22, 18, 34, 29, 44, 38, 62, 56, 78],
  );
  const ordWave = kpiWavePaths(null, [12, 18, 28, 22, 36, 30, 48, 42, 60, 52]);
  const tblWave = kpiWavePaths(null, [10, 14, 12, 24, 18, 28, 34, 42, 48, 56]);
  const avgWave = kpiWavePaths(null, [18, 26, 20, 38, 34, 46, 54, 48, 66, 72]);

  const urgentReadOnly = Boolean(!blocked && live && data?.access?.readOnly);

  const planNotice =
    !blocked && live && data?.access ? (
      <Notice
        data-plan-line
        tone={data.access.readOnly ? 'due' : 'live'}
        label={
          <Tag tone={data.access.readOnly ? 'due' : 'live'}>
            {accessSummary(data.access)}
          </Tag>
        }
        action={
          <>
            <Link
              href="/pricing"
              className="text-[12.5px] font-medium text-gink-64 underline decoration-hair-strong underline-offset-[3px] hover:text-gink hover:decoration-gink"
            >
              Plans
            </Link>
            <span aria-hidden="true" className="mx-2 text-gink-46">
              ·
            </span>
            <Link
              data-subscription-link
              href="/dashboard/subscription"
              className="text-[12.5px] font-medium text-gink-64 underline decoration-hair-strong underline-offset-[3px] hover:text-gink hover:decoration-gink"
            >
              Subscription
            </Link>
          </>
        }
      >
        {planSentence(data.access)}
      </Notice>
    ) : null;

  const orderRows: OrderRow[] = live
    ? orders.map((o) => ({
        key: o.id,
        code: o.code,
        table: o.table,
        itemCount: o.itemCount,
        placed: clockTimeInZone(timezone, o.placedAt),
        payment: paymentState(o.paymentStatus),
        prep: prepState(o.prepStatus),
        totalPaise: o.totalPaise,
        ...(blocked
          ? {}
          : {
              href: `/bill/${o.id}`,
              kotHref: `/kot/${encodeURIComponent(o.id)}?scope=order`,
              ...(canCollect && paymentState(o.paymentStatus) === 'pending'
                ? { collectHref: `/cashier?order=${encodeURIComponent(o.id)}` }
                : {}),
            }),
      }))
    : recentOrders.map((o) => ({
        key: o.id,
        code: o.id,
        table: o.table,
        itemCount: DEMO_ORDER_ITEM_COUNTS[o.id],
        placed: o.at,
        payment: demoPaymentState(o.payment),
        prep: prepState(o.state.toLowerCase()),
        totalPaise: rupeesToPaise(o.total),
      }));

  return (
    <OwnerPage active="overview" outlet={outlet} signOut={!blocked}>
      <OpsSurface tone="welcome">
        <div className="dash-screen overview-premium">
          <AutoRefresh snapshot={Date.now()} enabled={live && !blocked} />

          {/* ================================================================
              1. HERO BANNER — Greeting + live restaurant QR tabletop stand
             ================================================================ */}
          <header className="dash-hero">
            {/* Warm sunlit cafe wooden-table scene across the right portion */}
            <div aria-hidden="true" className="dash-hero-backdrop">
              <img
                src="/img/dashboard-hero-bg.jpg"
                alt=""
                width={1280}
                height={720}
                className="dash-hero-photo"
                decoding="async"
                fetchPriority="high"
              />
              <span className="dash-hero-fade" />
              <span className="dash-hero-vignette" />
            </div>

            <div className="dash-hero-grid">
              <div className="dash-hero-copy">
                {!live ? (
                  <p className="dash-sample-chip">
                    <span aria-hidden="true" />
                    Sample dashboard · fictional data
                  </p>
                ) : null}

                <h1 className="dash-hero-title">
                  <span className="dash-hero-greet">
                    {greeting},
                    <HeroCrown />
                  </span>
                  <span className="dash-hero-venue">{venueName || 'Welcome'}</span>
                </h1>

                <p className="dash-hero-sub">
                  Manage your restaurant, track orders and grow your business with{' '}
                  <strong>AutoDine</strong>.
                </p>

                {!blocked ? (
                  <div className="dash-hero-actions">
                    <Link href={storefrontHref} className="dash-hero-cta">
                      View Your Restaurant
                      <span aria-hidden="true" className="dash-hero-cta-arrow">
                        →
                      </span>
                    </Link>
                  </div>
                ) : null}
              </div>

              {/* Right visual stage: dynamic 3D cream QR tabletop stand + callout */}
              <div aria-hidden="true" className="dash-hero-stage">
                <div className="dash-qr-cluster">
                  <div className="dash-qr-stand-wrap">
                    <span className="dash-qr-shadow" />
                    <span className="dash-qr-wing" />
                    <div className="dash-qr-stand">
                      <span className="dash-qr-frame" />
                      <span className="dash-qr-crown">
                        <OutlineCrown size={18} />
                      </span>
                      <span className="dash-qr-brand">{venueName || 'AutoDine'}</span>
                      <span className="dash-qr-tag">Restaurant &amp; Café</span>
                      <div className="dash-qr-box">
                        <QrMatrixSvg />
                      </div>
                      <span className="dash-qr-caption">Scan to Order</span>
                    </div>
                  </div>

                  <div className="dash-qr-callout">
                    <span className="dash-qr-callout-text">
                      {live ? (
                        <>
                          Your QR Menu
                          <br />
                          is live!
                        </>
                      ) : (
                        <>
                          Demo QR Menu
                          <br />
                          ready to try!
                        </>
                      )}
                    </span>
                    <svg
                      viewBox="0 0 84 52"
                      width="68"
                      height="42"
                      fill="none"
                      className="dash-qr-arrow"
                    >
                      <path
                        d="M66 5 C 62 30, 38 40, 10 38"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                      <path
                        d="M19 30 L 8 38 L 19 46"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle curved cream tabletop vignette along the bottom edge */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1200 44"
              preserveAspectRatio="none"
              className="dash-hero-curve"
            >
              <path d="M0 0 Q 640 52 1200 4 L 1200 44 L 0 44 Z" fill="currentColor" />
            </svg>
          </header>

          {blocked ? <SignInPrompt reason={blocked} screen="dashboard" /> : null}

          {/* Show read-only expiry warning immediately above the KPI row so owners
              never wonder why a write button is locked. */}
          {urgentReadOnly ? <div className="mt-4">{planNotice}</div> : null}

          {/* ================================================================
              2. FOUR KPI CARDS — Total Revenue, Total Orders, Active Tables,
                 Average Ticket (with circular icon badges & bottom spark waves)
             ================================================================ */}
          <section
            aria-label="Today at a glance"
            className="dash-figures mt-4 grid grid-cols-2 gap-4 xl:grid-cols-4"
          >
            <KpiCard
              dataHero="revenue"
              label="Total Revenue"
              value={
                live && stats ? <Money value={stats.revenueTodayPaise} /> : demoRevValue
              }
              badge={
                live && stats
                  ? stats.revenueTodayPaise > 0
                    ? paymentCount === undefined
                      ? `↑ ${settledBills} paid`
                      : `${paymentCount} ${paymentCount === 1 ? 'payment' : 'payments'}`
                    : '— 0 paid'
                  : '↑ 8%'
              }
              badgeTone={
                live && stats
                  ? stats.revenueTodayPaise > 0
                    ? 'positive'
                    : 'neutral'
                  : 'positive'
              }
              iconTone="forest"
              icon={<RevenueIcon />}
              wave={revWave}
              waveTone="green"
              waveId="dash-wave-rev"
            />

            <KpiCard
              label="Total Orders"
              value={live && stats ? String(stats.ordersToday) : demoOrdValue}
              badge={
                live && stats
                  ? stats.ordersToday > 0
                    ? `${settledBills}/${stats.ordersToday} paid`
                    : '— today'
                  : '↑ 12%'
              }
              badgeTone={
                live && stats
                  ? stats.ordersToday > 0
                    ? 'positive'
                    : 'neutral'
                  : 'positive'
              }
              iconTone="orange"
              icon={<OrdersBagIcon />}
              wave={ordWave}
              waveTone="orange"
              waveId="dash-wave-ord"
            />

            <KpiCard
              label="Active Tables"
              value={String(openTables)}
              badge={
                openTables > 0
                  ? unsettled.length > 0
                    ? `${unsettled.length} due`
                    : 'all paid'
                  : '— clear'
              }
              badgeTone={
                openTables > 0
                  ? unsettled.length > 0
                    ? 'warn'
                    : 'positive'
                  : 'neutral'
              }
              iconTone="pine"
              icon={<TablesIcon />}
              wave={tblWave}
              waveTone="green"
              waveId="dash-wave-tbl"
            />

            <KpiCard
              label="Average Ticket"
              value={
                live && stats ? <Money value={stats.averageTicketPaise} /> : demoAvgValue
              }
              badge={
                live && stats
                  ? stats.ordersToday > 0
                    ? '↑ today'
                    : '— today'
                  : '−₹60'
              }
              badgeTone={
                live && stats
                  ? stats.ordersToday > 0
                    ? 'positive'
                    : 'neutral'
                  : 'neutral'
              }
              iconTone="orange"
              icon={<TicketStarIcon />}
              wave={avgWave}
              waveTone="orange"
              waveId="dash-wave-avg"
            />
          </section>

          {/* ================================================================
              3. MAIN SPLIT — Recent Orders table + Boost Your Restaurant card
             ================================================================ */}
          <section
            aria-label="Recent orders and branding"
            className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.82fr)_minmax(0,1fr)] lg:items-stretch"
          >
            {/* Left: Recent Orders card */}
            <div className="dash-card dash-orders-card flex min-w-0 flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span aria-hidden="true" className="dash-orders-icon">
                    <HistoryClockIcon />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[17px] leading-tight font-bold tracking-[-0.02em] text-[var(--dash-ink)]">
                      Recent Orders
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-gink-46 tabular-nums">
                      {live && stats
                        ? `${stats.openOrders} open · ${stats.ordersToday} today`
                        : `${demoOpenOrders} open · ${unsettled.length} awaiting counter payment`}
                    </p>
                  </div>
                </div>
                <Link href="/dashboard/orders" className="dash-view-all">
                  View All
                  <span aria-hidden="true" className="dash-view-all-arrow">
                    →
                  </span>
                </Link>
              </div>

              {orderRows.length > 0 ? (
                <OrderTable rows={orderRows} />
              ) : (
                <div className="flex flex-1 items-center px-5 pt-1 pb-5 sm:px-6">
                  <Empty className="w-full">
                    No orders yet today. Orders placed from the customer menu appear here as soon as
                    they are sent to the kitchen.
                  </Empty>
                </div>
              )}
            </div>

            {/* Right: Boost Your Restaurant promo card */}
            <aside className="dash-boost-card" aria-label="Boost your restaurant">
              <img
                src="/img/dashboard-boost-dish.jpg"
                alt=""
                aria-hidden="true"
                width={780}
                height={439}
                className="dash-boost-photo"
                loading="lazy"
                decoding="async"
              />
              <span aria-hidden="true" className="dash-boost-fade" />

              <div className="dash-boost-body">
                <div>
                  <span aria-hidden="true" className="dash-boost-crown">
                    <OutlineCrown size={30} />
                  </span>
                  <h2 className="dash-boost-title">Boost Your Restaurant</h2>
                  <p className="dash-boost-copy">
                    Add offers, upload banners &amp; showcase your best dishes.
                  </p>
                </div>

                {!blocked ? (
                  <Link
                    href={canManageBranding ? '/dashboard/branding' : '/dashboard/orders'}
                    className="dash-boost-cta"
                  >
                    {canManageBranding ? 'Go to Branding Studio' : 'Open Live Orders'}
                    <span aria-hidden="true">→</span>
                  </Link>
                ) : null}
              </div>
            </aside>
          </section>

          {/* ================================================================
              4. COMPACT WORKSPACE STRIPS (plan, Mode A, sample mode, empty hint)
             ================================================================ */}
          <div className="mt-5 space-y-3">
            {!blocked && outlet?.operatingMode === 'mode_a' ? (
              <Notice
                tone="plain"
                className="mb-0"
                label={
                  <Tag tone="live">
                    Mode A · Alongside {outlet.posIntegrationName || 'existing POS'}
                  </Tag>
                }
                action={
                  <Link
                    href="/dashboard/settings#settings-operating-mode"
                    className="text-[12.5px] font-medium text-gink-64 underline decoration-hair-strong underline-offset-[3px] hover:text-gink hover:decoration-gink"
                  >
                    Operating path
                  </Link>
                }
              >
                AutoDine is running QR ordering and the kitchen board alongside your existing
                billing software. Billing, GST receipts, and financial reports are hidden from the
                rail until you switch to Mode B.
              </Notice>
            ) : null}

            {!urgentReadOnly && planNotice ? planNotice : null}

            {!blocked && !live ? (
              <Notice
                role="note"
                tone="accent"
                className="mb-0"
                label={<Tag tone="work">Preview mode</Tag>}
                action={
                  <Link
                    href="/menu"
                    className="text-[12.5px] font-medium text-[var(--p-accent)] underline decoration-[color-mix(in_oklab,var(--p-accent)_35%,transparent)] underline-offset-2 hover:decoration-[var(--p-accent)]"
                  >
                    Open the menu
                  </Link>
                }
              >
                Metrics and orders are fictional. Live ordering and payment processing are disabled.
              </Notice>
            ) : null}

            {!blocked && live && stats && stats.ordersToday === 0 ? (
              <Notice
                tone="plain"
                className="mb-0"
                label={<Tag tone="neutral">No orders yet</Tag>}
                action={
                  <Link
                    href="/dashboard/tables"
                    className="text-[12.5px] font-medium text-gink-64 underline decoration-hair-strong underline-offset-[3px] hover:text-gink hover:decoration-gink"
                  >
                    Tables &amp; QR
                  </Link>
                }
              >
                Scan a table&rsquo;s QR and place one yourself &mdash; it reaches the kitchen board
                in seconds, and today&rsquo;s figures start filling in from there.
              </Notice>
            ) : null}
          </div>

          {/* ================================================================
              5. ACTIVE TABLE SESSIONS — full live settlement & close actions
             ================================================================ */}
          {live && data && !blocked ? (
            <section aria-label="Active table sessions" className="mt-6">
              <SectionHead
                title="Active tables"
                meta={`${data.activeSessions.length} open session${data.activeSessions.length === 1 ? '' : 's'}`}
                action={
                  <span
                    className="inline-flex items-center gap-1.5 text-[11.5px] text-gink-46 tabular-nums"
                    suppressHydrationWarning
                  >
                    <i className="ov-live-dot" aria-hidden="true" />
                    {venueClock} · {venueDate}
                  </span>
                }
              />
              {data.activeSessions.length > 0 ? (
                <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                  {data.activeSessions.map((session) => {
                    const unpaid = session.outstandingPaise > 0;
                    return (
                      <li
                        key={session.id}
                        className="dash-card p-4 sm:p-5"
                        data-active-session={session.id}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-[15px] font-bold tracking-[-0.02em] text-[var(--dash-ink)]">
                              {session.table}
                            </h3>
                            <p className="mt-1 text-[11.5px] text-gink-46">
                              {session.orderCount} ticket{session.orderCount === 1 ? '' : 's'}
                              {session.orderCodes.length
                                ? ` · ${session.orderCodes.join(', ')}`
                                : ''}
                            </p>
                            <p className="mt-1 break-all text-[11.5px] text-gink-46">
                              Session {session.id} · opened{' '}
                              {clockTimeInZone(timezone, session.openedAt)}
                            </p>
                          </div>
                          <Tag tone={unpaid ? 'due' : 'live'}>{unpaid ? 'Unpaid' : 'Paid'}</Tag>
                        </div>

                        {session.items.length ? (
                          <ul
                            aria-label={`Items in session ${session.id}`}
                            className="mt-3 space-y-1 border-t border-hair pt-3"
                          >
                            {session.items.map((item, index) => (
                              <li
                                key={`${item.ticketCode}-${index}`}
                                className="flex items-start justify-between gap-3 text-[11.5px]"
                              >
                                <span className="min-w-0 break-words text-gink">
                                  <strong className="font-semibold">
                                    {item.quantity} × {item.name}
                                  </strong>
                                  {item.variant || item.addons.length ? (
                                    <span className="block text-[10.5px] text-gink-46">
                                      {[item.variant, ...item.addons].filter(Boolean).join(' · ')}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="shrink-0 text-[10.5px] text-gink-46">
                                  {item.ticketCode}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}

                        <div className="mt-3 flex flex-col gap-3 border-t border-hair pt-3 sm:flex-row sm:items-end sm:justify-between">
                          <div>
                            <p className="text-[10.5px] text-gink-46">Session total</p>
                            <p
                              data-session-total
                              className="mt-0.5 text-[18px] font-bold tracking-[-0.025em] text-[var(--dash-ink)] tabular-nums"
                            >
                              <Money value={session.totalPaise} />
                            </p>
                            <p className="mt-1 text-[11.5px] text-gink-46">
                              Paid <Money value={session.paidPaise} /> · Outstanding{' '}
                              <Money value={session.outstandingPaise} />
                            </p>
                            {!unpaid && session.paidAt ? (
                              <p className="mt-1 text-[10.5px] text-gink-46">
                                Paid {clockTimeInZone(timezone, session.paidAt)}
                              </p>
                            ) : null}
                          </div>
                          {data.canMarkPaid ? (
                            <div className="flex flex-col items-start gap-2 sm:items-end">
                              {unpaid ? (
                                <MarkSessionPaidButton
                                  sessionId={session.id}
                                  table={session.table}
                                />
                              ) : null}
                              <CloseSessionButton
                                sessionId={session.id}
                                table={session.table}
                                outstandingPaise={session.outstandingPaise}
                                gstMode={data.gstMode}
                                printers={data.printers}
                              />
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="dash-card px-5 py-3.5 text-[12.5px] text-gink-46">
                  No open table sessions. New table orders will appear here.
                </div>
              )}
            </section>
          ) : null}

          {/* ================================================================
              6. DAILY INSIGHTS — Revenue curve, Kitchen pipeline, Top items,
                 and Order reliability & delays
             ================================================================ */}
          {!blocked ? (
            <section aria-label="Daily insights" className="mt-6 space-y-4">
              {stageTotal > 0 ? (
                <div aria-label="Kitchen pipeline" className="dash-card px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h2 className="text-[13.5px] font-bold tracking-[-0.015em] text-[var(--dash-ink)]">
                      Kitchen pipeline
                    </h2>
                    <p className="text-[11.5px] text-gink-46 tabular-nums">
                      {waitingOnKitchen === 0
                        ? 'Nothing waiting · every ticket served'
                        : `${waitingOnKitchen} ticket${waitingOnKitchen === 1 ? '' : 's'} still open`}
                      {' · '}
                      {stageTotal} today
                    </p>
                  </div>
                  <div
                    aria-hidden="true"
                    className="mt-3 flex h-2 items-stretch gap-[3px] overflow-hidden rounded-full bg-[var(--p-line-soft)]"
                  >
                    {stageOrder.map((stage) => (
                      <span
                        key={stage.key}
                        data-stage={stage.key}
                        className="ov-stage-first h-full rounded-full transition-[flex-grow] duration-[420ms] ease-[var(--o-ease)] motion-reduce:transition-none"
                        style={{
                          flexGrow: stageCounts[stage.key],
                          flexBasis: 0,
                          backgroundColor: `var(--p-stage-${stage.key})`,
                          opacity: stageCounts[stage.key] === 0 ? 0 : 1,
                        }}
                      />
                    ))}
                  </div>
                  <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5">
                    {stageOrder.map((stage) => (
                      <li
                        key={stage.key}
                        className="flex items-center gap-1.5 text-[11.5px] text-gink-64"
                      >
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: `var(--p-stage-${stage.key})` }}
                        />
                        {stage.label}
                        <span className="font-semibold text-gink tabular-nums">
                          {stageCounts[stage.key]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="dash-card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-[13.5px] font-bold tracking-[-0.015em] text-[var(--dash-ink)]">
                      Revenue by hour
                    </h2>
                    <p className="mt-0.5 text-[11.5px] text-gink-46">
                      {live ? 'Settled payments · restaurant time' : 'Sample curve · fictional'}
                    </p>
                  </div>
                  {live ? (
                    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                      <div>
                        <dt className="text-[10px] font-semibold tracking-[0.08em] text-gink-46 uppercase">
                          Bills settled
                        </dt>
                        <dd className="text-[13.5px] font-bold text-[var(--dash-ink)] tabular-nums">
                          {settledBills} of {stats ? stats.ordersToday : 0}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] font-semibold tracking-[0.08em] text-gink-46 uppercase">
                          Per trading hour
                        </dt>
                        <dd className="text-[13.5px] font-bold text-[var(--dash-ink)] tabular-nums">
                          {revenuePerHour === null ? '—' : <Money value={revenuePerHour} />}
                        </dd>
                      </div>
                    </dl>
                  ) : null}
                </div>

                <div className="mt-4 border-t border-[var(--p-line-soft)] pt-4">
                  {chartable && chartHasValue ? (
                    <div className="text-[var(--dash-forest)]" data-chart>
                      <div className="flex items-stretch gap-2">
                        {live ? (
                          <div
                            className="flex shrink-0 flex-col justify-between py-0.5 text-right text-[10px] leading-none text-gink-46 tabular-nums"
                            data-chart-scale
                          >
                            <span>
                              <Money value={hourly[peakIndex]} />
                            </span>
                            <span>
                              <Money value={0} />
                            </span>
                          </div>
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <ChartMotion>
                            <Sparkline
                              data={hourly}
                              width={520}
                              height={120}
                              baseline="zero"
                              area
                              areaGradient
                              strokeWidth={2.4}
                              label="Revenue by hour of the day"
                              className="h-auto w-full"
                              markIndex={hasPeak ? peakIndex : undefined}
                            />
                          </ChartMotion>
                        </div>
                      </div>
                      {live ? (
                        <>
                          <div className="mt-1.5 flex items-baseline justify-between gap-3">
                            <span className="text-[10.5px] text-gink-46 tabular-nums">
                              {hourLabel(0)}
                            </span>
                            {hourly.length > 2 ? (
                              <span
                                aria-hidden="true"
                                className="text-[10.5px] text-gink-46/80 tabular-nums"
                              >
                                {hourLabel(Math.round((hourly.length - 1) / 2))}
                              </span>
                            ) : null}
                            <span className="text-[10.5px] text-gink-46 tabular-nums">
                              {hourLabel(hourly.length - 1)}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--p-line-soft)] pt-3">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--dash-forest-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-[var(--dash-forest)] uppercase">
                              <span
                                aria-hidden="true"
                                className="size-1.5 rounded-full bg-[var(--dash-forest)]"
                              />
                              Busiest hour
                            </span>
                            <span className="text-[11.5px] text-gink-46 tabular-nums">
                              {hourRangeLabel(peakIndex)}
                            </span>
                            <span className="ml-auto text-[13.5px] font-bold text-[var(--dash-ink)] tabular-nums">
                              <Money value={hourly[peakIndex]} />
                            </span>
                          </div>
                        </>
                      ) : (
                        <p className="mt-2 text-[11.5px] leading-[1.45] text-gink-46">
                          Sample shape &middot; fictional
                        </p>
                      )}
                    </div>
                  ) : (
                    <Empty>
                      {chartable
                        ? 'No settled payments yet today. The chart fills in as orders are paid for.'
                        : 'Today has only just started. The chart needs an hour of trading before it can show a shape.'}
                    </Empty>
                  )}
                </div>
                {live && data?.collections?.length ? (
                  <section aria-label="Collections by payment method" className="mt-5 border-t border-hair pt-4">
                    <h3 className="text-sm font-semibold text-gink">Collected today by method</h3>
                    <p className="mt-1 text-xs text-gink-64">Before refunds · split payments counted separately</p>
                    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                      {data.collections.map(({ method, count, amountPaise }) => (
                        <div key={method} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper px-3 py-3">
                          <dt className="text-sm font-medium text-gink">{method}
                            <span className="ml-2 text-xs text-gink-64">{count} {count === 1 ? 'payment' : 'payments'}</span>
                          </dt>
                          <dd className="text-sm"><Money value={amountPaise} strong /></dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ) : null}
              </div>

              <div
                className={`overview-insights grid gap-4 ${
                  live && data?.orderHealth
                    ? 'xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:items-start'
                    : ''
                }`}
              >
                <Panel
                  title="Top items"
                  meta={live ? 'Today · by quantity' : 'Sample · fictional'}
                  bodyClassName=""
                >
                  {itemRows.length > 0 ? (
                    <ol data-top-items className="m-0 list-none p-0">
                      {itemRows.map((t, i) => (
                        <li
                          key={t.name}
                          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-[var(--p-line-soft)] px-5 py-3.5 last:border-b-0"
                        >
                          <span className="tnum w-6 text-[11.5px] font-semibold tracking-[0.08em] text-[var(--dash-orange-deep)]">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <p
                              className="truncate text-[13px] font-medium text-gink"
                              title={t.name}
                            >
                              {t.name}
                            </p>
                            <div
                              aria-hidden="true"
                              className="mt-2 h-1 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--p-ink)_7%,transparent)]"
                            >
                              <div
                                className="h-full rounded-full bg-[var(--dash-orange)]"
                                style={{
                                  width: `${Math.max(6, Math.round((t.qty / topQty) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-[13px] font-semibold text-gink tabular-nums">
                              <Money value={t.revenuePaise} />
                            </p>
                            <p className="tnum mt-0.5 text-[11.5px] text-gink-46">
                              {t.qty} sold
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <div className="px-5 py-4">
                      <Empty>
                        Nothing sold yet today. Items rank here once the first order of the day is
                        placed.
                      </Empty>
                    </div>
                  )}
                </Panel>

                {live && data?.orderHealth ? (
                  <Panel
                    data-order-health-panel
                    title="Order reliability & delays"
                    meta={
                      data.orderHealth.flaggedCount > 0
                        ? `${data.orderHealth.flaggedCount} need attention · ${data.orderHealth.delayedCount} delayed`
                        : 'All open orders on track'
                    }
                    action={
                      <BtnLink href="/dashboard/orders?status=delayed" tone="ghost" size="sm">
                        View alerts
                      </BtnLink>
                    }
                  >
                    {data.orderHealth.flaggedOrders.length > 0 ? (
                      <ul className="m-0 flex list-none flex-col divide-y divide-hair p-0">
                        {data.orderHealth.flaggedOrders.slice(0, 6).map((item) => (
                          <li
                            key={item.orderId}
                            className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <Link
                                href={`/bill/${item.orderId}`}
                                className="text-[13px] font-semibold text-gink underline decoration-hair-strong underline-offset-2"
                              >
                                {item.code}
                              </Link>
                              <span className="text-[12.5px] text-gink-64">
                                {item.tableLabel}
                              </span>
                              <Tag tone="due">{item.summary ?? 'Needs attention'}</Tag>
                            </div>
                            <Link
                              href={`/bill/${item.orderId}`}
                              className="text-[12.5px] font-medium text-gink-64 underline decoration-hair-strong underline-offset-2 hover:text-gink"
                            >
                              Inspect trace →
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="m-0 text-[12.5px] text-gink-64">
                        No stalled tickets, unconfirmed tables, or failed kitchen alerts today.
                      </p>
                    )}
                  </Panel>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </OpsSurface>
    </OwnerPage>
  );
}

/* ============================================================================
   Sub-components
   ========================================================================== */

type OrderRow = {
  key: string;
  code: string;
  table: string;
  itemCount?: number;
  placed: string;
  payment: 'paid' | 'pending' | 'failed';
  prep: 'new' | 'preparing' | 'ready' | 'served';
  totalPaise: number;
  /** The ticket itself, when this row is a real order the reader may open. */
  href?: string;
  /** Printable KOT slip route for this order. */
  kotHref?: string;
  /** Counter settlement for a ticket that is still owed, when allowed. */
  collectHref?: string;
};

function KpiCard({
  label,
  value,
  badge,
  badgeTone,
  iconTone,
  icon,
  wave,
  waveTone,
  waveId,
  dataHero,
}: {
  label: string;
  value: ReactNode;
  badge: string;
  badgeTone: 'positive' | 'warn' | 'neutral';
  iconTone: 'forest' | 'orange' | 'pine';
  icon: ReactNode;
  wave: { stroke: string; fill: string };
  waveTone: 'green' | 'orange';
  waveId: string;
  dataHero?: string;
}) {
  return (
    <div data-hero={dataHero} className="dash-kpi-card">
      <div className="relative z-10 flex items-center gap-3.5 px-5 pt-5 pb-6">
        <span aria-hidden="true" className={`dash-kpi-icon dash-kpi-icon--${iconTone}`}>
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[var(--dash-ink-soft)]">
            {label}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="dash-kpi-value tabular-nums">{value}</span>
            <span className={`dash-kpi-badge dash-kpi-badge--${badgeTone} tabular-nums`}>
              {badge}
            </span>
          </div>
        </div>
      </div>
      <svg
        aria-hidden="true"
        viewBox="0 0 260 44"
        preserveAspectRatio="none"
        className={`dash-kpi-wave dash-kpi-wave--${waveTone}`}
      >
        <defs>
          <linearGradient id={waveId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={wave.fill} fill={`url(#${waveId})`} />
        <path
          d={wave.stroke}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function StatusChip({ state }: { state: 'new' | 'preparing' | 'ready' | 'served' }) {
  const labels: Record<typeof state, string> = {
    new: 'New',
    preparing: 'Preparing',
    ready: 'Ready',
    served: 'Served',
  };
  return (
    <span className={`dash-status-chip dash-status-chip--${state}`}>
      {state === 'served' ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m3.5 8.2 3 3 6-6.2" />
        </svg>
      ) : (
        <span aria-hidden="true" className="dash-status-dot" />
      )}
      {labels[state]}
    </span>
  );
}

function OrderTable({ rows }: { rows: OrderRow[] }) {
  return (
    <TableWrap className="mx-0 flex-1">
      <table className="dash-orders-table w-full border-collapse text-[13px]">
        <thead>
          <tr>
            <th scope="col" className="text-left">
              Order ID
            </th>
            <th scope="col" className="hidden text-left sm:table-cell">
              Table
            </th>
            <th scope="col" className="hidden text-left md:table-cell">
              Items
            </th>
            <th scope="col" className="text-left">
              Amount
            </th>
            <th scope="col" className="hidden text-left sm:table-cell">
              Time
            </th>
            <th scope="col" className="text-right">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const itemLabel =
              o.itemCount && o.itemCount > 0
                ? `${o.itemCount} ${o.itemCount === 1 ? 'item' : 'items'}`
                : '—';
            const showPaymentPill = o.payment === 'pending' || o.payment === 'failed';
            return (
              <tr key={o.key}>
                <td className="tnum font-semibold whitespace-nowrap text-[var(--dash-ink)]">
                  {o.href ? (
                    <Link
                      href={o.href}
                      className="text-[var(--dash-ink)] underline decoration-transparent decoration-1 underline-offset-[3px] transition-colors duration-150 hover:text-[var(--dash-forest)] hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
                    >
                      {o.code}
                      <span className="sr-only"> — open this bill</span>
                    </Link>
                  ) : (
                    o.code
                  )}
                  <span className="mt-0.5 block text-[11.5px] font-normal text-gink-46 sm:hidden">
                    {o.table}
                    {o.itemCount && o.itemCount > 0 ? ` · ${itemLabel}` : ''}
                  </span>
                </td>
                <td className="hidden font-semibold text-[var(--dash-ink)] sm:table-cell">
                  {o.table}
                </td>
                <td className="hidden text-gink-64 tabular-nums md:table-cell">{itemLabel}</td>
                <td className="whitespace-nowrap tabular-nums">
                  <Money value={o.totalPaise} strong />
                  {o.collectHref || o.kotHref ? (
                    <span className="mt-0.5 flex items-center gap-2.5 text-[11.5px]">
                      {o.collectHref ? (
                        <Link
                          href={o.collectHref}
                          className="font-semibold text-[var(--dash-orange-deep)] no-underline transition-colors duration-150 hover:text-[var(--dash-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--p-accent)]"
                        >
                          <span aria-hidden="true">Collect →</span>
                          <span className="sr-only">Collect payment for {o.code}</span>
                        </Link>
                      ) : null}
                      {o.kotHref ? (
                        <Link
                          href={o.kotHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-gink-64 no-underline transition-colors duration-150 hover:text-[var(--dash-ink)]"
                        >
                          KOT
                        </Link>
                      ) : null}
                    </span>
                  ) : null}
                </td>
                <td className="tnum hidden whitespace-nowrap text-gink-64 sm:table-cell">
                  {o.placed}
                </td>
                <td className="text-right">
                  <div className="inline-flex flex-col items-end gap-1">
                    <StatusChip state={o.prep} />
                    {showPaymentPill ? <PaymentPill state={o.payment} /> : null}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableWrap>
  );
}

function HeroCrown() {
  return (
    <span aria-hidden="true" className="dash-hero-crown">
      <OutlineCrown size={34} />
    </span>
  );
}

function OutlineCrown({ size = 24 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 36 28"
      width={size}
      height={Math.round((size * 28) / 36)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 21 3.5 9l8.5 5.5L18 5.5l6 9L32.5 9 31 21Z" />
      <path d="M6.5 24.5h23" />
      <circle cx="3.5" cy="7.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18" cy="4" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="32.5" cy="7.5" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function QrMatrixSvg() {
  return (
    <svg viewBox="0 0 21 21" className="block size-full" shapeRendering="crispEdges">
      <rect width="21" height="21" fill="#ffffff" />
      {QR_MODULES.map((m) => (
        <rect key={`${m.x}-${m.y}`} x={m.x} y={m.y} width="1" height="1" fill="#18221d" />
      ))}
      <rect x="8.6" y="8.6" width="3.8" height="3.8" rx="0.6" fill="#18221d" />
      <path d="M9.4 11.4 9.7 9.9l.8.6.5-.9.5.9.8-.6.3 1.5Z" fill="#f59e0b" />
    </svg>
  );
}

function RevenueIcon() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h16" />
      <path d="M6.5 16v-3.5M10.5 16V10M14.5 16v-5M18.5 16V7" />
      <path d="m6 10.5 4.2-3.5 3.3 2.2 5-4.5" strokeWidth="1.75" />
    </svg>
  );
}

function OrdersBagIcon() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8h12l-1 11.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5Z" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </svg>
  );
}

function TablesIcon() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 10.5h9" />
      <path d="M12 10.5v7.5M9.5 18h5" />
      <path d="M4.5 8.5V18M4.5 13h2.8v5" />
      <path d="M19.5 8.5V18M19.5 13h-2.8v5" />
    </svg>
  );
}

function TicketStarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 4.5 2.3 4.7 5.2.7-3.8 3.7.9 5.2-4.6-2.4-4.6 2.4.9-5.2-3.8-3.7 5.2-.7Z" />
    </svg>
  );
}

function HistoryClockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4.5v3.8h3.8" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  );
}
