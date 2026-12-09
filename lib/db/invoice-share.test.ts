import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => mocks.client }));

import { getSharedInvoiceData } from './invoice-share';

const TOKEN = 'A'.repeat(43);

function payload(overrides: Record<string, unknown> = {}) {
  const irn = 'b'.repeat(64);
  const signedQrPayload = Buffer.from(JSON.stringify({
    SellerGstin: '27ABCDE1234F1Z5',
    BuyerGstin: '29ABCDE1234F1ZW',
    DocNo: 'INV/26-27/000001',
    DocTyp: 'INV',
    TotInvVal: 10.5,
    Irn: irn,
  })).toString('base64');
  return {
    timezone: 'Asia/Kolkata',
    invoice: {
      id: 'invoice-1',
      order_session_id: 'session-1',
      invoice_number: 'INV/26-27/000001',
      financial_year: '26-27',
      document_type: 'gst_tax_invoice',
      status: 'issued',
      issued_at: '2026-11-22T09:00:00.000Z',
      table_label_snapshot: 'T1',
      session_opened_at: '2026-11-22T08:00:00.000Z',
      session_closed_at: '2026-11-22T09:00:00.000Z',
      seller_snapshot: {
        name: 'Test Restaurant',
        address: '1 Test Road',
        gstin: '27ABCDE1234F1Z5',
        state_code: '27',
      },
      totals_snapshot: {
        subtotal_paise: 1050,
        ticket_discount_paise: 0,
        bill_discount_paise: 0,
        service_charge_paise: 0,
        packaging_charge_paise: 0,
        delivery_charge_paise: 0,
        round_off_paise: 0,
        taxable_paise: 1000,
        tax_paise: 50,
        other_charges_paise: 0,
        total_paise: 1050,
        amount_paid_paise: 1050,
        outstanding_paise: 0,
        payment_status: 'paid',
      },
      payment_snapshot: [],
      gst_snapshot: {
        mode: 'regular',
        regular_profile: 'other_than_specified_premises',
        rate_bps: 500,
        cgst_bps: 250,
        sgst_bps: 250,
        taxable_paise: 1000,
        cgst_paise: 25,
        sgst_paise: 25,
        igst_paise: 0,
        place_of_supply_state_code: '27',
        inter_state: false,
        config_version: 1,
      },
      customer_snapshot: {
        name: 'Buyer Foods LLP',
        gstin: '29ABCDE1234F1ZW',
        state_code: '29',
      },
      recipient_name: 'Buyer Foods LLP',
      recipient_gstin: '29ABCDE1234F1ZW',
      recipient_state_code: '29',
      recipient_address: null,
      recipient_email: null,
      irn,
      irp_status: 'generated',
      ack_no: '1234567890',
      ack_date: '2026-11-22T09:05:00.000Z',
      signed_qr_payload: signedQrPayload,
      irp_provider: 'live-provider',
      irp_generated_at: '2026-11-22T09:05:00.000Z',
      irp_cancelled_at: null,
      irp_cancel_reason: null,
      supersedes_invoice_id: null,
      void_reason: null,
      ...overrides,
    },
    lines: [],
  };
}

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.rpc.mockResolvedValue({ data: payload(), error: null });
  mocks.client = { rpc: mocks.rpc };
});

describe('getSharedInvoiceData', () => {
  it('rejects malformed bearer tokens without calling the database', async () => {
    expect(await getSharedInvoiceData('bad-token')).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('preserves the generated IRN, acknowledgement, signed QR, and recipient details', async () => {
    const result = await getSharedInvoiceData(TOKEN);
    expect(result).toMatchObject({
      documentType: 'gst_tax_invoice',
      irpStatus: 'generated',
      irn: 'b'.repeat(64),
      ackNo: '1234567890',
      recipient: { name: 'Buyer Foods LLP', gstin: '29ABCDE1234F1ZW' },
    });
    expect(result?.ackDate).toContain('Nov');
    expect(result?.signedQrPayload).toBe(payload().invoice.signed_qr_payload);
    expect(result?.signedQrSvg).toContain('<svg');
    expect(mocks.rpc).toHaveBeenCalledWith('read_shared_restaurant_invoice', {
      p_token_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it('does not reclassify an unknown document type as a plain receipt', async () => {
    mocks.rpc.mockResolvedValue({ data: payload({ document_type: 'unexpected' }), error: null });
    expect(await getSharedInvoiceData(TOKEN)).toBeNull();
  });

  it('refuses to serve an unknown IRP state instead of reclassifying it as not-required', async () => {
    mocks.rpc.mockResolvedValue({ data: payload({ irp_status: 'future_status' }), error: null });
    expect(await getSharedInvoiceData(TOKEN)).toBeNull();
  });

  it.each(['pending', 'failed', 'cancelled', 'future_status'])(
    'refuses a shared GST tax invoice with unresolved IRP state %s, even if a legacy RPC returns it',
    async (irpStatus) => {
      mocks.rpc.mockResolvedValue({ data: payload({ irp_status: irpStatus }), error: null });
      expect(await getSharedInvoiceData(TOKEN)).toBeNull();
    },
  );

  it('refuses generated state without valid IRN and signed QR proof', async () => {
    mocks.rpc.mockResolvedValue({
      data: payload({ irp_status: 'generated', irn: 'A'.repeat(64), signed_qr_payload: null }),
      error: null,
    });
    expect(await getSharedInvoiceData(TOKEN)).toBeNull();
  });

  it('refuses a validly-shaped QR whose invoice binding does not match the shared snapshot', async () => {
    const irn = 'b'.repeat(64);
    const mismatched = Buffer.from(JSON.stringify({
      SellerGstin: '27ABCDE1234F1Z5',
      BuyerGstin: '29ABCDE1234F1ZW',
      DocNo: 'INV/OTHER/000001',
      DocTyp: 'INV',
      TotInvVal: 10.5,
      Irn: irn,
    })).toString('base64');
    mocks.rpc.mockResolvedValue({
      data: payload({ signed_qr_payload: mismatched }),
      error: null,
    });
    expect(await getSharedInvoiceData(TOKEN)).toBeNull();
  });

  it('refuses a voided invoice even if a legacy RPC returns it', async () => {
    mocks.rpc.mockResolvedValue({ data: payload({ status: 'voided' }), error: null });
    expect(await getSharedInvoiceData(TOKEN)).toBeNull();
  });
});
