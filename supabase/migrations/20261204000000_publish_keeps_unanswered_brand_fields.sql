-- ============================================================================
-- AutoDine — migration 20261204000000: publishing keeps brand fields the draft
-- leaves unanswered
--
-- WHAT THIS FIXES
--
-- publish_menu_brand_pair copies the approved brand draft onto restaurants so
-- the guest storefront paints the owner's name, logo, banner and theme. The
-- function already treats an unanswered NAME that way ("null = do not touch
-- restaurants.name"). The asset lookups did not: a plain `select ... into`
-- with no matching row sets the variable to NULL, so a draft that names no
-- logo asset (the normal case for a restaurant that imports a menu from a
-- photo and never uploads a logo) erased the live logo_path — and the same
-- for banner_path. Owners saw their logo disappear from the guest menu the
-- moment they published an imported menu.
--
-- The theme had the same hole from the other side: a draft carrying an empty
-- theme object (`{}`, the column default) replaced a live custom theme.
--
-- WHAT CHANGES
--
--   - restaurants.logo_path / banner_path are only replaced when the draft
--     names an asset the restaurant owns; otherwise the live paths stay.
--   - restaurants.brand_theme is only replaced when the draft carries a
--     non-empty theme; otherwise the live theme stays.
--
-- The menu half of the pair, the status flips, the publish-history snapshot
-- and the rollback payload are unchanged.
-- ============================================================================

create or replace function public.publish_menu_brand_pair(
  p_menu_id uuid,
  p_brand_profile_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_user      uuid := auth.uid();
  v_restaurant uuid;
  v_profile   public.restaurant_brand_profiles%rowtype;
  v_menu      public.menus%rowtype;
  v_prev_profile uuid;
  v_snapshot  jsonb;
  v_name      text;
  v_logo      text;
  v_banner    text;
  v_theme     jsonb;
  v_cat_ids   uuid[];
  v_item_ids  uuid[];
  v_group_ids uuid[];
begin
  if v_user is null then
    raise exception 'unauthenticated';
  end if;

  select * into v_profile
  from public.restaurant_brand_profiles
  where id = p_brand_profile_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'That brand draft does not exist.');
  end if;

  v_restaurant := v_profile.restaurant_id;

  if not public.has_restaurant_role(v_restaurant, array['owner', 'manager']) then
    return jsonb_build_object('ok', false, 'reason', 'Only an owner or manager can publish.');
  end if;

  if not public.restaurant_can_write(v_restaurant) then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Only an owner or manager can change the menu, and the trial must still be running. Nothing was published.'
    );
  end if;

  select * into v_menu from public.menus where id = p_menu_id;
  if not found or v_menu.restaurant_id <> v_restaurant then
    return jsonb_build_object('ok', false, 'reason', 'That menu is not on your account.');
  end if;

  if v_profile.status = 'published' and v_menu.is_published then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_profile.status = 'archived' then
    return jsonb_build_object('ok', false, 'reason', 'That brand draft is no longer current. Create a new draft.');
  end if;

  select id into v_prev_profile
  from public.restaurant_brand_profiles
  where restaurant_id = v_restaurant and status = 'published'
    and id <> v_profile.id
  limit 1;

  select name, logo_path, banner_path, brand_theme into v_name, v_logo, v_banner, v_theme
  from public.restaurants where id = v_restaurant;

  -- The menu half of the pair, exactly as it stands at this moment. Rollback
  -- restores these rows; see the header.
  select coalesce(array_agg(c.id), '{}') into v_cat_ids
    from public.categories c where c.menu_id = p_menu_id;
  select coalesce(array_agg(i.id), '{}') into v_item_ids
    from public.items i where i.category_id = any(v_cat_ids);
  select coalesce(array_agg(g.id), '{}') into v_group_ids
    from public.item_addon_groups g where g.item_id = any(v_item_ids);

  v_snapshot := jsonb_build_object(
    'name', v_name,
    'logo_path', v_logo,
    'banner_path', v_banner,
    'brand_theme', v_theme,
    'brand_theme_enabled', (select brand_theme_enabled from public.restaurants where id = v_restaurant),
    'brand_profile_id', v_prev_profile,
    'menu_is_published', v_menu.is_published,
    'menu_content', jsonb_build_object(
      'categories', (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.categories c where c.id = any(v_cat_ids)),
      'items', (select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) from public.items i where i.id = any(v_item_ids)),
      'item_variants', (select coalesce(jsonb_agg(to_jsonb(v)), '[]'::jsonb) from public.item_variants v where v.item_id = any(v_item_ids)),
      'item_addon_groups', (select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) from public.item_addon_groups g where g.id = any(v_group_ids)),
      'item_addons', (select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) from public.item_addons a where a.group_id = any(v_group_ids))
    )
  );

  -- Only replace an asset the draft actually names. The scalar subquery
  -- yields NULL for "no asset chosen", so coalesce keeps the live path
  -- instead of letting a no-row SELECT INTO wipe it.
  select coalesce((
    select a.path from public.restaurant_brand_assets a
    where a.id = v_profile.logo_asset_id and a.restaurant_id = v_restaurant
  ), v_logo) into v_logo;
  select coalesce((
    select a.path from public.restaurant_brand_assets a
    where a.id = v_profile.banner_asset_id and a.restaurant_id = v_restaurant
  ), v_banner) into v_banner;

  v_name  := case when v_profile.name is not null then btrim(v_profile.name) else v_name end;
  v_theme := case
    when v_profile.theme is null or v_profile.theme = '{}'::jsonb then v_theme
    else v_profile.theme
  end;

  update public.restaurants
  set name = v_name,
      logo_path = v_logo,
      banner_path = v_banner,
      brand_theme = v_theme,
      brand_theme_enabled = true,
      brand_profile_id = v_profile.id,
      updated_at = now()
  where id = v_restaurant;

  update public.menus
  set is_published = true
  where id = p_menu_id;

  update public.restaurant_brand_profiles
  set status = 'archived', updated_at = now()
  where restaurant_id = v_restaurant and status = 'published' and id <> v_profile.id;

  update public.restaurant_brand_profiles
  set status = 'published',
      menu_id = p_menu_id,
      published_at = now(),
      published_by = v_user,
      updated_at = now()
  where id = v_profile.id;

  insert into public.restaurant_publish_history
    (restaurant_id, action, menu_id, brand_profile_id, snapshot, actor)
  values
    (v_restaurant, 'publish', p_menu_id, v_profile.id, v_snapshot, v_user);

  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

comment on function public.publish_menu_brand_pair(uuid, uuid) is
  'Publishes a menu + brand draft pair. A draft that leaves a brand field unanswered keeps the live value (name, logo, banner, theme).';
