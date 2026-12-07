-- ============================================================================
-- Station-Split Kitchen Order Tickets (KOT) — Digital Ledger + Print Tracking
-- ============================================================================
-- 1. public.categories: add `kitchen_station` ('kitchen' | 'tandoor' | 'bar' |
--    'beverages' | 'desserts' | 'counter', default 'kitchen').
-- 2. public.restaurant_printers: allow role 'kitchen', add optional
--    `station_key` routing and `auto_print_kot` flag, update
--    `upsert_restaurant_printer` (drop old 12-arg signature so no overload stays).
-- 3. public.kot_daily_counters: internal per-restaurant local-date sequence
--    (reset at restaurant midnight). No client access.
-- 4. public.kitchen_tickets: immutable station-split KOT headers (`KOT-001`,
--    or `KOT-014A`/`KOT-014B` when one order splits across multiple stations).
--    Zero price, tax, or payment columns.
-- 5. public.kitchen_ticket_items: append-only item-delta lines (`qty_delta`
--    positive for new/add-on/increment, negative for decrement/remove/void).
-- 6. public.kitchen_ticket_prints: append-only print/reprint audit log.
-- 7. Deferred constraint triggers on `orders` and `order_items` run
--    `sync_order_kots_internal` at transaction commit:
--      - Skips held tables (`hold_required = true and confirmed_at is null`)
--      - Emits `new` (first ticket in sitting), `addon` (repeat round on same
--        `order_session_id`), `modified` (qty delta after ticket issued), and
--        `void` (cancellation after ticket issued)
-- 8. Authenticated RPCs for owner / manager / cashier / waiter (excludes
--    kitchen role so `/kitchen` remains strictly screen-first):
--      - `ensure_order_kots(uuid)`
--      - `claim_kot_auto_print(uuid)`
--      - `record_kot_print(uuid, text, boolean, uuid, text, text)`

-- ------------------------------------------------------------------ categories

alter table public.categories
  add column if not exists kitchen_station text not null default 'kitchen'
    check (kitchen_station in ('kitchen', 'tandoor', 'bar', 'beverages', 'desserts', 'counter'));

grant select (kitchen_station), insert (kitchen_station), update (kitchen_station)
  on table public.categories to authenticated;

-- --------------------------------------------------------- restaurant_printers

alter table public.restaurant_printers
  drop constraint if exists restaurant_printers_role_check;

alter table public.restaurant_printers
  add constraint restaurant_printers_role_check
    check (role in ('counter', 'office', 'bar', 'kitchen', 'other'));

alter table public.restaurant_printers
  add column if not exists station_key text
    check (
      station_key is null
      or station_key in ('kitchen', 'tandoor', 'bar', 'beverages', 'desserts', 'counter')
    ),
  add column if not exists auto_print_kot boolean not null default false;

grant select (station_key, auto_print_kot) on table public.restaurant_printers to authenticated;

drop policy if exists restaurant_printers_staff_read on public.restaurant_printers;
create policy restaurant_printers_staff_read on public.restaurant_printers
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner', 'manager', 'cashier', 'waiter']));

drop function if exists public.upsert_restaurant_printer(uuid, uuid, text, text, text, text, text, text, text, integer, boolean, boolean);

create or replace function public.upsert_restaurant_printer(
  p_restaurant_id uuid,
  p_printer_id uuid default null,
  p_name text default null,
  p_role text default 'counter',
  p_printer_type text default 'thermal',
  p_connection_type text default 'windows_bridge',
  p_paper_width text default '80mm',
  p_bridge_printer_name text default null,
  p_network_host text default null,
  p_network_port integer default null,
  p_is_default boolean default false,
  p_auto_print_on_close boolean default false,
  p_station_key text default null,
  p_auto_print_kot boolean default false
) returns public.restaurant_printers
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_role text := lower(btrim(coalesce(p_role, 'counter')));
  v_type text := lower(btrim(coalesce(p_printer_type, 'thermal')));
  v_conn text := lower(btrim(coalesce(p_connection_type, 'windows_bridge')));
  v_width text := lower(btrim(coalesce(p_paper_width, '80mm')));
  v_bridge_name text := nullif(btrim(coalesce(p_bridge_printer_name, '')), '');
  v_host text := nullif(btrim(coalesce(p_network_host, '')), '');
  v_port integer := p_network_port;
  v_station text := nullif(lower(btrim(coalesce(p_station_key, ''))), '');
  v_row public.restaurant_printers%rowtype;
