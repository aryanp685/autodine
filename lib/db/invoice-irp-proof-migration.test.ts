import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const sql = readFileSync(
  new URL('../../supabase/migrations/20261204070000_invoice_signed_qr_binding.sql', import.meta.url),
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

describe('invoice signed-QR binding migration', () => {
  it('decodes base64 JSON and binds the QR fields to the immutable invoice snapshot', () => {
    const helper = body('restaurant_invoice_signed_qr_matches');
    expect(helper).toContain("v_bytes := decode(v_encoded, 'base64')");
    expect(helper).toContain("replace(encode(v_bytes, 'base64'), chr(10), '') is distinct from v_encoded");
    expect(helper).toContain('convert_from(v_bytes, \'UTF8\')::jsonb');
    expect(helper).toContain("(v_qr ->> 'SellerGstin') is distinct from v_seller_gstin");
    expect(helper).toContain("(v_qr ->> 'DocNo') is distinct from p_invoice_number");
    expect(helper).toContain("(v_qr ->> 'DocTyp') is distinct from 'INV'");
    expect(helper).toContain("(v_qr ->> 'Irn') is distinct from p_irn");
    expect(helper).toContain('v_buyer_gstin is distinct from v_expected_buyer_gstin');
    expect(helper).toContain('v_qr_total_paise = v_expected_total_paise');
    expect(helper).toContain('char_length(p_signed_qr_payload) > 16384');
  });

  it('serializes IRP audit attempt numbering on the invoice row', () => {
    const record = body('record_restaurant_irp_request');
    const lock = record.indexOf('for update');
    const nextAttempt = record.indexOf('max(r.attempt_no)');
    expect(lock).toBeGreaterThan(-1);
    expect(nextAttempt).toBeGreaterThan(lock);
  });

  it('refuses to persist generated state unless the QR matches before the write context is enabled', () => {
    const complete = body('complete_restaurant_invoice_irp');
    const verify = complete.indexOf('public.restaurant_invoice_signed_qr_matches(');
    const write = complete.indexOf("set_config('autodine.irp_write_context', 'rpc', true)");
    expect(verify).toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(verify);
    expect(complete).toContain('Signed QR data is malformed or does not match this invoice.');
  });

  it.each([
    'create_restaurant_invoice_share_link',
    'read_shared_restaurant_invoice',
    'record_invoice_reprint',
  ])('%s independently rechecks generated QR binding at the database boundary', (name) => {
    expect(body(name)).toContain('public.restaurant_invoice_signed_qr_matches(');
  });

  it('documents that field binding does not claim cryptographic signature verification', () => {
    expect(sql).toContain('does not cryptographically verify the IRP signature');
  });
});
