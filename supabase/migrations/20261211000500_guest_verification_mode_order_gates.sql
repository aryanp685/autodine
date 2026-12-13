-- Enforce the saved guest-verification mode at every database capability
-- boundary, not only in the rendered code-entry page. A code submission is
-- accepted only in `code` mode; scan modes must pass through open_table_session;
-- an unknown mode grants no session or order path. The order stamp remains a
-- post-insert integrity step and must fail the transaction if it cannot bind
-- the new order to the same live session, card, restaurant, and table.

create or replace function public.verify_table_qr_with_code(
  p_public_token text,
  p_code         text,
  p_ip_hash      text
) returns table (
  status              text,
  session_token       text,
  restaurant_slug     text,
  table_label         text,
  expires_at          timestamptz,
  retry_after_seconds integer,
  code_rotated        boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  k_session_minutes constant int := 59;
  k_grace_seconds constant int := 60;
  v_qr public.table_qr_codes%rowtype;
  v_table public.dining_tables%rowtype;
  v_restaurant public.restaurants%rowtype;
  v_code_row public.restaurant_verification_codes%rowtype;
  v_digits text;
  v_window bigint;
  v_expected text;
  v_previous text;
  v_in_grace boolean;
  v_rotated boolean := false;
  v_allowed boolean;
  v_retry int;
  v_token text;
  v_expires timestamptz;
begin
  if p_public_token is null or btrim(p_public_token) !~ '^[A-Za-z0-9_-]{8,128}$' then
    return query select 'unreadable'::text, null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  select q.* into v_qr
    from public.table_qr_codes q
   where q.public_token = btrim(p_public_token)
     and q.revoked_at is null;

  if not found then
    return query select 'revoked', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext(v_qr.table_id::text));

  -- A QR could have been rotated while this call waited for the table lock.
  select q.* into v_qr
    from public.table_qr_codes q
   where q.public_token = btrim(p_public_token)
     and q.revoked_at is null
   for update;

  if not found then
    return query select 'revoked', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  select r.* into v_restaurant
    from public.restaurants r
   where r.id = v_qr.restaurant_id
   for update;

  if not found then
    return query select 'notserving', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  select t.* into v_table
    from public.dining_tables t
   where t.id = v_qr.table_id
     and t.restaurant_id = v_qr.restaurant_id
     and t.is_active = true
   for update;

  if not found then
    return query select 'revoked', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  if not v_restaurant.is_active then
    return query select 'notserving', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  if not public.restaurant_can_write(v_restaurant.id) then
    return query select 'notserving', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  if not exists (
    select 1 from public.menus m
     where m.restaurant_id = v_restaurant.id and m.is_published = true
  ) then
    return query select 'nomenu', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  -- Code entry is a credential only in code mode. In scan modes the app
  -- must return to /t/<token>, which performs a fresh scan admission; unknown
  -- modes never mint a session or spend the code-entry budget.
  if v_restaurant.guest_verification_mode is distinct from 'code' then
    if v_restaurant.guest_verification_mode in ('scan', 'scan_confirm') then
      return query select 'scan_mode'::text, null::text,
                        v_restaurant.slug, v_table.label,
                        null::timestamptz, null::integer, false;
    else
      return query select 'unknown_mode'::text, null::text, null::text, null::text,
                        null::timestamptz, null::integer, false;
    end if;
    return;
  end if;

  select a.allowed, a.retry_after_seconds
    into v_allowed, v_retry
    from public.reserve_qr_verification_attempt(v_qr.id, p_ip_hash) as a;

  if not coalesce(v_allowed, false) then
    return query select 'limited', null::text, null::text, null::text,
                      null::timestamptz, v_retry, false;
    return;
  end if;

  select * into v_code_row
    from public.restaurant_verification_codes c
   where c.restaurant_id = v_restaurant.id;

  if not found then
    return query select 'nosetup', null::text, null::text, null::text,
                      null::timestamptz, null::integer, false;
    return;
  end if;

  v_digits := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  v_window := floor(extract(epoch from statement_timestamp()) / v_code_row.window_seconds)::bigint;
  v_expected := public.verification_code_for(v_code_row.secret, v_window);
  v_previous := public.verification_code_for(v_code_row.secret, v_window - 1);
  v_in_grace := statement_timestamp() < to_timestamp(
    (v_window * v_code_row.window_seconds + k_grace_seconds)::double precision
  );

  if not (
    char_length(v_digits) = 6
    and (
      encode(sha256(v_digits::bytea), 'hex') = encode(sha256(v_expected::bytea), 'hex')
      or (
        v_in_grace
        and encode(sha256(v_digits::bytea), 'hex') = encode(sha256(v_previous::bytea), 'hex')
      )
    )
  ) then
    v_rotated := public.record_verification_failure(v_restaurant.id);
    return query select 'wrong', null::text, null::text, null::text,
                      null::timestamptz, null::integer, v_rotated;
    return;
  end if;

  update public.restaurant_verification_codes
     set failure_count = 0,
         failure_window_started_at = null
   where restaurant_id = v_restaurant.id;

  v_token := replace(gen_random_uuid()::text, '-', '')
          || replace(gen_random_uuid()::text, '-', '');
  v_expires := statement_timestamp() + make_interval(mins => k_session_minutes);

  insert into public.table_verification_sessions (
    token_hash, restaurant_id, table_id, qr_code_id, expires_at
  ) values (
    encode(sha256(v_token::bytea), 'hex'),
    v_restaurant.id,
    v_table.id,
    v_qr.id,
    v_expires
  );

  perform public.clear_qr_verification_attempts(v_qr.id, p_ip_hash);
  return query select 'ok'::text, v_token, v_restaurant.slug, v_table.label,
                    v_expires, 0, false;