begin
  if v_actor is null then
    raise exception 'Sign in with an owner or manager account to manage printers.' using errcode = '42501';
  end if;
  if not public.has_restaurant_role(p_restaurant_id, array['owner', 'manager']) then
    raise exception 'Only an owner or manager can configure printers.' using errcode = '42501';
  end if;
  if not public.restaurant_can_write(p_restaurant_id) then
    raise exception 'This restaurant is in read-only mode. Restore access before updating devices.' using errcode = 'P0001';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'Printer name must be between 2 and 60 characters.' using errcode = '22023';
  end if;
  if v_role not in ('counter', 'office', 'bar', 'kitchen', 'other') then
    raise exception 'Invalid printer role.' using errcode = '22023';
  end if;
  if v_type not in ('thermal', 'a4') then
    raise exception 'Invalid printer type.' using errcode = '22023';
  end if;
  if v_conn not in ('windows_bridge', 'network_tcp', 'browser_os') then
    raise exception 'Invalid printer connection type.' using errcode = '22023';
  end if;
  if v_width not in ('58mm', '80mm', 'a4') then
    raise exception 'Paper width must be 58mm, 80mm, or a4.' using errcode = '22023';
  end if;
  if v_station is not null and v_station not in ('kitchen', 'tandoor', 'bar', 'beverages', 'desserts', 'counter') then
    raise exception 'Invalid KOT station.' using errcode = '22023';
  end if;
  if v_conn = 'network_tcp' and v_host is null then
    raise exception 'Enter the LAN IP or hostname for a network printer.' using errcode = '22023';
  end if;
  if v_conn = 'network_tcp' and v_port is null then
    v_port := 9100;
  end if;

  if coalesce(p_is_default, false) then
    update public.restaurant_printers
       set is_default = false,
           updated_at = statement_timestamp()
     where restaurant_id = p_restaurant_id
       and printer_type = v_type
       and is_default = true
       and (p_printer_id is null or id <> p_printer_id);
  end if;

  if p_printer_id is not null then
    update public.restaurant_printers
       set name = v_name,
           role = v_role,
           printer_type = v_type,
           connection_type = v_conn,
           paper_width = v_width,
           bridge_printer_name = v_bridge_name,
           network_host = v_host,
           network_port = v_port,
           is_default = coalesce(p_is_default, false),
           auto_print_on_close = coalesce(p_auto_print_on_close, false),
           station_key = v_station,
           auto_print_kot = coalesce(p_auto_print_kot, false),
           updated_at = statement_timestamp()
     where id = p_printer_id
       and restaurant_id = p_restaurant_id
    returning * into v_row;
    if not found then
      raise exception 'Printer not found for this restaurant.' using errcode = 'P0002';
    end if;
  else
    insert into public.restaurant_printers (
      restaurant_id, name, role, printer_type, connection_type, paper_width,
      bridge_printer_name, network_host, network_port, is_default,
      auto_print_on_close, station_key, auto_print_kot
    ) values (
      p_restaurant_id, v_name, v_role, v_type, v_conn, v_width,
      v_bridge_name, v_host, v_port, coalesce(p_is_default, false),
      coalesce(p_auto_print_on_close, false), v_station, coalesce(p_auto_print_kot, false)
    )
    on conflict (restaurant_id, name) do update
      set role = excluded.role,
          printer_type = excluded.printer_type,
          connection_type = excluded.connection_type,
          paper_width = excluded.paper_width,
          bridge_printer_name = excluded.bridge_printer_name,
          network_host = excluded.network_host,
          network_port = excluded.network_port,
          is_default = excluded.is_default,
          auto_print_on_close = excluded.auto_print_on_close,
          station_key = excluded.station_key,
          auto_print_kot = excluded.auto_print_kot,
          updated_at = statement_timestamp()
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

