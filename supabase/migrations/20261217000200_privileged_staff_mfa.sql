-- Select this stricter PostgREST hook after verifying enrollment and recovery.
-- One Supabase identity can manage several outlets. Enforce its strongest role.
create or replace function public.require_privileged_staff_mfa() returns void
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp as $$
begin
  perform public.check_staff_session();
  if current_setting('role') <> 'authenticated' then return; end if;
  -- The only bootstrap RPC returns the user's own device hints. Supabase Auth
  -- handles enrollment separately. No outlet data is required for setup.
  if current_setting('request.path', true) = '/rpc/account_sessions' then return; end if;
  if exists (select from public.memberships m where m.user_id = auth.uid()
             and m.role in ('owner','manager'))
     and not exists (select from auth.mfa_factors f where f.user_id = auth.uid()
                     and f.status = 'verified') then
    raise exception 'staff_mfa_enrollment_required' using errcode = '42501';
  end if;
  -- check_staff_session already required AAL2 for every verified factor.
end;
$$;
revoke all on function public.require_privileged_staff_mfa() from public;
grant execute on function public.require_privileged_staff_mfa() to authenticated, anon, service_role;
