import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ staff: vi.fn() }));
vi.mock('./staff', () => ({
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
  getStaffContextDetailed: () => mocks.staff(),
}));

import { getInvoiceHistory } from './invoice-history';

const session = {
  id: 'session-1', restaurant_id: 'restaurant-1', table_id: 'table-1', order_channel: 'dine_in',
  opened_at: '2026-11-22T08:00:00Z', closed_at: '2026-11-22T09:00:00Z', status: 'closed',
};
const invoice = {
  id: 'invoice-1', order_session_id: 'session-1', invoice_number: 'INV-1',
  status: 'issued', issued_at: '2026-11-22T09:00:00Z', table_label_snapshot: 'Original table',
  document_type: 'receipt', irp_status: 'not_required', supersedes_invoice_id: null,
  seller_snapshot: { order_channel: 'dine_in' },
  totals_snapshot: { total_paise: 2500, payment_status: 'paid' },
};

type SetupOptions = {
  role?: string;
  total?: unknown;
  snapshot?: string | null;
  errorTable?: string;
  nullDataTable?: string;
  sessions?: typeof session[];
  totalSessions?: number;
  invoiceOverrides?: Record<string, unknown>;
};

function setup(options: SetupOptions = {}) {
  const role = options.role ?? 'owner';
  const total = options.total === undefined ? 2500 : options.total;
  const snapshot = options.snapshot === undefined ? 'Original table' : options.snapshot;
  const errorTable = options.errorTable ?? '';
  const nullDataTable = options.nullDataTable ?? '';
  const sessions = options.sessions ?? [session];
  const totalSessions = options.totalSessions ?? sessions.length;
  const invoiceOverrides = options.invoiceOverrides ?? {};
  const rows: Record<string, unknown[]> = {
    order_sessions: sessions,
    dining_tables: [{ id: 'table-1', label: 'Renamed table' }],
    restaurant_invoices: [{ ...invoice, ...invoiceOverrides, table_label_snapshot: snapshot, totals_snapshot: { total_paise: total, payment_status: 'paid' } }],
  };
  const calls: { table: string; filters: [string, unknown][]; range: [number, number] | null }[] = [];
  const from = vi.fn((table: string) => {
    const call = { table, filters: [] as [string, unknown][], range: null as [number, number] | null };
    calls.push(call);
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((column: string, value: unknown) => { call.filters.push([column, value]); return chain; }),
      in: vi.fn(() => chain),
      order: vi.fn(() => chain),
      range: vi.fn((start: number, end: number) => { call.range = [start, end]; return chain; }),
      then: (resolve: (value: unknown) => unknown) => {
        const data = table === errorTable || table === nullDataTable
          ? null
          : table === 'order_sessions' && call.range
            ? rows[table].slice(call.range[0], call.range[1] + 1)
            : rows[table];
        return Promise.resolve({
          data,
          count: table === 'order_sessions' ? totalSessions : null,
          error: table === errorTable ? { message: 'read failed' } : null,
        }).then(resolve);
      },
    };
    return chain;
  });
  mocks.staff.mockResolvedValue({
    ok: true,
    context: { role, restaurantId: 'restaurant-1', timezone: 'Asia/Kolkata', supabase: { from } },
  });
  return { from, calls };
}

beforeEach(() => vi.clearAllMocks());

