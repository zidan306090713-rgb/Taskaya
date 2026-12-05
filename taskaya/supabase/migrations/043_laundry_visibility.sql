-- 043: one rule for "can a customer see / order this laundry service" everywhere:
--   provider status = 'approved', provider_services.is_active + review_status = 'approved',
--   services / subcategory / category all active (same as app_laundries in 033).
-- Before: app_provider listed pending-review services and services of the categories hidden in 031,
-- and prepare_booking accepted orders on them. app_home / app_category relied on RLS only.
-- app_home.directory is kept: lib/directory.ts (loadDirectory, called from catalogVersion) still reads it.

begin;

-- 1) app_provider (from 030) + filters. Suspended laundry -> profile null (app shows "not available").
create or replace function public.app_provider(p_id uuid)
returns json language sql stable set search_path to 'public' as $function$
  select json_build_object(
    'me', (select auth.uid()),
    'profile', (
      select row_to_json(x) from (
        select id, business_name, description, is_verified, is_available, rating_avg, rating_count, business_address,
               away_until, is_available and (away_until is null or away_until <= now()) as available,
               logo_url, cover_url,
               public.provider_owner_name(id) as owner_name
        from provider_profiles where id = p_id and status = 'approved'
      ) x
    ),
    'services', coalesce((
      select json_agg(x) from (
        select ps.id, ps.pricing_model, ps.base_price, ps.estimated_duration_minutes,
               json_build_object('name_ar', s.name_ar, 'name_en', s.name_en) as services
        from provider_services ps
        join services s on s.id = ps.service_id
        join service_subcategories sc on sc.id = s.subcategory_id
        join service_categories cat on cat.id = sc.category_id
        join provider_profiles pp on pp.id = ps.provider_id
        where ps.provider_id = p_id and ps.is_active and ps.review_status = 'approved'
          and pp.status = 'approved' and s.is_active and sc.is_active and cat.is_active
      ) x
    ), '[]'::json),
    'areas', coalesce((
      select json_agg(a order by a.name_en) from (select id, name_ar, name_en from service_areas) a
    ), '[]'::json),
    'addresses', coalesce((
      select json_agg(a order by a.created_at desc) from (
        select id, label, street, building, area_id, created_at
        from addresses where customer_id = (select auth.uid())
      ) a
    ), '[]'::json)
  );
$function$;

-- 2) app_home (from 031) + explicit provider/service approval
create or replace function public.app_home()
returns json language sql stable set search_path to 'public' as $function$
  select json_build_object(
    'profile', (
      select row_to_json(p) from (
        select id, full_name, first_name, phone, avatar_url
        from profiles where id = (select auth.uid())
      ) p
    ),
    'categories', coalesce((
      select json_agg(c order by c.sort_order) from (
        select id, name_ar, name_en, description_ar, description_en, icon, sort_order
        from service_categories where is_active
      ) c
    ), '[]'::json),
    'directory', coalesce((
      select json_agg(r) from (
        select
          ps.base_price,
          json_build_object(
            'id', pp.id, 'business_name', pp.business_name, 'is_verified', pp.is_verified,
            'is_featured', pp.is_featured, 'is_available', pp.is_available,
            'away_until', pp.away_until, 'available', pp.is_available and (pp.away_until is null or pp.away_until <= now()),
            'rating_avg', pp.rating_avg, 'rating_count', pp.rating_count,
            'logo_url', pp.logo_url, 'cover_url', pp.cover_url, 'description', pp.description
          ) as provider_profiles,
          json_build_object(
            'name_ar', s.name_ar, 'name_en', s.name_en,
            'service_subcategories', json_build_object(
              'name_ar', sc.name_ar, 'name_en', sc.name_en,
              'service_categories', json_build_object('name_ar', cat.name_ar, 'name_en', cat.name_en)
            )
          ) as services
        from provider_services ps
        join provider_profiles pp on pp.id = ps.provider_id
        join services s on s.id = ps.service_id
        join service_subcategories sc on sc.id = s.subcategory_id
        join service_categories cat on cat.id = sc.category_id
        where ps.is_active and ps.review_status = 'approved' and pp.status = 'approved'
          and s.is_active and sc.is_active and cat.is_active
        limit 1000
      ) r
    ), '[]'::json)
  );
$function$;

-- 3) app_category (from 031) + category active + approvals
create or replace function public.app_category(p_id uuid, p_sub uuid default null)
returns json language sql stable set search_path to 'public' as $function$
  select json_build_object(
    'category', (
      select row_to_json(x) from (
        select id, name_ar, name_en, description_ar, description_en from service_categories where id = p_id
      ) x
    ),
    'subcategories', coalesce((
      select json_agg(x order by x.sort_order) from (
        select id, category_id, name_ar, name_en, sort_order from service_subcategories
        where category_id = p_id and is_active
      ) x
    ), '[]'::json),
    'providers', coalesce((
      select json_agg(r) from (
        select
          ps.provider_id,
          ps.base_price,
          json_build_object(
            'id', pp.id, 'business_name', pp.business_name, 'is_verified', pp.is_verified,
            'is_featured', pp.is_featured, 'is_available', pp.is_available,
            'away_until', pp.away_until, 'available', pp.is_available and (pp.away_until is null or pp.away_until <= now()),
            'rating_avg', pp.rating_avg, 'rating_count', pp.rating_count,
            'logo_url', pp.logo_url, 'cover_url', pp.cover_url, 'description', pp.description
          ) as provider_profiles
        from provider_services ps
        join provider_profiles pp on pp.id = ps.provider_id
        join services s on s.id = ps.service_id
        join service_subcategories sc on sc.id = s.subcategory_id
        join service_categories cat on cat.id = sc.category_id
        where ps.is_active and ps.review_status = 'approved' and pp.status = 'approved'
          and s.is_active and sc.is_active and cat.is_active
          and sc.category_id = p_id and (p_sub is null or s.subcategory_id = p_sub)
      ) r
    ), '[]'::json)
  );
$function$;

-- 4) prepare_booking (from 002): reject orders on services the app no longer shows
create or replace function public.prepare_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare ps provider_services%rowtype;
begin
  if auth.uid() is not null and not is_admin() then
    new.customer_id := auth.uid();
  end if;
  new.status := 'pending';
  new.final_price := null;
  new.quoted_price := null;
  new.commission_rate := null;
  new.commission_amount := null;
  new.provider_earning := null;

  if new.provider_service_id is not null then
    -- 043: same filters as app_laundries (approved + active service, active catalog row)
    select x.* into ps from provider_services x
      join services s on s.id = x.service_id
      join service_subcategories sc on sc.id = s.subcategory_id
      join service_categories cat on cat.id = sc.category_id
     where x.id = new.provider_service_id and x.is_active and x.review_status = 'approved'
       and s.is_active and sc.is_active and cat.is_active;
    if not found or not is_approved_provider(ps.provider_id) then
      raise exception 'Service not available';
    end if;
    new.provider_id := ps.provider_id;
    new.service_id := ps.service_id;
    new.pricing_model := ps.pricing_model;
    new.method := 'direct';
    if ps.pricing_model = 'fixed' then new.quoted_price := ps.base_price; end if;
  else
    new.pricing_model := 'custom_quote';
    if new.provider_id is null then new.method := 'recommended'; end if;
  end if;

  if new.provider_id is not null and not is_approved_provider(new.provider_id) then
    raise exception 'Provider not available';
  end if;
  if new.address_id is not null and not exists (
    select 1 from addresses where id = new.address_id and customer_id = new.customer_id) then
    raise exception 'Invalid address';
  end if;
  return new;
end; $$;

commit;
