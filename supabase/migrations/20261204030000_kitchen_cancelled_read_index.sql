-- The kitchen board's cancelled-ticket read
-- ---------------------------------------------------------------------------
-- `lib/db/kitchen-screen.ts` asks, on every board refresh:
--
--   select id, table_id, updated_at, placed_at from orders
--    where restaurant_id = $1 and prep_status = 'cancelled'
--      and updated_at >= $2 order by updated_at;
--
-- The open-ticket read next to it is served by `orders_restaurant_open_idx`,
-- which is partial on the same idea (restaurant + placed_at, minus the closed
-- states). This one had no index at all, so it walked every order the
-- restaurant had ever taken, once per board, per refresh -- on the busiest
-- screens in the product.
--
-- Partial on `prep_status = 'cancelled'` rather than a plain composite: the
-- predicate is constant here, the slice stays small however long the restaurant
-- trades, and `updated_at` inside it answers both the range and the sort.
--
-- Additive and forward-only. It changes no row and no query result; reverting
-- the application code leaves an unused index, which costs storage and nothing
-- else.

create index if not exists orders_restaurant_cancelled_idx
  on public.orders(restaurant_id, updated_at)
  where prep_status = 'cancelled';
