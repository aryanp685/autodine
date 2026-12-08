-- ============================================================================
-- KOT sync: validate the outlet timezone without scanning pg_timezone_names.
--
-- WHY: the deferred KOT trigger runs on every order commit. Its guard,
--   `select 1 from pg_timezone_names where name = v_tz`, materialises the whole
--   timezone catalogue on each call. On the disposable load run that check was
--   the single largest cost of order creation (125 -> 207 orders/s without it),
--   which pushed p95 order latency to 7.2s and starved the PostgREST pool.
--   A guarded `at time zone` conversion validates the zone at parse cost and
--   keeps the same Asia/Kolkata fallback (invalid zone raises 22023).
--
-- Behaviour is otherwise unchanged: same signature, same numbering, same
-- station split. Forward-only; replaces the function body only.
--
-- The trigger below also syncs once per order per transaction: the deferred
-- triggers fire once per inserted or updated row (the order plus every item),
-- and after the first firing at COMMIT the rows cannot change again, so later
-- firings only recompute empty deltas under the advisory lock.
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

  if v_is_cancelled then
    v_ticket_type := 'void';
  elsif v_has_prior_order_kot then
    v_ticket_type := 'modified';
  elsif v_has_prior_session_kot then
    v_ticket_type := 'addon';
  else
    v_ticket_type := 'new';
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

create or replace function public.sync_order_kots_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_fired_for text := nullif(current_setting('autodine.kot_synced_order', true), '');
begin
  if tg_table_name = 'orders' then
    v_order_id := new.id;
  elsif tg_table_name = 'order_items' then
    v_order_id := case when tg_op = 'DELETE' then old.order_id else new.order_id end;
  end if;

  if v_order_id is null or v_fired_for = v_order_id::text then
    return null;
  end if;

  perform set_config('autodine.kot_synced_order', v_order_id::text, true);
  perform public.sync_order_kots_internal(v_order_id, false);
  return null;
end;
$$;

revoke all on function public.sync_order_kots_trigger() from public, anon, authenticated, service_role;
