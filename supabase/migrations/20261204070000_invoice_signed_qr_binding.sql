-- Bind every generated IRP QR to the immutable invoice before accepting it,
-- sharing it, reading an existing share link, or auditing a customer copy.
-- Cryptographic NIC signature verification remains out of scope until an
-- approved public key and key-rotation policy are pinned for this integration.

-- A structurally parsed QR is not a cryptographic signature verification.
-- Until a pinned NIC public key and key-rotation process are approved, bind the
-- decoded IRP fields to the immutable invoice snapshot and fail closed on any
-- malformed or mismatched value. The QR remains available for recipient-side
-- verification with an official IRP/GST utility.
create or replace function public.restaurant_invoice_signed_qr_matches(
  p_signed_qr_payload text,
  p_irn text,
  p_invoice_number text,
  p_seller_snapshot jsonb,
  p_customer_snapshot jsonb,
  p_totals_snapshot jsonb
) returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  v_unpadded text;
  v_padding integer;
  v_required_padding integer;
  v_encoded text;
  v_bytes bytea;
  v_qr jsonb;
  v_seller_gstin text;
  v_buyer_gstin text;
  v_expected_buyer_gstin text;
  v_qr_total_paise numeric;
  v_expected_total_paise numeric;
begin
  if p_signed_qr_payload is null
     or char_length(p_signed_qr_payload) = 0
     or char_length(p_signed_qr_payload) > 16384
     or p_signed_qr_payload !~ '^[A-Za-z0-9+/_-]+={0,2}$'
     or coalesce(p_irn, '') !~ '^[0-9a-f]{64}$'
     or nullif(btrim(coalesce(p_invoice_number, '')), '') is null
     or p_invoice_number is distinct from btrim(p_invoice_number)
     or jsonb_typeof(p_seller_snapshot) <> 'object'
     or (p_customer_snapshot is not null and jsonb_typeof(p_customer_snapshot) <> 'object')
     or jsonb_typeof(p_totals_snapshot) <> 'object' then
    return false;
  end if;

  v_unpadded := regexp_replace(p_signed_qr_payload, '=+$', '');
  v_padding := char_length(p_signed_qr_payload) - char_length(v_unpadded);
  if char_length(v_unpadded) % 4 = 1 then return false; end if;
  v_required_padding := (4 - (char_length(v_unpadded) % 4)) % 4;
  if v_padding > 0 and v_padding <> v_required_padding then return false; end if;
  v_encoded := translate(v_unpadded, '-_', '+/') || repeat('=', v_required_padding);

  begin
    v_bytes := decode(v_encoded, 'base64');
    -- Require the canonical base64 spelling of these bytes, matching the
    -- application parser's round-trip check (while allowing unpadded input).
    if replace(encode(v_bytes, 'base64'), chr(10), '') is distinct from v_encoded then
      return false;
    end if;
    v_qr := convert_from(v_bytes, 'UTF8')::jsonb;
  exception when others then
    return false;
  end;
  if jsonb_typeof(v_qr) <> 'object' then return false; end if;

  if jsonb_typeof(v_qr -> 'SellerGstin') <> 'string'
     or jsonb_typeof(v_qr -> 'DocNo') <> 'string'
     or jsonb_typeof(v_qr -> 'DocTyp') <> 'string'
     or jsonb_typeof(v_qr -> 'Irn') <> 'string'
     or jsonb_typeof(v_qr -> 'TotInvVal') not in ('number', 'string')
     or (v_qr ? 'BuyerGstin' and jsonb_typeof(v_qr -> 'BuyerGstin') not in ('string', 'null')) then
    return false;
  end if;

  v_seller_gstin := nullif(p_seller_snapshot ->> 'gstin', '');
  if v_seller_gstin is null
     or v_seller_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'
     or (v_qr ->> 'SellerGstin') is distinct from v_seller_gstin
     or (v_qr ->> 'DocNo') is distinct from p_invoice_number
     or (v_qr ->> 'DocTyp') is distinct from 'INV'
     or (v_qr ->> 'Irn') is distinct from p_irn
     or (v_qr ->> 'Irn') !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  v_buyer_gstin := case
    when jsonb_typeof(v_qr -> 'BuyerGstin') = 'string' then v_qr ->> 'BuyerGstin'
    else null
  end;
  v_expected_buyer_gstin := p_customer_snapshot ->> 'gstin';
  if (v_buyer_gstin is not null and (
        v_buyer_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'
        or v_buyer_gstin is distinct from btrim(v_buyer_gstin)
      ))
     or (v_expected_buyer_gstin is not null and (
        v_expected_buyer_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'
        or v_expected_buyer_gstin is distinct from btrim(v_expected_buyer_gstin)
      ))
     or v_buyer_gstin is distinct from v_expected_buyer_gstin then
    return false;
  end if;

  if coalesce(p_totals_snapshot ->> 'total_paise', '') !~ '^[0-9]+$'
     or coalesce(v_qr ->> 'TotInvVal', '') !~ '^[0-9]+([.][0-9]{1,2})?$' then
    return false;
  end if;
  begin
    v_qr_total_paise := (v_qr ->> 'TotInvVal')::numeric * 100;
    v_expected_total_paise := (p_totals_snapshot ->> 'total_paise')::numeric;
  exception when others then
    return false;
  end;
  return v_qr_total_paise = v_expected_total_paise;
