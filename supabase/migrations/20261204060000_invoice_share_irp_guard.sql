-- Share links and reprint records are customer-copy paths, not a way to bypass
-- the invoice's e-Invoice finality gate. Pending, failed, cancelled, or otherwise
-- unresolved GST tax invoices must not be delivered as customer-ready documents.
-- Existing links are also denied at read time if the document later becomes ineligible.

create or replace function public.create_restaurant_invoice_share_link(p_invoice_id uuid, p_token_hash text)
returns table (share_link_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_role public.member_role;
  v_invoice public.restaurant_invoices%rowtype;
  v_link_id uuid;
  v_expiry timestamptz := statement_timestamp() + interval '24 hours';
begin
  if v_actor is null then
    raise exception 'Sign in to create a receipt link.' using errcode = '42501';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid receipt-link token.' using errcode = '22023';
  end if;

  select i.* into v_invoice
    from public.restaurant_invoices i
   where i.id = p_invoice_id
   for share;
  if not found then
    raise exception 'Receipt not found.' using errcode = 'P0002';
  end if;

  select m.role into v_role
    from public.memberships m
   where m.restaurant_id = v_invoice.restaurant_id and m.user_id = v_actor;
  if not found or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'You do not have permission to share this receipt.' using errcode = '42501';
  end if;
  if not public.restaurant_can_write(v_invoice.restaurant_id) then
    raise exception 'This restaurant is read-only. Restore access before creating a share link.' using errcode = 'P0001';
  end if;
  if v_invoice.status is distinct from 'issued' then
    raise exception 'Only an issued receipt can be shared.' using errcode = 'P0001';
  end if;
  if coalesce(v_invoice.document_type, '') not in ('receipt', 'gst_tax_invoice', 'bill_of_supply') then
    raise exception 'This invoice type cannot be shared until it has been verified.' using errcode = 'P0001';
  end if;
  if v_invoice.document_type = 'gst_tax_invoice' and (
       coalesce(v_invoice.irp_status, '') not in ('not_required', 'generated')
       or (v_invoice.irp_status = 'generated' and (
         coalesce(v_invoice.irn, '') !~ '^[0-9a-f]{64}$'
         or nullif(btrim(coalesce(v_invoice.signed_qr_payload, '')), '') is null
       ))
     ) then
    raise exception 'Resolve the e-Invoice IRN before sharing this GST tax invoice.' using errcode = 'P0001';
  end if;

  insert into public.restaurant_invoice_share_links (
    restaurant_id, invoice_id, token_hash, created_by, expires_at
  ) values (
    v_invoice.restaurant_id, v_invoice.id, p_token_hash, v_actor, v_expiry
  ) returning id into v_link_id;

  insert into public.restaurant_invoice_share_audit (
    restaurant_id, invoice_id, share_link_id, actor_id, event_type
  ) values (v_invoice.restaurant_id, v_invoice.id, v_link_id, v_actor, 'created');

  return query select v_link_id, v_expiry;
end;
$$;

revoke all on function public.create_restaurant_invoice_share_link(uuid, text) from public, anon;
grant execute on function public.create_restaurant_invoice_share_link(uuid, text) to authenticated;

create or replace function public.read_shared_restaurant_invoice(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_link public.restaurant_invoice_share_links%rowtype;
  v_invoice public.restaurant_invoices%rowtype;
  v_lines jsonb;
  v_timezone text;
  v_allowed boolean;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return null; end if;

  select h.allowed into v_allowed
    from public.hit_rate_limit('receipt-share:view:' || substr(p_token_hash, 1, 32), 60, 60) h;
  if not coalesce(v_allowed, false) then return null; end if;

  select l.* into v_link
    from public.restaurant_invoice_share_links l
   where l.token_hash = p_token_hash
     and l.revoked_at is null
     and l.expires_at > statement_timestamp()
   for update;
  if not found then return null; end if;

  select i.* into v_invoice
    from public.restaurant_invoices i
   where i.id = v_link.invoice_id
     and i.restaurant_id = v_link.restaurant_id
     and i.status = 'issued'
     and i.document_type in ('receipt', 'gst_tax_invoice', 'bill_of_supply')
     and (
       i.document_type <> 'gst_tax_invoice'
       or i.irp_status = 'not_required'
       or (i.irp_status = 'generated'
         and i.irn ~ '^[0-9a-f]{64}$'
         and nullif(btrim(coalesce(i.signed_qr_payload, '')), '') is not null)
     );
  if not found then return null; end if;

  select coalesce(nullif(r.timezone, ''), 'Asia/Kolkata') into v_timezone
    from public.restaurants r where r.id = v_invoice.restaurant_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', il.id,
    'line_snapshot', il.line_snapshot
  ) order by il.line_number), '[]'::jsonb)
    into v_lines
    from public.restaurant_invoice_lines il
   where il.invoice_id = v_invoice.id
     and il.restaurant_id = v_invoice.restaurant_id;

  update public.restaurant_invoice_share_links
     set last_accessed_at = statement_timestamp(), access_count = access_count + 1
   where id = v_link.id;
  insert into public.restaurant_invoice_share_audit (
    restaurant_id, invoice_id, share_link_id, actor_id, event_type
  ) values (v_link.restaurant_id, v_invoice.id, v_link.id, auth.uid(), 'opened');

  return jsonb_build_object(
    'timezone', v_timezone,
    'invoice', jsonb_build_object(
      'id', v_invoice.id,
      'invoice_number', v_invoice.invoice_number,
      'financial_year', v_invoice.financial_year,
      'document_type', v_invoice.document_type,
      'status', v_invoice.status,
      'issued_at', v_invoice.issued_at,
      'table_label_snapshot', v_invoice.table_label_snapshot,
      'order_session_id', v_invoice.order_session_id,
      'session_opened_at', v_invoice.session_opened_at,
      'session_closed_at', v_invoice.session_closed_at,
      'seller_snapshot', v_invoice.seller_snapshot,
      'totals_snapshot', v_invoice.totals_snapshot,
      'payment_snapshot', v_invoice.payment_snapshot,
      'gst_snapshot', v_invoice.gst_snapshot,
      'customer_snapshot', v_invoice.customer_snapshot,
      'recipient_name', v_invoice.recipient_name,
      'recipient_gstin', v_invoice.recipient_gstin,
      'recipient_state_code', v_invoice.recipient_state_code,
      'recipient_address', v_invoice.recipient_address,
      'recipient_email', v_invoice.recipient_email,
      'irn', v_invoice.irn,
      'irp_status', v_invoice.irp_status,
      'ack_no', v_invoice.ack_no,
      'ack_date', v_invoice.ack_date,
      'signed_qr_payload', v_invoice.signed_qr_payload,
      'irp_provider', v_invoice.irp_provider,
      'irp_generated_at', v_invoice.irp_generated_at,
      'irp_cancelled_at', v_invoice.irp_cancelled_at,
      'irp_cancel_reason', v_invoice.irp_cancel_reason,
      'supersedes_invoice_id', v_invoice.supersedes_invoice_id,
      'void_reason', v_invoice.void_reason
    ),
    'lines', v_lines
  );