end;
$$;

comment on function public.verify_table_qr_with_code(text, text, text) is
  'Redeem the current on-site code only when guest_verification_mode is code. In scan modes returns scan_mode so the caller must route through fresh scan admission; unknown modes fail closed. Guest-caused refusals return status rows so attempt budgets commit.';
revoke all on function public.verify_table_qr_with_code(text, text, text) from public, anon, authenticated;
grant execute on function public.verify_table_qr_with_code(text, text, text) to anon, authenticated;

create or replace function public.current_table_session(p_token text)
returns table (
  restaurant_id   uuid,
  restaurant_slug text,
  table_id        uuid,
  table_label     text,
  expires_at      timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_token is null or p_token !~ '^[A-Fa-f0-9]{64}$' then
    return;
  end if;

  return query
    select s.restaurant_id, r.slug, s.table_id, t.label, s.expires_at
      from public.table_verification_sessions s
      join public.restaurants r
        on r.id = s.restaurant_id and r.is_active = true
      join public.dining_tables t
        on t.id = s.table_id and t.restaurant_id = s.restaurant_id and t.is_active = true
      join public.table_qr_codes q
        on q.id = s.qr_code_id
       and q.table_id = s.table_id
       and q.restaurant_id = s.restaurant_id
       and q.revoked_at is null
     where s.token_hash = encode(sha256(p_token::bytea), 'hex')
       and s.expires_at > statement_timestamp()
       and s.revoked_at is null
       and r.guest_verification_mode in ('code', 'scan', 'scan_confirm');
end;
$$;

comment on function public.current_table_session(text) is
  'Resolve a guest session only when expiry, revocation, table, card, restaurant, and a recognized saved verification mode all agree. Returns no row for anything that does not.';
revoke all on function public.current_table_session(text) from public, anon, authenticated;
grant execute on function public.current_table_session(text) to anon, authenticated;

create or replace function public.open_table_session(
  p_public_token text,
  p_ip_hash text
) returns table (
  status text,
  session_token text,
  restaurant_slug text,
  table_label text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  k_session_minutes constant int := 59;
  k_opens_per_card constant int := 10;
  k_opens_per_ip constant int := 20;
  k_window constant interval := interval '1 hour';
  v_qr public.table_qr_codes%rowtype;
  v_table public.dining_tables%rowtype;
  v_restaurant public.restaurants%rowtype;
  v_mode text;
  v_token text;
  v_expires timestamptz;
  v_count int;
begin
  if p_public_token is null or btrim(p_public_token) !~ '^[A-Za-z0-9_-]{8,128}$' then
    return query select 'unreadable'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then
    return query select 'unreadable'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  select q.* into v_qr
    from public.table_qr_codes q
   where q.public_token = btrim(p_public_token)
     and q.revoked_at is null
   for update;

  if not found then
    return query select 'revoked'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  select r.* into v_restaurant
    from public.restaurants r
   where r.id = v_qr.restaurant_id
   for update;

  if not found then
    return query select 'revoked'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  v_mode := v_restaurant.guest_verification_mode;
  if v_mode = 'code' then
    return query select 'code'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  if v_mode is null or v_mode not in ('scan', 'scan_confirm') then
    return query select 'unknown'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  select t.* into v_table
    from public.dining_tables t
   where t.id = v_qr.table_id
     and t.restaurant_id = v_qr.restaurant_id
     and t.is_active = true
   for update;

  if not found then
    return query select 'revoked'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  if not v_restaurant.is_active or not public.restaurant_can_write(v_restaurant.id) then
    return query select 'notserving'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  if not exists (
    select 1 from public.menus m
     where m.restaurant_id = v_restaurant.id and m.is_published = true
  ) then
    return query select 'nomenu'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  select count(*) into v_count
    from public.table_session_opens o
   where o.qr_code_id = v_qr.id
     and o.opened_at > statement_timestamp() - k_window;
  if v_count >= k_opens_per_card then
    return query select 'limited'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  select count(*) into v_count
    from public.table_session_opens o
   where o.qr_code_id = v_qr.id
     and o.ip_hash = p_ip_hash
     and o.opened_at > statement_timestamp() - k_window;
  if v_count >= k_opens_per_ip then
    return query select 'limited'::text, null::text, null::text, null::text, null::timestamptz;
    return;
  end if;

  v_token := replace(gen_random_uuid()::text, '-', '')
          || replace(gen_random_uuid()::text, '-', '');
  v_expires := statement_timestamp() + make_interval(mins => k_session_minutes);

  insert into public.table_verification_sessions (
    token_hash, restaurant_id, table_id, qr_code_id, expires_at
  ) values (
    encode(sha256(v_token::bytea), 'hex'),
    v_restaurant.id,
    v_table.id,
    v_qr.id,
    v_expires
  );

  insert into public.table_session_opens (qr_code_id, ip_hash) values (v_qr.id, p_ip_hash);
  return query select 'opened'::text, v_token, v_restaurant.slug, v_table.label, v_expires;
end;
$$;

comment on function public.open_table_session(text, text) is
  'Mint a session only for a live scan or scan_confirm card. Code mode and unknown modes do not mint; locks the card, restaurant mode, and table through session insertion.';
revoke all on function public.open_table_session(text, text) from public, anon, authenticated;
grant execute on function public.open_table_session(text, text) to anon, authenticated;

create or replace function public.stamp_guest_verification(
  p_code          text,
  p_restaurant_id uuid,
  p_session_token text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session uuid;
  v_table   uuid;
  v_mode    text;
  v_held    boolean;
  v_order   uuid;
begin
  if p_session_token is null or btrim(p_session_token) = '' then
    raise exception 'A live table verification is required to attach this order.'
      using errcode = 'P0001';
  end if;

  -- This is a post-insert integrity step, not an admission shortcut. Recheck
  -- the same live, matching session/card/table/restaurant and lock the session
  -- so a concurrent revoke either follows this accepted order or makes this
  -- transaction fail and roll the order back.
  select s.id, s.table_id, r.guest_verification_mode
    into v_session, v_table, v_mode
    from public.table_verification_sessions s
    join public.restaurants r
      on r.id = s.restaurant_id and r.is_active = true
    join public.dining_tables t
      on t.id = s.table_id
     and t.restaurant_id = s.restaurant_id
     and t.is_active = true
    join public.table_qr_codes q
      on q.id = s.qr_code_id
     and q.table_id = s.table_id
     and q.restaurant_id = s.restaurant_id
     and q.revoked_at is null
   where s.token_hash = encode(sha256(btrim(p_session_token)::bytea), 'hex')
     and s.expires_at > statement_timestamp()
     and s.revoked_at is null
     and s.restaurant_id = p_restaurant_id
   for share of s;

  if not found then
    raise exception 'The table verification is no longer live for this order.'
      using errcode = 'P0001';
  end if;

  if v_mode is null or v_mode not in ('code', 'scan', 'scan_confirm') then
    raise exception 'The table verification mode is unavailable.'
      using errcode = 'P0001';
  end if;

  -- Held = nothing in this sitting has been vouched for by a human yet. If the
  -- first ticket was confirmed, the second one is not held; if the first one
  -- is still waiting, the second one waits with it rather than slipping past.
  if v_mode = 'scan_confirm' then
    select not exists (
      select 1 from public.orders o
       where o.table_session_id = v_session
         and o.confirmed_at is not null
    ) into v_held;
  else
    v_held := false;
  end if;

  update public.orders o
     set table_session_id = v_session,
         hold_required = v_held
   where o.code = p_code
     and o.restaurant_id = p_restaurant_id
     and o.table_id = v_table
     and o.table_session_id is null
  returning o.id into v_order;

  if not found and not exists (
    select 1 from public.orders o
     where o.code = p_code
       and o.restaurant_id = p_restaurant_id
       and o.table_id = v_table
       and o.table_session_id = v_session
  ) then
    raise exception 'The new order could not be attached to its verified table.'
      using errcode = 'P0001';
  end if;
end;
$$;

comment on function public.stamp_guest_verification(text, uuid, text) is
  'Internal order-integrity step: binds a new guest order to a live matching table session, and holds scan_confirm orders until staff confirmation. Invalid or unknown verification state aborts the order transaction.';
revoke all on function public.stamp_guest_verification(text, uuid, text) from public, anon, authenticated, service_role;
