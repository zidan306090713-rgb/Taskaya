-- 046: Part 4 — speed + fewer requests
--   4.2/4.4 app_home: drop `directory` (up to 1000 rows nobody reads any more) + return catalog_version
--           (the app no longer needs a separate app_meta read on first open).
--   4.3 indexes that were missing.
--   4.6 laundry_orders_page(p_limit, p_before) for the portal.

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

-- 4.6 laundry portal paging: open orders always come whole (the board needs them); closed ones
-- (completed / cancelled / rejected) come p_limit at a time, newest first. Page 1 also carries the
-- dashboard numbers (month revenue + orders per day for 7 days, Cairo time) so the dashboard stays right
-- without loading the whole history. The old laundry_orders() stays as is (fallback for old clients).
create or replace function public.laundry_orders_page(p_limit int default 20, p_before timestamptz default null)
returns json language plpgsql stable security definer set search_path = public as $fn$
declare
  uid uuid := auth.uid();
  lim int := least(greatest(coalesce(p_limit, 20), 1), 100);
  ids uuid[];
  more boolean;
  res json;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select coalesce(array_agg(x.id order by x.created_at desc), '{}') into ids from (
    select id, created_at from bookings
    where provider_id = uid and status::text in ('completed', 'cancelled', 'rejected')
      and (p_before is null or created_at < p_before)
    order by created_at desc
    limit lim + 1
  ) x;
  more := coalesce(array_length(ids, 1), 0) > lim;
  if more then ids := ids[1:lim]; end if;

  select json_build_object(
    'orders', coalesce((select json_agg(r order by r.created_at desc) from (
    select b.id, b.booking_number, b.status, b.details, b.scheduled_at, b.pricing_model,
           b.quoted_price, b.final_price, b.discount_amount, b.quote_note, b.quote_reject_reason, b.cancel_reason,
           b.commission_amount, b.commission_rate, b.accepted_at, b.created_at, b.updated_at,
           uc.coupon_type, uc.coupon_value, uc.max_discount,
           s.name_ar as service_name_ar, s.name_en as service_name_en,
           coalesce(nullif(c.first_name, ''), split_part(c.full_name, ' ', 1)) as customer_name,
           case when b.accepted_at is not null then c.phone end as customer_phone,
           case when b.accepted_at is not null and a.id is not null then json_build_object(
             'label', a.label, 'street', a.street, 'building', a.building, 'floor', a.floor,
             'apartment', a.apartment, 'notes', a.notes,
             'latitude', a.latitude, 'longitude', a.longitude) end as address,
           km_between(pp.latitude, pp.longitude, a.latitude, a.longitude) as distance_km,
           rv.rating as review_rating, rv.comment as review_comment,
           cr.rating as my_rating, cr.comment as my_comment,
           ca.avg as customer_rating_avg, coalesce(ca.n, 0) as customer_rating_count
    from bookings b
    join provider_profiles pp on pp.id = b.provider_id
    left join profiles c on c.id = b.customer_id
    left join addresses a on a.id = b.address_id
    left join services s on s.id = b.service_id
    left join user_coupons uc on uc.id = b.coupon_id
    left join reviews rv on rv.booking_id = b.id and not rv.is_hidden
    left join customer_reviews cr on cr.booking_id = b.id
    left join lateral (
      select round(avg(x.rating)::numeric, 1) as avg, count(*) as n
      from customer_reviews x where x.customer_id = b.customer_id and not x.is_hidden
    ) ca on true
    where b.provider_id = uid
      and ((p_before is null and b.status::text not in ('completed', 'cancelled', 'rejected')) or b.id = any(ids))
  ) r), '[]'::json),
    'has_more', more,
    'next_before', (select min(created_at) from bookings where id = any(ids)),
    'stats', case when p_before is null then json_build_object(
      'month_revenue', (select coalesce(sum(coalesce(final_price, quoted_price)), 0) from bookings
                        where provider_id = uid and status::text = 'completed'
                          and date_trunc('month', updated_at at time zone 'Africa/Cairo') = date_trunc('month', now() at time zone 'Africa/Cairo')),
      'week', (select json_agg(coalesce(c.n, 0) order by d.day)
               from generate_series((now() at time zone 'Africa/Cairo')::date - 6, (now() at time zone 'Africa/Cairo')::date, interval '1 day') d(day)
               left join (select (created_at at time zone 'Africa/Cairo')::date as day, count(*) as n from bookings
                          where provider_id = uid and created_at >= now() - interval '8 days' group by 1) c on c.day = d.day::date)
    ) end
  ) into res;
  return res;
end; $fn$;
revoke all on function public.laundry_orders_page(int, timestamptz) from public, anon;
grant execute on function public.laundry_orders_page(int, timestamptz) to authenticated;

commit;
