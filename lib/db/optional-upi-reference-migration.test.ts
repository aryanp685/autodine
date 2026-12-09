import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const sql = readFileSync(
  new URL('../../supabase/migrations/20261209000100_optional_upi_reference.sql', import.meta.url),
  'utf8',
);

function functionBody(signature: string): string {
  const start = sql.indexOf(signature);
  expect(start, `${signature} is missing from the migration`).toBeGreaterThan(-1);
  const open = sql.indexOf('as $$', start);
  const close = sql.indexOf('$$;', open + 5);
  expect(open).toBeGreaterThan(-1);
  expect(close).toBeGreaterThan(open);
  return sql.slice(start, close);
}

describe('optional UPI references for staff settlement', () => {
  it('keeps the counter RPC signature backward-compatible with a default reference', () => {
    const body = functionBody('create or replace function public.record_counter_payment(');
    expect(body.replace(/\s+/g, ' ')).toContain('p_upi_ref text default null');
    expect(body).not.toContain('UPI transaction reference is required');
  });

  it('stores a supplied UPI reference but normalizes missing and blank values to NULL', () => {
    const counter = functionBody('create or replace function public.record_counter_payment(');
    const session = functionBody('create or replace function public.mark_order_session_paid(');
    const normalized = "nullif(regexp_replace(p_upi_ref, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '')";
    expect(counter).toContain(normalized);
    expect(session).toContain(normalized);
    expect(counter).toContain("case when p_method = 'upi'");
    expect(session).toContain("case when p_method = 'upi'");
  });

  it('defaults an omitted table-session reference to NULL and does not require one', () => {
    const body = functionBody('create or replace function public.mark_order_session_paid(');
    expect(body.replace(/\s+/g, ' ')).toContain('p_upi_ref text default null');
    expect(body).toContain("p_method not in ('cash', 'card', 'upi', 'manual')");
    expect(body).not.toContain('UPI transaction reference is required');
  });

  it('preserves counter tenant, amount, idempotency and pending-online safeguards', () => {
    const body = functionBody('create or replace function public.record_counter_payment(');
    expect(body).toContain('auth.uid()');
    expect(body).toContain('where r.slug = p_restaurant_slug and r.is_active');
    expect(body).toContain("v_role not in ('owner', 'manager', 'cashier')");
    expect(body).toContain('for update of s');
    expect(body).toContain("p.status = 'pending'");
    expect(body).toContain("p.method = 'online'");
    expect(body).toContain("p_amount_paise <> v_due_paise");
    expect(body).toContain("v_key := p_method || ':'");
    expect(body).toContain('restaurant_can_write');
    expect(body).toContain('payment_audit_events');
  });

  it('preserves session authorization, pending-online, idempotency and audit safeguards', () => {
    const body = functionBody('create or replace function public.mark_order_session_paid(');
    expect(body).toContain('auth.uid()');
    expect(body).toContain('join public.restaurants r on r.id = s.restaurant_id and r.is_active');
    expect(body).toContain('where s.id = p_order_session_id');
    expect(body).toContain('for update of s');
    expect(body).toContain("v_role not in ('owner', 'manager', 'cashier')");
    expect(body).toContain('restaurant_can_write');
    expect(body).toContain("v_session.status <> 'open'");
    expect(body).toContain('v_due_paise := greatest(v_order.total_paise - v_paid_paise, 0)');
    expect(body).toContain("p.method = 'online' and p.status = 'pending'");
    expect(body).toContain("v_key := 'manual-session:' || p_method || ':'");
    expect(body).toContain('payment_audit_events');
  });

  it('keeps both SECURITY DEFINER RPCs locked to authenticated callers', () => {
    for (const [name, signature] of [
      ['record_counter_payment', 'text, uuid, text, bigint, uuid, text'],
      ['mark_order_session_paid', 'uuid, text, text'],
    ]) {
      expect(sql).toContain(`revoke all on function public.${name}(${signature}) from public;`);
      expect(sql).toContain(`revoke all on function public.${name}(${signature}) from anon;`);
      expect(sql).toContain(`revoke all on function public.${name}(${signature}) from authenticated;`);
      expect(sql).toContain(`grant execute on function public.${name}(${signature}) to authenticated;`);
      const body = functionBody(`create or replace function public.${name}(`);
      expect(body).toContain('security definer');
      expect(body).toContain('set search_path = public, pg_temp');
    }
  });
});
