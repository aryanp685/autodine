-- Make table-session invalidation authoritative at the database boundary.
--
-- A guest session is a bearer capability. It must not spring back to life when
-- a table is re-enabled, a QR is restored, or a restaurant tightens its
-- verification mode. The app already checks table/card/session state on every
-- guest page and order; these triggers make the lifecycle transitions update
-- the same source of truth atomically.
--
-- Safe deletion also serializes with scans. open_table_session locks its live
-- QR row before minting a session. delete_table_safe must take that same row
-- lock before checking history, so a scan either finishes first and causes an
-- archive, or waits until the card/table has been removed and is refused.

create or replace function public.revoke_sessions_after_table_disabled()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.is_active and not new.is_active then
    update public.table_verification_sessions
       set revoked_at = statement_timestamp()
     where table_id = new.id
       and revoked_at is null
       and expires_at > statement_timestamp();
  end if;
  return new;
end;
$$;

comment on function public.revoke_sessions_after_table_disabled() is
  'Trigger-only: disabling a dining table revokes its still-live guest sessions so a later re-enable cannot revive them.';
revoke all on function public.revoke_sessions_after_table_disabled() from public, anon, authenticated, service_role;

drop trigger if exists dining_tables_revoke_live_sessions on public.dining_tables;
create trigger dining_tables_revoke_live_sessions
  after update of is_active on public.dining_tables
  for each row
  when (old.is_active and not new.is_active)
  execute function public.revoke_sessions_after_table_disabled();

create or replace function public.revoke_sessions_after_qr_revoked()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.revoked_at is null and new.revoked_at is not null then
    update public.table_verification_sessions
       set revoked_at = statement_timestamp()
     where qr_code_id = new.id
       and revoked_at is null
       and expires_at > statement_timestamp();
  end if;
  return new;
end;
$$;

comment on function public.revoke_sessions_after_qr_revoked() is
  'Trigger-only: revoking a table QR permanently invalidates sessions minted from that card, including if the QR is later restored.';
revoke all on function public.revoke_sessions_after_qr_revoked() from public, anon, authenticated, service_role;

drop trigger if exists table_qr_codes_revoke_live_sessions on public.table_qr_codes;
create trigger table_qr_codes_revoke_live_sessions
  after update of revoked_at on public.table_qr_codes
  for each row
  when (old.revoked_at is null and new.revoked_at is not null)
  execute function public.revoke_sessions_after_qr_revoked();

create or replace function public.revoke_sessions_when_code_mode_enabled()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.guest_verification_mode is distinct from new.guest_verification_mode
     and new.guest_verification_mode = 'code' then
    -- A prior scan-only session is indistinguishable from one redeemed with
    -- the code. Close all live sessions on this stricter transition; guests
    -- can still browse, then prove the current code before their next order.
    update public.table_verification_sessions
       set revoked_at = statement_timestamp()
     where restaurant_id = new.id
       and revoked_at is null
       and expires_at > statement_timestamp();
  end if;
  return new;
end;
$$;

comment on function public.revoke_sessions_when_code_mode_enabled() is
  'Trigger-only: switching a restaurant back to code mode invalidates existing scan-mode sessions; guests must verify with the current code before ordering again.';
revoke all on function public.revoke_sessions_when_code_mode_enabled() from public, anon, authenticated, service_role;

drop trigger if exists restaurants_revoke_sessions_on_code_mode on public.restaurants;
create trigger restaurants_revoke_sessions_on_code_mode
  after update of guest_verification_mode on public.restaurants
  for each row
  when (
    old.guest_verification_mode is distinct from new.guest_verification_mode
    and new.guest_verification_mode = 'code'
  )
  execute function public.revoke_sessions_when_code_mode_enabled();

