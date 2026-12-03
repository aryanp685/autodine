-- ============================================================================
-- AutoDine — migration: one label per table on a floor
--
-- The bulk add could run twice (a double submit, or two tabs adding at once)
-- and each run read the labels before the other had written: the hosted floor
-- ended up with two T1s and two T2s. A duplicate label is not cosmetic — two
-- cards print as "T1", and staff cannot say which one a guest sat at.
--
-- 1. Rename existing duplicates deterministically ("T1" stays, "T1" → "T1 (2)").
-- 2. Add a unique index so the database itself refuses the next duplicate.
--
-- Forward-only. The rename touches only label text; ids, QR codes, sessions
-- and orders are untouched, and a printed card identifies itself by its code,
-- not by the label, so no card stops working.
-- ============================================================================

with ranked as (
  select id,
         label,
         row_number() over (
           partition by restaurant_id, label
           order by created_at asc, id asc
         ) as rn
    from public.dining_tables
)
update public.dining_tables t
   set label = t.label || ' (' || ranked.rn || ')'
  from ranked
 where ranked.id = t.id
   and ranked.rn > 1;

create unique index if not exists dining_tables_floor_label
  on public.dining_tables (restaurant_id, label);

comment on index public.dining_tables_floor_label is
  'One label per floor: two cards printed as "T1" cannot be told apart at the table.';
