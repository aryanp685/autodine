-- A ticket keeps its announcement even after the kitchen accepts it
-- ---------------------------------------------------------------------------
-- WHY
--
-- `claim_kitchen_order_announcement` only claimed an order while `prep_status`
-- was still `'new'`. Every other staff path moves a ticket off `'new'` the
-- moment somebody taps it on the board, and the announcer claims on its own
-- 2-second poll (and only after the current utterance finishes -- a waiter
-- call or the previous ticket can hold the queue much longer). So a ticket
-- accepted before the claim ran was refused with `false`, no error, no retry:
-- the announcement was simply lost.
--
-- A follow-up order in the same sitting is the case that shows this in
-- service: the kitchen is already working that table and accepts the add-on
-- straight away, while the first ticket of the sitting -- the one everybody
-- waits for -- gets claimed long before anybody can touch it. That is why
-- "only the first order of a table is announced" reads as a rule.
--
-- WHAT CHANGES
--
-- Claimability is now the announcement's own state, not the kitchen's:
--   * not cancelled -- a cancelled ticket is never read out;
--   * not held -- a ticket waiting for the floor's confirmation is not a
--     ticket yet (unchanged);
--   * never `'announced'` -- one ticket, one announcement, whatever the prep
--     column says now.
-- The stale-claim recovery (a claim abandoned for two minutes) and the
-- single-claim row per order are unchanged; `record_kitchen_announcement_result`
-- needs no change, it never looked at `prep_status`.
--
-- AUTHORISATION IS UNCHANGED. A caller who is not owner/manager/kitchen of the
-- order's restaurant still gets 42501; the membership check now runs before
-- the claimability test so a stranger learns nothing about the ticket from a
-- plain `false`.

create or replace function public.claim_kitchen_order_announcement(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_restaurant_id uuid;
  v_rows integer;
begin
  if v_actor is null then
    raise exception 'Sign in to claim a kitchen announcement.' using errcode = '42501';
  end if;

  select o.restaurant_id into v_restaurant_id
    from public.orders o
   where o.id = p_order_id;
  if not found then
    return false;
  end if;

  if not exists (
    select 1
      from public.memberships m
     where m.restaurant_id = v_restaurant_id
       and m.user_id = v_actor
       and m.role in ('owner', 'manager', 'kitchen')
  ) then
    raise exception 'Only kitchen staff may claim an announcement.' using errcode = '42501';
  end if;

  perform 1
    from public.orders o
   where o.id = p_order_id
     and o.prep_status <> 'cancelled'
     and o.kitchen_announcement_status is distinct from 'announced'
     and not (o.hold_required and o.confirmed_at is null)
   for update;
  if not found then
    return false;
  end if;

  -- Stale-claim recovery: a claim held longer than 2 minutes is considered abandoned (crash/network loss)
  -- and is reclaimed here so the announcement is not lost. This mirrors the waiter-call path where
  -- announcement-events re-queues claimed>2min as pending.
  delete from public.kitchen_announcement_claims
   where order_id = p_order_id
     and claimed_at < statement_timestamp() - interval '2 minutes'
     and not exists (
       select 1 from public.orders o
        where o.id = p_order_id and o.kitchen_announcement_status = 'announced'
     );

  insert into public.kitchen_announcement_claims (order_id, restaurant_id, claimed_by)
  values (p_order_id, v_restaurant_id, v_actor)
  on conflict (order_id) do nothing;

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.claim_kitchen_order_announcement(uuid) from public, anon;
grant execute on function public.claim_kitchen_order_announcement(uuid) to authenticated;
