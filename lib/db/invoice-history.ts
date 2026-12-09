import { CASHIER_ROLES, getStaffContextDetailed } from '@/lib/db/staff';
import type { MemberRole } from '@/lib/db/database';
import { validateSignedQrInvoiceBinding } from '@/lib/gst/irp/validate';
import type { OrderChannel, OrderSession, RestaurantInvoice } from '@/lib/db/types';

const PAGE_SIZE = 50;
const MAX_PAGE = 100_000;
const DOCUMENT_TYPES = ['receipt', 'gst_tax_invoice', 'bill_of_supply'] as const;
const INVOICE_STATUSES = ['issued', 'voided'] as const;
const IRP_STATUSES = ['not_required', 'pending', 'generated', 'failed', 'cancelled'] as const;

function parsedEnum<const T extends readonly string[]>(value: unknown, values: T, message: string): T[number] {
  if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) throw new Error(message);
  return value as T[number];
}

type TotalsSnapshot = {
  total_paise?: unknown;
  payment_status?: unknown;
};

type SellerSnapshot = {
  order_channel?: unknown;
  gstin?: unknown;
};

type CustomerSnapshot = {
  gstin?: unknown;
};

export type InvoiceHistoryRow = {
  sessionId: string;
  tableLabel: string | null;
  /** True when the label came from today's table row, not an immutable invoice snapshot. */
  tableLabelIsCurrent: boolean;
  channel: OrderChannel | null;
  openedAt: string;
  closedAt: string;
  invoice: null | {
    id: string;
    number: string;
    status: 'issued' | 'voided';
    issuedAt: string;
    totalPaise: number | null;
    paymentStatus: 'paid' | 'unpaid' | null;
    documentType: 'receipt' | 'gst_tax_invoice' | 'bill_of_supply';
    irpStatus: (typeof IRP_STATUSES)[number] | 'unknown';
    supersedesInvoiceId: string | null;
  };
};

export type InvoiceHistoryResult =
  | {
      ok: true;
      rows: InvoiceHistoryRow[];
      page: number;
      pageSize: number;
      totalSessions: number;
      timezone: string;
      role: MemberRole;
    }
  | { ok: false; reason: 'unconfigured' | 'signed-out' | 'no-membership' | 'role-denied' | 'unavailable' };