revoke all on function public.upsert_restaurant_printer(uuid, uuid, text, text, text, text, text, text, text, integer, boolean, boolean, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.upsert_restaurant_printer(uuid, uuid, text, text, text, text, text, text, text, integer, boolean, boolean, text, boolean) to authenticated;

-- ---------------------------------------------------------- kot_daily_counters

create table if not exists public.kot_daily_counters (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  service_date date not null,
  last_number integer not null default 0 check (last_number >= 0),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (restaurant_id, service_date)
);

alter table public.kot_daily_counters enable row level security;
revoke all on table public.kot_daily_counters from anon, authenticated, service_role;

-- ------------------------------------------------------------- kitchen_tickets

create table if not exists public.kitchen_tickets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  order_session_id uuid,
  service_date date not null,
  kot_number integer not null check (kot_number > 0),
  split_suffix text not null default '' check (char_length(split_suffix) <= 2),
  kot_code text not null check (char_length(btrim(kot_code)) between 4 and 24),
  station_key text not null default 'kitchen'
    check (station_key in ('kitchen', 'tandoor', 'bar', 'beverages', 'desserts', 'counter')),
  ticket_type text not null default 'new'
    check (ticket_type in ('new', 'addon', 'modified', 'void')),
  order_code_snapshot text not null,
  table_label_snapshot text not null,
  order_channel_snapshot text not null default 'dine_in',
  customer_note_snapshot text,
  print_count integer not null default 0 check (print_count >= 0),
  last_printed_at timestamptz,
  last_printed_by uuid,
  last_printer_name text,
  auto_print_status text not null default 'pending'
    check (auto_print_status in ('pending', 'claimed', 'printed', 'failed', 'skipped')),
  auto_print_claimed_at timestamptz,
  auto_print_claimed_by uuid,
  auto_print_error text,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  constraint kitchen_tickets_daily_seq_unique unique (restaurant_id, service_date, kot_number, split_suffix)
);

create index if not exists kitchen_tickets_restaurant_created_idx
  on public.kitchen_tickets (restaurant_id, created_at desc);

create index if not exists kitchen_tickets_order_idx
  on public.kitchen_tickets (order_id, created_at asc);

create index if not exists kitchen_tickets_session_idx
  on public.kitchen_tickets (restaurant_id, order_session_id)
  where order_session_id is not null;

create index if not exists kitchen_tickets_autoprint_pending_idx
  on public.kitchen_tickets (restaurant_id, created_at asc)
  where auto_print_status in ('pending', 'claimed');

alter table public.kitchen_tickets enable row level security;
revoke all on table public.kitchen_tickets from anon, authenticated, service_role;

drop policy if exists kitchen_tickets_staff_read on public.kitchen_tickets;
create policy kitchen_tickets_staff_read on public.kitchen_tickets
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner', 'manager', 'cashier', 'waiter']));

grant select on table public.kitchen_tickets to authenticated;

-- -------------------------------------------------------- kitchen_ticket_items

