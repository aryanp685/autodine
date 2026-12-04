-- Auto-sliding custom promo banners on the guest QR menu (up to 4 slides).
--
-- Additive and forward-only. Each element inside `restaurants.promo_banners`
-- is a JSON object:
--   { "id": "<uuid>", "path": "<restaurant_id>/banner-<suffix>.<ext>",
--     "title"?: "<short headline>", "subtitle"?: "<short subline>" }
-- Objects live in the existing public-read `restaurant-assets` Storage bucket
-- under the restaurant's own `<restaurant_id>/` prefix (migration
-- 20261025001000).
--
-- Default is `[]` so every existing restaurant stays clean with zero banners
-- until its owner uploads slides in Dashboard -> Branding.

alter table public.restaurants
  add column if not exists promo_banners jsonb not null default '[]'::jsonb;

alter table public.restaurants
  drop constraint if exists restaurants_promo_banners_check;

alter table public.restaurants
  add constraint restaurants_promo_banners_check
  check (
    jsonb_typeof(promo_banners) = 'array'
    and jsonb_array_length(promo_banners) <= 4
  );

comment on column public.restaurants.promo_banners is
  'Up to 4 custom auto-sliding banner slides shown on the post-QR guest menu. Relative paths inside restaurant-assets under <restaurant_id>/. Empty array = carousel hidden.';

-- Rebuild the public storefront projection to include `promo_banners`.
-- Same drop-then-create pattern as 20261124040000_google_review_invite.sql
-- because adding a column changes the RETURNS TABLE signature (42P13).
drop function if exists public.public_restaurant_profile(text);
create or replace function public.public_restaurant_profile(p_slug text)
returns table (
  id uuid,
  slug text,
  name text,
  tagline text,
  address text,
  phone text,
  timezone text,
  tax_rate_bps integer,
  is_active boolean,
  announcement_text text,
  announcement_on boolean,
  logo_path text,
  banner_path text,
  accent text,
  brand_theme_enabled boolean,
  brand_theme jsonb,
  brand_profile_id uuid,
  google_review_url text,
  promo_banners jsonb
)
language sql
stable
security definer
set search_path = public, pg_temp
rows 1
as $$
  select r.id,
         r.slug::text,
         r.name::text,
         r.tagline::text,
         r.address::text,
         r.phone::text,
         r.timezone::text,
         r.tax_rate_bps::integer,
         r.is_active,
         r.announcement_text::text,
         r.announcement_on,
         r.logo_path::text,
         r.banner_path::text,
         r.accent::text,
         r.brand_theme_enabled,
         r.brand_theme::jsonb,
         r.brand_profile_id,
         r.google_review_url::text,
         coalesce(r.promo_banners, '[]'::jsonb)
    from public.restaurants r
   where r.slug = nullif(btrim(p_slug), '')
   limit 1;
$$;

comment on function public.public_restaurant_profile(text) is
  'Guest storefront read: one restaurant by exact slug, storefront columns only. Never plan, trial, UPI or timestamps. Not enumerable.';

revoke all on function public.public_restaurant_profile(text) from public, anon, authenticated;
grant execute on function public.public_restaurant_profile(text) to anon, authenticated, service_role;

-- Columns added after the 20261114000100 allow-list stay closed by default
-- until granted. Without this, authenticated staff reads (dashboard branding
-- and any `select *` on public.restaurants) fail with 42501 permission denied.
grant select (promo_banners) on table public.restaurants to authenticated;

-- Columns added after migration 20261114000100 stay closed until explicitly granted.
grant select (promo_banners) on table public.restaurants to authenticated;
