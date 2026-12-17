-- LOCAL HARNESS ONLY. These objects exist on Supabase; they are recreated here
-- so the repo's migrations can run on a plain PostgreSQL 16 for inspection.
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  -- SQL fixtures set the individual claim. PostgREST 16 supplies JSON.
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')
  )::uuid
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
  -- Synthetic local owner used only to test owner-specific default ACLs.
  if not exists (select 1 from pg_roles where rolname = 'supabase_admin') then create role supabase_admin nologin superuser; end if;
  -- PostgREST switches this local login to anon/authenticated after validating
  -- a JWT. The E2E runner sets its disposable password at runtime; never reuse
  -- this role or its credentials outside the isolated harness.
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator noinherit nologin; end if;
end $$;
grant anon, authenticated, service_role to authenticator;

-- Supabase ships a realtime publication; plain Postgres does not.
do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- Supabase storage schema (the branding migration creates a bucket and RLS
-- policies on storage.objects).
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz default now()
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create or replace function storage.foldername(name text) returns text[]
language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;

-- Only the Auth fields used by staff identity and session controls. No grants.
create table if not exists auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
create table if not exists auth.sessions (
  id uuid primary key, user_id uuid, created_at timestamptz default now(), not_after timestamptz, user_agent text
);
create table if not exists auth.mfa_factors (user_id uuid, status text);
