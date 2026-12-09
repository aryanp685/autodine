import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const sql = readFileSync(
  new URL('../../supabase/migrations/20261204060000_invoice_share_irp_guard.sql', import.meta.url),
  'utf8',
);

function body(name: string) {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start, `${name} must exist`).toBeGreaterThan(-1);
  const open = sql.indexOf('as $$', start);
  const close = sql.indexOf('$$;', open + 5);
  expect(open).toBeGreaterThan(-1);
  expect(close).toBeGreaterThan(open);
  return sql.slice(start, close);
}

describe('invoice share e-Invoice guard migration', () => {
  it('blocks creation for unresolved GST tax invoices at the database boundary', () => {
    const create = body('create_restaurant_invoice_share_link');
    expect(create).toContain("coalesce(v_invoice.document_type, '') not in ('receipt', 'gst_tax_invoice', 'bill_of_supply')");
    expect(create).toContain("v_invoice.document_type = 'gst_tax_invoice'");
    expect(create).toContain("coalesce(v_invoice.irp_status, '') not in ('not_required', 'generated')");
    expect(create).toContain('Resolve the e-Invoice IRN before sharing');
  });

  it('keeps already-issued links unreadable once an IRN is unresolved or cancelled', () => {
    const read = body('read_shared_restaurant_invoice');
    expect(read).toContain("i.status = 'issued'");
    expect(read).toContain("i.document_type in ('receipt', 'gst_tax_invoice', 'bill_of_supply')");
    expect(read).toContain("i.document_type <> 'gst_tax_invoice'");
    expect(read).toContain("i.irp_status = 'not_required'");
    expect(read).toContain("i.irp_status = 'generated'");
    expect(read).toContain("i.irn ~ '^[0-9a-f]{64}$'");
    expect(read).toContain('i.signed_qr_payload');
    expect(read).toContain('l.revoked_at is null');
    expect(read).toContain('l.expires_at > statement_timestamp()');
  });

  it('blocks direct reprint RPC calls for void or unresolved GST documents', () => {
    const reprint = body('record_invoice_reprint');
    expect(reprint).toContain("v_invoice.status is distinct from 'issued'");
    expect(reprint).toContain("coalesce(v_invoice.document_type, '') not in ('receipt', 'gst_tax_invoice', 'bill_of_supply')");
    expect(reprint).toContain("v_invoice.document_type = 'gst_tax_invoice'");
    expect(reprint).toContain("coalesce(v_invoice.irp_status, '') not in ('not_required', 'generated')");
    expect(reprint).toContain("coalesce(v_invoice.irn, '') !~ '^[0-9a-f]{64}$'");
    expect(reprint).toContain('v_invoice.signed_qr_payload');
    expect(reprint).toContain('Only an issued invoice can be reprinted.');
  });

  it('includes e-Invoice registration proof in an eligible shared GST document', () => {
    const read = body('read_shared_restaurant_invoice');
    expect(read).toContain("'irp_status', v_invoice.irp_status");
    expect(read).toContain("'irn', v_invoice.irn");
    expect(read).toContain("'ack_no', v_invoice.ack_no");
    expect(read).toContain("'ack_date', v_invoice.ack_date");
    expect(read).toContain("'signed_qr_payload', v_invoice.signed_qr_payload");
  });
});