create table if not exists public.kitchen_ticket_items (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.kitchen_tickets(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_item_id uuid,
  line_key text not null,
  station_key text not null default 'kitchen'
    check (station_key in ('kitchen', 'tandoor', 'bar', 'beverages', 'desserts', 'counter')),
  name_snapshot text not null,
  variant_snapshot text,
  addons_snapshot text[] not null default '{}',
  is_veg boolean,
  qty_delta integer not null check (qty_delta <> 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default statement_timestamp()
);

create index if not exists kitchen_ticket_items_ticket_idx
  on public.kitchen_ticket_items (ticket_id, sort_order asc, created_at asc);

create index if not exists kitchen_ticket_items_order_idx
  on public.kitchen_ticket_items (order_id, line_key);

alter table public.kitchen_ticket_items enable row level security;
revoke all on table public.kitchen_ticket_items from anon, authenticated, service_role;

drop policy if exists kitchen_ticket_items_staff_read on public.kitchen_ticket_items;
create policy kitchen_ticket_items_staff_read on public.kitchen_ticket_items
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner', 'manager', 'cashier', 'waiter']));

grant select on table public.kitchen_ticket_items to authenticated;

-- ------------------------------------------------------- kitchen_ticket_prints

create table if not exists public.kitchen_ticket_prints (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.kitchen_tickets(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  copy_number integer not null check (copy_number > 0),
  is_reprint boolean not null default false,
  channel text not null check (channel in ('bridge_auto', 'bridge_manual', 'browser')),
  printer_id uuid references public.restaurant_printers(id) on delete set null,
  printer_name text,
  status text not null check (status in ('printed', 'failed')),
  error text,
  printed_by uuid,
  created_at timestamptz not null default statement_timestamp()
);

create index if not exists kitchen_ticket_prints_ticket_idx
  on public.kitchen_ticket_prints (ticket_id, created_at desc);

alter table public.kitchen_ticket_prints enable row level security;
revoke all on table public.kitchen_ticket_prints from anon, authenticated, service_role;

drop policy if exists kitchen_ticket_prints_staff_read on public.kitchen_ticket_prints;
create policy kitchen_ticket_prints_staff_read on public.kitchen_ticket_prints
  for select to authenticated
  using (public.has_restaurant_role(restaurant_id, array['owner', 'manager', 'cashier', 'waiter']));

grant select on table public.kitchen_ticket_prints to authenticated;

-- ----------------------------------------------------- append-only line guards

create or replace function public.prevent_kot_child_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if tg_op = 'DELETE' and not exists (
    select 1 from public.kitchen_tickets kt where kt.id = old.ticket_id
  ) then
    return old;
  end if;
  if v_actor is null and current_user <> 'postgres' then
    raise exception 'KOT history is append-only.' using errcode = '42501';
  end if;
  raise exception 'KOT history rows are immutable and cannot be changed or deleted.' using errcode = '42501';
end;
$$;

revoke all on function public.prevent_kot_child_mutation() from public, anon, authenticated, service_role;

drop trigger if exists kitchen_ticket_items_immutable on public.kitchen_ticket_items;
create trigger kitchen_ticket_items_immutable
  before update or delete on public.kitchen_ticket_items
  for each row execute function public.prevent_kot_child_mutation();

drop trigger if exists kitchen_ticket_prints_immutable on public.kitchen_ticket_prints;
create trigger kitchen_ticket_prints_immutable
  before update or delete on public.kitchen_ticket_prints
  for each row execute function public.prevent_kot_child_mutation();

-- ---------------------------------------------------- internal KOT delta sync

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

  if not exists (select 1 from pg_timezone_names n where n.name = v_tz) then
    v_tz := 'Asia/Kolkata';
  end if;

  v_service_date := (statement_timestamp() at time zone v_tz)::date;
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

revoke all on function public.sync_order_kots_internal(uuid, boolean) from public, anon, authenticated, service_role;

create or replace function public.sync_order_kots_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_order_id uuid;
begin
  if tg_table_name = 'orders' then
    v_order_id := new.id;
  elsif tg_table_name = 'order_items' then
    v_order_id := case when tg_op = 'DELETE' then old.order_id else new.order_id end;
  end if;

  if v_order_id is not null and (v_actor is not null or v_actor is null) then
    perform public.sync_order_kots_internal(v_order_id, false);
  end if;
  return null;
end;
$$;

revoke all on function public.sync_order_kots_trigger() from public, anon, authenticated, service_role;

drop trigger if exists orders_sync_kots_deferred on public.orders;
create constraint trigger orders_sync_kots_deferred
  after insert or update of confirmed_at, prep_status, hold_required on public.orders
  deferrable initially deferred
  for each row execute function public.sync_order_kots_trigger();

drop trigger if exists order_items_sync_kots_deferred on public.order_items;
create constraint trigger order_items_sync_kots_deferred
  after insert or update of qty or delete on public.order_items
  deferrable initially deferred
  for each row execute function public.sync_order_kots_trigger();

-- ---------------------------------------------------------- authenticated RPCs

create or replace function public.ensure_order_kots(
  p_order_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_order public.orders%rowtype;
  v_skip_auto boolean;
  v_created integer;
begin
  if v_actor is null then
    raise exception 'Sign in to access KOT tickets.' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;

  if not public.has_restaurant_role(v_order.restaurant_id, array['owner', 'manager', 'cashier', 'waiter']) then
    raise exception 'You do not have permission to generate KOT tickets.' using errcode = '42501';
  end if;

  -- Historical orders backfilled lazily must not fire silent auto-print.
  v_skip_auto := v_order.placed_at < (statement_timestamp() - interval '15 minutes');
  v_created := public.sync_order_kots_internal(v_order.id, v_skip_auto);

  return jsonb_build_object(
    'order_id', v_order.id,
    'created', v_created
  );
end;
$$;

revoke all on function public.ensure_order_kots(uuid) from public, anon, authenticated, service_role;
grant execute on function public.ensure_order_kots(uuid) to authenticated;

create or replace function public.claim_kot_auto_print(
  p_ticket_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_ticket public.kitchen_tickets%rowtype;
  v_now timestamptz := statement_timestamp();
begin
  if v_actor is null then
    raise exception 'Sign in to print KOT tickets.' using errcode = '42501';
  end if;

  select * into v_ticket from public.kitchen_tickets where id = p_ticket_id for update;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'not_found');
  end if;

  if not public.has_restaurant_role(v_ticket.restaurant_id, array['owner', 'manager', 'cashier', 'waiter']) then
    raise exception 'You do not have permission to print KOT tickets.' using errcode = '42501';
  end if;

  if v_ticket.print_count > 0 or v_ticket.auto_print_status in ('printed', 'skipped') then
    return jsonb_build_object('claimed', false, 'reason', 'already_printed');
  end if;

  if v_ticket.created_at < (v_now - interval '15 minutes') then
    update public.kitchen_tickets
       set auto_print_status = 'skipped',
           updated_at = v_now
     where id = v_ticket.id;
    return jsonb_build_object('claimed', false, 'reason', 'expired');
  end if;

  if v_ticket.auto_print_status = 'claimed'
     and v_ticket.auto_print_claimed_at is not null
     and v_ticket.auto_print_claimed_at > (v_now - interval '2 minutes') then
    return jsonb_build_object('claimed', false, 'reason', 'already_claimed');
  end if;

  update public.kitchen_tickets
     set auto_print_status = 'claimed',
         auto_print_claimed_at = v_now,
         auto_print_claimed_by = v_actor,
         updated_at = v_now
   where id = v_ticket.id;

  return jsonb_build_object(
    'claimed', true,
    'ticket_id', v_ticket.id,
    'copy_number', v_ticket.print_count + 1
  );
end;
$$;

revoke all on function public.claim_kot_auto_print(uuid) from public, anon, authenticated, service_role;
grant execute on function public.claim_kot_auto_print(uuid) to authenticated;

create or replace function public.record_kot_print(
  p_ticket_id uuid,
  p_channel text,
  p_ok boolean,
  p_printer_id uuid default null,
  p_printer_name text default null,
  p_error text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_ticket public.kitchen_tickets%rowtype;
  v_channel text := lower(btrim(coalesce(p_channel, 'browser')));
  v_printer_name text := nullif(left(btrim(coalesce(p_printer_name, '')), 80), '');
  v_error text := nullif(left(btrim(coalesce(p_error, '')), 240), '');
  v_printer_id uuid := null;
  v_now timestamptz := statement_timestamp();
  v_next_copy integer;
  v_is_reprint boolean;
begin
  if v_actor is null then
    raise exception 'Sign in to record KOT printing.' using errcode = '42501';
  end if;
  if v_channel not in ('bridge_auto', 'bridge_manual', 'browser') then
    raise exception 'Invalid KOT print channel.' using errcode = '22023';
  end if;

  select * into v_ticket from public.kitchen_tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'KOT ticket not found.' using errcode = 'P0002';
  end if;

  if not public.has_restaurant_role(v_ticket.restaurant_id, array['owner', 'manager', 'cashier', 'waiter']) then
    raise exception 'You do not have permission to record KOT printing.' using errcode = '42501';
  end if;

  if p_printer_id is not null then
    select rp.id, coalesce(v_printer_name, rp.name)
      into v_printer_id, v_printer_name
      from public.restaurant_printers rp
     where rp.id = p_printer_id
       and rp.restaurant_id = v_ticket.restaurant_id;
  end if;

  if coalesce(p_ok, false) then
    v_next_copy := v_ticket.print_count + 1;
    v_is_reprint := v_next_copy > 1;

    insert into public.kitchen_ticket_prints (
      ticket_id, restaurant_id, copy_number, is_reprint, channel,
      printer_id, printer_name, status, error, printed_by
    ) values (
      v_ticket.id, v_ticket.restaurant_id, v_next_copy, v_is_reprint, v_channel,
      v_printer_id, v_printer_name, 'printed', null, v_actor
    );

    update public.kitchen_tickets
       set print_count = v_next_copy,
           last_printed_at = v_now,
           last_printed_by = v_actor,
           last_printer_name = coalesce(v_printer_name, last_printer_name),
           auto_print_status = 'printed',
           auto_print_error = null,
           updated_at = v_now
     where id = v_ticket.id;

    return jsonb_build_object(
      'ticket_id', v_ticket.id,
      'print_count', v_next_copy,
      'is_reprint', v_is_reprint,
      'auto_print_status', 'printed'
    );
  else
    v_next_copy := v_ticket.print_count + 1;
    v_is_reprint := v_ticket.print_count > 0;

    insert into public.kitchen_ticket_prints (
      ticket_id, restaurant_id, copy_number, is_reprint, channel,
      printer_id, printer_name, status, error, printed_by
    ) values (
      v_ticket.id, v_ticket.restaurant_id, v_next_copy, v_is_reprint, v_channel,
      v_printer_id, v_printer_name, 'failed', coalesce(v_error, 'Printer failed'), v_actor
    );

    update public.kitchen_tickets
       set auto_print_status = case when print_count > 0 then 'printed' else 'failed' end,
           auto_print_error = coalesce(v_error, 'Printer failed'),
           updated_at = v_now
     where id = v_ticket.id;

    return jsonb_build_object(
      'ticket_id', v_ticket.id,
      'print_count', v_ticket.print_count,
      'is_reprint', v_is_reprint,
      'auto_print_status', case when v_ticket.print_count > 0 then 'printed' else 'failed' end
    );
  end if;
end;
$$;

revoke all on function public.record_kot_print(uuid, text, boolean, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.record_kot_print(uuid, text, boolean, uuid, text, text) to authenticated;