describe('invoice history', () => {
  it.each([null, '', ' ', false, true, [], {}, -1, 1.5, Infinity])('does not invent a total for invalid snapshot %j', async (total) => {
    setup({ total });
    const result = await getInvoiceHistory();
    expect(result.ok && result.rows[0].invoice?.totalPaise).toBeNull();
  });

  it.each([0, '0', 2500, '2500'])('retains valid snapshot total %j', async (total) => {
    setup({ total });
    const result = await getInvoiceHistory();
    expect(result.ok && result.rows[0].invoice?.totalPaise).toBe(Number(total));
  });

  it('uses the immutable table label rather than a renamed live table', async () => {
    const { calls } = setup();
    const result = await getInvoiceHistory();
    expect(result.ok && result.rows[0].tableLabel).toBe('Original table');
    expect(result.ok && result.rows[0].tableLabelIsCurrent).toBe(false);
    expect(result).toMatchObject({ ok: true, page: 1, pageSize: 50, totalSessions: 1, timezone: 'Asia/Kolkata' });
    expect(calls).toHaveLength(3);
    for (const call of calls) expect(call.filters).toContainEqual(['restaurant_id', 'restaurant-1']);
  });

  it('marks a legacy live table name as current rather than a historical snapshot', async () => {
    setup({ snapshot: null });
    const result = await getInvoiceHistory();
    expect(result.ok && result.rows[0].tableLabel).toBe('Renamed table');
    expect(result.ok && result.rows[0].tableLabelIsCurrent).toBe(true);
  });

  it('prefers the immutable invoice channel snapshot to the live session value', async () => {
    setup({
      snapshot: 'Takeaway',
      sessions: [{ ...session, order_channel: 'delivery' }],
    });
    const result = await getInvoiceHistory();
    expect(result.ok && result.rows[0].channel).toBe('dine_in');
  });

  it('only marks a generated IRN ready when its signed QR binds to the invoice snapshot', async () => {
    const irn = 'a'.repeat(64);
    const signedQrPayload = Buffer.from(JSON.stringify({
      SellerGstin: '27AAAAA0000A1Z2', BuyerGstin: null,
      DocNo: 'INV-1', DocTyp: 'INV', TotInvVal: 25, Irn: irn,
    })).toString('base64');
    setup({ invoiceOverrides: {
      document_type: 'gst_tax_invoice',
      irp_status: 'generated',
      irn,
      signed_qr_payload: signedQrPayload,
      seller_snapshot: { name: 'Test Restaurant', order_channel: 'dine_in', gstin: '27AAAAA0000A1Z2' },
    } });
    const result = await getInvoiceHistory();
    expect(result.ok && result.rows[0].invoice?.irpStatus).toBe('generated');

    setup({ invoiceOverrides: {
      document_type: 'gst_tax_invoice',
      irp_status: 'generated',
      irn,
      signed_qr_payload: Buffer.from(JSON.stringify({
        SellerGstin: '27AAAAA0000A1Z2', BuyerGstin: null,
        DocNo: 'INV-OTHER', DocTyp: 'INV', TotInvVal: 25, Irn: irn,
      })).toString('base64'),
      seller_snapshot: { name: 'Test Restaurant', order_channel: 'dine_in', gstin: '27AAAAA0000A1Z2' },
    } });
    const mismatched = await getInvoiceHistory();
    expect(mismatched.ok && mismatched.rows[0].invoice?.irpStatus).toBe('unknown');
  });

  it.each([
    { status: 'draft' },
    { document_type: 'proforma' },
  ])('fails closed when an invoice status/type is unfamiliar: %j', async (invoiceOverrides) => {
    setup({ invoiceOverrides });
    expect(await getInvoiceHistory()).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('clamps an out-of-range page to the last real page and reports exact totals', async () => {
    const sessions = Array.from({ length: 51 }, (_, index) => ({
      ...session,
      id: `session-${index + 1}`,
    }));
    const { calls } = setup({ sessions, totalSessions: 51 });
    const result = await getInvoiceHistory({ page: 999 });
    const sessionCalls = calls.filter((call) => call.table === 'order_sessions');
    expect(result).toMatchObject({ ok: true, page: 2, pageSize: 50, totalSessions: 51 });
    expect(result.ok && result.rows).toHaveLength(1);
    expect(sessionCalls.map((call) => call.range)).toEqual([[49_900, 49_949], [50, 99]]);
  });

  it.each(['owner', 'manager', 'cashier'])('allows %s to read invoices', async (role) => {
    setup({ role });
    expect((await getInvoiceHistory()).ok).toBe(true);
  });

  it.each(['waiter', 'kitchen'])('denies %s before querying invoices', async (role) => {
    const { from } = setup({ role });
    expect(await getInvoiceHistory()).toEqual({ ok: false, reason: 'role-denied' });
    expect(from).not.toHaveBeenCalled();
  });

  it.each(['signed-out', 'no-membership', 'unconfigured'])('preserves %s auth failure', async (reason) => {
    mocks.staff.mockResolvedValue({ ok: false, reason });
    expect(await getInvoiceHistory()).toEqual({ ok: false, reason });
  });

  it('returns unavailable when resolving the authorized staff context throws', async () => {
    mocks.staff.mockRejectedValue(new Error('membership connection failed'));
    expect(await getInvoiceHistory()).toEqual({ ok: false, reason: 'unavailable' });
  });

  it.each(['order_sessions', 'dining_tables', 'restaurant_invoices'])('returns an unavailable state for %s read errors', async (errorTable) => {
    setup({ errorTable });
    expect(await getInvoiceHistory()).toEqual({ ok: false, reason: 'unavailable' });
  });

  it.each(['order_sessions', 'dining_tables', 'restaurant_invoices'])('fails closed when %s omits its row set without an error', async (nullDataTable) => {
    setup({ nullDataTable });
    expect(await getInvoiceHistory()).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('returns a genuine empty state without querying invoices', async () => {
    const { from } = setup({ sessions: [] });
    expect(await getInvoiceHistory()).toMatchObject({
      ok: true,
      rows: [],
      page: 1,
      pageSize: 50,
      totalSessions: 0,
      timezone: 'Asia/Kolkata',
    });
    expect(from).toHaveBeenCalledTimes(1);
  });
});
