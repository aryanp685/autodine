-- Read the saved guest workflow from a live card without exposing the
-- restaurants table to anonymous callers. Guests need this after a scan-only
-- session expires: code mode asks for digits, while scan modes must ask for a
-- fresh scan (or explain a throttle), never invent a code.
--
-- Keep the original public_qr_intro(text) in place for deployed callers. This
-- additive RPC is safe to apply before the app starts using it and returns the
-- same live-card facts plus the restaurant's saved mode. NULL/unknown values
-- are deliberately passed through so the app can fail closed instead of
-- assuming code mode.
create or replace function public.public_qr_intro_with_mode(p_public_token text)
returns table (
  restaurant_slug text,
  restaurant_name text,
  table_label text,
  window_seconds integer,
  guest_verification_mode text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_qr public.table_qr_codes%rowtype;
  v_table public.dining_tables%rowtype;
  v_restaurant public.restaurants%rowtype;
  v_window integer;
begin
  if p_public_token is null
     or btrim(p_public_token) !~ '^[A-Za-z0-9_-]{8,128}$' then
    return;
  end if;

  select q.* into v_qr
    from public.table_qr_codes q
   where q.public_token = btrim(p_public_token)
     and q.revoked_at is null;

  if not found then
    return;
  end if;

  select t.* into v_table
    from public.dining_tables t
   where t.id = v_qr.table_id
     and t.restaurant_id = v_qr.restaurant_id
     and t.is_active = true;

  if not found then
    return;
  end if;

  select r.* into v_restaurant
    from public.restaurants r
   where r.id = v_qr.restaurant_id
     and r.is_active = true;

  if not found then
    return;
  end if;

  select c.window_seconds into v_window
    from public.restaurant_verification_codes c
   where c.restaurant_id = v_restaurant.id;

  return query
    select v_restaurant.slug,
           v_restaurant.name,
           v_table.label,
           coalesce(v_window, 600),
           v_restaurant.guest_verification_mode;
end;
$$;

comment on function public.public_qr_intro_with_mode(text) is
  'Resolve a live table card and return its saved guest-verification mode. The mode is non-secret policy copy, not a session or permission; unknown values must fail closed in the app.';

revoke all on function public.public_qr_intro_with_mode(text) from public, anon, authenticated;
grant execute on function public.public_qr_intro_with_mode(text) to anon, authenticated;
