-- 20261210000000 — persist the exact one-time checkout reference.
--
-- A welcome page that matches only plan + a timestamp can mistake a different,
-- successful checkout for the one the browser just returned from. The app now
-- creates a unique checkout reference, sends it to Cashfree as order_id, and
-- carries the same value through the signed webhook. Persist it on the payment
-- so the authenticated welcome screen can confirm only that exact attempt.
--
-- The old eight-argument function is dropped before adding the ninth argument.
-- Its default preserves SQL call resolution, but successful records now fail
-- closed unless that exact checkout reference is supplied.

drop function if exists public.record_subscription_payment(
  text, text, text, text, bigint, text, integer, timestamptz
);

-- A single provider checkout can activate at most one paid period, even if
-- the provider emits a second success event with a different event id.
create unique index if not exists subscription_payments_checkout_reference_key
  on public.subscription_payments (provider, provider_reference)
  where status = 'succeeded' and provider_reference is not null;

create or replace function public.record_subscription_payment(
  p_restaurant_name   text,
  p_provider          text,
  p_provider_event_id text,
  p_plan              text,
  p_amount_paise      bigint,
  p_currency          text default 'INR',
  p_months            integer default 1,
  p_occurred_at       timestamptz default now(),
  p_provider_reference text default null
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
  v_payment             uuid;
  v_receipt             text;
  v_existing            jsonb;
  v_prior_plan          text;
  v_checkout_reference  text;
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

  v_checkout_reference := nullif(btrim(coalesce(p_provider_reference, '')), '');
  if v_checkout_reference is null then
    raise exception 'checkout_reference_required' using errcode = 'P0001';
  end if;
  if length(v_checkout_reference) > 200 then
    raise exception 'checkout_reference_invalid' using errcode = 'P0001';
  end if;

  -- Which account paid? By slug first, so two restaurants sharing a name can
  -- never make a paid subscription ambiguous.
  v_account := public.subscription_account_for(p_restaurant_name);

  -- Serialize reuse of one provider checkout even if two signed events point
  -- at different tenant accounts. The unique index is the final backstop.
  perform pg_advisory_xact_lock(
    hashtextextended('autodine:billing_checkout:' || p_provider || ':' || v_checkout_reference, 9137)
  );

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

  -- A checkout reference is the identity of the purchase attempt, even when
  -- a provider retries the same paid order under a fresh event id.
  select jsonb_build_object('payment_id', p.id, 'receipt_number', rc.receipt_number)
    into v_existing
    from public.subscription_payments p
    left join public.subscription_receipts rc on rc.payment_id = p.id
   where p.provider = p_provider
     and p.provider_reference = v_checkout_reference
     and p.status = 'succeeded'
   order by p.occurred_at desc, p.recorded_at desc, p.id desc
   limit 1;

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
    period_start, period_end, provider, provider_event_id,
    provider_reference, occurred_at
  ) values (
    v_account, p_plan, p_amount_paise, 'INR', 'succeeded',
    v_start, v_end, p_provider, p_provider_event_id,
    v_checkout_reference, coalesce(p_occurred_at, now())
  )
  returning id into v_payment;

  update public.accounts a
     set plan               = p_plan,
         plan_status        = 'active',
         plan_started_at    = coalesce(a.plan_started_at, v_start),
         plan_expires_at    = v_end,
         -- Paying cancels a pending cancellation: the owner changed their mind
         -- by paying for the next period.
         cancel_requested_at = null,
         cancel_effective_at = null,
         updated_at         = now()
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

revoke all on function public.record_subscription_payment(
  text, text, text, text, bigint, text, integer, timestamptz, text
) from public, anon, authenticated;
grant execute on function public.record_subscription_payment(
  text, text, text, text, bigint, text, integer, timestamptz, text
) to service_role;

-- Expose the reference only through the same Owner/Manager-checked history RPC.
create or replace function public.account_payment_history(
  p_restaurant_id uuid,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user    uuid := auth.uid();
  v_account uuid;
  v_rows    jsonb;
  v_limit   integer := least(greatest(coalesce(p_limit, 50), 1), 50);
begin
  if v_user is null
     or not public.has_restaurant_role(p_restaurant_id, array['owner', 'manager']) then
    return null;
  end if;

  select r.account_id into v_account
    from public.restaurants r
   where r.id = p_restaurant_id
     and r.account_id is not null;

  if v_account is null then
    return null;
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'id', p.id,
             'plan', p.plan,
             'amountPaise', p.amount_paise,
             'currency', p.currency,
             'status', p.status,
             'periodStart', p.period_start,
             'periodEnd', p.period_end,
             'paidAt', p.occurred_at,
             'provider', p.provider,
             'providerReference', p.provider_reference,
             'failureReason', p.failure_reason,
             'receipt', rc.receipt_number,
             'receiptId', rc.id
           )
           order by p.occurred_at desc, p.recorded_at desc, p.id desc
         ), '[]'::jsonb)
    into v_rows
    from (
      select payment.*
        from public.subscription_payments payment
       where payment.account_id = v_account
       order by payment.occurred_at desc, payment.recorded_at desc, payment.id desc
       limit v_limit
    ) p
    left join public.subscription_receipts rc on rc.payment_id = p.id;

  return v_rows;
end;
$$;

comment on function public.record_subscription_payment(text, text, text, text, bigint, text, integer, timestamptz, text) is
  'Records a verified succeeded payment only when its exact provider checkout reference is present, resolves the tenant by id/slug/name, and stores that reference for exact confirmation.';
comment on function public.account_payment_history(uuid, integer) is
  'Owner/Manager-only payment history, including the provider checkout reference used to confirm a specific one-time checkout.';

revoke all on function public.account_payment_history(uuid, integer) from public, anon;
grant execute on function public.account_payment_history(uuid, integer) to authenticated, service_role;
