import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/db/database';
import type { IrpPayloadV1 } from '@/lib/gst/irp/types';

const mocks = vi.hoisted(() => ({
  getIrpAdapter: vi.fn(),
  prepareEinvoicePayload: vi.fn(),
  loadEinvoiceSources: vi.fn(),
  generateIrn: vi.fn(),
}));

vi.mock('@/lib/gst/adapter', () => ({ getIrpAdapter: mocks.getIrpAdapter }));
vi.mock('./einvoice', () => ({ prepareEinvoicePayload: mocks.prepareEinvoicePayload }));
vi.mock('./einvoice-server', () => ({ loadEinvoiceSources: mocks.loadEinvoiceSources }));

import { tryAutoRegisterInvoiceIrp } from './einvoice-auto';

const IRN = 'a'.repeat(64);
const PAYLOAD = {
  schemaVersion: 'autodine.irp.v1',
  documentType: 'INV',
  documentNumber: 'INV/26-27/000001',
  seller: { gstin: '27AAAAA0000A1Z2' },
  buyer: { gstin: '29ABCDE1234F1ZW' },
  values: { totalPaise: 10_500 },
  fingerprintSha256: 'b'.repeat(64),
} as unknown as IrpPayloadV1;

function acknowledgement(documentNumber = PAYLOAD.documentNumber) {
  return {
    irn: IRN,
    ackNo: 1234567890,
    ackDateIso: '2026-12-04T10:00:00.000Z',
    signedQrCode: Buffer.from(JSON.stringify({
      SellerGstin: PAYLOAD.seller.gstin,
      BuyerGstin: PAYLOAD.buyer?.gstin ?? null,
      DocNo: documentNumber,
      DocTyp: 'INV',
      TotInvVal: 105,
      Irn: IRN,
    })).toString('base64'),
    signedInvoice: 'signed-invoice',
  };
}

function mockSupabase() {
  return { rpc: vi.fn().mockResolvedValue({ error: null }) } as unknown as SupabaseClient<Database> & {
    rpc: ReturnType<typeof vi.fn>;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getIrpAdapter.mockReturnValue({
    ok: true,
    adapter: { providerId: 'nic_gsp', generateIrn: mocks.generateIrn },
  });
  mocks.loadEinvoiceSources.mockResolvedValue({
    ok: true,
    sources: { invoice: { irpStatus: 'pending' }, profile: {} },
  });
  mocks.prepareEinvoicePayload.mockReturnValue({ ok: true, payload: PAYLOAD });
});

describe('tryAutoRegisterInvoiceIrp', () => {
  it('records a successful but unbindable acknowledgement as unresolved without saving an IRN', async () => {
    mocks.generateIrn.mockResolvedValue({ ok: true, ack: acknowledgement('INV/OTHER/000001') });
    const supabase = mockSupabase();

    const result = await tryAutoRegisterInvoiceIrp({
      supabase,
      restaurantId: 'restaurant-id',
      invoiceId: 'invoice-id',
    });

    expect(result).toMatchObject({
      attempted: true,
      irpStatus: 'failed',
      irn: null,
      message: expect.stringContaining('response hash and unresolved outcome were recorded'),
    });
    expect(result.message).toContain('Reconcile with the provider before retrying.');
    expect(supabase.rpc).toHaveBeenCalledTimes(3);
    expect(supabase.rpc).toHaveBeenNthCalledWith(3, 'complete_restaurant_invoice_irp', expect.objectContaining({
      p_outcome: 'transport_error',
      p_error_code: 'IRP-INVALID-ACK',
      p_response_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    }));
    const completion = supabase.rpc.mock.calls[2][1];
    expect(completion).not.toHaveProperty('p_irn');
    expect(completion).not.toHaveProperty('p_signed_qr_payload');
  });

  it('does not claim the unresolved acknowledgement was recorded when the completion RPC fails', async () => {
    mocks.generateIrn.mockResolvedValue({ ok: true, ack: acknowledgement('INV/OTHER/000001') });
    const supabase = mockSupabase();
    supabase.rpc.mockResolvedValueOnce({ error: null });
    supabase.rpc.mockResolvedValueOnce({ error: null });
    supabase.rpc.mockResolvedValueOnce({ error: { message: 'database unavailable' } });

    const result = await tryAutoRegisterInvoiceIrp({
      supabase,
      restaurantId: 'restaurant-id',
      invoiceId: 'invoice-id',
    });

    expect(result).toMatchObject({
      irn: null,
      message: expect.stringContaining('recording the unresolved response also failed (database unavailable)'),
    });
    expect(result.message).toContain('Reconcile with the provider before retrying.');
  });
});
