import Link from 'next/link';
import type { OutletBar } from '@/lib/outlets';
import { OpsSurface } from '@/components/owner/OpsSurface';
import { KpiIcon, KpiWave, type KpiIconName, type KpiTone } from '@/components/owner/KpiGlyph';
import { Money, PaymentPill, PrepPill } from '@/components/ui';
import {
  btn,
  Card,
  chipClass,
  Empty,
  inputClass,
  Notice,
  OwnerPage,
  PageHead,
  Panel,
  SectionHead,
  tableClass,
  TableWrap,
  Tag,
  Td,
  Th,
  Tr,
} from '@/components/owner/chrome';
import { SignInPrompt } from '@/components/SignInPrompt';
import {
  demoReport,
  REPORT_BILL_REGISTER_LIMIT,
  type ReportOrderRow,
  type ReportRange,
  type ReportRangeKey,
  type ReportView,
  type ReportsScreenData,
} from '@/lib/db/reports';
import { dateTimeInZone, localDateKey } from '@/lib/db/time';
import { inr } from '@/lib/demo-data';
import { paiseToRupees } from '@/lib/money';

/**
 * Sales report.
 *
 * One rule holds this screen together: BILLED and COLLECTED are two different
 * numbers and are never merged into a single "revenue" figure. In a QR-ordering
 * restaurant most tables settle at the counter on the way out, so on any given
 * evening the two differ by more than half the day. Showing the billed figure
 * under the word "revenue" would tell an owner they had a record day on a day
 * nobody had paid for yet.
 *
 * The page is read in the order a closing owner reads it: what did we sell,
 * how much reached the counter, what is left to chase, what sold, then the
 * day-end documents. Every block that could be misread carries its definition
 * in small type underneath, because the numbers are only useful if the person
 * reading them knows exactly what was counted.
 */

const RANGE_TABS: Array<{ key: ReportRangeKey; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
];

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  upi: 'UPI',
  online: 'Online',
};

const CHANNEL_LABELS: Record<string, string> = {
  dine_in: 'Dine-in',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
};

const DOCUMENT_LABELS: Record<string, string> = {
  gst_tax_invoice: 'Tax invoice',
  bill_of_supply: 'Bill of supply',
  receipt: 'Receipt',
};

function methodLabel(method: string): string {
  return METHOD_LABELS[method] ?? method;
}

function channelLabel(channel: string): string {
  return CHANNEL_LABELS[channel] ?? channel.replace(/_/g, ' ');
}

function documentLabel(type: string): string {
  return DOCUMENT_LABELS[type] ?? type.replace(/_/g, ' ');
}