function positiveMoney(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function safeChannel(value: unknown): OrderChannel | null {
  return value === 'dine_in' || value === 'takeaway' || value === 'delivery' ? value : null;
}

function normalizePage(value: number | undefined): number {
  if (!Number.isSafeInteger(value) || (value ?? 0) < 1) return 1;
  return Math.min(value!, MAX_PAGE);
}

function toHistoryRow(
  session: OrderSession,
  liveTableLabel: string | null,
  invoice: RestaurantInvoice | undefined,
): InvoiceHistoryRow {
  const totals = (invoice?.totals_snapshot ?? {}) as TotalsSnapshot;
  const seller = (invoice?.seller_snapshot ?? {}) as SellerSnapshot;
  const customer = (invoice?.customer_snapshot ?? {}) as CustomerSnapshot;
  const totalPaise = positiveMoney(totals.total_paise);
  const snapshotLabel = typeof invoice?.table_label_snapshot === 'string' && invoice.table_label_snapshot.trim()
    ? invoice.table_label_snapshot.trim()
    : null;
  const tableLabel = snapshotLabel ?? liveTableLabel;
  const channel = safeChannel(seller.order_channel) ?? safeChannel(session.order_channel);
  const status = invoice
    ? parsedEnum(invoice.status, INVOICE_STATUSES, 'The invoice history contains an unknown document status.')
    : null;
  const documentType = invoice
    ? parsedEnum(invoice.document_type, DOCUMENT_TYPES, 'The invoice history contains an unknown document type.')
    : null;
  const recordedIrpStatus = invoice && IRP_STATUSES.includes(invoice.irp_status as (typeof IRP_STATUSES)[number])
    ? invoice.irp_status
    : 'unknown';
  const irpProof = invoice && recordedIrpStatus === 'generated'
    ? validateSignedQrInvoiceBinding(invoice.signed_qr_payload ?? '', {
        irn: invoice.irn,
        sellerGstin: seller.gstin,
        buyerGstin: customer.gstin,
        documentNumber: invoice.invoice_number,
        documentType: invoice.document_type,
        totalPaise: totals.total_paise,
      })
    : null;
  const irpStatus = invoice && recordedIrpStatus === 'generated' && !irpProof?.ok
    ? 'unknown'
    : invoice ? recordedIrpStatus : null;

  return {
    sessionId: session.id,
    tableLabel,
    tableLabelIsCurrent: !snapshotLabel && Boolean(liveTableLabel),
    channel,
    openedAt: session.opened_at,
    closedAt: session.closed_at ?? session.opened_at,
    invoice: invoice ? {
      id: invoice.id,
      number: invoice.invoice_number,
      status: status!,
      issuedAt: invoice.issued_at,
      totalPaise,
      paymentStatus: totals.payment_status === 'paid' || totals.payment_status === 'unpaid'
        ? totals.payment_status
        : null,
      documentType: documentType!,
      irpStatus: irpStatus ?? 'unknown',
      supersedesInvoiceId: invoice.supersedes_invoice_id,
    } : null,
  };
}

/**
 * Closed table sittings are retained independently of invoice issuance. This
 * lets finance staff find sessions where final receipt creation was blocked,
 * while the invoice link itself remains protected by the financial-read RLS.
 */
export async function getInvoiceHistory(options: { page?: number } = {}): Promise<InvoiceHistoryResult> {
  let staff: Awaited<ReturnType<typeof getStaffContextDetailed>>;
  try {
    staff = await getStaffContextDetailed();
  } catch (error) {
    console.error('[invoice-history] staff context read failed', error instanceof Error ? error.message : String(error));
    return { ok: false, reason: 'unavailable' };
  }
  if (!staff.ok) return { ok: false, reason: staff.reason };
  const { supabase, restaurantId, role, timezone } = staff.context;
  if (!(CASHIER_ROLES as readonly MemberRole[]).includes(role)) {
    return { ok: false, reason: 'role-denied' };
  }

  const loadSessions = (page: number) => supabase
    .from('order_sessions')
    .select('id, restaurant_id, table_id, order_channel, opened_at, closed_at, closed_by, paid_at, paid_by, status', { count: 'exact' })
    .eq('restaurant_id', restaurantId)
    .eq('status', 'closed')
    .order('closed_at', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  try {
    const requestedPage = normalizePage(options.page);
    let page = requestedPage;
    let sessionsResult = await loadSessions(page);
    if (sessionsResult.error) {
      console.error('[invoice-history] closed-session query failed', sessionsResult.error.message);
      return { ok: false, reason: 'unavailable' };
    }
    if (typeof sessionsResult.count !== 'number' || !Number.isSafeInteger(sessionsResult.count) || sessionsResult.count < 0) {
      console.error('[invoice-history] closed-session query did not return a valid exact count');
      return { ok: false, reason: 'unavailable' };
    }

    let totalSessions = sessionsResult.count;
    const lastPage = Math.max(1, Math.ceil(totalSessions / PAGE_SIZE));
    page = Math.min(requestedPage, lastPage);
    if (page !== requestedPage) {
      sessionsResult = await loadSessions(page);
      if (sessionsResult.error || typeof sessionsResult.count !== 'number' || !Number.isSafeInteger(sessionsResult.count) || sessionsResult.count < 0) {
        console.error('[invoice-history] clamped closed-session query failed', sessionsResult.error?.message ?? 'count unavailable');
        return { ok: false, reason: 'unavailable' };
      }
      totalSessions = sessionsResult.count;
    }
    if (!Array.isArray(sessionsResult.data)) {
      console.error('[invoice-history] closed-session query returned no row set');
      return { ok: false, reason: 'unavailable' };
    }

    const sessionRows = sessionsResult.data as unknown as OrderSession[];
    if (!sessionRows.length) {
      return { ok: true, rows: [], page, pageSize: PAGE_SIZE, totalSessions, timezone, role };
    }

    const sessionIds = sessionRows.map((session) => session.id);
    const tableIds = [...new Set(sessionRows.map((session) => session.table_id).filter((id): id is string => Boolean(id)))];
    const [tablesResult, invoicesResult] = await Promise.all([
      tableIds.length
        ? supabase.from('dining_tables').select('id, label').eq('restaurant_id', restaurantId).in('id', tableIds)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('restaurant_invoices')
        .select('id, restaurant_id, order_session_id, invoice_number, financial_year, sequence_number, document_type, irp_status, irn, signed_qr_payload, status, issued_at, issued_by, table_label_snapshot, session_opened_at, session_closed_at, seller_snapshot, customer_snapshot, totals_snapshot, payment_snapshot, source_order_ids, supersedes_invoice_id, voided_at, voided_by, void_reason, created_at')
        .eq('restaurant_id', restaurantId)
        .in('order_session_id', sessionIds)
        .order('issued_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false }),
    ]);
    if (tablesResult.error) {
      console.error('[invoice-history] table labels query failed', tablesResult.error.message);
      return { ok: false, reason: 'unavailable' };
    }
    if (invoicesResult.error) {
      console.error('[invoice-history] invoice query failed', invoicesResult.error.message);
      return { ok: false, reason: 'unavailable' };
    }
    if (!Array.isArray(tablesResult.data) || !Array.isArray(invoicesResult.data)) {
      console.error('[invoice-history] label or invoice query returned no row set');
      return { ok: false, reason: 'unavailable' };
    }

    const labels = new Map(tablesResult.data.map((table) => [table.id, table.label]));
    const invoices = new Map<string, RestaurantInvoice>();
    for (const row of invoicesResult.data as unknown as RestaurantInvoice[]) {
      // Keep the latest replacement/void record for a session; its immutable
      // supersedes link provides the trail to earlier documents.
      if (!invoices.has(row.order_session_id)) invoices.set(row.order_session_id, row);
    }

    return {
      ok: true,
      rows: sessionRows.map((session) =>
        toHistoryRow(
          session,
          (session.table_id ? labels.get(session.table_id) : null) ?? null,
          invoices.get(session.id),
        ),
      ),
      page,
      pageSize: PAGE_SIZE,
      totalSessions,
      timezone,
      role,
    };
  } catch (error) {
    console.error('[invoice-history] unexpected read failure', error instanceof Error ? error.message : String(error));
    return { ok: false, reason: 'unavailable' };
  }
}
