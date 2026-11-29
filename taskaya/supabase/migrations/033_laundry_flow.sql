begin;

alter table public.bookings
  add column if not exists accepted_at timestamptz,
  add column if not exists quote_reject_reason text;

alter table public.bookings disable trigger user;
update public.bookings b
   set accepted_at = coalesce(b.updated_at, b.created_at)
 where b.accepted_at is null
   and (b.status in ('confirmed','in_progress','completed')
        or b.commission_amount is not null
        or exists (select 1 from public.booking_status_history h
                   where h.booking_id = b.id and h.to_status in ('confirmed','in_progress','completed')));
alter table public.bookings enable trigger user;

alter table public.provider_profiles
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6),
  add column if not exists service_radius_km numeric(6,2) not null default 5 check (service_radius_km > 0),
  add column if not exists hours text,
  add column if not exists how_it_works text,
  add column if not exists price_unit text check (price_unit in ('piece','sqm')),
  add column if not exists price_from numeric(10,2) check (price_from >= 0);

create or replace function public.guard_provider_geo()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is not null and not (public.is_admin() or public.staff_can('providers', true))
     and (new.latitude is distinct from old.latitude
          or new.longitude is distinct from old.longitude
          or new.service_radius_km is distinct from old.service_radius_km) then
    raise exception 'ADMIN_ONLY_FIELDS';
  end if;
  return new;
end; $function$;
drop trigger if exists trg_provider_geo on public.provider_profiles;
create trigger trg_provider_geo before update on public.provider_profiles
  for each row execute function public.guard_provider_geo();

