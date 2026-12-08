-- 20261208000400 — Land a subscription payment on the account that paid it.
--
-- THE DEFECT (observed, 2026-12-08)
--
-- A checkout tags its Cashfree order with the tenant SLUG, the one handle that
-- stays unique when an owner renames the restaurant. The webhook route then
-- translated that slug into the restaurant's display NAME, and every money RPC
-- resolved the account by that name. `restaurants.name` has no unique
-- constraint: two accounts may both be "kings of 909". The second owner paid,
-- and the payment was refused `restaurant_ambiguous`, so the plan never
-- switched on while the money left their account.
--
-- THE RULE FROM HERE
--
-- A tenant handle is resolved by the strongest unique identifier it can be:
-- the restaurant id, then the slug (unique across the platform since
-- `restaurants_slug_key`), and only then the display name — kept so that a
-- legacy event, a sandbox fixture or a manual record that carries a name still
-- lands. An ambiguous name still fails closed: guessing which account was paid
-- is worse than refusing and reconciling by hand.
--
-- Signature, defaults and grants of every money RPC are unchanged: this
-- replaces function bodies only.

-- ---------------------------------------------------------------------------
-- 1. One resolver, so every money path resolves a tenant the same way.
-- ---------------------------------------------------------------------------
create or replace function public.subscription_account_for(p_tenant text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_handle  text := lower(btrim(coalesce(p_tenant, '')));
  v_found   integer;
  v_account uuid;
begin
  if v_handle = '' then
    raise exception 'restaurant_not_found' using errcode = 'P0001';
  end if;

  -- 1. The restaurant id, when the caller has it. Unique by definition.
  if v_handle ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select r.account_id
      into v_account
      from public.restaurants r
     where r.id = v_handle::uuid
       and r.account_id is not null;
    if v_account is not null then
      return v_account;
    end if;
  end if;

  -- 2. The slug: what a checkout tags, and unique across every account.
  select count(distinct r.account_id), min(r.account_id::text)::uuid
    into v_found, v_account
    from public.restaurants r
   where lower(btrim(r.slug)) = v_handle
     and r.account_id is not null;

  if v_found = 1 then
    return v_account;
  end if;

  -- 3. The display name, for handles minted before the slug was carried
  --    through. Two accounts may share it, so only an unambiguous name lands.
  select count(distinct r.account_id), min(r.account_id::text)::uuid
    into v_found, v_account
    from public.restaurants r
   where lower(btrim(r.name)) = v_handle
     and r.account_id is not null;

  if v_found = 1 then
    return v_account;
  end if;
  if v_found > 1 then
    raise exception 'restaurant_ambiguous' using errcode = 'P0001';
  end if;

  raise exception 'restaurant_not_found' using errcode = 'P0001';
end;
$$;

revoke all on function public.subscription_account_for(text) from public, anon, authenticated;
grant execute on function public.subscription_account_for(text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. A succeeded payment activates the plan on the paying account.
-- ---------------------------------------------------------------------------
create or replace function public.record_subscription_payment(
  p_restaurant_name  text,
  p_provider         text,
  p_provider_event_id text,
  p_plan             text,
  p_amount_paise     bigint,
  p_currency         text default 'INR',
  p_months           integer default 1,
  p_occurred_at      timestamptz default now()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account    uuid;
  v_expected   bigint;
  v_months     integer := greatest(coalesce(p_months, 1), 1);
  v_start      timestamptz;
  v_end        timestamptz;
  v_payment    uuid;
  v_receipt    text;
  v_existing   jsonb;
  v_prior_plan text;
begin
  if coalesce(btrim(coalesce(p_provider, '')), '') = '' then
    raise exception 'provider_required' using errcode = 'P0001';
  end if;
  if coalesce(btrim(coalesce(p_provider_event_id, '')), '') = '' then
    raise exception 'provider_event_required' using errcode = 'P0001';
  end if;

  if public.plan_price_paise(p_plan) is null then
    raise exception 'plan_invalid' using errcode = 'P0001';
  end if;

  if coalesce(p_currency, 'INR') <> 'INR' then
    raise exception 'currency_mismatch' using errcode = 'P0001';
  end if;

  v_expected := public.plan_price_paise(p_plan) * v_months;
  if coalesce(p_amount_paise, 0) <> v_expected then
    raise exception 'amount_mismatch' using errcode = 'P0001';
  end if;

  -- Which account paid? By slug first, so two restaurants sharing a name can
  -- never make a paid subscription ambiguous.
  v_account := public.subscription_account_for(p_restaurant_name);

  -- Serialize payment events for this account: concurrent deliveries of the
  -- same event re-read the ledger inside the lock, and consecutive renewals
  -- see each other's periods.
  perform 1 from public.accounts a where a.id = v_account for update;

  -- Replay protection, re-checked after the lock. The same provider event is
  -- recorded exactly once.
  select jsonb_build_object('payment_id', p.id, 'receipt_number', rc.receipt_number)
    into v_existing
    from public.subscription_payments p
    left join public.subscription_receipts rc on rc.payment_id = p.id
   where p.provider = p_provider
     and p.provider_event_id = p_provider_event_id;

  if v_existing is not null then
    return jsonb_build_object('status', 'duplicate', 'payment', v_existing);
  end if;

  -- The prior plan, captured before the account is updated, so the history
  -- records the plan the account is leaving — not the one just paid for.
  -- The period starts when the current one ends, or now if none is running.
  select a.plan,
         case when a.plan_status in ('active', 'past_due', 'cancel_requested')
              then greatest(coalesce(a.plan_expires_at, now()), now())
              else null end
    into v_prior_plan, v_start
    from public.accounts a
   where a.id = v_account;

  if v_start is null then
    v_start := coalesce(p_occurred_at, now());
  end if;
  v_end := v_start + make_interval(months => v_months);

  insert into public.subscription_payments (
    account_id, plan, amount_paise, currency, status,
    period_start, period_end, provider, provider_event_id, occurred_at
  ) values (
    v_account, p_plan, p_amount_paise, 'INR', 'succeeded',
    v_start, v_end, p_provider, p_provider_event_id, coalesce(p_occurred_at, now())
  )
  returning id into v_payment;

  update public.accounts a
     set plan             = p_plan,
         plan_status      = 'active',
         plan_started_at  = coalesce(a.plan_started_at, v_start),
         plan_expires_at  = v_end,
         -- Paying cancels a pending cancellation: the owner changed their mind
         -- by paying for the next period.
         cancel_requested_at = null,
         cancel_effective_at = null,
         updated_at       = now()
   where a.id = v_account;

  v_receipt := 'AD-SUB-' || to_char(now(), 'YYYY') || '-' ||
               lpad(nextval('public.subscription_receipt_seq')::text, 6, '0');

  insert into public.subscription_receipts (
    receipt_number, account_id, payment_id, plan, plan_label,
    amount_paise, currency, period_start, period_end, paid_at, provider
  ) values (
    v_receipt, v_account, v_payment, p_plan, initcap(p_plan),
    p_amount_paise, 'INR', v_start, v_end, coalesce(p_occurred_at, now()), p_provider
  );

  insert into public.subscription_events (
    account_id, kind, from_plan, to_plan, amount_paise, currency, provider, actor, note
  )
  values (v_account,
          case when v_prior_plan = p_plan then 'renewed' else 'plan_changed' end,
          v_prior_plan, p_plan, p_amount_paise, 'INR', p_provider, 'provider',
          'Period ' || to_char(v_start, 'DD Mon YYYY') || ' to ' || to_char(v_end, 'DD Mon YYYY'));

  insert into public.subscription_events (
    account_id, kind, to_plan, amount_paise, currency, provider, actor, note
  ) values (v_account, 'payment_succeeded', p_plan, p_amount_paise, 'INR', p_provider, 'provider', v_receipt);

  return jsonb_build_object(
    'status', 'recorded',
    'account_id', v_account,
    'payment_id', v_payment,
    'receipt_number', v_receipt,
    'period_start', v_start,
    'period_end', v_end
  );
end;
$$;

revoke all on function public.record_subscription_payment(text, text, text, text, bigint, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.record_subscription_payment(text, text, text, text, bigint, text, integer, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 3. A failed payment: same resolution, same "never revoke on its own" rule.
-- ---------------------------------------------------------------------------
create or replace function public.record_subscription_payment_failure(
  p_restaurant_name   text,
  p_provider          text,
  p_provider_event_id text,
  p_plan              text,
  p_amount_paise      bigint,
  p_reason            text default null,
  p_occurred_at       timestamptz default now()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_payment uuid;
begin
  if coalesce(btrim(coalesce(p_provider_event_id, '')), '') = '' then
    raise exception 'provider_event_required' using errcode = 'P0001';
  end if;

  v_account := public.subscription_account_for(p_restaurant_name);

  -- Serialize against payments being recorded for the same account, then
  -- re-check the replay ledger inside the lock.
  perform 1 from public.accounts a where a.id = v_account for update;

  if exists (
    select 1 from public.subscription_payments p
     where p.provider = p_provider and p.provider_event_id = p_provider_event_id
  ) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  insert into public.subscription_payments (
    account_id, plan, amount_paise, currency, status,
    provider, provider_event_id, failure_reason, occurred_at
  ) values (
    v_account, coalesce(p_plan, (select a.plan from public.accounts a where a.id = v_account)),
    coalesce(p_amount_paise, 0), 'INR', 'failed',
    p_provider, p_provider_event_id, p_reason, coalesce(p_occurred_at, now())
  )
  returning id into v_payment;

  -- Only a paid plan that is still inside its period can go past due: a failed
  -- charge on an expired trial changes nothing, because there was nothing to
  -- take away.
  update public.accounts a
     set plan_status = 'past_due',
         updated_at  = now()
   where a.id = v_account
     and a.plan in ('starter', 'professional', 'business')
     and coalesce(a.plan_expires_at, now()) > now();

  insert into public.subscription_events (
    account_id, kind, amount_paise, currency, provider, actor, note
  ) values (
    v_account, 'payment_failed', coalesce(p_amount_paise, 0), 'INR', p_provider, 'provider',
    left(coalesce(p_reason, 'The payment did not go through.'), 300)
  );

  return jsonb_build_object('status', 'recorded', 'account_id', v_account, 'payment_id', v_payment);
end;
$$;

revoke all on function public.record_subscription_payment_failure(text, text, text, text, bigint, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_subscription_payment_failure(text, text, text, text, bigint, text, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 4. A refund is its own event, never an edit of the payment it refunds.
-- ---------------------------------------------------------------------------
create or replace function public.record_subscription_refund(
  p_restaurant_name   text,
  p_provider          text,
  p_provider_event_id text,
  p_reference         text default null,
  p_occurred_at       timestamptz default now()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account uuid;
  v_original public.subscription_payments;
  v_payment uuid;
begin
  if coalesce(btrim(coalesce(p_provider_event_id, '')), '') = '' then
    raise exception 'provider_event_required' using errcode = 'P0001';
  end if;

  v_account := public.subscription_account_for(p_restaurant_name);

  -- Serialize against payments and refunds for the same account, then
  -- re-check the replay ledger inside the lock.
  perform 1 from public.accounts a where a.id = v_account for update;

  if exists (
    select 1 from public.subscription_payments p
     where p.provider = p_provider and p.provider_event_id = p_provider_event_id
  ) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  select * into v_original
    from public.subscription_payments p
   where p.account_id = v_account
     and (p.provider_reference = p_reference or p.provider_event_id = p_reference)
     and p.status = 'succeeded'
   order by p.occurred_at desc
   limit 1;

  if v_original.id is null then
    raise exception 'payment_not_found' using errcode = 'P0001';
  end if;

  insert into public.subscription_payments (
    account_id, plan, amount_paise, currency, status,
    provider, provider_event_id, provider_reference, occurred_at
  ) values (
    v_account, v_original.plan, v_original.amount_paise, v_original.currency, 'refunded',
    p_provider, p_provider_event_id, v_original.provider_reference, coalesce(p_occurred_at, now())
  )
  returning id into v_payment;

  insert into public.subscription_events (account_id, kind, amount_paise, currency, provider, actor, note)
  values (v_account, 'payment_failed', v_original.amount_paise, v_original.currency, p_provider, 'provider',
          'Refund recorded. Access is unchanged: ending a subscription for a refund is decided with the owner.');

  return jsonb_build_object('status', 'recorded', 'account_id', v_account, 'payment_id', v_payment);
end;
$$;

revoke all on function public.record_subscription_refund(text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_subscription_refund(text, text, text, text, timestamptz) to service_role;