end;
$$;

revoke all on function public.read_shared_restaurant_invoice(text) from public, authenticated;
grant execute on function public.read_shared_restaurant_invoice(text) to anon, authenticated;

-- A database call to record_invoice_reprint must not bypass the same
-- customer-copy eligibility checks enforced by InvoiceScreen.
create or replace function public.record_invoice_reprint(
  p_invoice_id uuid,
  p_format text default '80mm'
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invoice public.restaurant_invoices%rowtype;
  v_role public.member_role;
  v_copy integer;
begin
  if v_actor is null then
    raise exception 'Sign in with an authorized restaurant account to print this document.' using errcode = '42501';
  end if;
  if p_format not in ('58mm', '80mm', 'a4', 'pdf', 'escpos') then
    raise exception 'Unsupported print format.' using errcode = '22023';
  end if;

  select i.* into v_invoice
    from public.restaurant_invoices i
   where i.id = p_invoice_id
   for update;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;

  select m.role into v_role
    from public.memberships m
   where m.restaurant_id = v_invoice.restaurant_id and m.user_id = v_actor;
  if not found or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'You do not have permission to print this invoice.' using errcode = '42501';
  end if;
  if v_invoice.status is distinct from 'issued' then
    raise exception 'Only an issued invoice can be reprinted.' using errcode = 'P0001';
  end if;
  if coalesce(v_invoice.document_type, '') not in ('receipt', 'gst_tax_invoice', 'bill_of_supply') then
    raise exception 'This invoice type cannot be reprinted until it has been verified.' using errcode = 'P0001';
  end if;
  if v_invoice.document_type = 'gst_tax_invoice' and (
       coalesce(v_invoice.irp_status, '') not in ('not_required', 'generated')
       or (v_invoice.irp_status = 'generated' and (
         coalesce(v_invoice.irn, '') !~ '^[0-9a-f]{64}$'
         or nullif(btrim(coalesce(v_invoice.signed_qr_payload, '')), '') is null
       ))
     ) then
    raise exception 'Resolve the e-Invoice IRN before reprinting this GST tax invoice.' using errcode = 'P0001';
  end if;

  select coalesce(max(r.copy_number), 0) + 1 into v_copy
    from public.restaurant_invoice_reprints r
   where r.invoice_id = v_invoice.id;

  insert into public.restaurant_invoice_reprints (
    invoice_id, restaurant_id, reprinted_by, format, copy_number
  ) values (
    v_invoice.id, v_invoice.restaurant_id, v_actor, p_format, v_copy
  );

  return jsonb_build_object(
    'invoice_id', v_invoice.id,
    'copy_number', v_copy,
    'is_duplicate', (v_copy > 1)
  );
end;
$$;

revoke all on function public.record_invoice_reprint(uuid, text) from public, anon, authenticated;
grant execute on function public.record_invoice_reprint(uuid, text) to authenticated;

comment on function public.create_restaurant_invoice_share_link(uuid, text) is
  'Creates a hashed, revocable 24-hour bearer link for an issued customer-ready receipt or GST document; an applicable GST tax invoice must have a valid IRN.';
comment on function public.read_shared_restaurant_invoice(text) is
  'Returns only an issued, eligible immutable receipt snapshot for a valid, unexpired, unrevoked opaque share token. GST tax invoices must be not-required or generated; unresolved IRNs fail closed.';
comment on function public.record_invoice_reprint(uuid, text) is
  'Records an immutable invoice copy number only for an issued document that is eligible for customer copy delivery.';
