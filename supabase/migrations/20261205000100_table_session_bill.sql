-- The sitting's running bill, for the guest who is about to add to it.
--
-- WHY THIS EXISTS
--
-- A guest orders, eats, and orders again. That second submission is a new
-- ticket in the same sitting (deliberately -- the tickets are never merged),
-- but the cart the guest sees is built in localStorage from the new items
-- alone, so the total shown before they place it leaves out everything they
-- already ordered. This read returns the sitting's already-placed lines and
-- money so the cart can show one running bill.
--
-- WHO MAY CALL IT
--
-- The same gate `current_table_session` uses: a 64-hex session token whose
-- hash matches a live, unrevoked row, on an active restaurant with the slug
-- the caller named. The token is the guest's own sitting, so one table cannot
-- read another table's bill and no order id is reachable through this door.
--
-- WHAT COUNTS
--
-- Every ticket in the sitting that is not cancelled, exactly as the counter
-- will settle it: line money from the item snapshots, subtotal/tax/total from
-- the order rows themselves. A cancelled ticket is not the guest's to pay for
-- and is left out.

create or replace function public.get_table_session_bill(
  p_slug text,
  p_session_token text
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_session_id uuid;
begin
  if p_session_token is null or p_session_token !~ '^[A-Fa-f0-9]{64}$' then
    return null;
  end if;

  select s.id into v_session_id
    from public.table_verification_sessions s
    join public.restaurants r
      on r.id = s.restaurant_id and r.is_active = true
   where s.token_hash = encode(sha256(p_session_token::bytea), 'hex')
     and s.expires_at > statement_timestamp()
     and s.revoked_at is null
     and r.slug = p_slug
   limit 1;

  if v_session_id is null then
    return null;
  end if;

  return jsonb_build_object(
    'session_id', v_session_id,
    'lines', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'order_code', o.code,
                 'name', i.name_snapshot,
                 'qty', i.qty,
                 'unit_price_paise', i.unit_price_paise,
                 'line_total_paise', i.unit_price_paise * i.qty,
                 'is_veg', i.is_veg,
                 'variant', i.variant_snapshot,
                 'addons', i.addons_snapshot
               )
               order by o.placed_at, i.sort_order
             )
        from public.orders o
        join public.order_items i on i.order_id = o.id
       where o.table_session_id = v_session_id
         and o.prep_status <> 'cancelled'
    ), '[]'::jsonb),
    'subtotal_paise', coalesce((
      select sum(o.subtotal_paise) from public.orders o
       where o.table_session_id = v_session_id and o.prep_status <> 'cancelled'
    ), 0),
    'tax_paise', coalesce((
      select sum(o.tax_paise) from public.orders o
       where o.table_session_id = v_session_id and o.prep_status <> 'cancelled'
    ), 0),
    'total_paise', coalesce((
      select sum(o.total_paise) from public.orders o
       where o.table_session_id = v_session_id and o.prep_status <> 'cancelled'
    ), 0)
  );
end;
$$;

comment on function public.get_table_session_bill(text, text) is
  'The running bill of one sitting, read with the guest''s table-session token.';

revoke all on function public.get_table_session_bill(text, text) from public;
revoke all on function public.get_table_session_bill(text, text) from anon;
revoke all on function public.get_table_session_bill(text, text) from authenticated;
grant execute on function public.get_table_session_bill(text, text) to anon;
grant execute on function public.get_table_session_bill(text, text) to authenticated;
