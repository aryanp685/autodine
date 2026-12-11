-- ============================================================================
-- AutoDine — migration 20261204080000: import idempotency and publish review guards
--
-- The previous import action claimed menus.import_id before the complete menu
-- and brand pair existed. Concurrent retries could create duplicate menus, and
-- an interrupted request could leave a key on an unpaired menu. Keep all menu
-- contents, release keys without an exact brand/menu link, then retain one
-- deterministic key per completed pair before adding the unique index.
--
-- The SECURITY DEFINER publish RPC is callable by authenticated users. Its
-- prior app action checked name confirmation and conflicts, but the RPC did
-- not; it also allowed a brand profile for one menu to be paired with another
-- menu in the same restaurant. Enforce the persisted review state and the
-- exact menu link in the database, not only in the UI.
--
-- This migration also carries forward the prior safety fix: publishing keeps
-- live logo/banner/theme values when the reviewed draft leaves them unanswered.
-- ============================================================================

-- A prior request could die after the menu insert (or fail to save the brand
-- half) and leave a partial or unpaired menu carrying the key. Such a row is
-- not a completed idempotency result: release its key so a retry can create a
-- fresh pair. The menu and its contents are left untouched for owner review.
update public.menus as menus
set import_id = null
where menus.import_id is not null
  and not exists (
    select 1
    from public.restaurant_brand_profiles as profiles
    where profiles.restaurant_id = menus.restaurant_id
      and profiles.import_id = menus.import_id
      and profiles.menu_id = menus.id
  );

-- Preserve duplicate completed menus created by earlier concurrent requests,
-- but keep the import key on only one row per restaurant. Prefer the published
-- menu, then a deterministic UUID order; no menu/category/item data is deleted.
with ranked_imports as (
  select id,
         row_number() over (
           partition by restaurant_id, import_id
           order by is_published desc, id
         ) as duplicate_number
  from public.menus
  where import_id is not null
)
update public.menus as menus
set import_id = null
from ranked_imports
where ranked_imports.id = menus.id
  and ranked_imports.duplicate_number > 1;

create unique index if not exists menus_restaurant_import_id_unique
  on public.menus (restaurant_id, import_id)
  where import_id is not null;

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

  -- Reject an unauthorized caller before taking a tenant-wide lock. The lock
  -- then serializes publish and rollback for this restaurant, so concurrent
  -- clicks cannot create duplicate history rows or snapshot stale live data.
  if not public.has_restaurant_role(v_restaurant, array['owner', 'manager']) then
    return jsonb_build_object('ok', false, 'reason', 'Only an owner or manager can publish.');
  end if;

  perform 1 from public.restaurants where id = v_restaurant for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'That restaurant is no longer available.');
  end if;

  -- Re-read and lock the reviewed profile after acquiring the restaurant lock;
  -- a concurrent publish may have changed its status while this call waited.
  select * into v_profile
  from public.restaurant_brand_profiles
  where id = p_brand_profile_id
  for update;
  if not found or v_profile.restaurant_id is distinct from v_restaurant then
    return jsonb_build_object('ok', false, 'reason', 'That brand draft does not exist.');
  end if;

  if not public.has_restaurant_role(v_restaurant, array['owner', 'manager']) then
    return jsonb_build_object('ok', false, 'reason', 'Only an owner or manager can publish.');
  end if;
  if not public.restaurant_can_write(v_restaurant) then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Only an owner or manager can change the menu, and the trial must still be running. Nothing was published.'
    );
  end if;

  select * into v_menu from public.menus where id = p_menu_id for update;
  if not found or v_menu.restaurant_id <> v_restaurant then
    return jsonb_build_object('ok', false, 'reason', 'That menu is not on your account.');
  end if;
  if v_profile.menu_id is distinct from p_menu_id then
    return jsonb_build_object('ok', false, 'reason', 'That brand draft is not linked to this menu.');
  end if;

  if v_profile.status = 'published' and v_menu.is_published then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_profile.status = 'archived' then
    return jsonb_build_object('ok', false, 'reason', 'That brand draft is no longer current. Create a new draft.');
  end if;

  -- The browser is not authoritative: read the persisted values the review
  -- screen saved. A null name is still unconfirmed; it means "leave the live
  -- name alone", not "skip the confirmation gate".
  if v_profile.source->'nameConfirmed' is distinct from 'true'::jsonb then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Confirm the restaurant name in the brand review before publishing.'
    );
  end if;
  if jsonb_typeof(v_profile.source->'conflicts') is distinct from 'array' then
    return jsonb_build_object(
      'ok', false,
      'reason', 'The brand review state is incomplete. Review the draft again before publishing.'
    );
  end if;
  if jsonb_array_length(v_profile.source->'conflicts') > 0 then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Some brand questions are still open. Answer them in the brand review, then publish.'
    );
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

