import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportCsvContext } from './reports';
import type { StaffContext } from './staff';

/**
 * Covers the parts of the report that can be wrong on this side of the wire:
 * which range the owner asked for, filling the empty buckets, coercing jsonb
 * that arrived as `unknown`, and the CSV an accountant opens in Excel.
 *
 * The aggregation itself is SQL and is NOT covered here -- `sql:check` only
 * parses DDL, so the function was exercised against the real database with
 * hand-checked totals. Do not read a green suite here as "the totals are
 * right".
 *
 * Time-sensitive tests anchor to the restaurant's real day boundary rather
 * than to fixed clock times, so they do not go flaky near midnight.
 */

const mocks = vi.hoisted(() => ({
  staff: { result: null as unknown },
  rpc: { data: null as unknown, error: null as unknown, calls: [] as Array<Record<string, unknown>> },
}));

vi.mock('@/lib/db/staff', () => ({
  getStaffContextDetailed: () => Promise.resolve(mocks.staff.result),
}));

import {
  MAX_RANGE_DAYS,
  REPORT_ORDER_LIMIT,
  csvCell,
  demoReport,
  getReportsScreenData,
  getReportsScreenDataForStaff,
  itemsCsv,
  ordersCsv,
  parseIsoDate,
  parseReportPayload,
  resolveRange,
  rupees,
  summaryCsv,
  toCsv,
  zeroFillBuckets,
} from './reports';
import { RESTAURANT_TIME_ZONE, startOfDayOffsetUtc, startOfDayUtc } from './time';

const TZ = RESTAURANT_TIME_ZONE;

/**
 * CSV takes the VIEW shape -- buckets already filled and labelled. Tests build
 * it from the raw payload through zeroFillBuckets, the same path the loader
 * takes, rather than hand-rolling a label.
 */
function asView(raw: unknown) {
  const parsed = parseReportPayload(raw);
  const range = resolveRange('today', TZ, NOON);
  return { ...parsed, buckets: zeroFillBuckets(range, parsed.buckets, TZ, NOON) };
}

function fakeSupabase(rpc: typeof mocks.rpc) {
  return {
    rpc: (_fn: string, args: Record<string, unknown>) => {
      rpc.calls.push(args);
      return Promise.resolve({ data: rpc.data, error: rpc.error });
    },
  } as never;
}

function signedIn(supabase: unknown) {
  return {
    ok: true as const,
    context: {
      supabase: supabase as StaffContext['supabase'],
      restaurantId: 'r-1',
      restaurantName: 'maddi',
      timezone: TZ,
      tagline: null,
      slug: 'maddi',
      role: 'owner' as const,
      outlets: [{ id: 'r-1', name: 'maddi', role: 'owner' as const }],
      entitlement: null,
      access: null,
    },
  };
}

/** A fixed instant in the middle of a trading day, in restaurant time. */
const NOON = (() => {
  const now = new Date();
  const dayStart = startOfDayUtc(TZ, now);
  return new Date(dayStart.getTime() + 12 * 3_600_000 + 30 * 60_000);
})();

const CSV_GENERATED_AT = new Date('2026-11-07T05:06:07.000Z');

function csvContext(
  range: ReportCsvContext['range'] = resolveRange('today', TZ, NOON),
  overrides: Partial<ReportCsvContext> = {},
): ReportCsvContext {
  return {
    restaurantName: 'Maddi, "Central"',
    range,
    timeZone: TZ,
    generatedAt: CSV_GENERATED_AT,
    ...overrides,
  };
}