create or replace function public.delete_table_safe(p_table_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant_id uuid;
  v_has_history boolean;
begin
  if p_table_id is null then
    raise exception 'A table is required.' using errcode = '22023';
  end if;

  select t.restaurant_id into v_restaurant_id
    from public.dining_tables t
   where t.id = p_table_id;

  if not found then
    raise exception 'That table does not exist.' using errcode = 'P0002';
  end if;

  if not public.has_restaurant_role(v_restaurant_id, array['owner','manager']) then
    raise exception 'You do not manage this restaurant.' using errcode = '42501';
  end if;

  if not public.restaurant_can_write(v_restaurant_id) then
    raise exception 'This restaurant is read-only right now.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_table_id::text));

  -- Match the QR-first lock order used by open_table_session. Under this lock,
  -- no concurrent scan can pass the card check and mint a session behind the
  -- history read below. Lock the table after the QR so the scan path cannot
  -- deadlock while checking the table's enabled state.
  perform q.id
    from public.table_qr_codes q
   where q.table_id = p_table_id
     and q.revoked_at is null
   for update;

  perform 1
    from public.dining_tables t
   where t.id = p_table_id
     and t.restaurant_id = v_restaurant_id
   for update;

  if not found then
    raise exception 'That table no longer exists.' using errcode = 'P0002';
  end if;

  select exists (
    select 1 from public.orders o where o.table_id = p_table_id
    union all
    select 1 from public.table_waiter_calls c where c.table_id = p_table_id
    union all
    select 1 from public.table_verification_sessions s
     where s.table_id = p_table_id
       and s.expires_at > statement_timestamp()
       and s.revoked_at is null
  ) into v_has_history;

  if v_has_history then
    -- Archive: preserve order/call history, but do not leave a bearer session
    -- that could become valid again if somebody later re-enables the table.
    update public.dining_tables
       set is_active = false
     where id = p_table_id
       and restaurant_id = v_restaurant_id;

    -- An archived table must not silently reuse the old paper card if it is
    -- re-enabled later; create a fresh QR through the normal enable action.
    update public.table_qr_codes
       set revoked_at = statement_timestamp()
     where table_id = p_table_id
       and revoked_at is null;

    update public.table_verification_sessions
       set revoked_at = statement_timestamp()
     where table_id = p_table_id
       and revoked_at is null
       and expires_at > statement_timestamp();

    return 'archived';
  else
    update public.table_qr_codes
       set revoked_at = statement_timestamp()
     where table_id = p_table_id
       and revoked_at is null;

    delete from public.dining_tables
     where id = p_table_id
       and restaurant_id = v_restaurant_id;

    if not found then
      raise exception 'That table no longer exists.' using errcode = 'P0002';
    end if;

    return 'deleted';
  end if;
end;
$$;

comment on function public.delete_table_safe(uuid) is
  'Delete or archive a table without losing history. Locks its live QR before checking sessions so concurrent scans cannot be deleted between mint and archive; an archived table is disabled, its live QR is revoked, and active sessions are closed. Owner/manager only, tenant-isolated.';

revoke all on function public.delete_table_safe(uuid) from public, anon;
grant execute on function public.delete_table_safe(uuid) to authenticated;

-- Code verification uses the same lock order as safe deletion and QR rotation:
-- table advisory lock, QR row, then table row. Re-reading the QR after waiting
-- makes a token revoked by a concurrent delete/rotation fail closed. Locking
-- the restaurant row serializes a scan with a switch back to code mode.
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

  select a.allowed, a.retry_after_seconds
    into v_allowed, v_retry
    from public.reserve_qr_verification_attempt(v_qr.id, p_ip_hash) as a;

  if not coalesce(v_allowed, false) then
    return query select 'limited', null::text, null::text, null::text,
                      null::timestamptz, v_retry, false;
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
  'Exchange a scanned table QR and the current on-site code for a short-lived session. Locks and revalidates the card/table/restaurant against concurrent retirement, deletion, disabling, and code-mode changes; guest-caused refusals return status words so attempt budgets commit.';

revoke all on function public.verify_table_qr_with_code(text, text, text) from public, anon, authenticated;
grant execute on function public.verify_table_qr_with_code(text, text, text) to anon, authenticated;

-- Scan-only session admission locks the same QR row as safe deletion and then
-- locks table and restaurant state through the session insert. A concurrent
-- disable or stricter verification-mode transition therefore wins cleanly or
-- revokes a session minted immediately before it.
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

  v_mode := coalesce(v_restaurant.guest_verification_mode, 'code');
  if v_mode = 'code' then
    return query select 'code'::text, null::text, null::text, null::text, null::timestamptz;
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
  'Mint a session for a live scan-mode table. Locks the card, restaurant mode, and table state through the insert; safe deletion, disabling, and a switch back to code cannot race a session into existence.';

revoke all on function public.open_table_session(text, text) from public, anon, authenticated;
grant execute on function public.open_table_session(text, text) to anon, authenticated;
