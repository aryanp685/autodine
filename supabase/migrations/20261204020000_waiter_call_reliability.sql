-- Forward-only migration: reliable waiter-call re-ringing & stale auto-close.
--
-- Previously, public.call_waiter() returned 'already_open' forever whenever any
-- row for table_id remained status = 'open', silently blocking every subsequent
-- guest waiter call on that table (even days later or across new QR sessions)
-- until someone opened /kitchen to resolve it.
--
-- Changes:
-- 1. Add ring_count (1-based) and last_called_at (nullable; existing rows
--    coalesce to created_at) to public.table_waiter_calls so staff feeds can
--    distinguish a fresh reminder ring from the initial announcement.
-- 2. Update public.call_waiter(text, uuid) to:
--    - Auto-resolve open calls older than 15 minutes or linked to an expired /
--      revoked / purged table verification session (resolved_by = null).
--    - Re-ring an active open call (resetting announcement_status = 'pending'
--      and incrementing ring_count) once at least 30 seconds have elapsed since
--      the previous ring, returning 'recalled'.
--    - Preserve 30-second anti-spam cooldown and exact request_key idempotency.

alter table public.table_waiter_calls
  add column if not exists ring_count integer not null default 1;

alter table public.table_waiter_calls
  add column if not exists last_called_at timestamptz;

alter table public.table_waiter_calls
  drop constraint if exists table_waiter_calls_ring_count_check;
alter table public.table_waiter_calls
  add constraint table_waiter_calls_ring_count_check
  check (ring_count >= 1);

create or replace function public.call_waiter(
  p_session_token text,
  p_request_key uuid
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := statement_timestamp();
  v_session_hash text;
  v_restaurant_id uuid;
  v_table_id uuid;
  v_table_label text;
  v_existing_status text;
  v_open_id uuid;
  v_open_last_at timestamptz;
  v_recent boolean;
begin
  if p_request_key is null or p_session_token is null
     or p_session_token !~ '^[A-Fa-f0-9]{64}$' then
    raise exception 'Verify your table before calling a waiter.' using errcode = 'P0001';
  end if;

  -- Lock the table row to serialize double-taps, re-rings, and cooldown checks.
  select s.token_hash, s.restaurant_id, s.table_id, t.label
    into v_session_hash, v_restaurant_id, v_table_id, v_table_label
    from public.table_verification_sessions s
    join public.restaurants r on r.id = s.restaurant_id and r.is_active
    join public.dining_tables t on t.id = s.table_id
         and t.restaurant_id = s.restaurant_id and t.is_active
    join public.table_qr_codes q on q.id = s.qr_code_id and q.revoked_at is null
   where s.token_hash = encode(sha256(p_session_token::bytea), 'hex')
     and s.expires_at > v_now
     and s.revoked_at is null
   for update of t;
  if not found then
    raise exception 'Your table session has expired. Scan the code on your table again.' using errcode = 'P0001';
  end if;

  -- Exact idempotency for retries carrying the same (session, request_key).
  select c.status into v_existing_status
    from public.table_waiter_calls c
   where c.table_session_hash = v_session_hash and c.request_key = p_request_key;
  if found then
    return case when v_existing_status = 'open' then 'already_open' else 'already_handled' end;
  end if;

  -- Auto-close stale open calls (>15 minutes without a ring) or calls left
  -- behind by a previous QR session that has already expired or been revoked.
  update public.table_waiter_calls c
     set status = 'resolved',
         resolved_at = v_now,
         resolved_by = null
   where c.table_id = v_table_id
     and c.status = 'open'
     and (
       coalesce(c.last_called_at, c.created_at) <= v_now - interval '15 minutes'
       or c.table_session_hash is null
       or exists (
         select 1
           from public.table_verification_sessions prev
          where prev.token_hash = c.table_session_hash
            and (prev.expires_at <= v_now or prev.revoked_at is not null)
       )
     );

  -- If an active open call remains, re-ring it once the 30-second cooldown has
  -- passed so guests are never silently blocked when staff missed the first bell.
  select c.id, coalesce(c.last_called_at, c.created_at)
    into v_open_id, v_open_last_at
    from public.table_waiter_calls c
   where c.table_id = v_table_id and c.status = 'open'
   order by c.created_at desc
   limit 1
   for update;

  if found then
    if v_open_last_at <= v_now - interval '30 seconds' then
      update public.table_waiter_calls
         set ring_count = ring_count + 1,
             last_called_at = v_now,
             request_key = p_request_key,
             table_session_hash = v_session_hash,
             table_label_snapshot = v_table_label,
             announcement_status = 'pending',
             announcement_claimed_at = null,
             announcement_at = null,
             announcement_error = null
       where id = v_open_id
         and status = 'open';
      return 'recalled';
    end if;
    return 'already_open';
  end if;

  -- Anti-spam cooldown after a very recent call/ring on the same table.
  select exists (
    select 1 from public.table_waiter_calls c
     where c.table_id = v_table_id
       and coalesce(c.last_called_at, c.created_at) > v_now - interval '30 seconds'
  ) into v_recent;
  if v_recent then return 'wait_a_moment'; end if;

  insert into public.table_waiter_calls (
    restaurant_id,
    table_id,
    table_session_hash,
    table_label_snapshot,
    request_key,
    ring_count,
    last_called_at
  ) values (
    v_restaurant_id,
    v_table_id,
    v_session_hash,
    v_table_label,
    p_request_key,
    1,
    v_now
  );
  return 'created';
exception
  when unique_violation then
    -- A concurrent call for this table is already open; treat the retry as a
    -- successful acknowledgement rather than creating a second alert.
    return 'already_open';
end;
$$;

revoke all on function public.call_waiter(text, uuid) from public;
revoke all on function public.call_waiter(text, uuid) from authenticated;
grant execute on function public.call_waiter(text, uuid) to anon, authenticated;