end;
$$;

revoke all on function public.restaurant_invoice_signed_qr_matches(text, text, text, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;

-- Allocate audit sequence numbers while holding the invoice row lock. This
-- serializes with completion RPCs and competing audit writes, so concurrent
-- submissions cannot both choose the same max(attempt_no) + 1.
create or replace function public.record_restaurant_irp_request(
  p_invoice_id uuid,
  p_provider text,
  p_payload_version text,
  p_status text,
  p_request_sha256 text default null,
  p_response_sha256 text default null,
  p_error_code text default null,
  p_error_message text default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invoice public.restaurant_invoices%rowtype;
  v_role public.member_role;
  v_attempt integer;
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'Sign in with an authorized restaurant account to record an IRP attempt.' using errcode = '42501';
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
  if not found or v_role not in ('owner', 'manager') then
    raise exception 'Only an owner or manager can record an IRP attempt.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('payload_built', 'submitted', 'accepted', 'rejected', 'transport_error') then
    raise exception 'Unknown IRP status.' using errcode = '23514';
  end if;
  select coalesce(max(r.attempt_no), 0) + 1 into v_attempt
    from public.restaurant_irp_requests r
   where r.invoice_id = v_invoice.id;
  insert into public.restaurant_irp_requests (
    restaurant_id, invoice_id, attempt_no, provider, payload_version, status,
    request_sha256, response_sha256, error_code, error_message
  ) values (
    v_invoice.restaurant_id, v_invoice.id, v_attempt, btrim(p_provider), btrim(p_payload_version), p_status,
    p_request_sha256, p_response_sha256, p_error_code, left(p_error_message, 2000)
  ) returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.record_restaurant_irp_request(uuid, text, text, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.record_restaurant_irp_request(uuid, text, text, text, text, text, text, text)
  to authenticated;

create or replace function public.complete_restaurant_invoice_irp(
  p_invoice_id uuid,
  p_provider text,
  p_outcome text,
  p_irn text default null,
  p_ack_no text default null,
  p_ack_date timestamptz default null,
  p_signed_qr_payload text default null,
  p_request_sha256 text default null,
  p_response_sha256 text default null,
  p_error_code text default null,
  p_error_message text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_inv public.restaurant_invoices%rowtype;
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_outcome text := lower(btrim(coalesce(p_outcome, '')));
  v_attempt integer;
  v_audit_status text;
begin
  if v_actor is null then
    raise exception 'Sign in to record e-Invoice registration.' using errcode = '42501';
  end if;

  select * into v_inv from public.restaurant_invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found.' using errcode = 'P0002';
  end if;

  if not public.has_restaurant_role(v_inv.restaurant_id, array['owner', 'manager', 'cashier']) then
    raise exception 'You do not have permission to update e-Invoice status for this restaurant.' using errcode = '42501';
  end if;
  if not public.restaurant_can_write(v_inv.restaurant_id) then
    raise exception 'This restaurant is in read-only mode.' using errcode = 'P0001';
  end if;
  if v_inv.status <> 'issued' or v_inv.document_type <> 'gst_tax_invoice' then
    raise exception 'Only issued Regular-GST tax invoices support IRP registration.' using errcode = 'P0001';
  end if;
  if v_inv.irp_status not in ('pending', 'failed') then
    raise exception 'Invoice IRP status is %, not pending or failed.', v_inv.irp_status using errcode = 'P0001';
  end if;
  if char_length(v_provider) < 2 then
    raise exception 'Provider identifier is required.' using errcode = '22023';
  end if;
  if v_outcome not in ('generated', 'failed', 'transport_error') then
    raise exception 'Invalid IRP outcome %.', v_outcome using errcode = '22023';
  end if;
  if v_outcome = 'generated' and v_provider = 'sandbox' then
    raise exception 'Offline sandbox cannot mark an invoice as legally IRN-generated.' using errcode = '42501';
  end if;

  if v_outcome = 'generated' then
    if coalesce(p_irn, '') !~ '^[0-9a-f]{64}$' then
      raise exception 'A valid 64-character hex IRN is required.' using errcode = '22023';
    end if;
    if nullif(btrim(coalesce(p_signed_qr_payload, '')), '') is null then
      raise exception 'Signed QR payload from IRP is required.' using errcode = '22023';
    end if;
    if not public.restaurant_invoice_signed_qr_matches(
      p_signed_qr_payload, p_irn, v_inv.invoice_number,
      v_inv.seller_snapshot, v_inv.customer_snapshot, v_inv.totals_snapshot
    ) then
      raise exception 'Signed QR data is malformed or does not match this invoice.' using errcode = '22023';
    end if;
    perform set_config('autodine.irp_write_context', 'rpc', true);
    update public.restaurant_invoices
       set irp_status = 'generated',
           irn = p_irn,
           ack_no = nullif(btrim(coalesce(p_ack_no, '')), ''),
           ack_date = coalesce(p_ack_date, statement_timestamp()),
           signed_qr_payload = btrim(p_signed_qr_payload),
           irp_provider = v_provider,
           irp_generated_at = coalesce(p_ack_date, statement_timestamp())
     where id = v_inv.id;
    v_audit_status := 'accepted';
  else
    perform set_config('autodine.irp_write_context', 'rpc', true);
    update public.restaurant_invoices
       set irp_status = 'failed',
           irp_provider = v_provider
     where id = v_inv.id;
    v_audit_status := case when v_outcome = 'transport_error' then 'transport_error' else 'rejected' end;
  end if;

  select coalesce(max(attempt_no), 0) + 1 into v_attempt
    from public.restaurant_irp_requests
   where invoice_id = v_inv.id;

  insert into public.restaurant_irp_requests (
    restaurant_id, invoice_id, attempt_no, provider, payload_version, status,
    request_sha256, response_sha256, error_code, error_message
  ) values (
    v_inv.restaurant_id, v_inv.id, v_attempt, v_provider, 'autodine.irp.v1', v_audit_status,
    p_request_sha256, p_response_sha256, p_error_code, p_error_message
  );

  return jsonb_build_object(
    'invoice_id', v_inv.id,
    'irp_status', case when v_outcome = 'generated' then 'generated' else 'failed' end,
    'irn', case when v_outcome = 'generated' then p_irn else null end
  );
end;
$$;

create or replace function public.create_restaurant_invoice_share_link(p_invoice_id uuid, p_token_hash text)
returns table (share_link_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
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
         or not public.restaurant_invoice_signed_qr_matches(
           v_invoice.signed_qr_payload, v_invoice.irn, v_invoice.invoice_number,
           v_invoice.seller_snapshot, v_invoice.customer_snapshot, v_invoice.totals_snapshot
         )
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

create or replace function public.read_shared_restaurant_invoice(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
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
         and nullif(btrim(coalesce(i.signed_qr_payload, '')), '') is not null
         and public.restaurant_invoice_signed_qr_matches(
           i.signed_qr_payload, i.irn, i.invoice_number,
           i.seller_snapshot, i.customer_snapshot, i.totals_snapshot
         ))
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

create or replace function public.record_invoice_reprint(
  p_invoice_id uuid,
  p_format text default '80mm'
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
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
         or not public.restaurant_invoice_signed_qr_matches(
           v_invoice.signed_qr_payload, v_invoice.irn, v_invoice.invoice_number,
           v_invoice.seller_snapshot, v_invoice.customer_snapshot, v_invoice.totals_snapshot
         )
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

revoke all on function public.complete_restaurant_invoice_irp(uuid, text, text, text, text, timestamptz, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.complete_restaurant_invoice_irp(uuid, text, text, text, text, timestamptz, text, text, text, text, text) to authenticated;

revoke all on function public.create_restaurant_invoice_share_link(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.create_restaurant_invoice_share_link(uuid, text) to authenticated;

revoke all on function public.read_shared_restaurant_invoice(text) from public, authenticated, service_role;
grant execute on function public.read_shared_restaurant_invoice(text) to anon, authenticated;

revoke all on function public.record_invoice_reprint(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.record_invoice_reprint(uuid, text) to authenticated;

comment on function public.restaurant_invoice_signed_qr_matches(text, text, text, jsonb, jsonb, jsonb) is
  'Checks signed-QR base64 JSON structure and binds seller, buyer, document number/type, total, and IRN to an invoice snapshot. It does not cryptographically verify the IRP signature.';
comment on function public.complete_restaurant_invoice_irp(uuid, text, text, text, text, timestamptz, text, text, text, text, text) is
  'Records an IRP outcome; a generated IRN is persisted only when its decoded QR fields match the immutable invoice snapshot. This is structural binding, not cryptographic signature verification.';
comment on function public.create_restaurant_invoice_share_link(uuid, text) is
  'Creates a hashed, revocable 24-hour bearer link for an issued customer-ready receipt or GST document; generated GST proof must match the immutable invoice snapshot.';
comment on function public.read_shared_restaurant_invoice(text) is
  'Returns only an issued, eligible immutable receipt snapshot for a valid, unexpired, unrevoked opaque share token. Generated GST QR fields must still match the invoice.';
comment on function public.record_invoice_reprint(uuid, text) is
  'Records an immutable invoice copy number only for an issued document whose generated GST QR fields match the invoice snapshot.';
