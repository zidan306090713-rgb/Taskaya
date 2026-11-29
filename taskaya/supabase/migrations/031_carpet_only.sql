-- 031: Taskaya = carpet laundries only (hide, don't delete)
update service_categories set is_active = false
where id in ('10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003');

update service_subcategories set is_active = false
where category_id = '10000000-0000-0000-0000-000000000001'
  and id <> 'af41ca7f-3655-4890-8b01-7302e2079c86';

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
        where ps.is_active and s.is_active and sc.is_active and cat.is_active
        limit 1000
      ) r
    ), '[]'::json)
  );
$function$;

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
        where ps.is_active and s.is_active and sc.is_active
          and sc.category_id = p_id and (p_sub is null or s.subcategory_id = p_sub)
      ) r
    ), '[]'::json)
  );
$function$;
