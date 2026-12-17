-- Existing links remain bearer links until expiry. New email invitations
-- bind the verified recipient in the same transaction as code creation.
alter table public.restaurant_invites add column recipient_digest bytea;
revoke select (recipient_digest) on public.restaurant_invites from public, anon, authenticated;

create or replace function public.create_email_staff_invite(
  p_restaurant_id uuid, p_role public.member_role, p_days integer, p_email text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(p_email));
  v_code text;
begin
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'A valid recipient is required.' using errcode = '22023';
  end if;
  -- Reuse the role, plan and expiry checks. Never fall back to an unbound link.
  v_code := public.create_staff_invite(p_restaurant_id, p_role, p_days);
  update public.restaurant_invites
     set recipient_digest = sha256(convert_to(id::text || ':' || v_email, 'UTF8'))
   where code_hash = public.hash_invite_code(v_code)
     and restaurant_id = p_restaurant_id and created_by = auth.uid();
  if not found then raise exception 'Could not bind invitation.'; end if;
  return v_code;
end;
$$;
revoke all on function public.create_email_staff_invite(uuid,public.member_role,integer,text) from public, anon;
grant execute on function public.create_email_staff_invite(uuid,public.member_role,integer,text) to authenticated;

-- Read the current Auth record, never user-editable metadata or form input.
create or replace function public.invite_recipient_matches(p_id uuid, p_digest bytea)
returns boolean language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if p_digest is null then return true; end if;
  return exists (
    select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null
      and sha256(convert_to(p_id::text || ':' || lower(btrim(u.email)), 'UTF8')) = p_digest
  );
end;
$$;
revoke all on function public.invite_recipient_matches(uuid,bytea) from public, anon, authenticated, service_role;

-- Removing or demoting an editor also closes their unclaimed invitations.
create or replace function public.close_departed_editor_invites() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if old.role in ('owner','manager') then
    update public.restaurant_invites set revoked_at = statement_timestamp()
      where restaurant_id = old.restaurant_id and created_by = old.user_id
        and redeemed_at is null and revoked_at is null and expires_at > statement_timestamp()
        and (tg_op = 'DELETE' or new.role not in ('owner','manager') or
             (old.role = 'owner' and new.role = 'manager' and role = 'manager'));
  end if;
  return null;
end;
$$;
revoke all on function public.close_departed_editor_invites() from public, anon, authenticated, service_role;
create trigger close_departed_editor_invites after delete or update of role on public.memberships
for each row execute function public.close_departed_editor_invites();

create or replace function public.preview_staff_invite(p_code text)
returns table (
  status          text,
  restaurant_id   uuid,
  restaurant_name text,
  role            public.member_role,
  expires_at      timestamptz
)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.restaurant_invites%rowtype;
  v_name text;
  v_allowed boolean;
  v_retry integer;
  v_code_hash text := public.hash_invite_code(p_code);
begin
  if v_actor is null then
    raise exception 'Sign in to open this invitation.' using errcode = '42501';
  end if;

  select h.allowed, h.retry_after_seconds into v_allowed, v_retry
    from public.hit_rate_limit('staff-invite:preview:user:' || v_actor::text, 30, 3600) h;
  if not coalesce(v_allowed, false) then
    return query select 'rate_limited'::text, null::uuid, null::text, null::public.member_role, null::timestamptz;
    return;
  end if;
  select h.allowed, h.retry_after_seconds into v_allowed, v_retry
    from public.hit_rate_limit('staff-invite:preview:code:' || v_actor::text || ':' || v_code_hash, 12, 3600) h;
  if not coalesce(v_allowed, false) then
    return query select 'rate_limited'::text, null::uuid, null::text, null::public.member_role, null::timestamptz;
    return;
  end if;

  select * into v_invite
    from public.restaurant_invites i
   where i.code_hash = v_code_hash;
  if not found or not public.invite_recipient_matches(v_invite.id, v_invite.recipient_digest) then
    return query select 'not_found'::text, null::uuid, null::text, null::public.member_role, null::timestamptz;
    return;
  end if;

  select r.name into v_name
    from public.restaurants r
   where r.id = v_invite.restaurant_id and r.is_active;
  if not found then
    return query select 'closed'::text, v_invite.restaurant_id, null::text, v_invite.role, v_invite.expires_at;
  elsif v_invite.revoked_at is not null then
    return query select 'revoked'::text, v_invite.restaurant_id, v_name, v_invite.role, v_invite.expires_at;
  elsif v_invite.redeemed_at is not null then
    return query select 'used'::text, v_invite.restaurant_id, v_name, v_invite.role, v_invite.expires_at;
  elsif v_invite.expires_at <= statement_timestamp() then
    return query select 'expired'::text, v_invite.restaurant_id, v_name, v_invite.role, v_invite.expires_at;
  elsif exists (
    select 1 from public.memberships m
     where m.restaurant_id = v_invite.restaurant_id and m.user_id = v_actor
  ) then
    return query select 'already_member'::text, v_invite.restaurant_id, v_name, v_invite.role, v_invite.expires_at;
  else
    return query select 'ok'::text, v_invite.restaurant_id, v_name, v_invite.role, v_invite.expires_at;
  end if;
end;
$$;

revoke all on function public.preview_staff_invite(text) from public, anon;
grant execute on function public.preview_staff_invite(text) to authenticated;

