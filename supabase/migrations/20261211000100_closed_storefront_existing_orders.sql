-- Keep existing-order operations available when the storefront is closed.
--
-- `restaurants.is_active` controls whether guests may start new ordering; it
-- is not the commercial write entitlement and must not stop staff from
-- preparing or settling an order already accepted. The current manual
-- settlement functions from 20261209000100 filtered closed restaurants out,
-- and the legacy fallback in restaurant_can_write() also coupled the two
-- states. This forward-only replacement separates them while preserving the
-- account/trial gate, tenant membership checks, idempotency, and optional UPI
-- references. Guest order creation and table-scan entrypoints keep their own
-- explicit `is_active` checks.

-- `restaurant_can_write` is the subscription/write gate, not the ordering
-- status. Account-linked outlets already defer to account_can_write(); keep
-- the legacy outlet fallback consistent by checking only its trial/paid clock.
create or replace function public.restaurant_can_write(p_restaurant_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_account uuid;
  v_plan    text;
  v_status  text;
  v_started timestamptz;
  v_expires timestamptz;
begin
  select r.account_id, r.plan, r.plan_status, r.trial_started_at, r.plan_expires_at
    into v_account, v_plan, v_status, v_started, v_expires
    from public.restaurants r
   where r.id = p_restaurant_id;

  if not found then
    return false;
  end if;

  if v_account is not null then
    return public.account_can_write(v_account);
  end if;

  return coalesce(
    (select case
             when r.plan in ('starter', 'professional', 'business')
               then coalesce(r.plan_expires_at, 'infinity'::timestamptz) > now()
             else r.trial_started_at + interval '21 days' > now()
           end
       from public.restaurants r
      where r.id = p_restaurant_id),
    false);
end;
$$;

comment on function public.restaurant_can_write(uuid) is
  'The write gate: a current paid period or a running trial. Storefront ordering status is checked separately by guest-order entrypoints.';


create or replace function public.record_counter_payment(
  p_restaurant_slug  text,
  p_order_id         uuid,
  p_method           text,            -- 'cash' | 'card' | 'upi'
  p_amount_paise     bigint,          -- must equal the outstanding balance
  p_idempotency_key  uuid,
  p_upi_ref          text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_restaurant  public.restaurants%rowtype;
  v_role        public.member_role;
  v_order       public.orders%rowtype;
  v_existing    public.payments%rowtype;
  v_paid_paise  bigint := 0;
  v_due_paise   bigint := 0;
  v_payment_id  uuid;
  v_key         text;
  v_actor_id    uuid;
  v_event       text;
begin
  v_actor_id := auth.uid();
  if v_actor_id is null then
    raise exception 'Sign in with an authorized restaurant account to record a payment.'
      using errcode = '42501';
  end if;

  if p_idempotency_key is null then
    raise exception 'A payment request key is required.' using errcode = 'P0002';
  end if;

  -- Only methods a counter can actually take. 'online' is excluded on
  -- purpose: see the header comment.
  if p_method not in ('cash', 'card', 'upi') then
    raise exception 'Unsupported counter payment method: %.', p_method
      using errcode = '22023';
  end if;

  -- A UPI transaction reference is useful for reconciliation, but optional.
  -- Blank and missing values are stored as NULL below.

  select * into v_restaurant
  from public.restaurants r
  where r.slug = p_restaurant_slug;

  if not found then
    raise exception 'Restaurant not found.' using errcode = 'P0002';
  end if;

  select m.role into v_role
  from public.memberships m
  where m.restaurant_id = v_restaurant.id
    and m.user_id = v_actor_id;

  if not found or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'You do not have permission to collect payments for this restaurant.'
      using errcode = '42501';
  end if;

  -- Acquire the sitting before the order. Session settlement and checkout
  -- already use this order; the receipt trigger reacquires this same lock.
  -- Without this, counter payment holds the order while waiting for checkout's
  -- session lock, and checkout can wait for that order (40P01).
  -- Membership was checked above. Scope the lookup to the authorized tenant.
  perform s.id
    from public.order_sessions s
    join public.orders o on o.order_session_id = s.id
   where o.id = p_order_id
     and o.restaurant_id = v_restaurant.id
     and s.restaurant_id = v_restaurant.id
   for update of s;

  select * into v_order
  from public.orders o
  where o.id = p_order_id
    and o.restaurant_id = v_restaurant.id
  for update;

  if not found then
    raise exception 'Order not found for this restaurant.' using errcode = 'P0002';
  end if;

  -- Do not take cash while an online attempt is still pending. The counter
  -- queue shows the attempt, but the database is the authority: a cashier
  -- who has not seen the badge must not be able to collect twice.
  if exists (
    select 1 from public.payments p
     where p.order_id = v_order.id
       and p.status = 'pending'
       and p.method = 'online'
  ) then
    raise exception 'An online payment is in progress for this order. Do not take cash until it settles.' using errcode = 'P0001';
  end if;

  -- The method is part of the key. Without it, a cash attempt and a card
  -- attempt on the same order that reused a UUID would collide and one would
  -- be silently answered with the other's payment.
  v_key := p_method || ':' || v_restaurant.id::text || ':' || v_order.id::text
           || ':' || p_idempotency_key::text;

  select * into v_existing
  from public.payments p
  where p.idempotency_key = v_key;

  if found then
    if v_existing.order_id = v_order.id
       and v_existing.amount_paise = p_amount_paise
       and v_existing.method = p_method
       and v_existing.status = 'recorded' then
      return v_existing.id;
    end if;
    raise exception 'This payment request key was already used with different details.'
      using errcode = 'P0001';
  end if;

  if not public.restaurant_can_write(v_restaurant.id) then
    raise exception 'This restaurant is in read-only mode. Restore access before collecting payments.'
      using errcode = 'P0001';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'Payment amount must be greater than zero.' using errcode = 'P0002';
  end if;

  if v_order.payment_status <> 'pending' then
    raise exception 'Only unpaid pending orders can be settled at the counter.'
      using errcode = 'P0001';
  end if;

  if v_order.prep_status = 'cancelled' then
    raise exception 'Cancelled orders cannot be settled.' using errcode = 'P0001';
  end if;

  select coalesce(sum(p.amount_paise), 0)::bigint into v_paid_paise
  from public.payments p
  where p.order_id = v_order.id and p.status = 'recorded';

  v_due_paise := v_order.total_paise - v_paid_paise;

  if v_due_paise <= 0 then
    raise exception 'This order has no outstanding balance.' using errcode = 'P0001';
  end if;

  if p_amount_paise <> v_due_paise then
    raise exception 'Amount must exactly match the outstanding balance of % paise.', v_due_paise
      using errcode = 'P0001';
  end if;

  insert into public.payments (
    order_id, restaurant_id, method, amount_paise, status,
    provider, recorded_by, idempotency_key, upi_ref
  ) values (
    v_order.id, v_restaurant.id, p_method, v_due_paise, 'recorded',
    'counter', v_actor_id, v_key, case when p_method = 'upi' then nullif(regexp_replace(p_upi_ref, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '') else null end
  )
  returning id into v_payment_id;

  update public.orders
     set payment_status = 'paid',
         updated_at     = statement_timestamp()
   where id = v_order.id;

  -- Distinct event types per method so the audit log can be filtered by how
  -- the money actually moved, not just that it moved.
  v_event := p_method || '_collected';

  insert into public.payment_audit_events (
    restaurant_id, order_id, payment_id, actor_id,
    event_type, method, amount_paise
  ) values (
    v_restaurant.id, v_order.id, v_payment_id, v_actor_id,
    v_event, p_method, v_due_paise
  );

  if v_payment_id is null then
    raise exception 'Payment was not recorded.' using errcode = 'P0001';
  end if;

  return v_payment_id;
end;
$$;

comment on function public.record_counter_payment(text, uuid, text, bigint, uuid, text) is
  'Atomically records the exact outstanding counter balance. An optional UPI transaction reference is stored when supplied; UPI settlement does not depend on it.';
revoke all on function public.record_counter_payment(text, uuid, text, bigint, uuid, text) from public;
revoke all on function public.record_counter_payment(text, uuid, text, bigint, uuid, text) from anon;
revoke all on function public.record_counter_payment(text, uuid, text, bigint, uuid, text) from authenticated;
grant execute on function public.record_counter_payment(text, uuid, text, bigint, uuid, text) to authenticated;

create or replace function public.mark_order_session_paid(
  p_order_session_id uuid,
  p_method text,
  p_upi_ref text default null
) returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_id       uuid;
  v_role           public.member_role;
  v_session       public.order_sessions%rowtype;
  v_order         public.orders%rowtype;
  v_paid_paise    bigint;
  v_due_paise     bigint;
  v_payment_id    uuid;
  v_existing      public.payments%rowtype;
  v_key           text;
  v_order_count   integer := 0;
  v_recorded_any  boolean := false;
  v_settled_at    timestamptz;
begin
  v_actor_id := auth.uid();
  if v_actor_id is null then
    raise exception 'Sign in with an authorized restaurant account to mark a table paid.'
      using errcode = '42501';
  end if;

  if p_method not in ('cash', 'card', 'upi', 'manual') then
    raise exception 'Unsupported manual payment method: %.', p_method
      using errcode = 'P0001';
  end if;

  -- The UPI transaction reference is optional; blank values are normalized
  -- to NULL on the payment rows below.

  select s.* into v_session
    from public.order_sessions s
    join public.restaurants r on r.id = s.restaurant_id
   where s.id = p_order_session_id
   for update of s;

  if not found then
    raise exception 'Table session not found.' using errcode = 'P0002';
  end if;

  select m.role into v_role
    from public.memberships m
   where m.restaurant_id = v_session.restaurant_id
     and m.user_id = v_actor_id;

  if not found or v_role not in ('owner', 'manager', 'cashier') then
    raise exception 'You do not have permission to settle this table.'
      using errcode = '42501';
  end if;

  if not public.restaurant_can_write(v_session.restaurant_id) then
    raise exception 'This restaurant is in read-only mode. Restore access before marking a table paid.'
      using errcode = 'P0001';
  end if;

  if v_session.status <> 'open' or v_session.closed_at is not null then
    raise exception 'This table session is already closed.' using errcode = 'P0001';
  end if;

  -- One table can have several tickets. Lock them in stable order so a
  -- concurrent counter payment cannot race the balance calculation.
  for v_order in
    select o.*
      from public.orders o
     where o.order_session_id = v_session.id
       and o.restaurant_id = v_session.restaurant_id
       and o.prep_status <> 'cancelled'
     order by o.id
     for update
  loop
    v_order_count := v_order_count + 1;
    if exists (select 1 from public.payments p
               where p.order_id = v_order.id and p.method = 'online' and p.status = 'pending') then
      raise exception 'An online payment is in progress. Resolve it before settling this table.' using errcode = 'P0001';
    end if;


    select coalesce(sum(p.amount_paise), 0)::bigint
      into v_paid_paise
      from public.payments p
     where p.order_id = v_order.id
       and p.status = 'recorded';

    v_due_paise := greatest(v_order.total_paise - v_paid_paise, 0);

    if v_due_paise > 0 then
      v_key := 'manual-session:' || p_method || ':' || v_session.id::text || ':' || v_order.id::text;

      select * into v_existing
        from public.payments p
       where p.idempotency_key = v_key;

      if found then
        if v_existing.order_id <> v_order.id
           or v_existing.amount_paise <> v_due_paise
           or v_existing.method <> p_method
           or v_existing.status <> 'recorded' then
          raise exception 'The manual settlement key conflicts with an existing payment.'
            using errcode = 'P0001';
        end if;
        v_payment_id := v_existing.id;
      else
        insert into public.payments (
          order_id, restaurant_id, method, amount_paise, status,
          provider, recorded_by, idempotency_key, upi_ref
        ) values (
          v_order.id, v_session.restaurant_id, p_method, v_due_paise, 'recorded',
          'staff_manual', v_actor_id, v_key,
case when p_method = 'upi' then nullif(regexp_replace(p_upi_ref, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '') else null end
        ) returning id into v_payment_id;

        insert into public.payment_audit_events (
          restaurant_id, order_id, payment_id, actor_id,
          event_type, method, amount_paise
        ) values (
          v_session.restaurant_id, v_order.id, v_payment_id, v_actor_id,
          'manual_marked_paid', p_method, v_due_paise
        ) on conflict (payment_id, event_type) do nothing;

        v_recorded_any := true;
      end if;
    end if;

    update public.orders
       set payment_status = 'paid',
           updated_at = statement_timestamp()
     where id = v_order.id
       and restaurant_id = v_session.restaurant_id;
  end loop;

  if v_order_count = 0 then
    raise exception 'This table has no active tickets to settle.' using errcode = 'P0001';
  end if;

  if v_recorded_any then
    v_settled_at := statement_timestamp();
    update public.order_sessions
       set paid_at = v_settled_at,
           paid_by = v_actor_id
     where id = v_session.id;
  else
    -- Idempotent retry: keep the original marker. For sessions settled through
    -- individual cashier payments, use the latest recorded ledger timestamp.
    select coalesce(
      v_session.paid_at,
      max(p.created_at),
      statement_timestamp()
    ) into v_settled_at
      from public.orders o
      left join public.payments p
        on p.order_id = o.id and p.status = 'recorded'
     where o.order_session_id = v_session.id
       and o.restaurant_id = v_session.restaurant_id
       and o.prep_status <> 'cancelled';

    update public.order_sessions
       set paid_at = coalesce(paid_at, v_settled_at),
           paid_by = coalesce(paid_by, v_actor_id)
     where id = v_session.id
     returning paid_at into v_settled_at;
  end if;

  return v_settled_at;
end;
$$;

comment on function public.mark_order_session_paid(uuid, text, text) is
  'Atomically marks an open table session paid with the stated method, derives each remaining order balance server-side, records staff and audit entries, and stores an optional UPI transaction reference when supplied.';
revoke all on function public.mark_order_session_paid(uuid, text, text) from public;
revoke all on function public.mark_order_session_paid(uuid, text, text) from anon;
revoke all on function public.mark_order_session_paid(uuid, text, text) from authenticated;
grant execute on function public.mark_order_session_paid(uuid, text, text) to authenticated;
