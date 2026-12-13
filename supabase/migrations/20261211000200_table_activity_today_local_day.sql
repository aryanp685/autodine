-- Keep the floor's "Today" counts tied to the restaurant's business day.
-- The previous aggregate returned lifetime order_count, which the Tables screen
-- labelled "Today". The latest-order timestamp remains lifetime activity; only
-- the count is scoped to the current local day.
--
-- SECURITY INVOKER is intentional: the summary must preserve the caller's
-- orders RLS, and callers pass the timezone already resolved from their own
-- restaurant membership. An invalid zone falls back to the product's documented
-- Asia/Kolkata default rather than taking the floor screen down.

drop function if exists public.table_order_activity(uuid);

create or replace function public.table_order_activity(
  p_restaurant_id uuid,
  p_timezone text
)
returns table(table_id uuid, order_count bigint, last_order_at timestamptz)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with clock as materialized (
    select
      transaction_timestamp() as as_of,
      case
        when exists (
          select 1
            from pg_catalog.pg_timezone_names z
           where z.name = nullif(btrim(p_timezone), '')
        ) then btrim(p_timezone)
        else 'Asia/Kolkata'
      end as timezone
  ), bounds as materialized (
    select
      ((as_of at time zone timezone)::date::timestamp at time zone timezone) as day_start,
      (((as_of at time zone timezone)::date + 1)::timestamp at time zone timezone) as next_day_start
    from clock
  )
  select
    o.table_id,
    count(*) filter (
      where o.placed_at >= bounds.day_start
        and o.placed_at < bounds.next_day_start
    ),
    max(o.placed_at)
  from public.orders o
  cross join bounds
  where o.restaurant_id = p_restaurant_id
    and o.table_id is not null
  group by o.table_id
$$;

revoke all on function public.table_order_activity(uuid, text) from public, anon;
grant execute on function public.table_order_activity(uuid, text) to authenticated;

comment on function public.table_order_activity(uuid, text) is
  'Aggregate the caller-visible floor activity: order_count is placed_at within the current restaurant-local day; last_order_at remains the latest order across all history.';
