import { describe, expect, it } from 'vitest';
import { parseInvoice } from './invoice';
import type { RestaurantInvoice } from './types';

const invoiceRow = {
  id: 'invoice-1',
  restaurant_id: 'restaurant-1',
  order_session_id: 'session-1',
  invoice_number: 'INV/26-27/000001',
  financial_year: '26-27',
  sequence_number: 1,
  document_type: 'receipt',
  irp_status: 'not_required',
  irn: null,
  gst_snapshot: null,
  status: 'issued',
  issued_at: '2026-11-22T09:00:00.000Z',
  issued_by: null,
  table_label_snapshot: 'T1',
  session_opened_at: '2026-11-22T08:00:00.000Z',
  session_closed_at: '2026-11-22T09:00:00.000Z',
  seller_snapshot: { name: 'Test Restaurant', address: '1 Test Road' },
  customer_snapshot: null,
  totals_snapshot: {
    subtotal_paise: 1000,
    ticket_discount_paise: 0,
    bill_discount_paise: 0,
    taxable_paise: null,
    tax_paise: 0,
    other_charges_paise: 0,
    total_paise: 1000,
    amount_paid_paise: 0,
    outstanding_paise: 1000,
    payment_status: 'unpaid',
  },
  payment_snapshot: [],
  source_order_ids: [],
  supersedes_invoice_id: null,
  voided_at: null,
  voided_by: null,
  void_reason: null,
  created_at: '2026-11-22T09:00:00.000Z',
} as const;

function parse(overrides: Record<string, unknown> = {}) {
  const row = {
    ...invoiceRow,
    ...overrides,
    totals_snapshot: {
      ...invoiceRow.totals_snapshot,
      ...((overrides.totals_snapshot as Record<string, unknown> | undefined) ?? {}),
    },
  } as unknown as RestaurantInvoice;
  return parseInvoice(row, [], [], 'Asia/Kolkata');
}

describe('parseInvoice snapshot validation', () => {
  it.each([false, true, {}, [], '', '1e3'])('rejects non-integer money instead of coercing %j', (value) => {
    expect(() => parse({
      totals_snapshot: { total_paise: value },
    })).toThrow('invalid money or quantity value');
  });

  it('accepts an exact integer stored as a numeric string', () => {
    expect(parse({ totals_snapshot: { total_paise: '1000' } }).totals.totalPaise).toBe(1000);
  });

  it('does not silently treat a missing or malformed payment status as unpaid', () => {
    expect(parse({ totals_snapshot: { payment_status: null } }).totals.paymentStatus).toBe('unknown');
    expect(parse({ totals_snapshot: { payment_status: 'settled?' } }).totals.paymentStatus).toBe('unknown');
  });

  it('rejects an unfamiliar invoice status or document type instead of treating it as issued', () => {
    expect(() => parse({ status: 'draft' })).toThrow('unknown invoice status');
    expect(() => parse({ document_type: 'proforma' })).toThrow('unknown document type');
  });

  it('does not silently downgrade an unfamiliar IRP status to not-required', () => {
    expect(parse({ irp_status: 'queued_for_review' }).irpStatus).toBe('unknown');
  });

  it('requires a structurally valid QR bound to the invoice before trusting generated status', () => {
    const irn = 'a'.repeat(64);
    const signedQrPayload = Buffer.from(JSON.stringify({
      SellerGstin: '27AAAAA0000A1Z2',
      BuyerGstin: null,
      DocNo: 'INV/26-27/000001',
      DocTyp: 'INV',
      TotInvVal: 10,
      Irn: irn,
    })).toString('base64');
    const valid = {
      document_type: 'gst_tax_invoice',
      irp_status: 'generated',
      irn,
      signed_qr_payload: signedQrPayload,
      seller_snapshot: { name: 'Test Restaurant', address: '1 Test Road', gstin: '27AAAAA0000A1Z2' },
    };
    expect(parse(valid).irpStatus).toBe('generated');
    expect(parse({ ...valid, irn: 'A'.repeat(64) }).irpStatus).toBe('unknown');
    const malformed = parse({ ...valid, signed_qr_payload: 'signed-payload' });
    expect(malformed.irpStatus).toBe('unknown');
    expect(malformed.signedQrPayload).toBeNull();
    const mismatched = parse({
      ...valid,
      signed_qr_payload: Buffer.from(JSON.stringify({
        SellerGstin: '27AAAAA0000A1Z2', BuyerGstin: null,
        DocNo: 'INV/26-27/000001', DocTyp: 'INV', TotInvVal: 11, Irn: irn,
      })).toString('base64'),
    });
    expect(mismatched.irpStatus).toBe('unknown');
    expect(mismatched.signedQrPayload).toBeNull();
  });
});