create or replace function public.km_between(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns numeric language sql immutable as $function$
  select case when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null else
    round((6371 * 2 * asin(least(1, sqrt(
      power(sin(radians((lat2 - lat1)::float8) / 2), 2) +
      cos(radians(lat1::float8)) * cos(radians(lat2::float8)) *
      power(sin(radians((lng2 - lng1)::float8) / 2), 2)))))::numeric, 2) end
$function$;

create or replace function public.booking_status_ar(s public.booking_status)
returns text language sql immutable as $function$
  select case s::text
    when 'pending' then 'بانتظار عرض السعر'
    when 'accepted' then 'بانتظار عرض السعر'
    when 'quotation_submitted' then 'بانتظار عرض السعر'
    when 'awaiting_customer_approval' then 'عرض سعر وصلك'
    when 'confirmed' then 'مؤكد'
    when 'picked_up' then 'تم الاستلام'
    when 'in_progress' then 'جاري التنظيف'
    when 'ready' then 'جاهز للتسليم'
    when 'out_for_delivery' then 'في الطريق إليك'
    when 'completed' then 'تم التسليم'
    when 'cancelled' then 'ملغي'
    when 'rejected' then 'مرفوض'
    else s::text end
$function$;

create or replace function public.guard_booking_update()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  actor uuid := auth.uid();
  adm boolean := public.staff_can('bookings', true);
  trusted boolean := auth.uid() is null or coalesce(current_setting('taskaya.trusted', true), '') = '1';
  ok boolean;
  price numeric;
begin
  if not trusted and (new.quoted_price is distinct from old.quoted_price
                      or new.final_price is distinct from old.final_price
                      or new.pricing_model is distinct from old.pricing_model) then
    raise exception 'PRICE_NEEDS_QUOTE';
  end if;
  if actor is not null and not adm and not trusted then
    if new.customer_id <> old.customer_id
       or new.service_id <> old.service_id
       or new.provider_id is distinct from old.provider_id
       or new.provider_service_id is distinct from old.provider_service_id
       or new.commission_rate is distinct from old.commission_rate
       or new.commission_amount is distinct from old.commission_amount
       or new.provider_earning is distinct from old.provider_earning
       or new.idempotency_key is distinct from old.idempotency_key
       or new.quote_prev_status is distinct from old.quote_prev_status
       or new.quote_prev_price is distinct from old.quote_prev_price
       or new.quote_note is distinct from old.quote_note
       or new.accepted_at is distinct from old.accepted_at
       or new.quote_reject_reason is distinct from old.quote_reject_reason then
      raise exception 'Protected booking fields cannot be changed';
    end if;
  end if;
  if new.status <> old.status then
    ok := case old.status::text
      when 'pending' then new.status::text in ('accepted','quotation_submitted','awaiting_customer_approval','rejected','cancelled')
                          or (new.status::text = 'confirmed' and old.pricing_model is distinct from 'custom_quote')
      when 'accepted' then new.status::text in ('confirmed','quotation_submitted','awaiting_customer_approval','cancelled')
      when 'quotation_submitted' then new.status::text in ('awaiting_customer_approval','cancelled')
      when 'awaiting_customer_approval' then new.status::text in ('pending','confirmed','picked_up','in_progress','quotation_submitted','cancelled')
      when 'confirmed' then new.status::text in ('picked_up','in_progress','awaiting_customer_approval','cancelled')
      when 'picked_up' then new.status::text in ('in_progress','awaiting_customer_approval','cancelled')
      when 'in_progress' then new.status::text in ('ready','completed','awaiting_customer_approval','cancelled')
      when 'ready' then new.status::text in ('out_for_delivery','completed','cancelled')
      when 'out_for_delivery' then new.status::text in ('completed','cancelled')
      else false end;
    if not ok then
      raise exception 'Invalid status transition % -> %', old.status, new.status;
    end if;
    if not trusted then
      if new.status::text = 'awaiting_customer_approval' then raise exception 'USE_SEND_QUOTE'; end if;
      if old.status::text = 'awaiting_customer_approval' and new.status::text <> 'cancelled' then raise exception 'USE_ANSWER_QUOTE'; end if;
    end if;
    if actor is not null and not adm and not trusted then
      if actor = old.customer_id then
        if new.status::text <> 'cancelled' then raise exception 'Customer cannot make this change'; end if;
        if old.status::text not in ('pending','accepted','quotation_submitted','confirmed')
           and not (old.status::text = 'awaiting_customer_approval'
                    and coalesce(old.quote_prev_status::text, 'pending') in ('pending','accepted','quotation_submitted','confirmed')) then
          raise exception 'CANCEL_NOT_ALLOWED_NOW';
        end if;
      elsif actor is distinct from old.provider_id then
        raise exception 'Not allowed';
      end if;
    end if;
    if new.status::text = 'completed' then
      price := coalesce(new.final_price, new.quoted_price);
      if price is null then raise exception 'Price is required to complete the booking'; end if;
      new.final_price := price;
    end if;
  end if;
  return new;
end; $function$;

create or replace function public.apply_commission()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare price numeric; rate numeric;
begin
  if new.provider_id is null then return new; end if;
  if new.accepted_at is null
     and new.status::text in ('confirmed','picked_up','in_progress','ready','out_for_delivery','completed') then
    new.accepted_at := now();
  end if;
  if new.commission_amount is null
     and ((old.accepted_at is null and new.accepted_at is not null)
          or (new.status::text = 'completed' and old.status::text is distinct from 'completed')) then
    price := coalesce(new.final_price, new.quoted_price);
    if price is not null then
      rate := coalesce(commission_rate_for(new.provider_id, new.service_id, price), 0);
      new.commission_rate := rate;
      new.commission_amount := round(price * rate / 100, 2);
      new.provider_earning := price - new.commission_amount;
    end if;
  end if;
  if new.status::text = 'completed' and old.status::text is distinct from 'completed'
     and new.commission_amount is not null then
    new.final_price := coalesce(new.final_price, new.quoted_price);
    new.provider_earning := new.final_price - new.commission_amount;
  end if;
  return new;
end; $function$;

create or replace function public.ledger_on_complete()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.provider_id is not null and old.commission_amount is null and new.commission_amount is not null then
    if exists (select 1 from payment_records p
               where p.booking_id = new.id and p.status = 'paid' and p.method in ('card', 'wallet')) then
      insert into provider_ledger (provider_id, booking_id, kind, amount)
      values (new.provider_id, new.id, 'online_earning', -new.provider_earning)
      on conflict do nothing;
    else
      insert into provider_ledger (provider_id, booking_id, kind, amount)
      values (new.provider_id, new.id, 'commission', new.commission_amount)
      on conflict do nothing;
    end if;
  end if;
  return null;
end; $function$;

create or replace function public.send_quote(p_booking uuid, p_price numeric, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare b bookings%rowtype;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (public.staff_can('bookings', true) or b.provider_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if p_price is null or p_price < 0 then raise exception 'BAD_PRICE'; end if;
  if b.status::text not in ('pending','accepted','quotation_submitted','confirmed','picked_up','in_progress','awaiting_customer_approval') then
    raise exception 'QUOTE_NOT_ALLOWED';
  end if;
  perform set_config('taskaya.trusted', '1', true);
  if b.provider_id is not null then
    update quotations set status = 'rejected' where booking_id = b.id and status = 'submitted';
    insert into quotations (booking_id, provider_id, price, notes)
    values (b.id, b.provider_id, p_price, nullif(trim(p_note), ''));
  end if;
  update bookings set
    quote_prev_status = case when b.status = 'awaiting_customer_approval' then b.quote_prev_status else b.status end,
    quote_prev_price  = case when b.status = 'awaiting_customer_approval' then b.quote_prev_price else b.quoted_price end,
    quote_note = nullif(trim(p_note), ''),
    quote_reject_reason = null,
    quoted_price = p_price,
    status = 'awaiting_customer_approval'
  where id = b.id;
  perform set_config('taskaya.trusted', '0', true);
end; $function$;

drop function if exists public.answer_quote(uuid, boolean);
create or replace function public.answer_quote(p_booking uuid, p_accept boolean, p_reason text default null)
returns text language plpgsql security definer set search_path to 'public' as $function$
declare
  b bookings%rowtype;
  nxt booking_status;
begin
  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (public.staff_can('bookings', true) or b.customer_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if b.status <> 'awaiting_customer_approval' then raise exception 'NO_PENDING_QUOTE'; end if;
  perform set_config('taskaya.trusted', '1', true);
  perform set_config('taskaya.quote', case when p_accept then 'accepted' else 'rejected' end, true);
  if p_accept then
    update quotations set status = 'accepted' where booking_id = b.id and status = 'submitted';
    nxt := case when b.quote_prev_status::text in ('picked_up','in_progress') then b.quote_prev_status
                else 'confirmed'::booking_status end;
    update bookings set status = nxt, quote_prev_status = null, quote_prev_price = null,
      quote_reject_reason = null
    where id = b.id;
  else
    update quotations set status = 'rejected' where booking_id = b.id and status = 'submitted';
    nxt := case when b.quote_prev_status::text in ('confirmed','picked_up','in_progress') then b.quote_prev_status
                else 'pending'::booking_status end;
    update bookings set status = nxt, quoted_price = b.quote_prev_price,
      quote_prev_status = null, quote_prev_price = null, quote_note = null,
      quote_reject_reason = nullif(trim(p_reason), '')
    where id = b.id;
  end if;
  perform set_config('taskaya.quote', '', true);
  perform set_config('taskaya.trusted', '0', true);
  return nxt::text;
end; $function$;

create or replace function public.provider_set_status(p_booking uuid, p_status booking_status, p_reason text default null)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare b bookings%rowtype;
begin
  select * into b from bookings where id = p_booking;
  if not found or b.provider_id is distinct from auth.uid() then raise exception 'NOT_YOURS'; end if;
  if p_status::text not in ('confirmed','rejected','picked_up','in_progress','ready','out_for_delivery','completed','cancelled') then
    raise exception 'BAD_STATUS';
  end if;
  if p_status::text in ('rejected','cancelled') and coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  if p_status::text = 'confirmed' and b.pricing_model = 'custom_quote' then raise exception 'NEEDS_QUOTE'; end if;
  if b.status = 'awaiting_customer_approval' and p_status::text <> 'cancelled' then raise exception 'WAITING_CUSTOMER'; end if;
  perform set_config('taskaya.trusted', '1', true);
  update bookings
     set status = p_status,
         cancel_reason = case when p_status::text in ('rejected','cancelled') then trim(p_reason) else cancel_reason end
   where id = p_booking;
end; $function$;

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

drop policy if exists profiles_select_for_provider on public.profiles;
create policy profiles_select_for_provider on public.profiles for select using (
  exists (select 1 from public.bookings b
          where b.customer_id = profiles.id
            and b.provider_id = (select auth.uid())
            and b.accepted_at is not null));
drop policy if exists addresses_provider_read on public.addresses;
create policy addresses_provider_read on public.addresses for select using (
  exists (select 1 from public.bookings b
          where b.address_id = addresses.id
            and b.provider_id = (select auth.uid())
            and b.accepted_at is not null));

create or replace function public.app_laundries(p_lat numeric default null, p_lng numeric default null)
returns json language sql stable set search_path to 'public' as $function$
  with me as (
    select case when p_lat is not null and p_lng is not null then p_lat else a.latitude end as lat,
           case when p_lat is not null and p_lng is not null then p_lng else a.longitude end as lng
    from (select 1) x
    left join lateral (
      select latitude, longitude from addresses
      where customer_id = (select auth.uid()) and latitude is not null and longitude is not null
      order by is_default desc, created_at desc limit 1
    ) a on true
  ), l as (
    select pp.*, x.ps_id, x.base_price, x.pricing_model,
           km_between(me.lat, me.lng, pp.latitude, pp.longitude) as distance_km
    from provider_profiles pp
    cross join me
    join lateral (
      select ps.id as ps_id, ps.base_price, ps.pricing_model
      from provider_services ps
      join services s on s.id = ps.service_id
      join service_subcategories sc on sc.id = s.subcategory_id
      join service_categories cat on cat.id = sc.category_id
      where ps.provider_id = pp.id and ps.is_active and ps.review_status = 'approved'
        and s.is_active and sc.is_active and cat.is_active
      order by ps.created_at limit 1
    ) x on true
    where pp.status = 'approved'
  )
  select coalesce(json_agg(json_build_object(
      'id', id, 'business_name', business_name, 'description', description,
      'logo_url', logo_url, 'cover_url', cover_url,
      'is_verified', is_verified, 'is_featured', is_featured,
      'rating_avg', rating_avg, 'rating_count', rating_count,
      'available', is_available and (away_until is null or away_until <= now()), 'away_until', away_until,
      'hours', hours, 'price_from', coalesce(price_from, base_price), 'price_unit', price_unit,
      'provider_service_id', ps_id, 'pricing_model', pricing_model,
      'distance_km', distance_km,
      'is_near', coalesce(distance_km <= service_radius_km, false)
    ) order by coalesce(distance_km <= service_radius_km, false) desc,
               rating_avg desc, rating_count desc, distance_km asc nulls last), '[]'::json)
  from l;
$function$;

create or replace function public.laundry_orders()
returns json language sql stable security definer set search_path to 'public' as $function$
  select coalesce(json_agg(r order by r.created_at desc), '[]'::json) from (
    select b.id, b.booking_number, b.status, b.details, b.scheduled_at, b.pricing_model,
           b.quoted_price, b.final_price, b.quote_note, b.quote_reject_reason, b.cancel_reason,
           b.commission_amount, b.accepted_at, b.created_at, b.updated_at,
           s.name_ar as service_name_ar, s.name_en as service_name_en,
           coalesce(nullif(c.first_name, ''), split_part(c.full_name, ' ', 1)) as customer_name,
           case when b.accepted_at is not null then c.phone end as customer_phone,
           case when b.accepted_at is not null and a.id is not null then json_build_object(
             'label', a.label, 'street', a.street, 'building', a.building, 'floor', a.floor,
             'apartment', a.apartment, 'notes', a.notes,
             'latitude', a.latitude, 'longitude', a.longitude) end as address,
           km_between(pp.latitude, pp.longitude, a.latitude, a.longitude) as distance_km
    from bookings b
    join provider_profiles pp on pp.id = b.provider_id
    left join profiles c on c.id = b.customer_id
    left join addresses a on a.id = b.address_id
    left join services s on s.id = b.service_id
    where b.provider_id = (select auth.uid())
    order by b.created_at desc
    limit 500
  ) r;
$function$;

commit;
