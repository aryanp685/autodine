-- ============================================================================
-- AutoDine — migration: the owner's own running order for the floor
--
-- dining_tables has always been ordered by label, which is alphabetical, not
-- the order the room is walked: T10 lands between T1 and T2, and a terrace
-- named "Patio" sorts after every T. Owners arrange the floor physically, so
-- the screen should follow that arrangement rather than an alphabet.
--
-- * sort_order: additive column, backfilled once from the current label order
--   so nobody's floor jumps on the day this ships.
-- * reorder_dining_tables: SECURITY DEFINER, derives the restaurant from the
--   rows themselves, checks owner/manager plus the write gate, and only
--   reorders tables that all belong to one restaurant. It writes positions
--   1..n in one statement, so a page reload can never show a half-applied
--   order.
--
-- Forward-only. RLS and grants are unchanged; the column is not exposed to
-- guests anywhere (public_restaurant_profile does not read this table).
-- ============================================================================

alter table public.dining_tables
  add column if not exists sort_order integer not null default 0;

-- Backfill once, in the order the screen has been showing until now. Guarded
-- on "nothing has a position yet" so re-running this file cannot shuffle a
-- floor the owner has since arranged.
update public.dining_tables t
   set sort_order = ranked.position
  from (
    select id,
           row_number() over (partition by restaurant_id order by label asc) as position
      from public.dining_tables
  ) ranked
 where ranked.id = t.id
   and not exists (
     select 1 from public.dining_tables d
      where d.restaurant_id = t.restaurant_id
        and d.sort_order <> 0
   );

create or replace function public.reorder_dining_tables(
  p_restaurant_id uuid,
  p_table_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_distinct integer;
  v_found integer;
begin
  if p_restaurant_id is null then
    raise exception 'A restaurant is required.' using errcode = '22023';
  end if;
  if p_table_ids is null or cardinality(p_table_ids) = 0 then
    raise exception 'An order is required.' using errcode = '22023';
  end if;

  if not public.has_restaurant_role(p_restaurant_id, array['owner','manager']) then
    raise exception 'You do not manage this restaurant.' using errcode = '42501';
  end if;
  if not public.restaurant_can_write(p_restaurant_id) then
    raise exception 'This restaurant is read-only right now.' using errcode = 'P0001';
  end if;

  select count(distinct x) into v_distinct from unnest(p_table_ids) as x;
  if v_distinct <> cardinality(p_table_ids) then
    raise exception 'A table appears twice in the order.' using errcode = '22023';
  end if;

  -- Every id must belong to this restaurant. A mismatch means a stale page or
  -- a forged request; either way the whole order is refused, not half applied.
  select count(*) into v_found
    from public.dining_tables
   where restaurant_id = p_restaurant_id
     and id = any(p_table_ids);
  if v_found <> cardinality(p_table_ids) then
    raise exception 'That order lists tables from another floor.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_restaurant_id::text));

  update public.dining_tables t
     set sort_order = ordered.position
    from (
      select id, ordinality::integer as position
        from unnest(p_table_ids) with ordinality as u(id, ordinality)
    ) ordered
   where t.id = ordered.id
     and t.restaurant_id = p_restaurant_id;
end;
$$;

revoke all on function public.reorder_dining_tables(uuid, uuid[]) from public;
grant execute on function public.reorder_dining_tables(uuid, uuid[]) to authenticated;

comment on function public.reorder_dining_tables(uuid, uuid[]) is
  'Set the owner''s running order 1..n for every table passed. Owner/manager only, all ids must be on that floor.';
