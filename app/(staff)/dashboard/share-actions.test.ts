import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  staff: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  invoice: null as unknown,
  queryError: null as unknown,
}));

vi.mock('@/lib/db/staff', () => ({
  CASHIER_ROLES: ['owner', 'manager', 'cashier'],
  getStaffContext: () => mocks.staff(),
}));
vi.mock('next/cache', () => ({ revalidatePath: (...args: unknown[]) => mocks.revalidatePath(...args) }));

import { createInvoiceShareLinkAction } from './share-actions';

const INVOICE_ID = 'ee1bdc77-e632-40a2-b5f7-4c17139d6d85';

function signedIn(role = 'cashier') {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: mocks.invoice, error: mocks.queryError })),
  };
  mocks.from.mockReturnValue(query);
  return {
    role,
    restaurantId: 'restaurant-1',
    supabase: { from: mocks.from, rpc: mocks.rpc },
  };
}

beforeEach(() => {
  mocks.staff.mockReset();
  mocks.from.mockReset();
  mocks.rpc.mockReset();
  mocks.revalidatePath.mockReset();
  mocks.invoice = { status: 'issued', document_type: 'receipt', irp_status: 'not_required' };
  mocks.queryError = null;
  mocks.staff.mockResolvedValue(signedIn());
  mocks.rpc.mockResolvedValue({
    data: [{ share_link_id: 'share-link-1', expires_at: '2026-11-23T09:00:00.000Z' }],
    error: null,
  });
});

describe('createInvoiceShareLinkAction', () => {
  it('rejects malformed invoice IDs before resolving staff', async () => {
    expect(await createInvoiceShareLinkAction('T-4')).toEqual({
      ok: false,
      error: 'This receipt is invalid. Refresh the page.',
    });
    expect(mocks.staff).not.toHaveBeenCalled();
  });

  it('requires finance-capable staff before reading invoice metadata', async () => {
    mocks.staff.mockResolvedValue(signedIn('waiter'));
    expect(await createInvoiceShareLinkAction(INVOICE_ID)).toEqual({
      ok: false,
      error: 'Only owner, manager and cashier roles can create receipt links.',
    });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses voided documents before generating a share token', async () => {
    mocks.invoice = { status: 'voided', document_type: 'receipt', irp_status: 'not_required' };
    expect(await createInvoiceShareLinkAction(INVOICE_ID)).toEqual({ ok: false, error: 'Only an issued invoice can be shared.' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses an unfamiliar invoice type before generating a share token', async () => {
    mocks.invoice = { status: 'issued', document_type: 'future_invoice', irp_status: 'not_required' };
    expect(await createInvoiceShareLinkAction(INVOICE_ID)).toEqual({
      ok: false,
      error: 'This invoice type cannot be shared until it has been verified.',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses an unresolved GST tax invoice before calling the share RPC', async () => {
    mocks.invoice = { status: 'issued', document_type: 'gst_tax_invoice', irp_status: 'pending' };
    expect(await createInvoiceShareLinkAction(INVOICE_ID)).toEqual({
      ok: false,
      error: 'Resolve the e-Invoice IRN before sharing this GST tax invoice.',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('refuses a generated GST status with missing IRN proof', async () => {
    mocks.invoice = { status: 'issued', document_type: 'gst_tax_invoice', irp_status: 'generated', irn: null, signed_qr_payload: null };
    const result = await createInvoiceShareLinkAction(INVOICE_ID);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining('The invoice IRN is missing or malformed.'),
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('allows generated GST sharing only when decoded QR identity and total match the invoice', async () => {
    const irn = 'f'.repeat(64);
    const qr = Buffer.from(JSON.stringify({
      SellerGstin: '27AAAAA0000A1Z2',
      BuyerGstin: null,
      DocNo: 'INV/26-27/000042',
      DocTyp: 'INV',
      TotInvVal: 105,
      Irn: irn,
    })).toString('base64');
    mocks.invoice = {
      status: 'issued',
      document_type: 'gst_tax_invoice',
      irp_status: 'generated',
      irn,
      signed_qr_payload: qr,
      invoice_number: 'INV/26-27/000042',
      seller_snapshot: { gstin: '27AAAAA0000A1Z2' },
      customer_snapshot: null,
      totals_snapshot: { total_paise: 10500 },
    };
    expect((await createInvoiceShareLinkAction(INVOICE_ID)).ok).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith('create_restaurant_invoice_share_link', expect.any(Object));
  });

  it('refuses a structurally valid QR that is bound to a different invoice', async () => {
    const irn = 'f'.repeat(64);
    mocks.invoice = {
      status: 'issued',
      document_type: 'gst_tax_invoice',
      irp_status: 'generated',
      irn,
      signed_qr_payload: Buffer.from(JSON.stringify({
        SellerGstin: '27AAAAA0000A1Z2', BuyerGstin: null,
        DocNo: 'INV/OTHER/000001', DocTyp: 'INV', TotInvVal: 105, Irn: irn,
      })).toString('base64'),
      invoice_number: 'INV/26-27/000042',
      seller_snapshot: { gstin: '27AAAAA0000A1Z2' },
      customer_snapshot: null,
      totals_snapshot: { total_paise: 10500 },
    };
    const result = await createInvoiceShareLinkAction(INVOICE_ID);
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Signed QR document number does not match the invoice.') });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('stores only the token hash and returns the raw token once in the secure path', async () => {
    const result = await createInvoiceShareLinkAction(INVOICE_ID);
    expect(result).toMatchObject({ ok: true, id: 'share-link-1' });
    expect(mocks.from).toHaveBeenCalledWith('restaurant_invoices');
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc.mock.calls[0][0]).toBe('create_restaurant_invoice_share_link');
    expect(mocks.rpc.mock.calls[0][1].p_invoice_id).toBe(INVOICE_ID);
    expect(mocks.rpc.mock.calls[0][1].p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    if (result.ok) {
      expect(result.path).toMatch(/^\/receipt-share\/[A-Za-z0-9_-]{43}$/);
      expect(result.path).not.toContain(mocks.rpc.mock.calls[0][1].p_token_hash);
    }
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/invoice/${INVOICE_ID}`);
  });
});
