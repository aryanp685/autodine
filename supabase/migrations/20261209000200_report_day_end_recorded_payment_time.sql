-- Day-end collections follow when a payment was actually recorded, not when
-- an asynchronous online payment attempt was first created. Refund rows are
-- created at refund time, so their creation timestamp remains the event basis.
-- Legacy recorded payments without recorded_at fall back to created_at.
create or replace function public.report_day_end_closing(
  p_restaurant_id uuid,
  p_date date default current_date,
  p_timezone text default 'Asia/Kolkata'
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tz text;
  v_from timestamptz;
  v_to timestamptz;
begin
  if not public.has_restaurant_role(p_restaurant_id, array['owner', 'manager']) then
    raise exception 'You do not manage this restaurant.' using errcode = '42501';
  end if;
  v_tz := coalesce(nullif(p_timezone, ''), 'Asia/Kolkata');
  if not exists (select 1 from pg_timezone_names n where n.name = v_tz) then
    v_tz := 'Asia/Kolkata';
  end if;

  v_from := (p_date::timestamp at time zone v_tz);
  v_to := ((p_date + 1)::timestamp at time zone v_tz);

  return (
    with day_orders as (
      select * from public.orders o
       where o.restaurant_id = p_restaurant_id
         and o.placed_at >= v_from and o.placed_at < v_to
    ),
    day_payments as (
      select * from public.payments p
       where p.restaurant_id = p_restaurant_id
         and (
           (p.status = 'recorded'
             and coalesce(p.recorded_at, p.created_at) >= v_from
             and coalesce(p.recorded_at, p.created_at) < v_to)
           or (p.status = 'refunded'
             and p.created_at >= v_from and p.created_at < v_to)
         )
    ),
    day_invoices as (
      select * from public.restaurant_invoices i
       where i.restaurant_id = p_restaurant_id
         and i.issued_at >= v_from and i.issued_at < v_to
    )
    select jsonb_build_object(
      'business_date', p_date::text,
      'timezone', v_tz,
      'gross_sales_paise', coalesce((select sum(subtotal_paise) from day_orders where prep_status <> 'cancelled'), 0),
      'discount_paise', coalesce((select sum(discount_paise) from day_orders where prep_status <> 'cancelled'), 0),
      'charges_paise', coalesce((select sum(service_charge_paise + packaging_charge_paise + delivery_charge_paise) from day_orders where prep_status <> 'cancelled'), 0),
      'tax_paise', coalesce((select sum(tax_paise) from day_orders where prep_status <> 'cancelled'), 0),
      'net_billed_paise', coalesce((select sum(total_paise) from day_orders where prep_status <> 'cancelled'), 0),
      'cash_collected_paise', coalesce((select sum(amount_paise) filter (where status = 'recorded' and method in ('cash', 'manual')) from day_payments), 0),
      'upi_collected_paise', coalesce((select sum(amount_paise) filter (where status = 'recorded' and method = 'upi') from day_payments), 0),
      'card_collected_paise', coalesce((select sum(amount_paise) filter (where status = 'recorded' and method = 'card') from day_payments), 0),
      'other_collected_paise', coalesce((select sum(amount_paise) filter (where status = 'recorded' and method not in ('cash', 'manual', 'upi', 'card')) from day_payments), 0),
      'cash_refunded_paise', coalesce((select sum(amount_paise) filter (where status = 'refunded' and method in ('cash', 'manual')) from day_payments), 0),
      'total_refunded_paise', coalesce((select sum(amount_paise) filter (where status = 'refunded') from day_payments), 0),
      'expected_cash_drawer_paise',
        coalesce((select sum(amount_paise) filter (where status = 'recorded' and method in ('cash', 'manual')) from day_payments), 0)
        - coalesce((select sum(amount_paise) filter (where status = 'refunded' and method in ('cash', 'manual')) from day_payments), 0),
      'issued_invoices', coalesce((select count(*) filter (where status = 'issued') from day_invoices), 0),
      'voided_invoices', coalesce((select count(*) filter (where status = 'voided') from day_invoices), 0),
      'cancelled_orders', coalesce((select count(*) filter (where prep_status = 'cancelled') from day_orders), 0),
      'open_unpaid_orders', coalesce((select count(*) filter (where prep_status <> 'cancelled' and payment_status = 'pending') from day_orders), 0)
    )
  );
end;
$$;