/** Small RFC 4180 reader for asserting the exported table's shape and values. */
function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char === '"') {
        if (csv[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\r' && csv[index + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      index += 1;
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (quoted) throw new Error('CSV contains an unterminated quoted field.');
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

beforeEach(() => {
  mocks.staff.result = null;
  mocks.rpc.data = null;
  mocks.rpc.error = null;
  mocks.rpc.calls = [];
});

describe('resolveRange', () => {
  it('runs today from local midnight to now, bucketed by hour', () => {
    const range = resolveRange('today', TZ, NOON);

    expect(range.key).toBe('today');
    expect(range.fromIso).toBe(startOfDayUtc(TZ, NOON).toISOString());
    expect(range.toIso).toBe(NOON.toISOString());
    expect(range.bucket).toBe('hour');
    expect(range.days).toBe(1);
  });

  it('falls back to the restaurant timezone for a corrupt timezone setting', () => {
    const invalid = resolveRange('today', 'Mars/Olympus_Mons', NOON);
    const fallback = resolveRange('today', TZ, NOON);

    expect(invalid.fromIso).toBe(fallback.fromIso);
    expect(invalid.toIso).toBe(fallback.toIso);
    expect(invalid.label).toBe(fallback.label);
  });

  it('covers seven calendar days for the week, bucketed by day', () => {
    const range = resolveRange('7d', TZ, NOON);

    expect(range.fromIso).toBe(startOfDayOffsetUtc(TZ, NOON, 6).toISOString());
    expect(range.bucket).toBe('day');
    expect(range.days).toBe(7);
  });

  it('covers thirty calendar days for the month', () => {
    const range = resolveRange('30d', TZ, NOON);
    expect(range.fromIso).toBe(startOfDayOffsetUtc(TZ, NOON, 29).toISOString());
    expect(range.days).toBe(30);
  });

  it('treats a single custom day as an hourly range', () => {
    const range = resolveRange('custom', TZ, NOON, { from: '2026-10-14', to: '2026-10-14' });

    expect(range.key).toBe('custom');
    expect(range.bucket).toBe('hour');
    expect(range.days).toBe(1);
  });

  it('makes a multi-day custom range inclusive of both dates', () => {
    const range = resolveRange('custom', TZ, NOON, { from: '2026-10-01', to: '2026-10-07' });

    expect(range.days).toBe(7);
    expect(range.bucket).toBe('day');
    // The end is exclusive: the 7th is fully inside it, the 8th is not.
    expect(new Date(range.toIso).toISOString()).toBe(
      startOfDayUtc(TZ, new Date(Date.UTC(2026, 9, 8, 12))).toISOString(),
    );
  });

  it('swaps a backwards custom range instead of returning an empty day', () => {
    const range = resolveRange('custom', TZ, NOON, { from: '2026-10-07', to: '2026-10-01' });
    expect(range.days).toBe(7);
  });

  it('clamps a range longer than the maximum instead of asking the database', () => {
    const range = resolveRange('custom', TZ, NOON, { from: '2020-01-01', to: '2026-10-07' });
    expect(range.days).toBeLessThanOrEqual(MAX_RANGE_DAYS);
    expect(range.days).toBeGreaterThan(MAX_RANGE_DAYS - 2);
  });

  it('falls back to today when the custom dates are unreadable', () => {
    const range = resolveRange('custom', TZ, NOON, { from: 'yesterday', to: '???' });
    expect(range.key).toBe('today');
    expect(range.bucket).toBe('hour');
  });

  it('treats a lone "from" date as that one day, not a guess at an end date', () => {
    const range = resolveRange('custom', TZ, NOON, { from: '2026-10-01' });
    expect(range.days).toBe(1);
    expect(range.bucket).toBe('hour');
  });
});

describe('parseIsoDate', () => {
  it('rejects a date the calendar does not have', () => {
    expect(parseIsoDate('2026-02-31')).toBeNull();
  });

  it('rejects a partial or slash-separated date', () => {
    expect(parseIsoDate('2026-2-1')).toBeNull();
    expect(parseIsoDate('01/02/2026')).toBeNull();
    expect(parseIsoDate('')).toBeNull();
  });

  it('accepts a real leap day', () => {
    expect(parseIsoDate('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
  });
});

describe('parseReportPayload', () => {
  it('returns an empty, renderable report for null', () => {
    const report = parseReportPayload(null);
    expect(report.totals.bills).toBe(0);
    expect(report.orders).toEqual([]);
  });

  it('rounds fractional paise instead of trusting them', () => {
    const report = parseReportPayload({
      totals: { bills: 6, billed_paise: 1200886, average_bill_paise: 200147.666666666667 },
    });
    expect(report.totals.averageBillPaise).toBe(200148);
    expect(Number.isInteger(report.totals.averageBillPaise)).toBe(true);
  });

  it('coerces a stringified bigint, which is what jsonb does to large numbers', () => {
    const report = parseReportPayload({ totals: { billed_paise: '1200886' } });
    expect(report.totals.billedPaise).toBe(1200886);
  });

  it('turns a non-array payload into empty lists rather than throwing', () => {
    const report = parseReportPayload({ orders: 'nope', top_items: null, buckets: {} });
    expect(report.orders).toEqual([]);
    expect(report.topItems).toEqual([]);
    expect(report.buckets).toEqual([]);
  });

  it('keeps a missing table label as null, not the string "null"', () => {
    const report = parseReportPayload({ orders: [{ id: 'o1', table_label: null }] });
    expect(report.orders[0].tableLabel).toBeNull();
  });
});

describe('zeroFillBuckets', () => {
  it('emits every hour of a closed past day, including the empty ones', () => {
    const past = new Date(NOON.getTime() - 3 * 86_400_000);
    const range = resolveRange('custom', TZ, NOON, {
      from: past.toISOString().slice(0, 10),
      to: past.toISOString().slice(0, 10),
    });

    const buckets = zeroFillBuckets(range, [], TZ, NOON);
    expect(buckets).toHaveLength(24);
    expect(buckets[0].label).toBe('12a');
    expect(buckets[13].label).toBe('1p');
    expect(buckets.every((b) => b.revenuePaise === 0)).toBe(true);
  });

  it('stops today at the current hour instead of drawing the future', () => {
    const range = resolveRange('today', TZ, NOON);
    const buckets = zeroFillBuckets(range, [], TZ, NOON);
    expect(buckets).toHaveLength(13); // midnight through 12:00
  });

  it('puts a real row into the bucket it belongs to', () => {
    const range = resolveRange('today', TZ, NOON);
    // The key is the restaurant's LOCAL day. fromIso is UTC, and IST midnight
    // is 18:30 the previous day in UTC, so slicing fromIso would build a key
    // that never matches. Take the key the filler itself produces.
    const [first] = zeroFillBuckets(range, [], TZ, NOON);
    const buckets = zeroFillBuckets(
      range,
      [{ key: first.key, bills: 2, revenuePaise: 50_000 }],
      TZ,
      NOON,
    );

    expect(buckets[0].bills).toBe(2);
    expect(buckets[0].revenuePaise).toBe(50_000);
  });

  it('emits one row per day for a week, empty days included', () => {
    const range = resolveRange('7d', TZ, NOON);
    const buckets = zeroFillBuckets(range, [], TZ, NOON);
    expect(buckets).toHaveLength(7);
  });

  it('ignores a row whose key is outside the range', () => {
    const range = resolveRange('today', TZ, NOON);
    const buckets = zeroFillBuckets(range, [{ key: '1999-01-01 00:00', bills: 9, revenuePaise: 900 }], TZ, NOON);
    expect(buckets.every((b) => b.revenuePaise === 0)).toBe(true);
  });
});

describe('csv', () => {
  it('quotes fields and neutralises spreadsheet formulas without changing numbers', () => {
    expect(csvCell('Butter Chicken, Full')).toBe('"Butter Chicken, Full"');
    expect(csvCell('the "special"')).toBe('"the ""special"""');
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('\t=2+2')).toBe("\"'\t=2+2\"");
    expect(csvCell('-Dal')).toBe("'-Dal");
    expect(csvCell('Paneer Tikka')).toBe('Paneer Tikka');
    expect(csvCell(42)).toBe('42');
    expect(csvCell(-250)).toBe('-250');
  });

  it('joins records with CRLF and ends with a newline', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d\r\n');
  });

  it('writes rupees as ungrouped decimal numbers with two places', () => {
    expect(rupees(50740)).toBe('507.40');
    expect(rupees(0)).toBe('0.00');
    expect(rupees(5)).toBe('0.05');
    expect(rupees(-250)).toBe('-2.50');
  });

  it('exports one consistent, contextualized order ledger with separate gross payments and refunds', () => {
    const range = resolveRange('custom', TZ, NOON, {
      from: '2026-10-21',
      to: '2026-10-21',
    });
    const report = asView({
      orders: [
        {
          id: 'o1',
          code: 'MA-1',
          placed_at: '2026-10-21T10:00:00Z',
          prep_status: 'served',
          payment_status: 'paid',
          subtotal_paise: 43000,
          discount_paise: 0,
          tax_paise: 7740,
          total_paise: 50740,
          paid_paise: 50000,
          refunded_paise: 2000,
          table_label: 'T1',
        },
        {
          id: 'o2',
          code: 'MA-2',
          placed_at: '2026-10-21T11:00:00Z',
          prep_status: 'cancelled',
          payment_status: 'pending',
          total_paise: 25000,
          paid_paise: 0,
          refunded_paise: 0,
        },
      ],
    });

    const rows = parseCsvRows(ordersCsv(report, csvContext(range)));
    const [head, served, cancelled] = rows;
    const value = (row: string[], column: string) => row[head.indexOf(column)];

    expect(rows).toHaveLength(3);
    expect(head[0]).toBe('Record type');
    expect(served).toHaveLength(head.length);
    expect(cancelled).toHaveLength(head.length);
    expect(value(served, 'Record type')).toBe('order');
    expect(value(served, 'Report')).toBe('AutoDine sales report');
    expect(value(served, 'Restaurant')).toBe('Maddi, "Central"');
    expect(value(served, 'Range start UTC')).toBe(range.fromIso);
    expect(value(served, 'Range end UTC (exclusive)')).toBe(range.toIso);
    expect(value(served, 'Time zone')).toBe(TZ);
    expect(value(served, 'Generated at UTC')).toBe(CSV_GENERATED_AT.toISOString());
    expect(value(served, 'Report currency')).toBe('INR');
    expect(value(served, 'Order ID')).toBe('o1');
    expect(value(served, 'Placed date (restaurant local)')).toBe('2026-10-21');
    expect(value(served, 'Placed time (restaurant local)')).toBe('15:30');
    expect(value(served, 'Order total (INR)')).toBe('507.40');
    expect(value(served, 'Recorded payments gross (INR)')).toBe('500.00');
    expect(value(served, 'Refunds gross (INR)')).toBe('20.00');
    expect(value(served, 'Balance before refunds (INR)')).toBe('7.40');
    expect(value(cancelled, 'Kitchen status')).toBe('cancelled');
    expect(value(cancelled, 'Balance before refunds (INR)')).toBe('250.00');
    expect(value(cancelled, 'Data basis')).toContain('this arithmetic balance is not an amount due');
    expect(value(served, 'Data basis')).toContain('payment date may differ from the order date');
  });

  it('exports one contextualized row per non-cancelled item line and keeps user text safe', () => {
    const range = resolveRange('custom', TZ, NOON, {
      from: '2026-10-21',
      to: '2026-10-21',
    });
    const report = asView({
      lines: [
        {
          code: 'MA-1',
          placed_at: '2026-10-21T10:00:00Z',
          name: '=SUM(1,1)',
          variant: 'Half, share',
          qty: 2,
          unit_price_paise: 9000,
        },
      ],
    });

    const rows = parseCsvRows(itemsCsv(report, csvContext(range, { restaurantName: 'Outlet, North' })));
    const [head, row] = rows;
    const value = (column: string) => row[head.indexOf(column)];

    expect(rows).toHaveLength(2);
    expect(row).toHaveLength(head.length);
    expect(head[0]).toBe('Record type');
    expect(value('Record type')).toBe('order_item_line');
    expect(value('Restaurant')).toBe('Outlet, North');
    expect(value('Time zone')).toBe(TZ);
    expect(value('Placed date (restaurant local)')).toBe('2026-10-21');
    expect(value('Placed time (restaurant local)')).toBe('15:30');
    expect(value('Order reference')).toBe('MA-1');
    expect(value('Item')).toBe("'=SUM(1,1)");
    expect(value('Portion')).toBe('Half, share');
    expect(value('Quantity')).toBe('2');
    expect(value('Unit price (INR)')).toBe('90.00');
    expect(value('Line sales (INR)')).toBe('180.00');
    expect(value('Data basis')).toContain('excludes order-level discounts, tax');
  });

  it('exports a single normalized summary table with explicit units and calculation bases', () => {
    const range = resolveRange('today', TZ, NOON);
    const firstBucket = zeroFillBuckets(range, [], TZ, NOON)[0];
    const report = asView({
      totals: {
        bills: 2,
        cancelled: 1,
        billed_paise: 50740,
        tax_paise: 7740,
        discount_paise: 2000,
        collected_paise: 50000,
        refunded_paise: 2000,
        unpaid_paise: 740,
        average_bill_paise: 25370,
      },
      buckets: [{ key: firstBucket.key, bills: 2, revenue_paise: 50740 }],
      top_items: [{ name: 'Paneer Tikka', qty: 2, revenue_paise: 18000 }],
      categories: [{ name: 'Mains', qty: 2, revenue_paise: 18000 }],
      methods: [{ method: 'cash', count: 2, recorded_paise: 50000, refunded_paise: 2000 }],
    });

    const rows = parseCsvRows(summaryCsv(report, csvContext(range)));
    const [head, ...dataRows] = rows;
    const column = (name: string) => head.indexOf(name);
    const get = (metricKey: string, label = '') =>
      dataRows.find((row) => row[column('Metric key')] === metricKey && row[column('Label')] === label);

    expect(head).toEqual([
      'Record type',
      'Report',
      'Restaurant',
      'Range',
      'Range start UTC',
      'Range end UTC (exclusive)',
      'Time zone',
      'Generated at UTC',
      'Report currency',
      'Section',
      'Metric key',
      'Metric',
      'Label',
      'Value',
      'Unit',
      'Basis',
    ]);
    expect(dataRows.length).toBeGreaterThan(0);
    expect(dataRows.every((row) => row.length === head.length)).toBe(true);
    expect(dataRows.every((row) => row[column('Generated at UTC')] === CSV_GENERATED_AT.toISOString())).toBe(true);

    const billed = get('sales_billed');
    const collected = get('recorded_payments_gross');
    const refunded = get('refunds_gross');
    const outstanding = get('outstanding_before_refunds');
    const cancelled = get('cancelled_order_count');
    const itemSales = get('line_sales', 'Paneer Tikka');
    const categorySales = get('line_sales', 'Mains');
    const methodCount = get('payment_refund_entry_count', 'cash');

    expect(billed?.[column('Value')]).toBe('507.40');
    expect(billed?.[column('Unit')]).toBe('INR');
    expect(collected?.[column('Value')]).toBe('500.00');
    expect(collected?.[column('Basis')]).toContain('refunds are separate and not netted here');
    expect(refunded?.[column('Value')]).toBe('20.00');
    expect(outstanding?.[column('Value')]).toBe('7.40');
    expect(outstanding?.[column('Basis')]).toContain('Refunds do not reduce this balance');
    expect(cancelled?.[column('Basis')]).toContain('excluded from billed sales');
    expect(itemSales?.[column('Value')]).toBe('180.00');
    expect(categorySales?.[column('Value')]).toBe('180.00');
    expect(methodCount?.[column('Value')]).toBe('2');
    expect(methodCount?.[column('Unit')]).toBe('entries');
    expect(dataRows.some((row) => row[column('Record type')] === 'period')).toBe(true);
  });
});

describe('getReportsScreenData', () => {
  it('returns null when Supabase is unconfigured, so the screen shows its sample report', async () => {
    mocks.staff.result = { ok: false, reason: 'unconfigured' };
    expect(await getReportsScreenData({}, NOON)).toBeNull();
  });

  it('returns a blocked, empty report for a signed-out caller rather than sample data', async () => {
    mocks.staff.result = { ok: false, reason: 'signed-out' };
    const data = await getReportsScreenData({}, NOON);

    expect(data?.blocked).toBe('signed-out');
    expect(data?.report.totals.billedPaise).toBe(0);
    expect(data?.report.orders).toEqual([]);
  });

  it('passes the resolved range, the restaurant and the bucket to the RPC', async () => {
    mocks.staff.result = signedIn(fakeSupabase(mocks.rpc));
    await getReportsScreenData({ range: '7d' }, NOON);

    const args = mocks.rpc.calls[0];
    expect(args.p_restaurant_id).toBe('r-1');
    expect(args.p_bucket).toBe('day');
    expect(args.p_timezone).toBe(TZ);
    expect(args.p_order_limit).toBe(REPORT_ORDER_LIMIT);
    expect(args.p_to).toBe(NOON.toISOString());
  });

  it('uses a previously resolved trusted context without performing another membership lookup', async () => {
    mocks.rpc.data = { totals: { bills: 1 }, orders: [] };
    const context = signedIn(fakeSupabase(mocks.rpc)).context;

    await getReportsScreenDataForStaff(context, { range: '7d', orderLimit: 10_000 }, NOON);

    expect(mocks.staff.result).toBeNull();
    expect(mocks.rpc.calls).toHaveLength(1);
    expect(mocks.rpc.calls[0]).toMatchObject({
      p_restaurant_id: 'r-1',
      p_bucket: 'day',
      p_order_limit: 10_000,
      p_include_lines: false,
    });
  });

  it('normalizes a corrupt outlet timezone before querying or returning the report', async () => {
    mocks.rpc.data = { totals: { bills: 0 }, orders: [] };
    const context = signedIn(fakeSupabase(mocks.rpc)).context;
    context.timezone = 'Mars/Olympus_Mons';

    const data = await getReportsScreenDataForStaff(context, { includeLines: true }, NOON);

    expect(mocks.rpc.calls[0].p_timezone).toBe(TZ);
    expect(data.timezone).toBe(TZ);
    expect(data.range.fromIso).toBe(resolveRange('today', TZ, NOON).fromIso);
  });

  it('keeps the sales report available when secondary billing calls fail', async () => {
    const supabase = {
      rpc: vi.fn((name: string) => {
        if (name === 'report_sales') {
          return Promise.resolve({ data: { totals: { bills: 2, billed_paise: 2_000 }, orders: [] }, error: null });
        }
        if (name === 'report_billing_summary') {
          return Promise.resolve({ data: null, error: { message: 'internal database detail' } });
        }
        return Promise.reject(new Error('network timeout'));
      }),
    };
    const context = signedIn(supabase).context;

    const data = await getReportsScreenDataForStaff(context, {}, NOON);

    expect(data.report.totals.billedPaise).toBe(2_000);
    expect(data.billingSummary).toBeNull();
    expect(data.dayClosing).toBeNull();
    expect(data.warnings).toEqual([
      'GST summary, channel mix, and bill register are temporarily unavailable.',
      'Day-end closing is temporarily unavailable.',
    ]);
    expect(data.warnings?.join(' ')).not.toContain('internal database detail');
  });

  it('defaults to today when the range in the URL is nonsense', async () => {
    mocks.staff.result = signedIn(fakeSupabase(mocks.rpc));
    await getReportsScreenData({ range: 'all-time' }, NOON);
    expect(mocks.rpc.calls[0].p_bucket).toBe('hour');
  });

  it('fills the empty buckets before handing the payload to the screen', async () => {
    mocks.rpc.data = { totals: { bills: 1, billed_paise: 1000 }, buckets: [] };
    mocks.staff.result = signedIn(fakeSupabase(mocks.rpc));

    const data = await getReportsScreenData({ range: '7d' }, NOON);
    expect(data?.report.buckets).toHaveLength(7);
    expect(data?.report.totals.billedPaise).toBe(1000);
  });

  it('flags a truncated order list from billed plus cancelled counts', async () => {
    mocks.rpc.data = { totals: { bills: 2, cancelled: 250 }, orders: [{ id: 'o1', code: 'MA-1' }] };
    mocks.staff.result = signedIn(fakeSupabase(mocks.rpc));

    expect((await getReportsScreenData({}, NOON))?.ordersTruncated).toBe(true);
  });

  it('throws with the database message when the RPC fails', async () => {
    mocks.rpc.error = { message: 'permission denied' };
    mocks.staff.result = signedIn(fakeSupabase(mocks.rpc));

    await expect(getReportsScreenData({}, NOON)).rejects.toThrow('permission denied');
  });
});

describe('demoReport', () => {
  it('is labelled sample data and still adds up', () => {
    const range = resolveRange('7d', TZ, NOON);
    const report = demoReport(range, TZ, NOON);

    expect(report.buckets).toHaveLength(7);
    expect(report.totals.collectedPaise).toBeLessThan(report.totals.billedPaise);
    expect(report.totals.unpaidPaise).toBe(
      report.totals.billedPaise - report.totals.collectedPaise,
    );
  });

  /**
   * A sample report is still a report. It used to be four hand-written sets of
   * numbers that contradicted each other -- the payment rows added up to a
   * fifth of "collected", the categories to a different total again, and the
   * top items were priced at a tenth of the menu -- so an owner reading it
   * could not tell which figure was the real one.
   */
  it('adds up across buckets, categories and payment methods', () => {
    for (const key of ['today', '7d', '30d'] as const) {
      const report = demoReport(resolveRange(key, TZ, NOON), TZ, NOON);

      const bucketRevenue = report.buckets.reduce((sum, b) => sum + b.revenuePaise, 0);
      const bucketBills = report.buckets.reduce((sum, b) => sum + b.bills, 0);
      expect(bucketRevenue).toBe(report.totals.billedPaise);
      expect(bucketBills).toBe(report.totals.bills);

      const categoryRevenue = report.categories.reduce((sum, c) => sum + c.revenuePaise, 0);
      expect(categoryRevenue).toBe(report.totals.billedPaise);

      const recorded = report.methods.reduce(
        (sum, m) => sum + m.recordedPaise - m.refundedPaise,
        0,
      );
      expect(recorded).toBe(report.totals.collectedPaise);

      // Nothing in the "top items" table can outsell the whole day.
      for (const item of report.topItems) {
        expect(item.revenuePaise).toBeLessThanOrEqual(report.totals.billedPaise);
      }
    }
  });

  it('prices the sample top items off the sample menu', () => {
    const report = demoReport(resolveRange('7d', TZ, NOON), TZ, NOON);
    const prices: Record<string, number> = {
      'Butter Chicken · Full': 46_900,
      'Paneer Tikka': 34_900,
      'Dal Bukhara': 38_900,
      'Garlic Naan': 9_900,
    };

    for (const item of report.topItems) {
      expect(item.revenuePaise).toBe(item.qty * prices[item.name]);
    }

    const revenues = report.topItems.map((item) => item.revenuePaise);
    expect([...revenues].sort((a, b) => b - a)).toEqual(revenues);
  });

  it('shows the same bills the kitchen and the counter show', () => {
    const report = demoReport(resolveRange('7d', TZ, NOON), TZ, NOON);
    const codes = report.orders.map((order) => order.code);

    expect(codes).toEqual(['A-1042', 'A-1041', 'A-1040', 'A-1039', 'A-1038', 'A-1037']);
    // A paid bill owes nothing; an unpaid one owes all of it. A row where the
    // two disagree is a row nobody can act on.
    for (const order of report.orders) {
      if (order.paymentStatus === 'paid') expect(order.paidPaise).toBe(order.totalPaise);
      else expect(order.paidPaise).toBe(0);
    }
  });
});
