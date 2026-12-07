-- Kitchen sold-out switch: let the people cooking take a dish off the menu the
-- moment it runs out, and put it back when the next batch lands.
--
-- WHY A FUNCTION AND NOT A WIDER POLICY
-- items_manage names owner and manager only, so a cook had no way to 86 a dish
-- without a manager's login. Adding 'kitchen' to that policy would also hand a
-- kitchen tablet every other item write -- prices, names, photos, categories.
-- This function is SECURITY DEFINER and touches exactly one column,
-- items.is_available, so the blast radius of a kitchen device is one boolean
-- per dish. Prices and names stay owner/manager, as before.
--
-- GATES, in the order an operator can act on them
--   1. the dish must exist;
--   2. the caller must be a member of that dish's restaurant as owner, manager
--      or kitchen (cashier and anyone else refused -- a cashier settles money,
--      they do not decide what the kitchen can cook);
--   3. restaurant_can_write: a lapsed trial or plan leaves the whole workspace
--      read-only, same gate every other write path uses.
--
-- IDEMPOTENT: asking for the state a dish is already in changes nothing and
-- returns the same answer, so a double tap on a flaky tablet is harmless.

create or replace function public.set_item_sold_out(p_item uuid, p_sold_out boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_restaurant uuid;
  v_name       text;
  v_available  boolean;
begin
  if p_sold_out is null then
    raise exception 'Say whether the dish is sold out.' using errcode = '22004';
  end if;

  select i.restaurant_id, i.name
    into v_restaurant, v_name
    from public.items i
   where i.id = p_item;

  if v_restaurant is null then
    raise exception 'That dish is no longer on the menu.' using errcode = 'P0002';
  end if;

  if not public.has_restaurant_role(v_restaurant, array['owner', 'manager', 'kitchen']) then
    raise exception 'Only an owner, a manager or kitchen staff can mark a dish sold out.'
      using errcode = '42501';
  end if;

  if not public.restaurant_can_write(v_restaurant) then
    raise exception 'Your plan has ended, so the menu is read-only. Renew the plan to make changes.'
      using errcode = 'P0001';
  end if;

  update public.items
     set is_available = not p_sold_out
   where id = p_item
  returning is_available into v_available;

  return jsonb_build_object(
    'id', p_item,
    'name', v_name,
    'available', v_available
  );
end;
$$;

comment on function public.set_item_sold_out(uuid, boolean) is
  'Owner/manager/kitchen switch for items.is_available (sold-out). The only item column a kitchen member may write; every other item write stays owner/manager.';

revoke all on function public.set_item_sold_out(uuid, boolean) from public, anon;
grant execute on function public.set_item_sold_out(uuid, boolean) to authenticated;
