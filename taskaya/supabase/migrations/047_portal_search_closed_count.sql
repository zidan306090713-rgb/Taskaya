-- 047: laundry portal after paging (046)
--   1) laundry_orders_page: stats.closed_count = real total of closed orders (everything else identical to 046)
--   2) laundry_orders_search(p_q): search ALL of my orders (old ones too), same row shape, max 30:
--      booking number exact/prefix, customer first name, request details.

begin;

-- 1) laundry_orders_page (from 046) + stats.closed_count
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
      -- 047: the real number of closed orders (the "done" column header)
      'closed_count', (select count(*) from bookings
                       where provider_id = uid and status::text in ('completed', 'cancelled', 'rejected')),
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

-- 2) search
create or replace function public.laundry_orders_search(p_q text)
returns json language plpgsql stable security definer set search_path = public as $fn$
declare
  uid uuid := auth.uid();
  q text := trim(coalesce(p_q, ''));
  num text := nullif(regexp_replace(q, '[^0-9]', '', 'g'), '');
  pat text;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if char_length(q) < 2 then return '[]'::json; end if;
  -- escape LIKE wildcards in what the laundry typed
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((select json_agg(r order by r.created_at desc) from (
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
      and (
        (num is not null and (b.booking_number::text = num or b.booking_number::text like num || '%'))
        or coalesce(nullif(c.first_name, ''), split_part(c.full_name, ' ', 1)) ilike pat
        or b.details ilike pat
      )
    order by (num is not null and b.booking_number::text = num) desc, b.created_at desc
    limit 30
  ) r), '[]'::json);
end; $fn$;
revoke all on function public.laundry_orders_search(text) from public, anon;
grant execute on function public.laundry_orders_search(text) to authenticated;

commit;
