-- 046: Part 4 — speed + fewer requests
--   4.2/4.4 app_home: drop `directory` (up to 1000 rows nobody reads any more) + return catalog_version
--           (the app no longer needs a separate app_meta read on first open).
--   4.3 indexes that were missing.
-- (4.6 laundry_orders paging is added below in its own section.)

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

-- 4.3 indexes — only the ones missing after 001/004/020/037/040/042/044 (checked; no duplicates):
--   already there: bookings(provider_id, created_at desc), bookings(customer_id, created_at desc),
--   bookings(provider_id|customer_id, status), notifications(user_id, created_at desc),
--   user_coupons(user_id, status), user_coupons(booking_id), coin_ledger(user_id, created_at desc),
--   payment_submissions(provider_id, created_at desc) + pending partial, provider_ledger(provider_id, created_at desc).
-- admin lists bookings by status, newest first
create index if not exists idx_bookings_status_created on public.bookings (status, created_at desc);
-- FK bookings.coupon_id -> user_coupons (on delete set null) + coupon lookups from the order
create index if not exists idx_bookings_coupon on public.bookings (coupon_id) where coupon_id is not null;
-- admin payments tab filters by any status (approved / rejected too), newest first
create index if not exists idx_pay_sub_status_created on public.payment_submissions (status, created_at desc);
-- laundry page: latest visible reviews of one laundry (provider_reviews, 045)
create index if not exists idx_reviews_provider_visible on public.reviews (provider_id, created_at desc) where not is_hidden;
-- customer's coupon picker: active, unattached, by expiry
create index if not exists idx_user_coupons_active on public.user_coupons (user_id, expires_at) where status = 'active' and booking_id is null;

commit;
