-- ============================================================================
-- KOT: type the slip from its own deltas, not from the order's history.
--
-- WHY: every later sync on an order that already had a KOT was typed
-- 'modified', so a second round of *new* dishes -- the common "order again"
-- path -- printed as MODIFIED KOT with no change to anything previously sent.
-- A cook reading MODIFIED looks for a quantity that moved; there is none, and
-- the new dish is easy to miss.
--
-- The type now follows what the slip asks the station to do:
--   new       nothing for this order (or sitting) has been sent yet
--   addon     only lines the station has never seen
--   modified  a line already sent has changed, or lines both added and removed
--   void      the order was cancelled, or every line on this slip is removed
--
-- Quantity changes stay 'modified' (2 -> 1 naan), matching the pinned contract
-- in lib/db/kot.integration.test.ts. Forward-only; replaces the body only.
-- ============================================================================

create or replace function public.sync_order_kots_internal(
  p_order_id uuid,
  p_skip_auto_print boolean default false
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_tz text := 'Asia/Kolkata';
  v_service_date date;
  v_table_label text;
  v_channel text;
  v_is_cancelled boolean;
  v_has_prior_order_kot boolean;
  v_has_prior_session_kot boolean := false;
  v_has_prior_line boolean := false;
  v_any_removed boolean := false;
  v_all_removed boolean := false;
  v_ticket_type text;
  v_auto_status text;
  v_stations text[];
  v_station_count integer;
  v_kot_num integer;
  v_idx integer := 0;
  v_station text;
  v_suffix text;
  v_kot_code text;
  v_ticket_id uuid;
  v_created integer := 0;
  v_deltas jsonb;
begin
  if p_order_id is null then
    return 0;
  end if;

  -- Serialize concurrent writes / multi-item inserts for the same order.
  perform pg_advisory_xact_lock(hashtext('kot_order:' || p_order_id::text));

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    return 0;
  end if;

  -- Never fire a KOT while a table sitting is awaiting staff confirmation.
  if coalesce(v_order.hold_required, false) and v_order.confirmed_at is null then
    return 0;
  end if;

  -- Keep audit signal referenced.
  if v_actor is null and v_order.restaurant_id is null then
    return 0;
  end if;

  v_is_cancelled := (v_order.prep_status = 'cancelled');

  with prior as (
    select
      kti.line_key,
      (array_agg(kti.order_item_id order by kti.created_at asc))[1] as order_item_id,
      (array_agg(kti.station_key order by kti.created_at asc))[1] as station_key,
      (array_agg(kti.name_snapshot order by kti.created_at asc))[1] as name_snapshot,
      (array_agg(kti.variant_snapshot order by kti.created_at asc))[1] as variant_snapshot,
      (jsonb_agg(to_jsonb(coalesce(kti.addons_snapshot, '{}'::text[])) order by kti.created_at asc)) -> 0 as addons_snapshot,
      (array_agg(kti.is_veg order by kti.created_at asc))[1] as is_veg,
      min(kti.sort_order) as sort_order,
      sum(kti.qty_delta)::integer as prev_qty
    from public.kitchen_ticket_items kti
    where kti.order_id = v_order.id
    group by kti.line_key
  ),
  curr as (
    select
      oi.id::text as line_key,
      oi.id as order_item_id,
      coalesce(nullif(c.kitchen_station, ''), 'kitchen') as resolved_station,
      oi.name_snapshot,
      oi.variant_snapshot,
      to_jsonb(coalesce(oi.addons_snapshot, '{}'::text[])) as addons_snapshot,
      oi.is_veg,
      oi.sort_order,
      case when v_is_cancelled then 0 else oi.qty end as curr_qty
    from public.order_items oi
    left join public.items i on i.id = oi.item_id
    left join public.categories c on c.id = i.category_id
    where oi.order_id = v_order.id
  ),
  combined as (
    select
      coalesce(c.line_key, p.line_key) as line_key,
      coalesce(c.order_item_id, p.order_item_id) as order_item_id,
      coalesce(p.station_key, c.resolved_station, 'kitchen') as station_key,
      coalesce(c.name_snapshot, p.name_snapshot) as name_snapshot,
      coalesce(c.variant_snapshot, p.variant_snapshot) as variant_snapshot,
      coalesce(c.addons_snapshot, p.addons_snapshot, '[]'::jsonb) as addons_snapshot,
      coalesce(c.is_veg, p.is_veg) as is_veg,
      coalesce(c.sort_order, p.sort_order, 0) as sort_order,
      coalesce(c.curr_qty, 0) as curr_qty,
      (coalesce(c.curr_qty, 0) - coalesce(p.prev_qty, 0))::integer as qty_delta
    from curr c
    full outer join prior p on p.line_key = c.line_key
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'line_key', line_key,
        'order_item_id', order_item_id,
        'station_key', station_key,
        'name_snapshot', name_snapshot,
        'variant_snapshot', variant_snapshot,
        'addons_snapshot', addons_snapshot,
        'is_veg', is_veg,
        'sort_order', sort_order,
        'curr_qty', curr_qty,
        'qty_delta', qty_delta
      )
      order by sort_order asc, name_snapshot asc
    ),
    '[]'::jsonb
  )
  into v_deltas
  from combined
  where qty_delta <> 0;

  if jsonb_array_length(v_deltas) = 0 then
    return 0;
  end if;

  select coalesce(nullif(r.timezone, ''), 'Asia/Kolkata')
    into v_tz
    from public.restaurants r
   where r.id = v_order.restaurant_id;

  -- Validating the zone by converting costs one parse; scanning
  -- pg_timezone_names built the whole zone list on every sync, which dominated
  -- the order-commit path. An unknown zone raises 22023 and falls back below.
  begin
    v_service_date := (statement_timestamp() at time zone v_tz)::date;
  exception when invalid_parameter_value then
    v_tz := 'Asia/Kolkata';
    v_service_date := (statement_timestamp() at time zone v_tz)::date;
  end;
  v_channel := coalesce(nullif(v_order.order_channel, ''), 'dine_in');

  if v_order.table_id is not null then
    select coalesce(nullif(btrim(t.label), ''), 'Table')
      into v_table_label
      from public.dining_tables t
     where t.id = v_order.table_id;
  end if;
  if v_table_label is null then
    v_table_label := case v_channel
      when 'delivery' then 'Delivery'
      when 'takeaway' then 'Takeaway'
      else 'Counter'
    end;
  end if;

  select exists(
    select 1 from public.kitchen_tickets kt where kt.order_id = v_order.id
  ) into v_has_prior_order_kot;

  if not v_has_prior_order_kot and v_order.order_session_id is not null then
    select exists(
      select 1
        from public.kitchen_tickets kt
       where kt.restaurant_id = v_order.restaurant_id
         and kt.order_session_id = v_order.order_session_id
         and kt.order_id <> v_order.id
    ) into v_has_prior_session_kot;
  end if;

  -- Has this station already been told about any line on this slip? That, not
  -- the mere existence of an earlier ticket, is what separates a change to a
  -- sent line from a straight add-on.
  select exists(
    select 1
      from public.kitchen_ticket_items kti
     where kti.order_id = v_order.id
       and kti.line_key in (
         select elem ->> 'line_key' from jsonb_array_elements(v_deltas) as elem
       )
  ) into v_has_prior_line;

  select
    coalesce(bool_or((elem ->> 'curr_qty')::integer = 0), false),
    coalesce(bool_and((elem ->> 'curr_qty')::integer = 0), true)
    into v_any_removed, v_all_removed
  from jsonb_array_elements(v_deltas) as elem;

  if v_is_cancelled then
    v_ticket_type := 'void';
  elsif not v_has_prior_order_kot and not v_has_prior_session_kot then
    v_ticket_type := 'new';
  elsif v_all_removed then
    v_ticket_type := 'void';
  elsif v_any_removed or v_has_prior_line then
    v_ticket_type := 'modified';
  else
    v_ticket_type := 'addon';
  end if;

  v_auto_status := case when coalesce(p_skip_auto_print, false) then 'skipped' else 'pending' end;

  select array_agg(s order by case s
    when 'kitchen' then 1
    when 'tandoor' then 2
    when 'bar' then 3
    when 'beverages' then 4
    when 'desserts' then 5
    when 'counter' then 6
    else 9
  end)
  into v_stations
  from (
    select distinct (elem ->> 'station_key') as s
    from jsonb_array_elements(v_deltas) as elem
  ) st;

  v_station_count := coalesce(array_length(v_stations, 1), 0);
  if v_station_count = 0 then
    return 0;
  end if;

  insert into public.kot_daily_counters (restaurant_id, service_date, last_number, updated_at)
  values (v_order.restaurant_id, v_service_date, 1, statement_timestamp())
  on conflict (restaurant_id, service_date) do update
    set last_number = public.kot_daily_counters.last_number + 1,
        updated_at = statement_timestamp()
  returning last_number into v_kot_num;

  foreach v_station in array v_stations loop
    v_idx := v_idx + 1;
    v_suffix := case
      when v_station_count = 1 then ''
      else chr(64 + v_idx)
    end;
    v_kot_code := 'KOT-' || lpad(v_kot_num::text, 3, '0') || v_suffix;

    insert into public.kitchen_tickets (
      restaurant_id, order_id, order_session_id, service_date,
      kot_number, split_suffix, kot_code, station_key, ticket_type,
      order_code_snapshot, table_label_snapshot, order_channel_snapshot,
      customer_note_snapshot, auto_print_status
    ) values (
      v_order.restaurant_id, v_order.id, v_order.order_session_id, v_service_date,
      v_kot_num, v_suffix, v_kot_code, v_station, v_ticket_type,
      v_order.code, v_table_label, v_channel,
      nullif(btrim(coalesce(v_order.customer_note, '')), ''),
      v_auto_status
    )
    returning id into v_ticket_id;

    insert into public.kitchen_ticket_items (
      ticket_id, order_id, restaurant_id, order_item_id, line_key,
      station_key, name_snapshot, variant_snapshot, addons_snapshot,
      is_veg, qty_delta, sort_order
    )
    select
      v_ticket_id,
      v_order.id,
      v_order.restaurant_id,
      nullif(elem ->> 'order_item_id', '')::uuid,
      elem ->> 'line_key',
      v_station,
      elem ->> 'name_snapshot',
      nullif(elem ->> 'variant_snapshot', ''),
      coalesce(
        (select array_agg(a) from jsonb_array_elements_text(coalesce(elem -> 'addons_snapshot', '[]'::jsonb)) as a),
        '{}'::text[]
      ),
      case
        when elem ->> 'is_veg' = 'true' then true
        when elem ->> 'is_veg' = 'false' then false
        else null
      end,
      (elem ->> 'qty_delta')::integer,
      coalesce((elem ->> 'sort_order')::integer, 0)
    from jsonb_array_elements(v_deltas) as elem
    where (elem ->> 'station_key') = v_station;

    v_created := v_created + 1;
  end loop;

  return v_created;
end;
$$;

revoke all on function public.sync_order_kots_internal(uuid, boolean) from public, anon, authenticated, service_role;
