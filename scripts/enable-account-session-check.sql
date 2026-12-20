-- Run only after reviewing PostgREST configuration and recovery in
-- docs/account-security.md. Do not replace a custom or stricter hook.
begin;
do $guard$
begin
  if to_regprocedure('public.check_staff_session()') is null
     or to_regprocedure('public.account_sessions()') is null
     or to_regclass('auth.sessions') is null
     or to_regclass('auth.mfa_factors') is null then
    raise exception 'Install account security migrations and verify Auth first.';
  end if;
  if exists (
    select 1 from pg_db_role_setting r cross join lateral unnest(r.setconfig) as c(value)
     where r.setrole in (0, 'authenticator'::regrole::oid)
       and r.setdatabase in (0, (select oid from pg_database where datname = current_database()))
       and split_part(c.value, '=', 1) = 'pgrst.db_pre_request'
       and c.value not in ('pgrst.db_pre_request=', 'pgrst.db_pre_request=public.check_staff_session')
  ) then
    raise exception 'Existing pre-request hook detected. Review composition before activation.';
  end if;
  alter role authenticator set pgrst.db_pre_request = 'public.check_staff_session';
end;
$guard$;
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
commit;
