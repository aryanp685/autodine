-- ============================================================================
-- Menu visibility and tenant-link integrity
--
-- Public menu rows are public only through a published menu. The old items,
-- variants and add-on policies checked only that the restaurant was active and
-- the item was available. A direct anonymous PostgREST query could therefore
-- read dishes (and their prices/options) from draft menus, even though the
-- guest menu page itself loaded categories from published menus only.
--
-- Also keep the restaurant boundary on category -> menu and item -> category
-- links. The app checks these links, but RLS is the write boundary for direct
-- authenticated Supabase requests as well.
-- ============================================================================

-- A category is public only when its menu belongs to the same restaurant and
-- is published. menus_public supplies the active-restaurant check as well.
drop policy if exists categories_public on public.categories;
create policy categories_public on public.categories
  for select using (
    menu_id is not null
    and exists (
      select 1
      from public.menus m
      where m.id = categories.menu_id
        and m.restaurant_id = categories.restaurant_id
        and m.is_published
    )
  );

-- An available item is public only through a category on one of this same
-- restaurant's published menus. Uncategorised dishes and dishes filed under a
-- draft menu stay staff-only.
drop policy if exists items_public on public.items;
create policy items_public on public.items
  for select using (
    is_available
    and public.restaurant_is_active(items.restaurant_id)
    and exists (
      select 1
      from public.categories c
      join public.menus m
        on m.id = c.menu_id
       and m.restaurant_id = c.restaurant_id
      where c.id = items.category_id
        and c.restaurant_id = items.restaurant_id
        and m.is_published
    )
  );

-- Variants inherit public visibility from their parent dish, but only when
-- that dish is orderable from a published menu.
drop policy if exists variants_public on public.item_variants;
create policy variants_public on public.item_variants
  for select using (
    exists (
      select 1
      from public.items i
      join public.categories c
        on c.id = i.category_id
       and c.restaurant_id = i.restaurant_id
      join public.menus m
        on m.id = c.menu_id
       and m.restaurant_id = c.restaurant_id
      where i.id = item_variants.item_id
        and i.is_available
        and m.is_published
        and public.restaurant_is_active(i.restaurant_id)
    )
  );

-- Add-on headings and choices follow the same published + available rule as
-- dishes and portions; draft modifiers must not be enumerable through REST.
drop policy if exists addon_groups_public on public.item_addon_groups;
create policy addon_groups_public on public.item_addon_groups
  for select using (
    exists (
      select 1
      from public.items i
      join public.categories c
        on c.id = i.category_id
       and c.restaurant_id = i.restaurant_id
      join public.menus m
        on m.id = c.menu_id
       and m.restaurant_id = c.restaurant_id
      where i.id = item_addon_groups.item_id
        and i.is_available
        and m.is_published
        and public.restaurant_is_active(i.restaurant_id)
    )
  );

drop policy if exists addons_public on public.item_addons;
create policy addons_public on public.item_addons
  for select using (
    is_available
    and exists (
      select 1
      from public.item_addon_groups g
      join public.items i on i.id = g.item_id
      join public.categories c
        on c.id = i.category_id
       and c.restaurant_id = i.restaurant_id
      join public.menus m
        on m.id = c.menu_id
       and m.restaurant_id = c.restaurant_id
      where g.id = item_addons.group_id
        and i.is_available
        and m.is_published
        and public.restaurant_is_active(i.restaurant_id)
    )
  );

-- App server actions already validate these relationships. Mirror that check
-- at the authenticated write boundary so a forged direct PostgREST write
-- cannot attach a category to another restaurant's menu or a dish to another
-- restaurant's category. USING stays role-scoped so an owner can still repair
-- any legacy row that predates this guard.
drop policy if exists categories_manage on public.categories;
create policy categories_manage on public.categories
  for all
  using (
    public.has_restaurant_role(restaurant_id, array['owner', 'manager'])
    and public.restaurant_can_write(restaurant_id)
  )
  with check (
    public.has_restaurant_role(restaurant_id, array['owner', 'manager'])
    and public.restaurant_can_write(restaurant_id)
    and (
      menu_id is null
      or exists (
        select 1
        from public.menus m
        where m.id = categories.menu_id
          and m.restaurant_id = categories.restaurant_id
      )
    )
  );

drop policy if exists items_manage on public.items;
create policy items_manage on public.items
  for all
  using (
    public.has_restaurant_role(restaurant_id, array['owner', 'manager'])
    and public.restaurant_can_write(restaurant_id)
  )
  with check (
    public.has_restaurant_role(restaurant_id, array['owner', 'manager'])
    and public.restaurant_can_write(restaurant_id)
    and (
      category_id is null
      or exists (
        select 1
        from public.categories c
        where c.id = items.category_id
          and c.restaurant_id = items.restaurant_id
      )
    )
  );
