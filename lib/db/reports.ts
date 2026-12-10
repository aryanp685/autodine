/**
 * Sales reports.
 *
 * WHY THE AGGREGATION IS NOT IN THIS FILE
 *
 * A 30-day report at a busy venue is thousands of bills and tens of thousands
 * of lines. PostgREST has no join, so building that in TypeScript would mean
 * fetching the orders, then chunking every order id into `.in()` lists for
 * order_items and payments -- dozens of round trips per page load, each one
 * capped by URL length. `public.report_sales()` does it in one query. This
 * module owns everything the database should not: the range the owner asked
 * for, filling the empty buckets, shaping the payload into types, and writing
 * the CSV.
 *
 * BILLED AND COLLECTED ARE TWO DIFFERENT NUMBERS
 *
 *   billed     what the restaurant sold. Sum of order totals.
 *   collected  what it was actually paid. Sum of recorded payments.
 *   unpaid     the gap. In a QR-ordering restaurant this is most of the
 *              evening, and it is the number an owner chases.
 *
 * Reporting one as the other is the easiest way to tell someone they had their
 * best day ever on a day nobody has paid for yet. Every surface that shows
 * these carries the definition next to it.
 */

import { getStaffContextDetailed, type StaffContext } from './staff';
import {
  RESTAURANT_TIME_ZONE,
  hourInZone,
  localDateKey,
  localDateParts,
  normalizeTimeZone,
  startOfDayOffsetUtc,
  startOfLocalDayUtc,
  startOfDayUtc,
} from './time';

/* ======================================================================= range */

export type ReportRangeKey = 'today' | '7d' | '30d' | 'custom';


/** Nobody needs a report longer than this, and a typo in a date picker is cheaper to refuse. */
export const MAX_RANGE_DAYS = 366;

/** How many orders the screen lists. The totals above it never truncate. */
export const REPORT_ORDER_LIMIT = 100;

/** Database ceiling for an order CSV; larger ranges fail closed instead of exporting a partial file. */
export const REPORT_ORDER_EXPORT_LIMIT = 10_000;

/** Database cap on the inline bill register; its note always distinguishes this from summary totals. */
export const REPORT_BILL_REGISTER_LIMIT = 200;

/** Database cap on item lines in one CSV export. Reaching it fails closed. */
export const REPORT_LINE_EXPORT_LIMIT = 20_000;

export function isReportRangeKey(value: string | undefined | null): value is ReportRangeKey {
  return value === 'today' || value === '7d' || value === '30d' || value === 'custom';
}

export type ReportRange = {
  key: ReportRangeKey;
  /** Inclusive. */
  fromIso: string;
  /** Exclusive: the instant the range ends. */
  toIso: string;
  /** Written for a human: 'Today · 21 Oct 2026'. */
  label: string;
  bucket: 'hour' | 'day';
  /** Whole local days the range covers. 1 for today and for a single custom day. */
  days: number;
};

type LocalDate = { year: number; month: number; day: number };

/** 'YYYY-MM-DD' -> parts, or null. Rejects 2026-02-31 as well as nonsense. */
export function parseIsoDate(value: string | undefined | null): LocalDate | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function formatDay(timeZone: string, at: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(at);
}

function formatDayShort(timeZone: string, at: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
  }).format(at);
}

/** Whole local days between two UTC instants that are already local midnights. */
function dayCount(from: Date, toExclusive: Date): number {
  const ms = toExclusive.getTime() - from.getTime();
  return Math.max(1, Math.round(ms / 86_400_000));
}

function build(
  key: ReportRangeKey,
  timeZone: string,
  from: Date,
  toExclusive: Date,
  label: string,
): ReportRange {
  const days = dayCount(from, toExclusive);
  return {
    key,
    fromIso: from.toISOString(),
    toIso: toExclusive.toISOString(),
    label,
    // A single day is worth an hour-by-hour chart. Anything longer becomes a
    // wall of sixty labels and is easier to read day by day.
    bucket: days === 1 ? 'hour' : 'day',
    days,
  };
}

/**
 * Turn the requested key into a concrete range on the restaurant's clock.
 *
 * A custom range with an unparseable date falls back to today rather than
 * throwing: the owner is looking at a screen, not an API, and a crash on a
 * half-typed date is a worse answer than showing them today.
 */
