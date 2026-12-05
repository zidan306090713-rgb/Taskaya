-- 045: Part 3 follow-ups
--   a) app_provider returns all laundry fields (hours, how_it_works, price_unit, price_from, lat/lng — the app
--      used a second request for them) + the latest 5 visible reviews (stars, first name, date, comment).
--   b) customer's "completed" notification text ends with "قيّم المغسلة ⭐" (push text is in send-push).

begin;

-- reviews for the laundry page. security definer: reviewers' first names live in profiles (RLS-private);
-- only the first name leaves this function. Hidden reviews and non-approved laundries return [].
create or replace function public.provider_reviews(p_id uuid, p_limit int default 5)
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(r order by r.created_at desc), '[]'::json) from (
    select rv.rating, nullif(trim(rv.comment), '') as comment, rv.created_at,
           nullif(coalesce(nullif(trim(p.first_name), ''), split_part(trim(p.full_name), ' ', 1)), '') as first_name
    from reviews rv
    join provider_profiles pp on pp.id = rv.provider_id and pp.status = 'approved'
    left join profiles p on p.id = rv.customer_id
    where rv.provider_id = p_id and not rv.is_hidden
    order by rv.created_at desc
    limit least(greatest(coalesce(p_limit, 5), 1), 20)
  ) r;
$$;
revoke all on function public.provider_reviews(uuid, int) from public;
grant execute on function public.provider_reviews(uuid, int) to anon, authenticated;

-- a) app_provider (from 043) + laundry fields + reviews
create or replace function public.app_provider(p_id uuid)
returns json language sql stable set search_path to 'public' as $function$
  select json_build_object(
    'me', (select auth.uid()),
    'profile', (
      select row_to_json(x) from (
        select id, business_name, description, is_verified, is_available, rating_avg, rating_count, business_address,
               away_until, is_available and (away_until is null or away_until <= now()) as available,
               logo_url, cover_url,
               public.provider_owner_name(id) as owner_name,
               hours, how_it_works, price_unit, price_from, latitude, longitude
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
    'reviews', public.provider_reviews(p_id, 5),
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

-- b) after_booking_change (from 033): only the customer's completed text changes
create or replace function public.after_booking_change()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  actor uuid := auth.uid();
  q text := null;
  ttl text;
  bdy text;
begin
  if tg_op = 'INSERT' then
    insert into booking_status_history (booking_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, actor);
    if new.provider_id is not null then
      insert into notifications (user_id, title, body, data)
      values (new.provider_id, 'طلب جديد', 'وصلك طلب غسيل جديد، ابعت عرض السعر',
              jsonb_build_object('booking_id', new.id, 'status', new.status, 'url', '/pro/requests'));
    end if;
  elsif new.status <> old.status then
    insert into booking_status_history (booking_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, actor);
    if old.status = 'awaiting_customer_approval' then
      q := nullif(current_setting('taskaya.quote', true), '');
    end if;
    if actor is distinct from new.customer_id then
      if new.status = 'awaiting_customer_approval' then
        ttl := 'عرض سعر وصلك';
        bdy := 'المغسلة بعتتلك عرض بـ ' || coalesce(new.quoted_price::text, '-') || ' ج.م';
      else
        ttl := 'تحديث على طلبك';
        bdy := booking_status_ar(new.status);
        -- 045: بعد التسليم نفكّر العميل يقيّم
        if new.status = 'completed' then bdy := bdy || ' · قيّم المغسلة ⭐'; end if;
      end if;
      insert into notifications (user_id, title, body, data)
      values (new.customer_id, ttl, bdy,
              jsonb_build_object('booking_id', new.id, 'status', new.status, 'url', '/orders'));
    end if;
    if new.provider_id is not null and actor is distinct from new.provider_id then
      if q = 'rejected' then
        ttl := 'العميل رفض عرض السعر';
        bdy := coalesce(new.quote_reject_reason, 'تقدر تبعت عرض جديد');
      elsif q = 'accepted' then
        ttl := 'العميل وافق على العرض';
        bdy := booking_status_ar(new.status);
      else
        ttl := 'تحديث على الطلب';
        bdy := booking_status_ar(new.status);
      end if;
      insert into notifications (user_id, title, body, data)
      values (new.provider_id, ttl, bdy,
              jsonb_build_object('booking_id', new.id, 'status', new.status, 'url', '/pro/requests')
                || case when q is null then '{}'::jsonb else jsonb_build_object('quote', q) end);
    end if;
    if new.status = 'completed' then
      insert into payment_records (booking_id, amount, method, status)
      values (new.id, new.final_price, 'cash', 'pending');
    end if;
  end if;
  return null;
end; $function$;

commit;
