-- Durable transactional-email outbox
-- ---------------------------------------------------------------------------
-- WHY
--
-- Invitation email was sent from an in-process retry loop inside the server
-- action (`lib/monitoring-incidents.ts`'s deliverWithRetry, called from
-- `app/(staff)/dashboard/settings/team-actions.ts`). That loop dies with the
-- process: a deploy, a cold start or a request timeout mid-send loses the
-- message, and the owner is left believing the invite went out because the
-- action returned.
--
-- WHAT THIS IS NOT
--
-- No new host, worker, queue service or container. This is one table in the
-- database AutoDine already runs, drained by the same Vercel Cron mechanism
-- that already calls /api/cron/escalate. `docs/infrastructure-architecture.md`
-- allows that; the approved workload is "retry transactional email that a
-- process death would otherwise drop".
--
-- HOW IT STAYS CORRECT
--
--   * `claim_notifications` takes work with `for update skip locked`, so two
--     overlapping cron invocations never send the same row twice.
--   * A row claimed but never finished (the process died after claiming) goes
--     back to the queue after a timeout instead of being stuck in 'sending'.
--   * Attempts are counted in the row, so the retry cap survives restarts.
--   * The recipient and payload live here and nowhere in logs; RLS is enabled
--     with no policy for anon or authenticated, so only the service role --
--     which the cron route and the invite action use -- can read or write it.

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants(id) on delete cascade,
  kind text not null check (kind in ('staff_invitation')),
  recipient text not null check (length(recipient) between 3 and 320),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'dead')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

comment on table public.notification_outbox is
  'Durable transactional email. Drained by /api/cron/notifications; service role only.';

-- The queue read: only unsent rows, in the order they became due.
create index if not exists notification_outbox_due_idx
  on public.notification_outbox(next_attempt_at)
  where status = 'pending';

-- Dead letters are read by Operations; keep that cheap without indexing the
-- whole table twice.
create index if not exists notification_outbox_dead_idx
  on public.notification_outbox(created_at desc)
  where status = 'dead';

alter table public.notification_outbox enable row level security;
-- Deliberately no policies: anon and authenticated get nothing. The table is
-- reachable only through the service role.
--
-- The revokes are not belt-and-braces: Supabase grants ALL on new public tables
-- to anon and authenticated by default, so RLS alone would leave the privileges
-- in place for anything that ever adds a permissive policy.
revoke all on table public.notification_outbox from anon;
revoke all on table public.notification_outbox from authenticated;

-- ---------------------------------------------------------------------------
-- claim_notifications: take up to p_limit due rows, one claim per row.
--
-- Returns the claimed rows so the caller knows exactly what to send. Reclaims
-- rows abandoned in 'sending' for longer than the visibility timeout, which is
-- what a process death mid-send leaves behind.
-- ---------------------------------------------------------------------------
create or replace function public.claim_notifications(p_limit integer default 20)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
begin
  return query
  with due as (
    select o.id
      from public.notification_outbox o
     where (
             o.status = 'pending'
             and o.next_attempt_at <= now()
           )
        or (
             o.status = 'sending'
             and o.claimed_at < now() - interval '10 minutes'
           )
     order by o.next_attempt_at
     limit v_limit
     for update skip locked
  )
  update public.notification_outbox target
     set status = 'sending',
         claimed_at = now(),
         attempts = target.attempts + 1
    from due
   where target.id = due.id
  returning target.*;
end;
$$;

revoke all on function public.claim_notifications(integer) from anon;
revoke all on function public.claim_notifications(integer) from authenticated;
grant execute on function public.claim_notifications(integer) to service_role;

-- ---------------------------------------------------------------------------
-- finish_notification: record the outcome of one claimed row.
--
-- Returns 'sent', 'retry' or 'dead' so the caller can count what happened.
-- Backoff is exponential with a one-hour ceiling: 30s, 60s, 2m, 4m, ... A row
-- that reaches p_max_attempts becomes 'dead' and stays visible instead of
-- being retried forever.
-- ---------------------------------------------------------------------------
create or replace function public.finish_notification(
  p_id uuid,
  p_ok boolean,
  p_error text default null,
  p_max_attempts integer default 5
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.notification_outbox;
  v_cap integer := greatest(1, least(coalesce(p_max_attempts, 5), 20));
  v_delay integer;
begin
  select * into v_row
    from public.notification_outbox
   where id = p_id
     for update;

  if v_row.id is null then
    return 'missing';
  end if;

  if p_ok then
    update public.notification_outbox
       set status = 'sent',
           sent_at = now(),
           last_error = null
     where id = p_id;
    return 'sent';
  end if;

  if v_row.attempts >= v_cap then
    update public.notification_outbox
       set status = 'dead',
           last_error = left(coalesce(p_error, 'unknown error'), 500)
     where id = p_id;
    return 'dead';
  end if;

  -- 30s, 60s, 120s, ... capped at an hour. attempts was already incremented at
  -- claim time, so the first retry waits 30s.
  v_delay := least(3600, 30 * (2 ^ greatest(0, v_row.attempts - 1))::integer);
  update public.notification_outbox
     set status = 'pending',
         next_attempt_at = now() + make_interval(secs => v_delay),
         last_error = left(coalesce(p_error, 'unknown error'), 500),
         claimed_at = null
   where id = p_id;

  return 'retry';
end;
$$;

revoke all on function public.finish_notification(uuid, boolean, text, integer) from anon;
revoke all on function public.finish_notification(uuid, boolean, text, integer) from authenticated;
grant execute on function public.finish_notification(uuid, boolean, text, integer) to service_role;

-- Operations reads the dead letters and the queue depth through the service
-- role, so a plain select grant is enough; RLS still blocks browser roles.
grant select on public.notification_outbox to service_role;

-- ---------------------------------------------------------------------------
-- begin_notification: claim one specific row for an immediate send.
--
-- The invite action records the email before it tries the network, then sends
-- it inline for the honest "delivered" message. Claiming through the same
-- function as the cron keeps attempts counted in one place, so a process that
-- dies mid-send leaves a row the cron can reclaim.
-- ---------------------------------------------------------------------------
create or replace function public.begin_notification(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  update public.notification_outbox
     set status = 'sending',
         claimed_at = now(),
         attempts = attempts + 1
   where id = p_id
     and status in ('pending', 'sending');

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

revoke all on function public.begin_notification(uuid) from anon;
revoke all on function public.begin_notification(uuid) from authenticated;
grant execute on function public.begin_notification(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- enqueue_notification: the write path used by the invite action.
--
-- Deduplicated on (kind, recipient, payload->>'inviteId') while still pending,
-- so a double-submitted form does not send two invitations.
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_notification(
  p_restaurant_id uuid,
  p_kind text,
  p_recipient text,
  p_payload jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing uuid;
  v_id uuid;
begin
  select id into v_existing
    from public.notification_outbox
   where kind = p_kind
     and recipient = lower(trim(p_recipient))
     and status in ('pending', 'sending')
     and (p_payload->>'inviteId' is null or payload->>'inviteId' = p_payload->>'inviteId')
   order by created_at desc
   limit 1;

  if v_existing is not null then
    return v_existing;
  end if;

  insert into public.notification_outbox (restaurant_id, kind, recipient, payload)
  values (p_restaurant_id, p_kind, lower(trim(p_recipient)), coalesce(p_payload, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.enqueue_notification(uuid, text, text, jsonb) from anon;
revoke all on function public.enqueue_notification(uuid, text, text, jsonb) from authenticated;
grant execute on function public.enqueue_notification(uuid, text, text, jsonb) to service_role;