export function resolveRange(
  key: ReportRangeKey,
  timeZone: string,
  now: Date = new Date(),
  custom: { from?: string; to?: string } = {},
): ReportRange {
  timeZone = normalizeTimeZone(timeZone);
  if (key === 'custom') {
    const fromParts = parseIsoDate(custom.from);
    const toParts = parseIsoDate(custom.to);

    if (fromParts || toParts) {
      const startParts = fromParts ?? { ...(toParts as LocalDate), day: (toParts as LocalDate).day - 6 };
      const endParts = toParts ?? fromParts ?? startParts;

      let from = startOfLocalDayUtc(timeZone, startParts);
      let toExclusive = startOfLocalDayUtc(timeZone, { ...endParts, day: endParts.day + 1 });

      // A backwards range is a slip of the date picker, not a request to fail.
      if (from >= toExclusive) {
        const swapFrom = startOfLocalDayUtc(timeZone, endParts);
        const swapTo = startOfLocalDayUtc(timeZone, { ...startParts, day: startParts.day + 1 });
        from = swapFrom;
        toExclusive = swapTo;
      }

      // Clamp instead of refusing: the SQL function rejects anything over 400
      // days, and a silent clamp with an honest label beats an error page.
      if (dayCount(from, toExclusive) > MAX_RANGE_DAYS) {
        const local = localDateParts(timeZone, toExclusive);
        const clamped = startOfLocalDayUtc(timeZone, { ...local, day: local.day - MAX_RANGE_DAYS });
        from = clamped;
      }

      const single = dayCount(from, toExclusive) === 1;
      const label = single
        ? formatDay(timeZone, from)
        : `${formatDayShort(timeZone, from)} – ${formatDay(timeZone, new Date(toExclusive.getTime() - 1))}`;

      return build('custom', timeZone, from, toExclusive, label);
    }

    // Nothing usable in the query string. Today is the least surprising answer.
    key = 'today';
  }

  if (key === 'today') {
    return build(
      'today',
      timeZone,
      startOfDayUtc(timeZone, now),
      now,
      `Today · ${formatDay(timeZone, now)}`,
    );
  }

  const days = key === '7d' ? 7 : 30;
  const from = startOfDayOffsetUtc(timeZone, now, days - 1);
  const lastCompleteDay = startOfDayUtc(timeZone, now);
  const label = `${formatDayShort(timeZone, from)} – ${formatDayShort(
    timeZone,
    new Date(lastCompleteDay.getTime()),
  )}`;

  // Runs to now, not to midnight: a report opened at noon should not promise
  // eight hours of trade that has not happened.
  return build(key, timeZone, from, now, label);
}

/* ===================================================================== payload */

export type ReportTotals = {
  bills: number;
  cancelled: number;
  billedPaise: number;
  taxPaise: number;
  discountPaise: number;
  collectedPaise: number;
  refundedPaise: number;
  unpaidPaise: number;
  averageBillPaise: number;
};

export type ReportBucketRow = { key: string; bills: number; revenuePaise: number };

export type ReportBucket = ReportBucketRow & { label: string };

export type ReportItemRow = { name: string; qty: number; revenuePaise: number };

export type ReportMethodRow = {
  method: string;
  count: number;
  recordedPaise: number;
  refundedPaise: number;
};

export type ReportOrderRow = {
  id: string;
  code: string;
  placedAt: string;
  prepStatus: string;
  paymentStatus: string;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  paidPaise: number;
  refundedPaise: number;
  tableLabel: string | null;
};

export type ReportLineRow = {
  code: string;
  placedAt: string;
  name: string;
  variant: string | null;
  qty: number;
  unitPricePaise: number;
};

/**
 * What the screen renders: the payload with every bucket present and
 * labelled. The raw buckets from jsonb have no label -- the label depends on
 * the restaurant's time zone and on how far through today we are, both of
 * which are decided here, not in SQL.
 */
export type ReportView = Omit<ReportPayload, 'buckets'> & { buckets: ReportBucket[] };

export type ReportPayload = {
  totals: ReportTotals;
  buckets: ReportBucketRow[];
  topItems: ReportItemRow[];
  categories: ReportItemRow[];
  methods: ReportMethodRow[];
  orders: ReportOrderRow[];
  lines: ReportLineRow[];
};

export const EMPTY_TOTALS: ReportTotals = {
  bills: 0,
  cancelled: 0,
  billedPaise: 0,
  taxPaise: 0,
  discountPaise: 0,
  collectedPaise: 0,
  refundedPaise: 0,
  unpaidPaise: 0,
  averageBillPaise: 0,
};