function share(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

/**
 * Whether the bar at `index` prints its label.
 *
 * Up to a dozen buckets every one is legible; past that the label is dropped
 * to every Nth so the axis reads as dates rather than as a grey band. The last
 * bucket always prints -- on a 30-day range the right-hand edge is "today",
 * and an axis that stops at the 26th looks like the data does.
 */
export function everyNth(count: number, index: number): boolean {
  if (count <= 12) return true;
  if (index === count - 1) return true;
  const step = Math.ceil(count / 8);
  // The tick before the pinned last one would butt against it on the axis, so
  // the pair reads as one smeared date. Dropping it keeps the edge legible.
  if (index === count - 2) return false;
  return index % step === 0;
}

function rangeHref(key: ReportRangeKey): string {
  return `/dashboard/reports?range=${key}`;
}

/**
 * The export re-resolves the range from the same params the screen used, so
 * the file matches what was on screen. Those params are local DATES, not the
 * ISO instants the resolved range holds: a range that ends "now" would export
 * a slightly different window a second later, and a custom range must come
 * back as the days the owner picked.
 */
function exportHref(type: 'summary' | 'orders' | 'items', range: ReportRange, timeZone: string): string {
  const params = new URLSearchParams({ type, range: range.key });

  if (range.key === 'custom') {
    params.set('from', localDateKey(timeZone, new Date(range.fromIso)));
    // The end is exclusive, so the last included day is one millisecond back.
    params.set('to', localDateKey(timeZone, new Date(new Date(range.toIso).getTime() - 1)));
  }

  return `/dashboard/reports/export?${params.toString()}`;
}

/** One bar in the sales chart. Height is a percentage of the busiest bucket. */
function Bar({
  label,
  value,
  peak,
  bills,
  showLabel = true,
}: {
  label: string;
  value: number;
  peak: number;
  bills: number;
  /**
   * A 30-day range draws thirty bars. Thirty labels in the same width are not
   * small type, they are a smear -- so the axis prints every Nth tick and the
   * rest stay in the hover title. The bar itself never disappears: thinning
   * the labels must not thin the data.
   */
  showLabel?: boolean;
}) {
  const height = peak > 0 ? Math.max(2, Math.round((value / peak) * 100)) : 2;
  const empty = value <= 0;
  const isPeak = !empty && value === peak;
  return (
    <div
      aria-hidden="true"
      className="group flex min-w-0 flex-1 flex-col items-center gap-2"
      title={`${label} · ${inr(paiseToRupees(value))} · ${bills} bill${bills === 1 ? '' : 's'}`}
    >
      {/* A fixed floor so the columns have a common baseline, and the bar
          grows up from it. The track is invisible: a bar chart with a visible
          track at 4% reads as a value that failed. */}
      <div className="flex h-[150px] w-full items-end justify-center xl:h-[196px]">
        <div
          className={[
            'w-full max-w-[30px] rounded-t-[3px] transition-[height,background-color] duration-300 motion-reduce:transition-none',
            empty
              ? 'bg-gink-07'
              : isPeak
                ? 'bg-[var(--p-accent)] group-hover:bg-[var(--p-accent-strong)]'
                : 'bg-gink/75 group-hover:bg-gink',
          ].join(' ')}
          style={{ height: `${height}%` }}
        />
      </div>
      <span className="w-max whitespace-nowrap text-center text-[10px] text-gink-46">
        {showLabel ? label : '\u00a0'}
      </span>
    </div>
  );
}

/**
 * A ranked list -- top items, or categories.
 *
 * The two blocks were the same markup written twice: same row, same bar, same
 * "sold" column, differing only in what the number means. Written twice they
 * had already drifted (one counted portions apart, the other not), and the
 * next change would have drifted them again.
 */
function RankList({
  rows,
  peak,
  quantityLabel,
  totalPaise,
}: {
  rows: ReadonlyArray<{ name: string; qty: number; revenuePaise: number }>;
  peak: number;
  /** "sold" on items, "sold" on categories too -- the figure is portions. */
  quantityLabel: string;
  /**
   * The sales figure the rows are a part of, so each row can state its share.
   * A rank list without one answers "what sold most" and leaves "how much of
   * the day was that" -- the question an owner asks second -- for mental
   * arithmetic across the whole list.
   */
  totalPaise: number;
}) {
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {rows.map((row, index) => {
        const pct = Math.round(share(row.revenuePaise, totalPaise));
        return (
          <li
            key={row.name}
            className="border-b border-hair py-2.5 first:pt-0 last:border-b-0 last:pb-0"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2">
                <span
                  aria-hidden="true"
                  className={[
                    'grid size-[18px] shrink-0 place-items-center rounded-[5px] text-[10px] tabular-nums',
                    index === 0
                      ? 'bg-[var(--p-accent)] font-semibold text-[var(--p-on-ink)]'
                      : index < 3
                        ? 'bg-[var(--p-accent-soft)] font-semibold text-[var(--p-accent-strong)]'
                        : 'bg-paper-deep font-medium text-gink-46',
                  ].join(' ')}
                >
                  {index + 1}
                </span>
                <span className="truncate text-[12.5px] text-gink">{row.name}</span>
              </span>
              <span className="shrink-0 text-[12.5px] text-gink tabular-nums">
                <Money value={row.revenuePaise} />
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2 pl-[26px]">
              <span className="h-1 flex-1 overflow-hidden rounded-full bg-paper-deep">
                <span
                  className={[
                    'block h-full rounded-full',
                    index === 0 ? 'bg-[var(--p-accent)]' : 'bg-[var(--p-accent)]/45',
                  ].join(' ')}
                  style={{ width: `${share(row.revenuePaise, peak)}%` }}
                />
              </span>
              <span className="w-[88px] shrink-0 whitespace-nowrap text-right text-[10.5px] text-gink-46 tabular-nums">
                <span className="text-gink-64">{pct}%</span> · {row.qty} {quantityLabel}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The head of the report: one figure an owner opens the screen for.
 *
 * The old lead card was the same object as the three beside it with a bigger
 * number in it, which made "Sales" look like one of four equals. This is the
 * page's focal point instead: the billed figure at display size, the count and
 * average in one line beneath, and a hairline sparkline of the same buckets the
 * big chart draws -- the shape of the range before you have read a word of it.
 *
 * The sparkline is decoration: the chart below carries the same numbers with an
 * accessible label, so the strip stays aria-hidden rather than repeating them.
 */
function SalesHero({
  billedPaise,
  bills,
  averageBillPaise,
  buckets,
  peak,
  rangeLabel,
}: {
  billedPaise: number;
  bills: number;
  averageBillPaise: number;
  buckets: ReadonlyArray<{ key: string; label: string; revenuePaise: number }>;
  peak: number;
  rangeLabel: string;
}) {
  const drawn = buckets.filter((b) => b.revenuePaise > 0).length;
  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-[var(--p-r-card)] border border-hair bg-card px-4 pt-5 pb-4 shadow-[var(--p-shadow-1)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--p-shadow-2)] sm:px-6 sm:pt-5">
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[var(--p-accent-wash)] opacity-55" />
      <div className="relative flex items-start gap-3">
        <KpiIcon name="trending" tone="forest" />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium text-gink-64">
            Sales · billed
          </div>
          <div className="mt-1 text-[clamp(1.65rem,2.6vw,2.35rem)] leading-[1.04] font-extrabold tracking-[-0.035em] text-gink tabular-nums">
            <Money value={billedPaise} />
          </div>
          <div className="mt-1.5 text-[11.5px] leading-[1.45] text-gink-46">
            {bills} bill{bills === 1 ? '' : 's'}
            {bills > 0 ? (
              <>
                {' '}· average <span className="font-semibold text-gink-64 tabular-nums"><Money value={averageBillPaise} /></span>
              </>
            ) : null}
            {' '}· tax inclusive · {rangeLabel}
          </div>
        </div>
      </div>
      {drawn > 0 ? (
        <div className="relative mt-auto pt-5">
          {/* Bars are capped and centred: seven buckets across a wide card used
              to draw seven slabs, which read as blocks rather than a shape. */}
          <div
            aria-hidden="true"
            className="flex h-9 items-end justify-center gap-1.5 border-b border-[color-mix(in_oklab,var(--p-ink)_14%,transparent)]"
          >
            {buckets.map((bucket) => {
              const height = peak > 0 ? Math.max(6, Math.round((bucket.revenuePaise / peak) * 100)) : 6;
              const top = bucket.revenuePaise > 0 && bucket.revenuePaise === peak;
              return (
                <span
                  key={bucket.key}
                  className={[
                    'min-w-0 max-w-[26px] flex-1 rounded-t-[2px]',
                    top
                      ? 'bg-[var(--p-accent)]'
                      : bucket.revenuePaise > 0
                        ? 'bg-[color-mix(in_oklab,var(--p-accent)_42%,transparent)]'
                        : 'bg-paper-deep',
                  ].join(' ')}
                  style={{ height: `${height}%` }}
                />
              );
            })}
          </div>
          {/* The strip's two ends, named: a shape with no dates is decoration. */}
          <div
            aria-hidden="true"
            className="mt-1.5 flex justify-between text-[10px] tracking-[0.04em] text-gink-46 tabular-nums"
          >
            <span>{buckets[0]?.label ?? ''}</span>
            <span>{buckets[buckets.length - 1]?.label ?? ''}</span>
          </div>
        </div>
      ) : bills === 0 ? (
        <div className="relative mt-auto border-t border-hair pt-3 text-[11.5px] text-gink-46">
          No trade in this range yet.
        </div>
      ) : null}
    </div>
  );
}

/**
 * One of the three figures beside the Sales hero.
 *
 * Same anatomy as the hero -- micro label, display figure, what it counts, and
 * a strip pinned to the bottom edge -- so the row reads as four columns of one
 * table rather than four boxes of unequal content. The bottom strip carries
 * the figure's relation to sales, which is the comparison the cards next to
 * each other invite and none of them used to answer.
 */
function Figure({
  label,
  value,
  note,
  tone = 'plain',
  icon,
  iconTone = 'orange',
  waveTone = 'orange',
  waveVariant = 'b',
  waveId,
  foot,
}: {
  label: string;
  value: React.ReactNode;
  note: string;
  tone?: 'plain' | 'due';
  icon?: KpiIconName;
  iconTone?: KpiTone;
  waveTone?: 'green' | 'orange';
  waveVariant?: 'a' | 'b' | 'c' | 'd';
  waveId?: string;
  foot: React.ReactNode;
}) {
  return (
    <div className="relative flex h-full min-h-[152px] flex-col overflow-hidden rounded-[var(--p-r-card)] border border-hair bg-card px-4 pt-5 pb-6 shadow-[var(--p-shadow-1)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--p-shadow-2)] sm:px-5">
      <div className="relative z-10 flex items-start gap-3">
        {icon ? <KpiIcon name={icon} tone={iconTone} /> : null}
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium text-gink-64">
            {label}
          </div>
          <div
            className={[
              'mt-1 text-[clamp(1.25rem,1.7vw,1.65rem)] leading-[1.08] font-extrabold tracking-[-0.03em] tabular-nums',
              tone === 'due' ? 'text-[var(--p-due)]' : 'text-gink',
            ].join(' ')}
          >
            {value}
          </div>
          <div className="mt-1 text-[11.5px] leading-[1.4] text-gink-46">{note}</div>
        </div>
      </div>
      <div className="relative z-10 mt-auto flex items-center justify-between gap-2 border-t border-hair pt-2.5 text-[11.5px] text-gink-46 tabular-nums">
        {foot}
      </div>
      {waveId ? <KpiWave tone={waveTone} variant={waveVariant} id={waveId} /> : null}
    </div>
  );
}

/** A definition row inside the closing panel: a label and its figure. */
function ClosingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-hair py-1.5 last:border-b-0 last:pb-0">
      <dt className="text-[12.5px] text-gink-64">{label}</dt>
      <dd className="m-0 shrink-0 text-[12.5px] text-gink tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * The demo billing summary, derived from the sample report rather than typed in.
 *
 * A sample multi-day report has no per-day source data, so it must not present
 * the whole period as a single Z-report closing. Show a sample close only for
 * a one-day window; the fictional-data notice remains visible around it.
 */
function sampleClosing(report: ReportView, timezone: string, range: ReportRange) {
  const billed = report.totals.billedPaise;
  const collected = report.totals.collectedPaise;
  const cash = report.methods.find((m) => m.method === 'cash')?.recordedPaise ?? 0;
  const upi = report.methods.find((m) => m.method === 'upi')?.recordedPaise ?? 0;
  const card = report.methods.find((m) => m.method === 'card')?.recordedPaise ?? 0;
  const other = Math.max(0, collected - cash - upi - card);
  const taxable = Math.max(0, billed - report.totals.taxPaise);

  return {
    dayClosing: range.days === 1 ? {
      businessDate: localDateKey(timezone, new Date(new Date(range.toIso).getTime() - 1)),
      timezone,
      grossSalesPaise: billed,
      discountPaise: report.totals.discountPaise,
      chargesPaise: 0,
      taxPaise: report.totals.taxPaise,
      netBilledPaise: billed,
      cashCollectedPaise: cash,
      upiCollectedPaise: upi,
      cardCollectedPaise: card,
      otherCollectedPaise: other,
      cashRefundedPaise: 0,
      totalRefundedPaise: report.totals.refundedPaise,
      // Cash in, cash out: what should be in the drawer at closing.
      expectedCashDrawerPaise: cash,
      issuedInvoices: report.totals.bills,
      voidedInvoices: 0,
      cancelledOrders: report.totals.cancelled,
      openUnpaidOrders: report.orders.filter((o) => o.paymentStatus === 'pending').length,
    } : null,
    billingSummary: {
      gstSummary: [
        {
          mode: 'regular',
          /* No rate is asserted in the sample: its fictional bills carry a
             blanket tax, and back-solving a rate from them printed "Regular
             22%", a profile that does not exist. Zero means "rate not
             stated"; a live row always carries its configured 500 or 1800. */
          rateBps: 0,
          bills: report.totals.bills,
          taxablePaise: taxable,
          cgstPaise: Math.round(report.totals.taxPaise / 2),
          sgstPaise: report.totals.taxPaise - Math.round(report.totals.taxPaise / 2),
          totalPaise: billed,
        },
      ],
      channels: [{ channel: 'dine_in', orders: report.totals.bills, billedPaise: billed }],
      adjustments: {
        discountPaise: report.totals.discountPaise,
        complimentaryCount: 0,
        serviceChargePaise: 0,
        packagingChargePaise: 0,
        deliveryChargePaise: 0,
        roundOffPaise: 0,
        refundedPaise: report.totals.refundedPaise,
        voidedInvoices: 0,
        duplicateReprints: 0,
      },
      billRegister: report.orders
        .filter((order): order is ReportOrderRow => order.prepStatus !== 'cancelled')
        .slice(0, 5)
        .map((order, index) => ({
          id: order.id,
          invoiceNumber: `SAMPLE/26-27/${String(index + 1).padStart(6, '0')}`,
          documentType: 'receipt',
          status: order.paymentStatus === 'failed' ? 'voided' : 'issued',
          issuedAt: order.placedAt,
          tableLabel: order.tableLabel,
          totalPaise: order.totalPaise,
          taxPaise: order.taxPaise,
          discountPaise: order.discountPaise,
          printCount: 1,
        })),
    },
  };
}

export function ReportsScreen({
  data,
  outlet,
  sampleRange,
}: {
  data?: ReportsScreenData | null;
  /** Which outlet is open, for the switcher in the bar. */
  outlet?: OutletBar | null;
  /**
   * The range the URL asked for, when there is no database to resolve it.
   *
   * Without this the sample report was always the last seven days whatever the
   * URL said: the range chips changed the address bar and nothing else. That is
   * a dead control, and this screen is supposed to have none.
   */
  sampleRange?: ReportRange;
}) {
  const live = Boolean(data);
  const blocked = data?.blocked;

  // No database configured: a clearly-labelled sample report so the layout can
  // be judged. Never mixed with live numbers.
  const range: ReportRange = data?.range ??
    sampleRange ?? {
      key: '7d',
      fromIso: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      toIso: new Date().toISOString(),
      label: 'Sample · last 7 days',
      bucket: 'day',
      days: 7,
    };
  const timezone = data?.timezone ?? 'Asia/Kolkata';
  /* The sample bills are placed relative to `now`, and `now` is the END OF THE
     RANGE it is previewing. Passed the wall clock instead, a custom window in
     the past drew an empty chart under the words "nothing billed" -- the sample
     saying there was no trade on a day it had itself just invented. */
  const report: ReportView = data?.report ?? demoReport(range, timezone, new Date(range.toIso));

  const totals = report.totals;
  const hasBills = totals.bills > 0;
  const billWord = totals.bills === 1 ? 'bill' : 'bills';
  const totalOrders = totals.bills + totals.cancelled;
  const ledgerTruncated = Boolean(data?.ordersTruncated || report.orders.length < totalOrders);

  // The sales totals exclude cancellations, but the ledger intentionally lists
  // both. Use the full order count to describe a capped list accurately.
  const ledgerNote = ledgerTruncated
    ? `Showing the latest ${report.orders.length} of ${
        totalOrders > report.orders.length ? totalOrders : `at least ${report.orders.length + 1}`
      } orders${
        totals.cancelled > 0 ? ` · ${totals.cancelled} cancelled` : ''
      } — sales totals cover all ${totals.bills} billed orders`
    : totalOrders > 0
      ? `All ${totalOrders} orders${
          totals.cancelled > 0 ? ` · ${totals.cancelled} cancelled excluded from sales` : ''
        }`
      : 'No orders in this range';
  const peak = Math.max(0, ...report.buckets.map((b) => b.revenuePaise));
  // The busiest bucket, named under the chart title. A bar chart with no scale
  // tells you the shape of the day but not one number on it, and the number
  // people ask for is "what was my best hour".
  const peakBucket = report.buckets.find((b) => b.revenuePaise === peak);
  // Trade per bucket, drawn as a dashed rule across the chart. Peak tells an
  // owner their best hour; the average tells them what every hour they did not
  // watch actually earned -- the comparison the bars alone do not make.
  const bucketAverage =
    report.buckets.length > 0 ? Math.round(totals.billedPaise / report.buckets.length) : 0;

  // The two dates the range actually covers, in the restaurant's own timezone.
  // Filled back into the picker: a custom range used to load with two blank
  // date fields, so the owner could see the span in the heading but not in the
  // control that set it -- and pressing Apply with them empty submitted
  // nothing at all.
  const fromDate = localDateKey(timezone, new Date(range.fromIso));
  const toDate = localDateKey(timezone, new Date(new Date(range.toIso).getTime() - 1));
  const customActive = range.key === 'custom';
  const itemPeak = Math.max(0, ...report.topItems.map((i) => i.revenuePaise));
  const categoryPeak = Math.max(0, ...report.categories.map((c) => c.revenuePaise));
  // Categories include every order-item line (deleted or uncategorised items
  // remain grouped as "Uncategorised"), unlike the top-20 item list. Their sum
  // is therefore the complete denominator for item-line sales shares.
  const itemLineSalesPaise = report.categories.reduce((sum, row) => sum + row.revenuePaise, 0);

  // The day-end block: live documents when the database has them, and the
  // sample's own closing when the page is the labelled demo.
  const sample = live ? null : sampleClosing(report, timezone, range);
  const dayClosing = data?.dayClosing ?? sample?.dayClosing ?? null;
  const billingSummary = data?.billingSummary ?? sample?.billingSummary ?? null;

  const collectedRatioPct = totals.billedPaise > 0
    ? (totals.collectedPaise / totals.billedPaise) * 100
    : 0;
  const collectedPct = Math.round(collectedRatioPct);
  const collectedAboveBilled = collectedRatioPct > 100;
  const collectedPctLabel = collectedAboveBilled && collectedPct <= 100 ? '>100%' : `${collectedPct}%`;
  const outstandingPct = totals.billedPaise > 0
    ? Math.round((totals.unpaidPaise / totals.billedPaise) * 100)
    : 0;
  const settlementBasePaise = totals.collectedPaise + totals.unpaidPaise;
  const collectedBarPct = settlementBasePaise > 0
    ? (totals.collectedPaise / settlementBasePaise) * 100
    : 0;
  const outstandingBarPct = settlementBasePaise > 0 ? 100 - collectedBarPct : 0;
  const settled = totals.unpaidPaise <= 0;

  return (
    <OwnerPage active="reports" outlet={outlet} wide>
      <OpsSurface>
      <PageHead
        kicker="Reports"
        title="Sales"
        meta={
          <>
            {blocked
              ? 'Sign in to see your takings'
              : live
                ? range.label
                : 'Sample report · fictional takings'}
            <span className="mx-2 text-gink-28">·</span>
            {timezone}
          </>
        }
        actions={
          live && !blocked ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Plain anchors, not <Link>: these URLs are route handlers that
                  answer with an attachment, so a client-side navigation would
                  fetch an RSC payload the route cannot produce. `download`
                  names the file and keeps the report on screen. */}
              <span className="hidden text-[10.5px] font-bold tracking-[0.14em] text-gink-46 uppercase sm:inline">
                Export
              </span>
              <span aria-hidden="true" className="mr-1 hidden h-4 w-px bg-line sm:block" />
              <a className={btn('ghost', 'sm')} href={exportHref('summary', range, timezone)} download>
                Summary CSV
              </a>
              <a className={btn('ghost', 'sm')} href={exportHref('items', range, timezone)} download>
                Item CSV
              </a>
              <a className={btn('solid', 'sm')} href={exportHref('orders', range, timezone)} download>
                Order CSV
              </a>
            </div>
          ) : null
        }
      />

      {blocked && <SignInPrompt reason={blocked} screen="sales report" />}

      {!blocked && outlet?.operatingMode === 'mode_a' ? (
        <Notice
          tone="plain"
          label={`Mode A · Alongside ${outlet.posIntegrationName || 'your existing POS'}`}
          action={
            <Link href="/dashboard/settings#settings-operating-mode" className={btn('ghost', 'sm')}>
              Switch to Mode B
            </Link>
          }
        >
          Financial settlement stays in your existing POS in Mode A, so this tab is hidden from the
          staff rail. Use <Link href="/dashboard/orders" className="underline underline-offset-2">Orders</Link> for
          KOT handoff counts, or switch to Mode B when AutoDine becomes your primary billing system.
        </Notice>
      ) : null}

      {!blocked && (
        <>
          {/* Two facts stated once, at the top, before any figure is read: the
              numbers below are fictional, or the range is empty. */}
          {!live ? (
            <Notice tone="due" label="Database not configured.">
              Showing fictional sample data.
            </Notice>
          ) : null}

          {live && !hasBills ? (
            <Notice
              tone="plain"
              label="Nothing billed in this range."
              action={
                <Link href={rangeHref('7d')} className={btn('ghost', 'sm')}>
                  Last 7 days
                </Link>
              }
            >
              Nothing was billed {customActive ? 'between the dates you picked' : 'in this window'}.
              Sales totals and sales buckets are zero; cancelled orders and any invoices or payment
              records may still appear in the ledger and billing sections below.
            </Notice>
          ) : null}

          {live && data?.warnings?.length ? (
            <Notice tone="plain" label="Some report sections could not be loaded." className="mb-4">
              <ul className="m-0 list-disc pl-5">
                {data.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
              Sales totals remain available; refresh to retry the missing sections.
            </Notice>
          ) : null}

          {/* ------------------------------------------------------- the window
              One bar, two jobs: pick a preset, or edit the exact days. The
              custom fields are pre-filled with the range that is on screen --
              they used to be blank, which meant the owner could read the span
              in the heading but not in the control that set it, and Apply on an
              empty form submitted nothing. */}
          <Card className="mb-4 px-4 py-3.5" data-report-window>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[10.5px] font-bold tracking-[0.14em] text-gink-46 uppercase">
                  Window
                </span>
                {RANGE_TABS.map((tab) => {
                  const current = range.key === tab.key;
                  return (
                    <Link
                      key={tab.key}
                      href={rangeHref(tab.key)}
                      aria-current={current ? 'true' : undefined}
                      data-range={tab.key}
                      className={chipClass(current)}
                    >
                      {tab.label}
                    </Link>
                  );
                })}
                {/* The span is already in the page heading above; repeating it
                    here made the bar say the same dates twice. */}
              </div>

              <form
                className="grid grid-cols-2 items-end gap-x-2 gap-y-1.5 border-hair sm:flex sm:flex-wrap xl:border-l xl:pl-4"
                method="get"
                action="/dashboard/reports"
              >
                <input type="hidden" name="range" value="custom" />
                {/* A label, not a control: "Custom" is not a destination, it is
                    the state the two date fields below are in. On a phone it
                    takes its own row, so From and To stay side by side. */}
                <span className="col-span-full flex w-full items-center pt-1 sm:col-span-1 sm:h-9 sm:w-auto sm:pt-0">
                  {customActive ? (
                    <Tag tone="work">Custom</Tag>
                  ) : (
                    <span className="text-[11.5px] text-gink-46">
                      Custom range
                    </span>
                  )}
                </span>
                <label className="col-span-full flex min-w-0 flex-col gap-1 text-[10.5px] font-medium tracking-[0.06em] text-gink-46 uppercase min-[360px]:col-span-1 sm:w-[140px] sm:shrink-0">
                  From
                  <input
                    type="date"
                    name="from"
                    required
                    aria-label="From"
                    defaultValue={fromDate}
                    className={inputClass}
                  />
                </label>
                <label className="col-span-full flex min-w-0 flex-col gap-1 text-[10.5px] font-medium tracking-[0.06em] text-gink-46 uppercase min-[360px]:col-span-1 sm:w-[140px] sm:shrink-0">
                  To
                  <input
                    type="date"
                    name="to"
                    required
                    aria-label="To"
                    defaultValue={toDate}
                    className={inputClass}
                  />
                </label>
                {/* Its own row on a phone: side by side with two date fields,
                    the year in each native date input was clipped. */}
                <button
                  type="submit"
                  className={`${btn('ghost', 'sm')} col-span-full justify-center sm:col-span-1`}
                >
                  Apply
                </button>
              </form>
            </div>
          </Card>

          {/* ------------------------------------------------------- four figures
              Billed and collected are never merged. Every card says, in small
              type, exactly what its number counts. */}
          <section className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[1.55fr_1fr_1fr_1fr]" aria-labelledby="report-takings">
            <SectionHead
              className="sm:col-span-2 xl:col-span-4"
              title={<span id="report-takings">Takings</span>}
              meta={range.label}
            />
            {/* Sales leads: it is the figure an owner opens this screen for, so
                it gets the display size, the only accent rule on the row and a
                sparkline of the same buckets the chart below draws. Collected
                and Outstanding stay the same object at the same weight -- they
                are answers to a question asked because of this number, not
                four equal boxes. */}
            <SalesHero
              billedPaise={totals.billedPaise}
              bills={totals.bills}
              averageBillPaise={totals.averageBillPaise}
              buckets={report.buckets}
              peak={peak}
              rangeLabel={range.label}
            />
            <Figure
              label="Collected"
              value={<Money value={totals.collectedPaise} />}
              note="Recorded against these orders · before refunds"
              icon="check"
              iconTone="pine"
              waveTone="green"
              waveVariant="b"
              waveId="rep-wave-collected"
              foot={
                <>
                  <span>Share of sales</span>
                  <span className="font-semibold text-[var(--p-live)]">{collectedPctLabel}</span>
                </>
              }
            />
            <Figure
              label="Outstanding"
              value={<Money value={totals.unpaidPaise} />}
              note="Order total less recorded payments"
              /* Alert, not green: this is the figure to chase. Green said
                 "this is running", which is the opposite of the meaning. */
              tone={totals.unpaidPaise > 0 ? 'due' : 'plain'}
              icon="wallet"
              iconTone={totals.unpaidPaise > 0 ? 'orange' : 'forest'}
              waveTone="orange"
              waveVariant="c"
              waveId="rep-wave-unpaid"
              foot={
                <>
                  <span>Share of sales</span>
                  <span className="font-semibold text-gink-64">{outstandingPct}%</span>
                </>
              }
            />
            {/* Full width on a phone: a lone half-card on the last row reads as
                a layout that ran out, not as a fourth figure. */}
            <div className="[&>div]:h-full">
              <Figure
                label="Average bill"
                value={<Money value={totals.averageBillPaise} />}
                note={hasBills ? 'Sales ÷ bills' : 'No bills in this range'}
                icon="star"
                iconTone="orange"
                waveTone="orange"
                waveVariant="d"
                waveId="rep-wave-avg"
                foot={
                  <>
                    <span>Across</span>
                    <span className="font-semibold text-gink-64">
                      {totals.bills} {billWord}
                    </span>
                  </>
                }
              />
            </div>
          </section>

          {/* ------------------------------------------------------ the settlement
              The one thing this screen should be remembered for: the distance
              between what was billed and what reached the counter, as one bar
              with the gap in words underneath. Two figures on separate cards
              can both be read without noticing the difference between them. */}
          {hasBills ? (
            <Card className="mt-3 px-5 py-4" data-settlement>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-[13px] font-semibold tracking-[-0.012em] text-gink">
                  Settlement of {totals.bills} bill{totals.bills === 1 ? '' : 's'}
                </h2>
                <span className="text-[12.5px] text-gink-46 tabular-nums">
                  {collectedPctLabel} of {inr(paiseToRupees(totals.billedPaise))} collected
                </span>
              </div>
              <div
                role="img"
                aria-label={`Settlement: ${inr(paiseToRupees(totals.collectedPaise))} collected (${collectedPctLabel}) and ${inr(
                  paiseToRupees(totals.unpaidPaise),
                )} still to collect, of ${inr(paiseToRupees(totals.billedPaise))} billed.`}
                className="mt-3.5 flex h-3 w-full overflow-hidden rounded-full bg-paper-deep shadow-[inset_0_0_0_1px_var(--p-line)]"
              >
                <span
                  className="h-full bg-[var(--p-live)] transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${collectedBarPct}%` }}
                />
                {totals.unpaidPaise > 0 ? (
                  <span
                    className="h-full bg-[var(--p-due)] transition-[width] duration-300 motion-reduce:transition-none"
                    style={{ width: `${outstandingBarPct}%` }}
                  />
                ) : null}
              </div>
              {/* The two ends of the bar, named in words as well as colour: a
                  legend like this is what makes the bar readable without
                  distinguishing green from red on a greasy screen. */}
              <div className="mt-2 flex items-center justify-between gap-3 text-[10.5px] text-gink-46">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-[7px] rounded-full bg-[var(--p-live)]" />
                  Collected
                </span>
                {totals.unpaidPaise > 0 ? (
                  <span className="flex items-center gap-1.5">
                    To collect
                    <span aria-hidden="true" className="size-[7px] rounded-full bg-[var(--p-due)]" />
                  </span>
                ) : null}
              </div>
              <dl className="mt-3.5 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-0">
                <div className="flex items-baseline justify-between gap-3 sm:block">
                  <dt className="text-[10.5px] font-medium tracking-[0.06em] text-gink-46 uppercase">
                    Paid on these orders
                  </dt>
                  <dd className="m-0 text-[13px] text-gink tabular-nums sm:mt-0.5">
                    <Money value={totals.collectedPaise} />
                    <span className="ml-1.5 text-[10.5px] text-gink-46">
                      {' '}
                      {collectedPctLabel}
                    </span>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-hair pt-2 sm:block sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
                  <dt className="text-[10.5px] font-medium tracking-[0.06em] text-gink-46 uppercase">
                    Still to collect
                  </dt>
                  <dd
                    className={[
                      'm-0 text-[13px] tabular-nums sm:mt-0.5',
                      settled ? 'text-gink-64' : 'text-[var(--p-due)]',
                    ].join(' ')}
                  >
                    <Money value={totals.unpaidPaise} />
                    {totals.unpaidPaise > 0 ? (
                      <span className="ml-1.5 text-[10.5px] text-gink-46">
                        {' '}
                        {outstandingPct}%
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-hair pt-2 sm:block sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
                  <dt className="text-[10.5px] font-medium tracking-[0.06em] text-gink-46 uppercase">
                    Refunded on these orders
                  </dt>
                  <dd className="m-0 text-[13px] text-gink tabular-nums sm:mt-0.5">
                    <Money value={totals.refundedPaise} />
                  </dd>
                </div>
              </dl>
              <p className="mt-2.5 text-[11.5px] leading-[1.5] text-gink-46">
                {settled
                  ? 'Recorded payments cover the billed orders in this range. Refunds are shown separately.'
                  : 'Collected is the gross recorded amount against orders placed in this range; the remainder is still outstanding. Refunds are shown separately.'}
              </p>
              {collectedAboveBilled ? (
                <p className="mt-1.5 text-[11.5px] leading-[1.5] text-[var(--p-due)]">
                  Recorded payments exceed billed sales in this range. Review the payment records;
                  refunds are not netted into this figure.
                </p>
              ) : null}
            </Card>
          ) : null}

          {/* ------------------------------------------------- chart + methods */}
          <SectionHead
            className="mt-7"
            title={<span id="report-trade">Trade</span>}
            meta={
              range.bucket === 'hour'
                ? 'Sales by the hour · how bills were paid'
                : 'Sales by day · how bills were paid'
            }
          />
          <div className="mt-0 grid gap-4 xl:grid-cols-[1.8fr_1fr]">
            <Panel
              title={`Sales by ${range.bucket}`}
              meta={
                /* The chart's own scale, in words. A bar chart with no axis
                   tells you the shape of the day and not one number on it, and
                   the number people ask is "what was my best hour". */
                peak > 0 && peakBucket
                  ? `Peak ${inr(paiseToRupees(peak))} · ${peakBucket.label}`
                  : `Billed · ${range.label}`
              }
              bodyClassName="px-4 py-4 sm:px-5 sm:py-5"
            >
              {peak > 0 ? (
                <div className="min-w-0">
                  <div className="flex min-w-0 items-end gap-2">
                    {/* The scale, drawn: three ticks against the same floor the
                        bars stand on. Hidden on a phone, where 46px of axis is
                        a fifth of the chart. */}
                    <div
                      aria-hidden="true"
                      className="hidden h-[150px] w-[46px] shrink-0 flex-col justify-between pb-[22px] text-right text-[10px] text-gink-46 tabular-nums sm:flex xl:h-[196px]"
                    >
                      <span>{inr(paiseToRupees(peak))}</span>
                      <span>{inr(paiseToRupees(Math.round(peak / 2)))}</span>
                      <span>₹0</span>
                    </div>
                    {/* One image for a screen reader, because thirty <div> bars
                        announce as nothing at all. The detail stays in each
                        bar's title for a mouse. The dashed rule is the trade
                        per bucket; it sits over the bars, so it is inside the
                        same aria-hidden layer as they are. */}
                    <div className="relative min-w-0 flex-1">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 z-[1] border-t border-dashed border-[var(--p-line-soft)]"
                        style={{ bottom: `${22 + Math.round((bucketAverage / peak) * 150)}px` }}
                      />
                      <div
                        role="img"
                        aria-label={`Sales by ${range.bucket}, ${range.label}. Busiest: ${peakBucket?.label ?? ''}, ${inr(
                          paiseToRupees(peak),
                        )}. Average ${inr(paiseToRupees(bucketAverage))} per ${range.bucket}. ${totals.bills} bill${
                          totals.bills === 1 ? '' : 's'
                        } in the range.`}
                        className="flex min-w-0 flex-1 items-end gap-[3px]"
                      >
                        {report.buckets.map((bucket, i) => (
                          <Bar
                            key={bucket.key}
                            label={bucket.label}
                            value={bucket.revenuePaise}
                            peak={peak}
                            bills={bucket.bills}
                            showLabel={everyNth(report.buckets.length, i)}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 border-t border-hair pt-2.5 text-[11.5px] text-gink-46 tabular-nums">
                    Billed <Money value={totals.billedPaise} /> across {totals.bills} bill
                    {totals.bills === 1 ? '' : 's'}
                    {hasBills ? ` · average ${inr(paiseToRupees(totals.averageBillPaise))} a bill` : ''}
                    {report.buckets.length > 1
                      ? ` · ${inr(paiseToRupees(bucketAverage))} a ${range.bucket} (dashed line)`
                      : ''}
                    {totals.cancelled > 0 ? ` · ${totals.cancelled} cancelled excluded` : ''}
                  </p>
                </div>
              ) : (
                <Empty>
                  Nothing billed in this range yet. The chart fills in as orders are placed.
                </Empty>
              )}
            </Panel>

            <Panel title="Payments on these orders" meta="Orders placed in range · payment/refund entries">
              {report.methods.length > 0 || totals.unpaidPaise > 0 ? (
                <>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {report.methods.map((m) => {
                      const pct = Math.round(share(m.recordedPaise, totals.collectedPaise));
                      return (
                        <li key={m.method}>
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-[12.5px] text-gink">{methodLabel(m.method)}</span>
                            <span className="text-[12.5px] text-gink tabular-nums">
                              <Money value={m.recordedPaise} />
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <span className="h-1 flex-1 overflow-hidden rounded-full bg-paper-deep">
                              <span
                                className="block h-full rounded-full bg-gink/70"
                                style={{ width: `${share(m.recordedPaise, totals.collectedPaise)}%` }}
                              />
                            </span>
                            <span className="w-[104px] shrink-0 whitespace-nowrap text-right text-[10.5px] text-gink-46 tabular-nums">
                              <span className="text-gink-64">{pct}%</span> · {m.count} {m.count === 1 ? 'entry' : 'entries'}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                    {totals.unpaidPaise > 0 ? (
                      <li className="border-t border-hair pt-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="text-[12.5px] text-gink-64">Not settled yet</span>
                          <span className="text-[12.5px] text-[var(--p-due)] tabular-nums">
                            <Money value={totals.unpaidPaise} />
                          </span>
                        </div>
                      </li>
                    ) : null}
                  </ul>
                  <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-hair pt-3 text-[12.5px] font-medium text-gink">
                    <span>Collected</span>
                    <span className="tabular-nums">
                      <Money value={totals.collectedPaise} />
                    </span>
                  </p>
                  {totals.refundedPaise > 0 && (
                    <p className="mt-1 text-[11.5px] text-gink-46">
                      Refunded on these orders: <Money value={totals.refundedPaise} />
                    </p>
                  )}
                </>
              ) : (
                <Empty>No payments recorded in this range.</Empty>
              )}
            </Panel>
          </div>

          {/* ------------------------------------------------ what sold, ranked */}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel title="Top items" meta="Share of all item-line sales">
              {report.topItems.length > 0 ? (
                <>
                  <RankList
                    rows={report.topItems}
                    peak={itemPeak}
                    quantityLabel="sold"
                    totalPaise={itemLineSalesPaise}
                  />
                  <p className="mt-3 border-t border-hair pt-2.5 text-[11.5px] leading-[1.5] text-gink-46">
                    Non-cancelled line amounts use quantity × saved unit price. Discounts, charges
                    and tax are reconciled at order level, so item shares need not add up to billed sales.
                  </p>
                </>
              ) : (
                <Empty>Nothing sold in this range.</Empty>
              )}
            </Panel>

            <Panel title="By category" meta="Share of all item-line sales">
              {report.categories.length > 0 ? (
                <>
                  <RankList
                    rows={report.categories}
                    peak={categoryPeak}
                    quantityLabel="sold"
                    totalPaise={itemLineSalesPaise}
                  />
                  <p className="mt-3 border-t border-hair pt-2.5 text-[11.5px] leading-[1.5] text-gink-46">
                    Historical sales follow each menu item&apos;s current category; deleted or
                    uncategorised items appear under Uncategorised.
                  </p>
                </>
              ) : (
                <Empty>No dishes sold in this range.</Empty>
              )}
            </Panel>
          </div>

          {/* --------------------------------------------------------- the ledger */}
          <section className="mt-5" aria-labelledby="report-ledger">
            <SectionHead
              title={<span id="report-ledger">Order ledger</span>}
              meta={
                /* Distinguish the capped all-order ledger from range-wide sales totals. */
                ledgerNote
              }
            />
            <Card className="overflow-hidden">
              {/* A seven-column ledger at 390px is a sideways scroll through
                  blank cells, so the phone gets a two-line row per bill; the
                  table starts at lg, where every column fits. */}
              {report.orders.length > 0 ? (
                <ul className="m-0 flex list-none flex-col divide-y divide-hair p-0 lg:hidden">
                  {report.orders.map((order) => {
                    const outstanding = Math.max(0, order.totalPaise - order.paidPaise);
                    const cancelled = order.prepStatus === 'cancelled';
                    return (
                      <li key={order.id} className="px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="flex min-w-0 items-baseline gap-2">
                            <span className="font-mono text-[11.5px] text-gink-46">{order.code}</span>
                            <span className="truncate text-[12.5px] text-gink">
                              {order.tableLabel ?? 'Takeaway'}
                            </span>
                          </span>
                          <span
                            className={[
                              'shrink-0 text-[13px] tabular-nums',
                              cancelled ? 'text-gink-46 line-through' : 'text-gink',
                            ].join(' ')}
                          >
                            <Money value={order.totalPaise} />
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-gink-46">
                          <span className="tabular-nums">
                            {dateTimeInZone(timezone, order.placedAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          {cancelled ? (
                            <Tag tone="failed">Cancelled</Tag>
                          ) : (
                            <PrepPill
                              state={
                                order.prepStatus === 'preparing' ||
                                order.prepStatus === 'ready' ||
                                order.prepStatus === 'served'
                                  ? order.prepStatus
                                  : 'new'
                              }
                            />
                          )}
                          <PaymentPill
                            state={
                              order.paymentStatus === 'pending'
                                ? 'pending'
                                : order.paymentStatus === 'failed'
                                  ? 'failed'
                                  : 'paid'
                            }
                          />
                          {outstanding > 0 && !cancelled ? (
                            <span className="ml-auto text-[var(--p-due)] tabular-nums">
                              <Money value={outstanding} /> due
                            </span>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {report.orders.length > 0 ? (
                <TableWrap className="hidden lg:block">
                  <table className={tableClass} data-report-ledger>
                    <thead>
                      <tr>
                        <Th>Time</Th>
                        <Th>Order</Th>
                        <Th>Table</Th>
                        <Th>Kitchen</Th>
                        <Th>Payment</Th>
                        <Th align="right">Total</Th>
                        <Th align="right">Outstanding</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.orders.map((order) => {
                        const outstanding = Math.max(0, order.totalPaise - order.paidPaise);
                        const cancelled = order.prepStatus === 'cancelled';
                        return (
                          <Tr key={order.id} data-void={cancelled ? 'true' : undefined}>
                            <Td>
                              <span className="text-[12.5px] text-gink-64 tabular-nums">
                                {dateTimeInZone(timezone, order.placedAt)}
                              </span>
                            </Td>
                            <Td>
                              <span className="font-mono text-[12.5px] text-gink-64">{order.code}</span>
                            </Td>
                            <Td>{order.tableLabel ?? 'Takeaway'}</Td>
                            <Td>
                              {cancelled ? (
                                <Tag tone="failed">Cancelled</Tag>
                              ) : (
                                <PrepPill
                                  state={
                                    order.prepStatus === 'preparing' ||
                                    order.prepStatus === 'ready' ||
                                    order.prepStatus === 'served'
                                      ? order.prepStatus
                                      : 'new'
                                  }
                                />
                              )}
                            </Td>
                            <Td>
                              <PaymentPill
                                state={
                                  order.paymentStatus === 'pending'
                                    ? 'pending'
                                    : order.paymentStatus === 'failed'
                                      ? 'failed'
                                      : 'paid'
                                }
                              />
                            </Td>
                            <Td align="right" className={cancelled ? 'text-gink-46 line-through' : ''}>
                              <Money value={order.totalPaise} />
                            </Td>
                            <Td align="right">
                              {outstanding > 0 && !cancelled ? (
                                <span className="text-[var(--p-due)]">
                                  <Money value={outstanding} />
                                </span>
                              ) : (
                                <span className="text-gink-28">—</span>
                              )}
                            </Td>
                          </Tr>
                        );
                      })}
                    </tbody>
                    {/* The totals, not a sum of the rows above: a long day is
                        paged, and a footer that added the visible rows would
                        quietly under-report. These come from the same totals
                        the four figures at the top use. */}
                    <tfoot>
                      <tr className="bg-paper-deep/50">
                        <Td colSpan={5} className="text-[11.5px] font-medium text-gink-64">
                          Sales totals for {totals.bills} billed order{totals.bills === 1 ? '' : 's'}
                          {ledgerTruncated
                            ? ` · ${report.orders.length} of ${
                                totalOrders > report.orders.length ? totalOrders : `at least ${report.orders.length + 1}`
                              } total orders shown as rows`
                            : ''}
                        </Td>
                        <Td align="right" className="text-[12.5px] font-semibold text-gink">
                          <Money value={totals.billedPaise} />
                        </Td>
                        <Td align="right" className="text-[12.5px] font-semibold">
                          {totals.unpaidPaise > 0 ? (
                            <span className="text-[var(--p-due)]">
                              <Money value={totals.unpaidPaise} />
                            </span>
                          ) : (
                            <span className="text-gink-46">—</span>
                          )}
                        </Td>
                      </tr>
                    </tfoot>
                  </table>
                </TableWrap>
              ) : (
                <div className="px-4 py-4">
                  <Empty>No bills in this range.</Empty>
                </div>
              )}
            </Card>
          </section>

          {/* ------------------------------------ Billing v2: GST, Z-Report & Register */}
          {dayClosing || billingSummary ? (
            <section className="mt-5" aria-labelledby="report-closing">
              <SectionHead
                title={
                  <span id="report-closing">{dayClosing ? 'Day-end & GST' : 'GST & billing'}</span>
                }
                meta={
                  dayClosing
                    ? `Day-end close for ${dayClosing.businessDate} · Billing Spec v2.0`
                    : 'Issued documents in this range'
                }
                action={
                  !live ? (
                    <span className="text-[11.5px] text-gink-46">Sample · derived from the fictional bills above</span>
                  ) : undefined
                }
              />
              {dayClosing ? (
                <p className="mb-2 text-[11.5px] leading-[1.5] text-gink-46">
                  The close is for {dayClosing.businessDate} in restaurant-local time: orders use
                  placement time; recorded payments use recorded time (legacy rows fall back to creation
                  time); refund rows use creation time; and invoice counts use issue time.
                </p>
              ) : null}
              {live && billingSummary ? (
                <p className="mb-3 text-[11.5px] leading-[1.5] text-gink-46">
                  In the selected range, channel and sales adjustments use order placement; GST,
                  register and void counts use invoice issue; refunds use payment-row creation time
                  (`created_at`); duplicate reprints use reprint time.
                </p>
              ) : null}
              {!live && range.days > 1 ? (
                <p className="mb-3 text-[11.5px] leading-[1.5] text-gink-46">
                  No sample Z-report is shown for a multi-day range: period totals are not a single-day
                  close.
                </p>
              ) : null}

              <div className="grid gap-4 xl:grid-cols-3">
                {dayClosing ? (
                  <Panel
                    title="Day-end Z-Report closing"
                    meta={dayClosing.businessDate}
                    bodyClassName="px-5 py-4"
                  >
                    <div className="rounded-[var(--p-r-block)] border border-hair bg-[var(--p-paper-veil)] px-4 py-3">
                      <div className="text-[10.5px] font-bold tracking-[0.14em] text-gink-46 uppercase">
                        Expected cash drawer
                      </div>
                      <div className="mt-1 text-[22px] leading-none font-semibold text-gink tabular-nums">
                        <Money value={dayClosing.expectedCashDrawerPaise} />
                      </div>
                      <div className="mt-1 text-[11.5px] text-gink-46">
                        Cash <Money value={dayClosing.cashCollectedPaise} /> − refunds{' '}
                        <Money value={dayClosing.cashRefundedPaise} />
                      </div>
                    </div>
                    <dl className="mt-3">
                      <ClosingRow label="Gross sales">
                        <Money value={dayClosing.grossSalesPaise} />
                      </ClosingRow>
                      <ClosingRow label="Discounts">
                        <Money value={dayClosing.discountPaise} />
                      </ClosingRow>
                      <ClosingRow label="Charges">
                        <Money value={dayClosing.chargesPaise} />
                      </ClosingRow>
                      <ClosingRow label="Net billed">
                        <Money value={dayClosing.netBilledPaise} />
                      </ClosingRow>
                      <ClosingRow label="Tax">
                        <Money value={dayClosing.taxPaise} />
                      </ClosingRow>
                      <ClosingRow label="UPI">
                        <Money value={dayClosing.upiCollectedPaise} />
                      </ClosingRow>
                      <ClosingRow label="Card">
                        <Money value={dayClosing.cardCollectedPaise} />
                      </ClosingRow>
                      <ClosingRow label="Other">
                        <Money value={dayClosing.otherCollectedPaise} />
                      </ClosingRow>
                      <ClosingRow label="Refunds">
                        <Money value={dayClosing.totalRefundedPaise} />
                      </ClosingRow>
                      <ClosingRow label="Invoices">
                        {dayClosing.issuedInvoices} issued · {dayClosing.voidedInvoices} voided
                      </ClosingRow>
                      <ClosingRow label="Open unpaid">
                        {dayClosing.openUnpaidOrders}
                      </ClosingRow>
                    </dl>
                  </Panel>
                ) : null}

                {billingSummary ? (
                  <Panel title="GST tax summary" meta="By mode &amp; rate" bodyClassName="px-5 py-4">
                    {billingSummary.gstSummary.length > 0 ? (
                      <ul className="m-0 flex list-none flex-col gap-3 p-0">
                        {billingSummary.gstSummary.map((row) => (
                          <li key={`${row.mode}-${row.rateBps}`}>
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-[12.5px] text-gink">
                                {row.mode === 'regular'
                                  ? row.rateBps > 0
                                    ? `Regular ${(row.rateBps / 100).toFixed(0)}%`
                                    : 'Regular GST'
                                  : row.mode === 'composition'
                                    ? 'Composition · Bill of Supply'
                                    : 'Normal · No GST'}
                              </span>
                              <span className="shrink-0 text-[12.5px] text-gink tabular-nums">
                                <Money value={row.cgstPaise + row.sgstPaise} />
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11.5px] text-gink-46 tabular-nums">
                              {row.bills} bill{row.bills === 1 ? '' : 's'} · taxable{' '}
                              {inr(paiseToRupees(row.taxablePaise))}
                              {row.cgstPaise + row.sgstPaise > 0
                                ? ` · CGST ${inr(paiseToRupees(row.cgstPaise))} · SGST ${inr(
                                    paiseToRupees(row.sgstPaise),
                                  )}`
                                : row.mode === 'normal'
                                  ? ' · no GST charged'
                                  : ''}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Empty>No issued invoices in this range.</Empty>
                    )}
                    <p className="mt-3 text-[11.5px] leading-[1.5] text-gink-46">
                      What the bills charged at issue. GST is extracted once at document level and is
                      not recalculated afterwards; this is not a filing-ready return.
                    </p>
                  </Panel>
                ) : null}

                {billingSummary ? (
                  <Panel title="Channel mix" meta="Dine-in · Takeaway · Delivery" bodyClassName="px-5 py-4">
                    {billingSummary.channels.length > 0 ? (
                      <ul className="m-0 flex list-none flex-col gap-3 p-0">
                        {billingSummary.channels.map((ch) => {
                          const whole = billingSummary.channels.reduce((sum, row) => sum + row.billedPaise, 0);
                          return (
                            <li key={ch.channel}>
                              <div className="flex items-baseline justify-between gap-3">
                                <span className="text-[12.5px] text-gink">{channelLabel(ch.channel)}</span>
                                <span className="text-[12.5px] text-gink tabular-nums">
                                  <Money value={ch.billedPaise} />
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2">
                                <span className="h-1 flex-1 overflow-hidden rounded-full bg-paper-deep">
                                  <span
                                    className="block h-full rounded-full bg-[var(--p-accent)]/60"
                                    style={{ width: `${share(ch.billedPaise, whole)}%` }}
                                  />
                                </span>
                                <span className="w-[62px] shrink-0 text-right text-[10.5px] text-gink-46 tabular-nums">
                                  {ch.orders} order{ch.orders === 1 ? '' : 's'}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <Empty>No channel orders in this range.</Empty>
                    )}
                    <dl className="mt-3 border-t border-hair pt-2.5">
                      <ClosingRow label="Discounts">
                        <Money value={billingSummary.adjustments.discountPaise} />
                      </ClosingRow>
                      <ClosingRow label="Charges total">
                        <Money
                          value={
                            billingSummary.adjustments.serviceChargePaise +
                            billingSummary.adjustments.packagingChargePaise +
                            billingSummary.adjustments.deliveryChargePaise
                          }
                        />
                      </ClosingRow>
                      <ClosingRow label="Service charge">
                        <Money value={billingSummary.adjustments.serviceChargePaise} />
                      </ClosingRow>
                      <ClosingRow label="Packaging charge">
                        <Money value={billingSummary.adjustments.packagingChargePaise} />
                      </ClosingRow>
                      <ClosingRow label="Delivery charge">
                        <Money value={billingSummary.adjustments.deliveryChargePaise} />
                      </ClosingRow>
                      <ClosingRow label="Round-off">
                        <Money value={billingSummary.adjustments.roundOffPaise} />
                      </ClosingRow>
                      <ClosingRow label="Complimentary orders">
                        {billingSummary.adjustments.complimentaryCount}
                      </ClosingRow>
                      <ClosingRow label="Voided invoices">
                        {billingSummary.adjustments.voidedInvoices}
                      </ClosingRow>
                      <ClosingRow label="Refunds posted in range">
                        <Money value={billingSummary.adjustments.refundedPaise} />
                      </ClosingRow>
                      <ClosingRow label="Duplicate reprints">
                        {billingSummary.adjustments.duplicateReprints}
                      </ClosingRow>
                    </dl>
                  </Panel>
                ) : null}
              </div>

              {billingSummary && billingSummary.billRegister.length > 0 ? (
                <>
                  <div className="mt-4">
                    <SectionHead
                      title="Bill register"
                      meta={
                        !live
                          ? `${billingSummary.billRegister.length} fictional examples`
                          : billingSummary.billRegister.length >= REPORT_BILL_REGISTER_LIMIT
                            ? `Latest ${REPORT_BILL_REGISTER_LIMIT} documents · summary totals cover the full range`
                            : 'All issued & voided documents in this range'
                      }
                    />
                  </div>
                  <Card className="overflow-hidden">
                    <ul className="divide-y divide-hair sm:hidden">
                      {billingSummary.billRegister.map((inv) => (
                        <li key={inv.id} className="flex flex-col gap-2 px-4 py-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              {live ? (
                                <Link
                                  href={`/invoice/${inv.id}`}
                                  className="block truncate font-mono text-[12.5px] font-semibold text-gink underline decoration-hair-strong underline-offset-2"
                                >
                                  {inv.invoiceNumber}
                                </Link>
                              ) : (
                                <span className="block truncate font-mono text-[12.5px] font-semibold text-gink">
                                  {inv.invoiceNumber}
                                </span>
                              )}
                              <span className="mt-0.5 block text-[11.5px] text-gink-64">
                                {documentLabel(inv.documentType)} · {inv.tableLabel ?? 'Counter'}
                              </span>
                            </div>
                            <Tag tone={inv.status === 'voided' ? 'failed' : 'live'}>
                              {inv.status === 'voided' ? 'Voided' : 'Issued'}
                            </Tag>
                          </div>
                          <div className="flex items-baseline justify-between gap-3 border-t border-hair/60 pt-2 text-[11.5px] text-gink-64 tabular-nums">
                            <span>
                              Tax <Money value={inv.taxPaise} /> · {inv.printCount} cop{inv.printCount === 1 ? 'y' : 'ies'} logged
                            </span>
                            <span className="text-[13.5px] font-semibold text-gink">
                              <Money value={inv.totalPaise} />
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="hidden sm:block">
                    <TableWrap>
                      <table className={tableClass}>
                        <thead>
                          <tr>
                            <Th>Invoice no.</Th>
                            <Th>Type</Th>
                            <Th>Table / channel</Th>
                            <Th>Status</Th>
                            <Th align="right">Tax</Th>
                            <Th align="right">Total</Th>
                            <Th align="right">Copies logged</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {billingSummary.billRegister.map((inv) => (
                            <Tr key={inv.id}>
                              <Td className="whitespace-nowrap">
                                {live ? (
                                  <Link
                                    href={`/invoice/${inv.id}`}
                                    className="font-mono font-medium text-gink underline decoration-hair-strong underline-offset-2"
                                  >
                                    {inv.invoiceNumber}
                                  </Link>
                                ) : (
                                  <span className="font-mono font-medium text-gink">{inv.invoiceNumber}</span>
                                )}
                              </Td>
                              <Td className="whitespace-nowrap">
                                <span className="text-[12.5px] text-gink-64">{documentLabel(inv.documentType)}</span>
                              </Td>
                              <Td className="whitespace-nowrap">{inv.tableLabel ?? 'Counter'}</Td>
                              <Td>
                                <Tag tone={inv.status === 'voided' ? 'failed' : 'live'}>
                                  {inv.status === 'voided' ? 'Voided' : 'Issued'}
                                </Tag>
                              </Td>
                              <Td align="right" className="whitespace-nowrap">
                                <Money value={inv.taxPaise} />
                              </Td>
                              <Td align="right" className="whitespace-nowrap">
                                <Money value={inv.totalPaise} />
                              </Td>
                              <Td align="right" className="tabular-nums">
                                {inv.printCount}
                              </Td>
                            </Tr>
                          ))}
                        </tbody>
                      </table>
                    </TableWrap>
                    </div>
                  </Card>
                  <p className="mt-2 text-[11.5px] leading-[1.5] text-gink-46">
                    Per-invoice copy counts are lifetime audit records, not confirmation that paper
                    printed. Duplicate reprints above are filtered by reprint time in this range.
                  </p>
                </>
              ) : null}
            </section>
          ) : null}

          {totals.taxPaise > 0 || totals.discountPaise > 0 || totals.cancelled > 0 ? (
            <div className="mt-5">
              <Notice tone="plain" label="Tax & exclusions" className="mb-0">
                GST <Money value={totals.taxPaise} /> across {totals.bills} bill
                {totals.bills === 1 ? '' : 's'}
                {totals.discountPaise > 0 && (
                  <>
                    {' '}· discounts <Money value={totals.discountPaise} />
                  </>
                )}
                {totals.cancelled > 0 && (
                  <>
                    {' '}· {totals.cancelled} cancelled bill
                    {totals.cancelled === 1 ? '' : 's'} excluded from every figure above
                  </>
                )}
                .
              </Notice>
            </div>
          ) : null}
        </>
      )}
      </OpsSurface>
    </OwnerPage>
  );
}
