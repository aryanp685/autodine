/**
 * CSV export for the sales report.
 *
 * A Route Handler rather than a server action: the browser needs to receive a
 * file with a filename, and `Content-Disposition` is not something a rendered
 * page can set.
 *
 * The caller's selected outlet and actual role come only from the trusted staff
 * context helper. Export access is checked here before the report RPC, and the
 * `report_sales()` database function independently enforces the same boundary.
 */

import { NextResponse } from 'next/server';
import { getStaffContextDetailed, type StaffContextResult } from '@/lib/db/staff';
import {
  getReportsScreenDataForStaff,
  itemsCsv,
  ordersCsv,
  REPORT_LINE_EXPORT_LIMIT,
  REPORT_ORDER_EXPORT_LIMIT,
  summaryCsv,
  type ReportsScreenData,
} from '@/lib/db/reports';
import { localDateKey } from '@/lib/db/time';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };
type ExportType = 'summary' | 'orders' | 'items';

function isExportType(value: string | null): value is ExportType {
  return value === 'summary' || value === 'orders' || value === 'items';
}

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

/** RFC 4180-ish filename that survives Windows, macOS and the browser. */
function filename(type: ExportType, fromIso: string, toIso: string, timeZone: string): string {
  const fromDay = localDateKey(timeZone, new Date(fromIso));
  const toDay = localDateKey(timeZone, new Date(new Date(toIso).getTime() - 1));
  const window = fromDay === toDay ? fromDay : `${fromDay}-to-${toDay}`;
  return `autodine-${type}-${window}.csv`;
}

export async function GET(request: Request) {
  let staff: StaffContextResult;
  try {
    staff = await getStaffContextDetailed();
  } catch (error) {
    console.error('[reports-export] request failed', error instanceof Error ? error.name : 'Error');
    return jsonError('The report could not be exported. Please try again.', 503);
  }

  if (!staff.ok) {
    if (staff.reason === 'unconfigured') {
      return jsonError('The database is not configured, so there is nothing to export.', 503);
    }
    if (staff.reason === 'signed-out') {
      return jsonError('Sign in to export a report.', 401);
    }
    return jsonError('You do not have access to a restaurant report.', 403);
  }

  // This uses the actual membership role for the selected, membership-verified
  // outlet. A caller's query string or stale outlet cookie grants no authority.
  if (staff.context.role !== 'owner' && staff.context.role !== 'manager') {
    return jsonError('Owner or Manager permission is required to export reports.', 403);
  }

  const url = new URL(request.url);
  const type = url.searchParams.get('type');
  if (!isExportType(type)) {
    return jsonError('type must be summary, orders or items', 400);
  }

  let data: ReportsScreenData;
  try {
    data = await getReportsScreenDataForStaff(staff.context, {
      range: url.searchParams.get('range') ?? 'today',
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      // The line ledger only exists for the items export; asking for it on
      // every request would make a 30-day report twice as heavy for nothing.
      includeLines: type === 'items',
      // Only the orders export needs order rows; aggregate/item exports should
      // not materialize thousands of unused ledger records.
      orderLimit: type === 'orders' ? REPORT_ORDER_EXPORT_LIMIT : 0,
    });
  } catch (error) {
    console.error('[reports-export] request failed', error instanceof Error ? error.name : 'Error');
    return jsonError('The report could not be exported. Please try again.', 503);
  }

  // Never return a plausible-looking partial file. The sales RPC caps order
  // rows at 10,000 and item rows at 20,000; require a narrower range if a cap
  // was reached. Range-wide summary totals remain available on the screen.
  if (type === 'orders' && data.ordersTruncated) {
    return jsonError(
      `This export exceeds ${REPORT_ORDER_EXPORT_LIMIT.toLocaleString('en-IN')} orders. Narrow the date range and export each part separately.`,
      413,
    );
  }
  if (type === 'items' && data.report.lines.length >= REPORT_LINE_EXPORT_LIMIT) {
    return jsonError(
      `This export reached the ${REPORT_LINE_EXPORT_LIMIT.toLocaleString('en-IN')} item-line safety limit. Narrow the date range and export each part separately.`,
      413,
    );
  }

  const csvContext = {
    restaurantName: data.restaurantName,
    range: data.range,
    timeZone: data.timezone,
    // Share one creation time across every row in the download.
    generatedAt: new Date(),
  };
  const body =
    type === 'orders'
      ? ordersCsv(data.report, csvContext)
      : type === 'items'
        ? itemsCsv(data.report, csvContext)
        : summaryCsv(data.report, csvContext);

  return new NextResponse(`\uFEFF${body}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename(
        type,
        data.range.fromIso,
        data.range.toIso,
        data.timezone,
      )}"`,
      // Takings are not public and must not sit in a shared cache.
      ...NO_STORE,
    },
  });
}