/**
 * jsonb arrives as `unknown`. Every field is coerced rather than trusted:
 * a column added or renamed upstream should leave this screen rendering one
 * zero, not throwing and taking the whole page down.
 */
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Money is a whole number of paise. Anything fractional is rounded, never trusted. */
function money(value: unknown): number {
  return Math.round(num(value));
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function parseReportPayload(raw: unknown): ReportPayload {
  const root = asRecord(raw);
  const totals = asRecord(root.totals);

  return {
    totals: {
      bills: num(totals.bills),
      cancelled: num(totals.cancelled),
      billedPaise: money(totals.billed_paise),
      taxPaise: money(totals.tax_paise),
      discountPaise: money(totals.discount_paise),
      collectedPaise: money(totals.collected_paise),
      refundedPaise: money(totals.refunded_paise),
      unpaidPaise: money(totals.unpaid_paise),
      averageBillPaise: money(totals.average_bill_paise),
    },
    buckets: asArray(root.buckets).map((row) => {
      const r = asRecord(row);
      return { key: text(r.key), bills: num(r.bills), revenuePaise: money(r.revenue_paise) };
    }),
    topItems: asArray(root.top_items).map((row) => {
      const r = asRecord(row);
      return { name: text(r.name), qty: num(r.qty), revenuePaise: money(r.revenue_paise) };
    }),
    categories: asArray(root.categories).map((row) => {
      const r = asRecord(row);
      return { name: text(r.name), qty: num(r.qty), revenuePaise: money(r.revenue_paise) };
    }),
    methods: asArray(root.methods).map((row) => {
      const r = asRecord(row);
      return {
        method: text(r.method, 'unknown'),
        count: num(r.count),
        recordedPaise: money(r.recorded_paise),
        refundedPaise: money(r.refunded_paise),
      };
    }),
    orders: asArray(root.orders).map((row) => {
      const r = asRecord(row);
      return {
        id: text(r.id),
        code: text(r.code),
        placedAt: text(r.placed_at),
        prepStatus: text(r.prep_status, 'new'),
        paymentStatus: text(r.payment_status, 'pending'),
        subtotalPaise: money(r.subtotal_paise),
        discountPaise: money(r.discount_paise),
        taxPaise: money(r.tax_paise),
        totalPaise: money(r.total_paise),
        paidPaise: money(r.paid_paise),
        refundedPaise: money(r.refunded_paise),
        tableLabel: typeof r.table_label === 'string' ? r.table_label : null,
      };
    }),
    lines: asArray(root.lines).map((row) => {
      const r = asRecord(row);
      return {
        code: text(r.code),
        placedAt: text(r.placed_at),
        name: text(r.name),
        variant: typeof r.variant === 'string' ? r.variant : null,
        qty: num(r.qty),
        unitPricePaise: money(r.unit_price_paise),
      };
    }),
  };
}

/* ==================================================================== buckets */

function hourLabel(hour: number): string {
  if (hour === 0) return '12a';
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return '12p';
  return `${hour - 12}p`;
}

/**
 * The database returns only the buckets that have bills in them. A chart that
 * silently skips the hours with no trade draws a smooth line through a quiet
 * afternoon and tells the owner their evening was flat when it was not. Every
 * bucket in the range is emitted, empty ones included.
 */
export function zeroFillBuckets(
  range: ReportRange,
  rows: ReportBucketRow[],
  timeZone: string,
  now: Date = new Date(),
): ReportBucket[] {
  timeZone = normalizeTimeZone(timeZone);
  const byKey = new Map<string, ReportBucketRow>();
  for (const row of rows) byKey.set(row.key, row);

  const out: ReportBucket[] = [];
  const start = new Date(range.fromIso);
  const end = new Date(range.toIso);

  if (range.bucket === 'hour') {
    const dayKey = localDateKey(timeZone, start);
    // A day that is still running stops at the current hour; a closed day in
    // the past runs to midnight. Comparing local dates rather than instants
    // matters: today's range ends at `now`, so `now < end` is never true and
    // would have drawn a full 24-hour chart into the future every morning.
    const coversNow = localDateKey(timeZone, now) === dayKey;
    const lastHour = coversNow ? hourInZone(timeZone, now) : 23;

    for (let hour = 0; hour <= lastHour; hour += 1) {
      const key = `${dayKey} ${String(hour).padStart(2, '0')}:00`;
      const row = byKey.get(key);
      out.push({
        key,
        label: hourLabel(hour),
        bills: row?.bills ?? 0,
        revenuePaise: row?.revenuePaise ?? 0,
      });
    }
    return out;
  }

  // Walk by LOCAL calendar days, not by 24-hour steps. In a DST zone a local
  // day is 23 or 25 hours, so adding 86_400_000 can skip or repeat a date.
  // India has no DST today, but the product is meant to expand.
  let cursor = start;
  while (cursor < end) {
    const parts = localDateParts(timeZone, cursor);
    const key = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')} 00:00`;
    const row = byKey.get(key);
    out.push({
      key,
      label: formatDayShort(timeZone, cursor),
      bills: row?.bills ?? 0,
      revenuePaise: row?.revenuePaise ?? 0,
    });
    cursor = startOfLocalDayUtc(timeZone, { ...parts, day: parts.day + 1 });
  }

  return out;
}

/* ========================================================================= csv */

const CSV_NUMERIC_VALUE = Symbol('csv-numeric-value');
type CsvNumeric = { readonly [CSV_NUMERIC_VALUE]: string };
type CsvValue = string | number | CsvNumeric;

const CSV_REPORT_NAME = 'AutoDine sales report';
const CSV_CONTEXT_HEADERS = [
  'Report',
  'Restaurant',
  'Range',
  'Range start UTC',
  'Range end UTC (exclusive)',
  'Time zone',
  'Generated at UTC',
  'Report currency',
];

/**
 * One CSV cell. Text is quoted per RFC 4180 and spreadsheet formulas are
 * neutralised. Numeric strings are deliberately kept separate from user text:
 * a negative money value must remain a number in Excel, not an apostrophe-
 * prefixed text cell.
 */
function serializeCsvCell(value: CsvValue): string {
  const isNumeric =
    typeof value === 'number' ||
    (typeof value === 'object' && value !== null && CSV_NUMERIC_VALUE in value);
  let text =
    typeof value === 'object' && value !== null && CSV_NUMERIC_VALUE in value
      ? value[CSV_NUMERIC_VALUE]
      : String(value);

  if (!isNumeric && /^[\s\uFEFF]*[=+\-@]/.test(text)) text = `'${text}`;
  if (/["\n\r,\t]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function csvCell(value: string | number): string {
  return serializeCsvCell(value);
}

export function toCsv(rows: Array<Array<CsvValue>>): string {
  // CRLF and a trailing newline: Excel on Windows is the main consumer.
  return `${rows.map((row) => row.map(serializeCsvCell).join(',')).join('\r\n')}\r\n`;
}

/** Rupees with two decimals. Reports are read by accountants, not by a screen. */
export function rupees(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function csvAmount(paise: number): CsvNumeric {
  const value = rupees(paise);
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) {
    throw new Error('CSV money value is not a plain decimal number.');
  }
  return { [CSV_NUMERIC_VALUE]: value };
}

export type ReportCsvContext = {
  restaurantName: string;
  range: ReportRange;
  timeZone: string;
  /** Set once by the route so every row in one file shares the same timestamp. */
  generatedAt?: Date;
};

function csvContextCells(context: ReportCsvContext): string[] {
  return [
    CSV_REPORT_NAME,
    context.restaurantName,
    context.range.label,
    context.range.fromIso,
    context.range.toIso,
    normalizeTimeZone(context.timeZone),
    (context.generatedAt ?? new Date()).toISOString(),
    'INR',
  ];
}

function stamp(timeZone: string, iso: string): { date: string; time: string } {
  timeZone = normalizeTimeZone(timeZone);
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return { date: '', time: '' };
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${pick('year')}-${pick('month')}-${pick('day')}`,
    time: `${pick('hour')}:${pick('minute')}`,
  };
}

/**
 * One row per order. Cancelled orders remain in this ledger; all money fields
 * are explicit INR amounts and keep recorded payments, refunds and the
 * pre-refund balance separate.
 */
export function ordersCsv(report: ReportView, context: ReportCsvContext): string {
  const timeZone = normalizeTimeZone(context.timeZone);
  const common = csvContextCells({ ...context, timeZone });
  const basis =
    'Orders are selected by restaurant-local placement time. Cancelled orders are included here but excluded from billed sales totals. Recorded payments and refunds are gross amounts linked to these orders; their payment date may differ from the order date. Balance before refunds = max(order total − recorded payments, 0); refunds do not reduce it. For cancelled orders this arithmetic balance is not an amount due.';
  const head = [
    'Record type',
    ...CSV_CONTEXT_HEADERS,
    'Order ID',
    'Placed date (restaurant local)',
    'Placed time (restaurant local)',
    'Order reference',
    'Table',
    'Kitchen status',
    'Payment status',
    'Subtotal (INR)',
    'Discount (INR)',
    'Order tax (INR)',
    'Order total (INR)',
    'Recorded payments gross (INR)',
    'Refunds gross (INR)',
    'Balance before refunds (INR)',
    'Data basis',
  ];

  const rows: CsvValue[][] = report.orders.map((order) => {
    const at = stamp(timeZone, order.placedAt);
    return [
      'order',
      ...common,
      order.id,
      at.date,
      at.time,
      order.code,
      order.tableLabel ?? '',
      order.prepStatus,
      order.paymentStatus,
      csvAmount(order.subtotalPaise),
      csvAmount(order.discountPaise),
      csvAmount(order.taxPaise),
      csvAmount(order.totalPaise),
      csvAmount(order.paidPaise),
      csvAmount(order.refundedPaise),
      csvAmount(Math.max(0, order.totalPaise - order.paidPaise)),
      basis,
    ];
  });

  return toCsv([head, ...rows]);
}

/** One row per non-cancelled order-item line, not per distinct menu item. */
export function itemsCsv(report: ReportView, context: ReportCsvContext): string {
  const timeZone = normalizeTimeZone(context.timeZone);
  const common = csvContextCells({ ...context, timeZone });
  const basis =
    'One row per non-cancelled order-item line. Line sales = quantity × saved order-item unit price; excludes order-level discounts, tax, service charges, packaging charges and delivery charges.';
  const head = [
    'Record type',
    ...CSV_CONTEXT_HEADERS,
    'Placed date (restaurant local)',
    'Placed time (restaurant local)',
    'Order reference',
    'Item',
    'Portion',
    'Quantity',
    'Unit price (INR)',
    'Line sales (INR)',
    'Data basis',
  ];

  const rows: CsvValue[][] = report.lines.map((line) => {
    const at = stamp(timeZone, line.placedAt);
    return [
      'order_item_line',
      ...common,
      at.date,
      at.time,
      line.code,
      line.name,
      line.variant ?? '',
      line.qty,
      csvAmount(line.unitPricePaise),
      csvAmount(line.unitPricePaise * line.qty),
      basis,
    ];
  });
  return toCsv([head, ...rows]);
}

/**
 * A normalized, single-table summary. `Record type` plus stable metric keys
 * makes it easy to filter or pivot, while every row carries the report window,
 * outlet, time zone, currency and its own calculation basis.
 */
export function summaryCsv(report: ReportView, context: ReportCsvContext): string {
  const timeZone = normalizeTimeZone(context.timeZone);
  const common = csvContextCells({ ...context, timeZone });
  const head = [
    'Record type',
    ...CSV_CONTEXT_HEADERS,
    'Section',
    'Metric key',
    'Metric',
    'Label',
    'Value',
    'Unit',
    'Basis',
  ];
  const rows: CsvValue[][] = [head];
  const add = (
    recordType: string,
    section: string,
    metricKey: string,
    metric: string,
    label: string,
    value: CsvValue,
    unit: string,
    basis: string,
  ) => {
    rows.push([recordType, ...common, section, metricKey, metric, label, value, unit, basis]);
  };
  const totals = report.totals;

  add(
    'metric', 'Summary', 'billed_order_count', 'Billed orders', '', totals.bills, 'orders',
    'Count of non-cancelled orders selected by restaurant-local placement time.',
  );
  add(
    'metric', 'Summary', 'cancelled_order_count', 'Cancelled orders', '', totals.cancelled, 'orders',
    'Cancelled orders in the selected range. Included in the order ledger but excluded from billed sales, tax, average bill, sales buckets and item/category sales.',
  );
  add(
    'metric', 'Summary', 'sales_billed', 'Sales (billed)', '', csvAmount(totals.billedPaise), 'INR',
    'Sum of order totals for non-cancelled orders placed in the selected range.',
  );
  add(
    'metric', 'Summary', 'recorded_payments_gross', 'Collected (gross recorded payments)', '', csvAmount(totals.collectedPaise), 'INR',
    'Gross recorded payment rows linked to orders placed in range; refunds are separate and not netted here.',
  );
  add(
    'metric', 'Summary', 'refunds_gross', 'Refunds (gross)', '', csvAmount(totals.refundedPaise), 'INR',
    'Gross refunded payment rows linked to orders placed in range; a refund may have been recorded on a different date.',
  );
  add(
    'metric', 'Summary', 'outstanding_before_refunds', 'Outstanding before refunds', '', csvAmount(totals.unpaidPaise), 'INR',
    'Sum of max(billed order total − recorded payments, 0) for non-cancelled orders. Refunds do not reduce this balance.',
  );
  add(
    'metric', 'Summary', 'order_tax', 'Order tax', '', csvAmount(totals.taxPaise), 'INR',
    'Order-level tax on non-cancelled orders placed in range; not invoice-snapshot GST or a filing-ready return.',
  );
  add(
    'metric', 'Summary', 'discounts', 'Discounts', '', csvAmount(totals.discountPaise), 'INR',
    'Order-level discounts on non-cancelled orders placed in range.',
  );
  add(
    'metric', 'Summary', 'average_bill', 'Average bill', '', csvAmount(totals.averageBillPaise), 'INR',
    'Billed sales divided by billed order count; rounded to whole paise before formatting.',
  );

  for (const bucket of report.buckets) {
    add(
      'period', 'Sales by period', 'billed_order_count', 'Billed orders', bucket.key, bucket.bills, 'orders',
      'Restaurant-local placement-time bucket. Cancelled orders are excluded; empty buckets are included as zero.',
    );
    add(
      'period', 'Sales by period', 'sales_billed', 'Sales (billed)', bucket.key, csvAmount(bucket.revenuePaise), 'INR',
      'Sum of non-cancelled order totals placed in this restaurant-local period.',
    );
  }

  for (const item of report.topItems) {
    add(
      'top_item', 'Top items (up to 20)', 'quantity_sold', 'Quantity sold', item.name, item.qty, 'items',
      'Top items are limited to 20 and ranked by saved order-item line sales; cancelled orders are excluded.',
    );
    add(
      'top_item', 'Top items (up to 20)', 'line_sales', 'Line sales', item.name, csvAmount(item.revenuePaise), 'INR',
      'Quantity × saved order-item unit price; excludes order-level discounts, tax and service/packaging/delivery charges.',
    );
  }

  for (const category of report.categories) {
    add(
      'category', 'Category sales', 'quantity_sold', 'Quantity sold', category.name, category.qty, 'items',
      'Non-cancelled item lines; category attribution follows the current menu category.',
    );
    add(
      'category', 'Category sales', 'line_sales', 'Line sales', category.name, csvAmount(category.revenuePaise), 'INR',
      'Quantity × saved order-item unit price; category attribution follows the current menu category and excludes order-level adjustments.',
    );
  }

  for (const method of report.methods) {
    add(
      'payment_method', 'Payment methods', 'payment_refund_entry_count', 'Payment/refund entries', method.method, method.count, 'entries',
      'Counts recorded and refunded payment rows linked to orders placed in range; includes both statuses and is not an order count.',
    );
    add(
      'payment_method', 'Payment methods', 'recorded_gross', 'Recorded payments (gross)', method.method, csvAmount(method.recordedPaise), 'INR',
      'Gross recorded payment rows linked to orders placed in range; refunds are reported separately.',
    );
    add(
      'payment_method', 'Payment methods', 'refunded_gross', 'Refunds (gross)', method.method, csvAmount(method.refundedPaise), 'INR',
      'Gross refunded payment rows linked to orders placed in range.',
    );
  }

  return toCsv(rows);
}

/* ====================================================================== loader */

export type BillingSummaryReport = {
  gstSummary: Array<{
    mode: string;
    rateBps: number;
    bills: number;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    totalPaise: number;
  }>;
  channels: Array<{
    channel: string;
    orders: number;
    billedPaise: number;
  }>;
  adjustments: {
    discountPaise: number;
    complimentaryCount: number;
    serviceChargePaise: number;
    packagingChargePaise: number;
    deliveryChargePaise: number;
    roundOffPaise: number;
    refundedPaise: number;
    voidedInvoices: number;
    duplicateReprints: number;
  };
  billRegister: Array<{
    id: string;
    invoiceNumber: string;
    documentType: string;
    status: string;
    issuedAt: string;
    tableLabel: string | null;
    totalPaise: number;
    taxPaise: number;
    discountPaise: number;
    printCount: number;
  }>;
};

export type DayEndClosingReport = {
  businessDate: string;
  timezone: string;
  grossSalesPaise: number;
  discountPaise: number;
  chargesPaise: number;
  taxPaise: number;
  netBilledPaise: number;
  cashCollectedPaise: number;
  upiCollectedPaise: number;
  cardCollectedPaise: number;
  otherCollectedPaise: number;
  cashRefundedPaise: number;
  totalRefundedPaise: number;
  expectedCashDrawerPaise: number;
  issuedInvoices: number;
  voidedInvoices: number;
  cancelledOrders: number;
  openUnpaidOrders: number;
};

export type ReportsScreenData = {
  restaurantName: string;
  tagline: string | null;
  timezone: string;
  range: ReportRange;
  report: ReportView;
  billingSummary?: BillingSummaryReport | null;
  dayClosing?: DayEndClosingReport | null;
  /** True when the range holds more orders than the ledger lists. */
  ordersTruncated: boolean;
  /** Non-fatal failures in billing/day-end sections; sales totals still loaded. */
  warnings?: string[];
  blocked?: 'signed-out' | 'no-membership';
};

/**
 * `includeLines` and `orderLimit` control export payload size. The orders CSV
 * requests up to the database's 10,000-row ceiling; item exports request lines
 * but zero order rows, and the summary uses aggregates only. The screen never
 * pulls every line of a 30-day range just to render a page.
 */
export type ReportsQueryParams = {
  range?: string;
  from?: string;
  to?: string;
  includeLines?: boolean;
  orderLimit?: number;
};

/**
 * Load one report for a context already resolved by the trusted staff helper.
 *
 * The export Route Handler uses this after checking the context's actual role,
 * so it can deny Cashier/Kitchen before the expensive report RPC and avoid a
 * second membership lookup. `report_sales()` repeats the authorization in SQL.
 */
export async function getReportsScreenDataForStaff(
  context: StaffContext,
  params: ReportsQueryParams = {},
  now: Date = new Date(),
): Promise<ReportsScreenData> {
  const { supabase, restaurantId, restaurantName, tagline } = context;
  const timezone = normalizeTimeZone(context.timezone);
  const key = isReportRangeKey(params.range) ? params.range : 'today';
  const range = resolveRange(key, timezone, now, { from: params.from, to: params.to });

  const { data, error } = await supabase.rpc('report_sales', {
    p_restaurant_id: restaurantId,
    p_from: range.fromIso,
    p_to: range.toIso,
    p_timezone: timezone,
    p_bucket: range.bucket,
    p_order_limit: params.orderLimit ?? REPORT_ORDER_LIMIT,
    p_include_lines: params.includeLines ?? false,
  });

  if (error) throw new Error(`Could not load the report: ${error.message}`);

  const report = parseReportPayload(data);

  let billingSummary: BillingSummaryReport | null = null;
  let dayClosing: DayEndClosingReport | null = null;
  const warnings: string[] = [];
  if (!params.includeLines && params.orderLimit === undefined) {
    const todayKey = localDateKey(timezone, now);
    // These sections enrich the sales report but must not turn a successful
    // sales query into a failed page if one secondary endpoint times out.
    const [sumAttempt, closeAttempt] = await Promise.allSettled([
      supabase.rpc('report_billing_summary', {
        p_restaurant_id: restaurantId,
        p_from: range.fromIso,
        p_to: range.toIso,
        p_timezone: timezone,
      }),
      supabase.rpc('report_day_end_closing', {
        p_restaurant_id: restaurantId,
        p_date: todayKey,
        p_timezone: timezone,
      }),
    ]);
    const sumRes = sumAttempt.status === 'fulfilled'
      ? sumAttempt.value
      : { data: null, error: sumAttempt.reason };
    const closeRes = closeAttempt.status === 'fulfilled'
      ? closeAttempt.value
      : { data: null, error: closeAttempt.reason };

    if (!sumRes.error && sumRes.data && typeof sumRes.data === 'object' && !Array.isArray(sumRes.data)) {
      const raw = sumRes.data as Record<string, unknown>;
      const adj = (raw.adjustments && typeof raw.adjustments === 'object' ? raw.adjustments : {}) as Record<string, unknown>;
      billingSummary = {
        gstSummary: Array.isArray(raw.gst_summary)
          ? raw.gst_summary.map((g: Record<string, unknown>) => ({
              mode: String(g.mode ?? 'normal'),
              rateBps: Number(g.rate_bps ?? 0),
              bills: Number(g.bills ?? 0),
              taxablePaise: Number(g.taxable_paise ?? 0),
              cgstPaise: Number(g.cgst_paise ?? 0),
              sgstPaise: Number(g.sgst_paise ?? 0),
              totalPaise: Number(g.total_paise ?? 0),
            }))
          : [],
        channels: Array.isArray(raw.channels)
          ? raw.channels.map((c: Record<string, unknown>) => ({
              channel: String(c.channel ?? 'dine_in'),
              orders: Number(c.orders ?? 0),
              billedPaise: Number(c.billed_paise ?? 0),
            }))
          : [],
        adjustments: {
          discountPaise: Number(adj.discount_paise ?? 0),
          complimentaryCount: Number(adj.complimentary_count ?? 0),
          serviceChargePaise: Number(adj.service_charge_paise ?? 0),
          packagingChargePaise: Number(adj.packaging_charge_paise ?? 0),
          deliveryChargePaise: Number(adj.delivery_charge_paise ?? 0),
          roundOffPaise: Number(adj.round_off_paise ?? 0),
          refundedPaise: Number(adj.refunded_paise ?? 0),
          voidedInvoices: Number(adj.voided_invoices ?? 0),
          duplicateReprints: Number(adj.duplicate_reprints ?? 0),
        },
        billRegister: Array.isArray(raw.bill_register)
          ? raw.bill_register.map((b: Record<string, unknown>) => ({
              id: String(b.id ?? ''),
              invoiceNumber: String(b.invoice_number ?? ''),
              documentType: String(b.document_type ?? 'receipt'),
              status: String(b.status ?? 'issued'),
              issuedAt: String(b.issued_at ?? ''),
              tableLabel: typeof b.table_label === 'string' ? b.table_label : null,
              totalPaise: Number(b.total_paise ?? 0),
              taxPaise: Number(b.tax_paise ?? 0),
              discountPaise: Number(b.discount_paise ?? 0),
              printCount: Number(b.print_count ?? 0),
            }))
          : [],
      };
    } else {
      warnings.push('GST summary, channel mix, and bill register are temporarily unavailable.');
    }

    if (!closeRes.error && closeRes.data && typeof closeRes.data === 'object' && !Array.isArray(closeRes.data)) {
      const d = closeRes.data as Record<string, unknown>;
      dayClosing = {
        businessDate: String(d.business_date ?? todayKey),
        timezone: String(d.timezone ?? timezone),
        grossSalesPaise: Number(d.gross_sales_paise ?? 0),
        discountPaise: Number(d.discount_paise ?? 0),
        chargesPaise: Number(d.charges_paise ?? 0),
        taxPaise: Number(d.tax_paise ?? 0),
        netBilledPaise: Number(d.net_billed_paise ?? 0),
        cashCollectedPaise: Number(d.cash_collected_paise ?? 0),
        upiCollectedPaise: Number(d.upi_collected_paise ?? 0),
        cardCollectedPaise: Number(d.card_collected_paise ?? 0),
        otherCollectedPaise: Number(d.other_collected_paise ?? 0),
        cashRefundedPaise: Number(d.cash_refunded_paise ?? 0),
        totalRefundedPaise: Number(d.total_refunded_paise ?? 0),
        expectedCashDrawerPaise: Number(d.expected_cash_drawer_paise ?? 0),
        issuedInvoices: Number(d.issued_invoices ?? 0),
        voidedInvoices: Number(d.voided_invoices ?? 0),
        cancelledOrders: Number(d.cancelled_orders ?? 0),
        openUnpaidOrders: Number(d.open_unpaid_orders ?? 0),
      };
    } else {
      warnings.push('Day-end closing is temporarily unavailable.');
    }
  }

  return {
    restaurantName,
    tagline,
    timezone,
    range,
    report: { ...report, buckets: zeroFillBuckets(range, report.buckets, timezone, now) },
    billingSummary,
    dayClosing,
    ...(warnings.length > 0 ? { warnings } : {}),
    // `bills` excludes cancelled orders but `orders` includes them, so
    // comparing bills to the array length can miss a truncated list when
    // cancelled orders pad it. Compare the whole order count instead.
    ordersTruncated:
      report.totals.bills + report.totals.cancelled > report.orders.length,
  };
}

export async function getReportsScreenData(
  params: ReportsQueryParams = {},
  now: Date = new Date(),
): Promise<ReportsScreenData | null> {
  const staff = await getStaffContextDetailed();

  if (!staff.ok) {
    // Unconfigured: the screen renders its labelled sample report instead.
    if (staff.reason === 'unconfigured') return null;
    const timezone = RESTAURANT_TIME_ZONE;
    const range = resolveRange(isReportRangeKey(params.range) ? params.range : 'today', timezone, now);
    return {
      restaurantName: '',
      tagline: null,
      timezone,
      range,
      report: { ...emptyPayload(), buckets: zeroFillBuckets(range, [], timezone, now) },
      ordersTruncated: false,
      blocked: staff.reason,
    };
  }

  return getReportsScreenDataForStaff(staff.context, params, now);
}

export function emptyPayload(): ReportPayload {
  return {
    totals: { ...EMPTY_TOTALS },
    buckets: [],
    topItems: [],
    categories: [],
    methods: [],
    orders: [],
    lines: [],
  };
}

/**
 * Splits a sample day's takings across the buckets the chart will draw.
 *
 * The rows are DERIVED from the day's total rather than typed in beside it, so
 * the bars always add up to the figure above them. They also have to land
 * inside the window: an hourly chart for a day that is three hours old cannot
 * show an 8pm bar, and a `zeroFillBuckets` run that drops rows would silently
 * break the sum.
 */
function demoSampleBuckets(
  range: ReportRange,
  timeZone: string,
  now: Date,
  totalPaise: number,
  bills: number,
): ReportBucketRow[] {
  /** Weights in the order the buckets are drawn. They sum to 1. */
  const weights = range.bucket === 'hour' ? [0.18, 0.26, 0.22, 0.34] : [0.31, 0.39, 0.3];

  let keys: string[];

  if (range.bucket === 'hour') {
    const start = new Date(range.fromIso);
    const dayKey = localDateKey(timeZone, start);
    // Mirrors zeroFillBuckets: a running day stops at the current hour.
    const lastHour = localDateKey(timeZone, now) === dayKey ? hourInZone(timeZone, now) : 23;
    const count = Math.min(weights.length, lastHour + 1);
    const hours = Array.from({ length: count }, (_, i) =>
      count === 1 ? lastHour : Math.round((lastHour * (i + 1)) / count),
    );
    keys = hours.map((hour) => `${dayKey} ${String(hour).padStart(2, '0')}:00`);
  } else {
    keys = [2, 1, 0].map(
      (offset) => `${localDateKey(timeZone, startOfDayOffsetUtc(timeZone, now, offset))} 00:00`,
    );
  }

  const count = keys.length;
  const used = weights.slice(weights.length - count);
  const weightSum = used.reduce((sum, w) => sum + w, 0);

  let remainingPaise = totalPaise;
  let remainingBills = bills;

  return keys.map((key, index) => {
    const last = index === count - 1;
    const revenuePaise = last
      ? remainingPaise
      : Math.round((totalPaise * used[index]) / weightSum);
    const bucketBills = last ? remainingBills : Math.max(1, Math.round((bills * used[index]) / weightSum));
    remainingPaise -= revenuePaise;
    remainingBills -= bucketBills;
    return { key, bills: bucketBills, revenuePaise };
  });
}

/**
 * Sample report for the unconfigured case, so the layout can be judged without
 * a database. Every surface that renders it says it is sample data -- an owner
 * who has not signed in must never see fabricated takings that look real.
 */
export function demoReport(range: ReportRange, timeZone: string, now: Date = new Date()): ReportView {

  /* Six fictional bills, newest first.
     Without them the sample ledger was an empty table under the words "Sample
     ledger -- fictional orders", which reads as a page that failed rather than
     a product that works. They are built from `now` so they always sit inside
     whatever range is being previewed, and they carry no customer data of any
     kind. */
  const sampleOrders: ReportOrderRow[] = [
    // The same five tickets the kitchen board and the counter show, plus one
    // cancelled bill, so a code quoted on the phone means one order across
    // the whole product rather than three different ones.
    { code: 'A-1042', tableLabel: 'T7', prepStatus: 'new', paymentStatus: 'paid', minutesAgo: 4, totalPaise: 77_600, paidPaise: 77_600 },
    { code: 'A-1041', tableLabel: 'T3', prepStatus: 'preparing', paymentStatus: 'pending', minutesAgo: 8, totalPaise: 124_700, paidPaise: 0 },
    { code: 'A-1040', tableLabel: 'T12', prepStatus: 'ready', paymentStatus: 'paid', minutesAgo: 15, totalPaise: 98_500, paidPaise: 98_500 },
    { code: 'A-1039', tableLabel: 'T5', prepStatus: 'served', paymentStatus: 'paid', minutesAgo: 22, totalPaise: 86_400, paidPaise: 86_400 },
    { code: 'A-1038', tableLabel: 'T9', prepStatus: 'ready', paymentStatus: 'pending', minutesAgo: 27, totalPaise: 73_700, paidPaise: 0 },
    { code: 'A-1037', tableLabel: 'T4', prepStatus: 'cancelled', paymentStatus: 'failed', minutesAgo: 73, totalPaise: 61_000, paidPaise: 0 },
  ].map((order, index) => ({
    id: `demo-order-${index + 1}`,
    code: order.code,
    placedAt: new Date(now.getTime() - order.minutesAgo * 60_000).toISOString(),
    prepStatus: order.prepStatus,
    paymentStatus: order.paymentStatus,
    subtotalPaise: Math.round(order.totalPaise / 1.05),
    discountPaise: 0,
    taxPaise: order.totalPaise - Math.round(order.totalPaise / 1.05),
    totalPaise: order.totalPaise,
    paidPaise: order.paidPaise,
    refundedPaise: 0,
    tableLabel: order.tableLabel,
  }));

  /**
   * Every figure below is DERIVED, never typed twice.
   *
   * The sample report used to be a set of hand-written numbers that did not
   * agree with each other: the payment rows added up to a fifth of "collected",
   * the categories to a different total again, and the top items were priced at
   * a tenth of the menu. An owner reading it cannot tell which number is the
   * real one, and a demo that does not add up is a demo nobody trusts.
   */
  const categories: ReportItemRow[] = [
    // Main course, starters and breads, in menu money: 96, 74 and 128 dishes.
    { name: 'Main Course', qty: 96, revenuePaise: 3_200_000 },
    { name: 'Starters', qty: 74, revenuePaise: 1_900_000 },
    { name: 'Breads', qty: 128, revenuePaise: 1_100_000 },
  ];

  const billedTotal = categories.reduce((sum, row) => sum + row.revenuePaise, 0);
  const raw = demoSampleBuckets(range, timeZone, now, billedTotal, 60);
  const collectedTotal = Math.round(billedTotal * 0.62);

  // The same 22 / 9 / 4 split of payments the methods table has always shown,
  // with the amounts derived from what was collected so the column adds up.
  const paymentCounts = { upi: 22, card: 9, cash: 4 } as const;
  const paymentCount = paymentCounts.upi + paymentCounts.card + paymentCounts.cash;
  const upiPaise = Math.round((collectedTotal * paymentCounts.upi) / paymentCount);
  const cardPaise = Math.round((collectedTotal * paymentCounts.card) / paymentCount);

  return {
    ...emptyPayload(),
    orders: sampleOrders,
    totals: {
      bills: 60,
      cancelled: 1,
      billedPaise: billedTotal,
      taxPaise: Math.round(billedTotal * 0.18),
      discountPaise: 24_000,
      collectedPaise: collectedTotal,
      refundedPaise: 0,
      unpaidPaise: billedTotal - collectedTotal,
      averageBillPaise: Math.round(billedTotal / 60),
    },
    buckets: zeroFillBuckets(range, raw, timeZone, now),
    // Priced off the menu, quantity by quantity: 34 Butter Chicken at ₹469,
    // 41 Paneer Tikka at ₹349, 29 Dal Bukhara at ₹389, 88 Garlic Naan at ₹99.
    topItems: [
      { name: 'Butter Chicken · Full', qty: 34, revenuePaise: 1_594_600 },
      { name: 'Paneer Tikka', qty: 41, revenuePaise: 1_430_900 },
      { name: 'Dal Bukhara', qty: 29, revenuePaise: 1_128_100 },
      { name: 'Garlic Naan', qty: 88, revenuePaise: 871_200 },
    ],
    categories,
    methods: [
      { method: 'upi', count: paymentCounts.upi, recordedPaise: upiPaise, refundedPaise: 0 },
      { method: 'card', count: paymentCounts.card, recordedPaise: cardPaise, refundedPaise: 0 },
      {
        method: 'cash',
        count: paymentCounts.cash,
        recordedPaise: collectedTotal - upiPaise - cardPaise,
        refundedPaise: 0,
      },
    ],
  };
}
