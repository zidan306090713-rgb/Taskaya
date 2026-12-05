-- 046: Part 4 — speed + fewer requests
--   4.2/4.4 app_home: drop `directory` (up to 1000 rows nobody reads any more) + return catalog_version
--           (the app no longer needs a separate app_meta read on first open).
-- (4.3 indexes and 4.6 laundry_orders paging are added below in their own sections.)

begin;

-- 4.2 / 4.4 app_home (from 043) without directory, + catalog_version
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
    'catalog_version', (select catalog_version from app_meta where id = 1)
  );
$function$;

commit;