create or replace function public.redeem_staff_invite(p_code text)
returns table (
  status          text,
  restaurant_id   uuid,
  restaurant_name text,
  role            public.member_role
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.restaurant_invites%rowtype;
  v_name text;
  v_allowed boolean;
  v_retry integer;
  v_invite_found boolean := false;
  v_code_hash text := public.hash_invite_code(p_code);
begin
  if v_actor is null then
    raise exception 'Sign in to accept this invitation.' using errcode = '42501';
  end if;

  select * into v_invite
    from public.restaurant_invites i
   where i.code_hash = v_code_hash
   for update;
  v_invite_found := found and public.invite_recipient_matches(v_invite.id, v_invite.recipient_digest);

  -- A retry after the commit must be safe even if the response was lost. Only
  -- the same actor who redeemed the link, and still has that membership, gets
  -- this idempotent success; everybody else sees the single-use status below.
  if v_invite_found and v_invite.redeemed_at is not null and v_invite.redeemed_by = v_actor
     and exists (
       select 1 from public.memberships m
        where m.restaurant_id = v_invite.restaurant_id and m.user_id = v_actor
     ) then
    select r.name into v_name from public.restaurants r
     where r.id = v_invite.restaurant_id and r.is_active;
    if found then
      return query select 'already_member'::text, v_invite.restaurant_id, v_name, v_invite.role;
      return;
    end if;
  end if;

  select h.allowed, h.retry_after_seconds into v_allowed, v_retry
    from public.hit_rate_limit('staff-invite:redeem:user:' || v_actor::text, 12, 3600) h;
  if not coalesce(v_allowed, false) then
    return query select 'rate_limited'::text, null::uuid, null::text, null::public.member_role;
    return;
  end if;
  select h.allowed, h.retry_after_seconds into v_allowed, v_retry
    from public.hit_rate_limit('staff-invite:redeem:code:' || v_actor::text || ':' || v_code_hash, 5, 3600) h;
  if not coalesce(v_allowed, false) then
    return query select 'rate_limited'::text, null::uuid, null::text, null::public.member_role;
    return;
  end if;

  if not v_invite_found then
    return query select 'not_found'::text, null::uuid, null::text, null::public.member_role;
    return;
  end if;

  select r.name into v_name
    from public.restaurants r
   where r.id = v_invite.restaurant_id and r.is_active;
  if not found then
    return query select 'closed'::text, v_invite.restaurant_id, null::text, v_invite.role;
    return;
  elsif v_invite.revoked_at is not null then
    return query select 'revoked'::text, v_invite.restaurant_id, v_name, v_invite.role;
    return;
  elsif v_invite.redeemed_at is not null then
    return query select 'used'::text, v_invite.restaurant_id, v_name, v_invite.role;
    return;
  elsif v_invite.expires_at <= statement_timestamp() then
    return query select 'expired'::text, v_invite.restaurant_id, v_name, v_invite.role;
    return;
  elsif exists (
    select 1 from public.memberships m
     where m.restaurant_id = v_invite.restaurant_id and m.user_id = v_actor
  ) then
    -- An existing team member does not consume somebody else's link.
    return query select 'already_member'::text, v_invite.restaurant_id, v_name, v_invite.role;
    return;
  end if;

  insert into public.profiles (id) values (v_actor)
  on conflict (id) do nothing;

  insert into public.memberships (restaurant_id, user_id, role)
  values (v_invite.restaurant_id, v_actor, v_invite.role);

  update public.restaurant_invites
     set redeemed_by = v_actor, redeemed_at = statement_timestamp()
   where id = v_invite.id;

  return query select 'ok'::text, v_invite.restaurant_id, v_name, v_invite.role;
end;
$$;

revoke all on function public.redeem_staff_invite(text) from public, anon;
grant execute on function public.redeem_staff_invite(text) to authenticated;

-- Install as the PostgREST pre-request hook only after reviewing the Auth
-- schema and existing hooks (see docs/account-security.md). This also covers
-- SECURITY DEFINER RPCs that would otherwise bypass table policies.
create or replace function public.check_staff_session() returns void
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if current_setting('role') <> 'authenticated' then return; end if;
  if auth.uid() is null or not exists (
    select from auth.sessions s where s.user_id = auth.uid()
      and s.id = (claims->>'session_id')::uuid
      and (s.not_after is null or s.not_after > statement_timestamp())
  ) then
    raise exception 'Sign in again.' using errcode = '42501';
  end if;
  if (claims->>'aal') is distinct from 'aal2' and exists (
    select from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'
  ) then
    raise exception 'Two-step verification required.' using errcode = '42501';
  end if;
  -- Transaction-local proof that the hook actually ran on this request.
  perform set_config('autodine.checked_session', claims->>'session_id', true);
end;
$$;
revoke all on function public.check_staff_session() from public;
grant execute on function public.check_staff_session() to authenticated, anon, service_role;

-- Never return a refresh token, session ID, IP, or another account's records.
create or replace function public.account_sessions()
returns table (is_current boolean, started_at timestamptz, device text)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if auth.uid() is null or claims->>'session_id' is null or
     current_setting('autodine.checked_session',true) is distinct from (claims->>'session_id') then
    raise exception 'Session checks are not configured.' using errcode = '42501';
  end if;
  return query
    select s.id = (claims->>'session_id')::uuid, s.created_at, left(s.user_agent, 180)
      from auth.sessions s
     where s.user_id = auth.uid() and (s.not_after is null or s.not_after > statement_timestamp())
     order by 1 desc, s.created_at desc limit 50;
end;
$$;
revoke all on function public.account_sessions() from public, anon;
grant execute on function public.account_sessions() to authenticated;