-- Rollback uses the same restaurant lock before reading the newest history
-- row. A rollback racing a publish must see that publish, not restore an older
-- snapshot captured before waiting for the publish transaction to finish.
create or replace function public.rollback_last_publish(
  p_restaurant_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_user   uuid := auth.uid();
  v_last   public.restaurant_publish_history%rowtype;
  v_snap   jsonb;
  v_menu_id uuid;
  v_cat_ids  uuid[];
  v_item_ids uuid[];
  v_group_ids uuid[];
begin
  if v_user is null then
    raise exception 'unauthenticated';
  end if;

  if not public.has_restaurant_role(p_restaurant_id, array['owner', 'manager']) then
    return jsonb_build_object('ok', false, 'reason', 'Only an owner or manager can roll back.');
  end if;

  if not public.restaurant_can_write(p_restaurant_id) then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Only an owner or manager can change the menu, and the trial must still be running. Nothing was rolled back.'
    );
  end if;

  perform 1 from public.restaurants where id = p_restaurant_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'There is nothing to roll back.');
  end if;
  -- Re-check after any wait: role or write entitlement may have changed while
  -- another publish/rollback held the tenant lock.
  if not public.has_restaurant_role(p_restaurant_id, array['owner', 'manager']) then
    return jsonb_build_object('ok', false, 'reason', 'Only an owner or manager can roll back.');
  end if;
  if not public.restaurant_can_write(p_restaurant_id) then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Only an owner or manager can change the menu, and the trial must still be running. Nothing was rolled back.'
    );
  end if;

  select * into v_last
  from public.restaurant_publish_history
  where restaurant_id = p_restaurant_id
  order by created_at desc, id desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'There is nothing to roll back.');
  end if;
  if v_last.action = 'rollback' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  v_snap := v_last.snapshot;
  v_menu_id := v_last.menu_id;

  update public.restaurants
  set name = v_snap->>'name',
      logo_path = v_snap->>'logo_path',
      banner_path = v_snap->>'banner_path',
      brand_theme = (v_snap->'brand_theme'),
      brand_theme_enabled = coalesce((v_snap->>'brand_theme_enabled')::boolean, false),
      brand_profile_id = (v_snap->>'brand_profile_id')::uuid,
      updated_at = now()
  where id = p_restaurant_id;

  if v_menu_id is not null then
    update public.menus
    set is_published = coalesce((v_snap->>'menu_is_published')::boolean, false)
    where id = v_menu_id;

    if v_snap ? 'menu_content' then
      select coalesce(array_agg(c.id), '{}') into v_cat_ids
        from public.categories c where c.menu_id = v_menu_id;
      select coalesce(array_agg(i.id), '{}') into v_item_ids
        from public.items i where i.category_id = any(v_cat_ids);
      select coalesce(array_agg(g.id), '{}') into v_group_ids
        from public.item_addon_groups g where g.item_id = any(v_item_ids);

      delete from public.item_addons      where group_id = any(v_group_ids);
      delete from public.item_addon_groups where item_id = any(v_item_ids);
      delete from public.item_variants    where item_id = any(v_item_ids);
      delete from public.items            where category_id = any(v_cat_ids);
      delete from public.categories       where menu_id = v_menu_id;

      insert into public.categories
        select * from jsonb_populate_recordset(null::public.categories, v_snap->'menu_content'->'categories');
      insert into public.items
        select * from jsonb_populate_recordset(null::public.items, v_snap->'menu_content'->'items');
      insert into public.item_variants
        select * from jsonb_populate_recordset(null::public.item_variants, v_snap->'menu_content'->'item_variants');
      insert into public.item_addon_groups
        select * from jsonb_populate_recordset(null::public.item_addon_groups, v_snap->'menu_content'->'item_addon_groups');
      insert into public.item_addons
        select * from jsonb_populate_recordset(null::public.item_addons, v_snap->'menu_content'->'item_addons');
    end if;
  end if;

  if (v_snap->>'brand_profile_id') is not null then
    update public.restaurant_brand_profiles
    set status = 'published', updated_at = now()
    where id = (v_snap->>'brand_profile_id')::uuid
      and restaurant_id = p_restaurant_id;
  end if;

  update public.restaurant_brand_profiles
  set status = 'draft', updated_at = now()
  where id = v_last.brand_profile_id
    and restaurant_id = p_restaurant_id;

  insert into public.restaurant_publish_history
    (restaurant_id, action, menu_id, brand_profile_id, snapshot, actor)
  values
    (p_restaurant_id, 'rollback', v_menu_id, v_last.brand_profile_id, v_snap, v_user);

  return jsonb_build_object('ok', true, 'already', false);
end;
$$;

comment on function public.publish_menu_brand_pair(uuid, uuid) is
  'Publishes a linked menu + brand draft pair only after persisted name confirmation and conflict resolution. Unanswered logo/banner/theme values keep the live value.';
