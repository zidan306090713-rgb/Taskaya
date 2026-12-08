-- 056: المنشورات (2026-12-08)
-- العميل ينشر طلب (نص + عنوان + لحد 4 صور) → كل المغاسل المعتمدة تشوفه وتبعت عرض سعر
-- (تقدر تعدّله أو تسحبه طول ما المنشور مفتوح) → العميل يقبل عرض: يتعمل طلب عادي مؤكد
-- بنفس السعر (عمولة + بيانات العميل تظهر للمغسلة زي أي طلب)، وباقي العروض تترفض تلقائي.
-- المنشور بيتقفل لوحده بعد 48 ساعة (expires_at، من غير cron).
begin;

-- 0) after_booking_change لازم تكون نسخة 045 قبل ما نعدّلها
do $$
declare h text;
begin
  select md5(regexp_replace(p.prosrc, '\s', '', 'g')) into h
    from pg_proc p where p.oid = 'public.after_booking_change()'::regprocedure;
  if h is distinct from '4e09a82196f30dba2cb7e8939238be0b' then
    raise exception 'STOP_056: after_booking_change differs from 045 (md5 %), send its definition first', h;
  end if;
end $$;

-- 1) الجداول
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  post_number bigint generated always as identity,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  address_id uuid references public.addresses(id) on delete set null,
  body text not null check (char_length(body) between 5 and 1000),
  images text[] not null default '{}' check (cardinality(images) <= 4),
  status text not null default 'open' check (status in ('open', 'accepted', 'closed')),
  booking_id uuid references public.bookings(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours'
);
create index if not exists posts_customer_idx on public.posts (customer_id, created_at desc);
create index if not exists posts_open_idx on public.posts (expires_at) where status = 'open';

create table if not exists public.post_offers (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  provider_id uuid not null references public.provider_profiles(id) on delete cascade,
  price numeric(10,2) not null check (price > 0),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (post_id, provider_id)
);
create index if not exists post_offers_provider_idx on public.post_offers (provider_id, created_at desc);

-- كل الكتابة من الـ RPCs بس
alter table public.posts enable row level security;
alter table public.post_offers enable row level security;
revoke insert, update, delete on public.posts, public.post_offers from anon, authenticated;
drop policy if exists posts_own_read on public.posts;
create policy posts_own_read on public.posts for select to authenticated
  using (customer_id = (select auth.uid()));
drop policy if exists post_offers_read on public.post_offers;
create policy post_offers_read on public.post_offers for select to authenticated
  using (provider_id = (select auth.uid())
         or exists (select 1 from public.posts p where p.id = post_id and p.customer_id = (select auth.uid())));

-- 2) صور المنشورات: bucket خاص، العميل يرفع تحت <uid>/، والمغاسل المعتمدة تقرا
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posts', 'posts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists posts_upload_own on storage.objects;
create policy posts_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists posts_delete_own on storage.objects;
create policy posts_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'posts' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists posts_read on storage.objects;
create policy posts_read on storage.objects for select to authenticated
  using (bucket_id = 'posts'
         and ((storage.foldername(name))[1] = (select auth.uid())::text
              or (select public.is_approved_provider((select auth.uid())))
              or (select public.staff_can('bookings', false))));

-- 3) الإشعارات: وقت قبول العرض بنكتم إشعارات الطلب العادية (taskaya.post = '1')
create or replace function public.after_booking_change()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  actor uuid := auth.uid();
  q text := null;
  ttl text;
  bdy text;
  silent boolean := coalesce(current_setting('taskaya.post', true), '') = '1'; -- 056: accept_post_offer بيبعت إشعاراته بنفسه
begin
  if tg_op = 'INSERT' then
    insert into booking_status_history (booking_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, actor);
    if new.provider_id is not null and not silent then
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
    if actor is distinct from new.customer_id and not silent then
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
    if new.provider_id is not null and actor is distinct from new.provider_id and not silent then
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

-- 4) العميل ينشر
create or replace function public.create_post(p_body text, p_address uuid, p_images text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  imgs text[] := coalesce(p_images, '{}');
  img text;
  pid uuid;
begin
  if uid is null then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from provider_profiles where id = uid) then raise exception 'CUSTOMERS_ONLY'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 5 then raise exception 'BODY_TOO_SHORT'; end if;
  if char_length(trim(p_body)) > 1000 then raise exception 'BODY_TOO_LONG'; end if;
  if p_address is null or not exists (select 1 from addresses where id = p_address and customer_id = uid) then
    raise exception 'ADDRESS_REQUIRED';
  end if;
  if cardinality(imgs) > 4 then raise exception 'TOO_MANY_IMAGES'; end if;
  foreach img in array imgs loop
    if split_part(img, '/', 1) <> uid::text or img like '%..%' then raise exception 'BAD_IMAGE'; end if;
  end loop;
  if (select count(*) from posts where customer_id = uid and status = 'open' and expires_at > now()) >= 3 then
    raise exception 'TOO_MANY_OPEN_POSTS';
  end if;
  insert into posts (customer_id, address_id, body, images)
  values (uid, p_address, trim(p_body), imgs) returning id into pid;
  -- كل المغاسل المعتمدة تعرف إن فيه منشور جديد
  insert into notifications (user_id, title, body, data)
  select pp.id, 'منشور جديد', 'عميل نزّل طلب غسيل ومستني عروض أسعار',
         jsonb_build_object('post_id', pid, 'url', '/posts')
    from provider_profiles pp where pp.status = 'approved';
  return pid;
end $$;

-- 5) العميل يقفل منشوره
create or replace function public.close_post(p_post uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p posts%rowtype;
begin
  select * into p from posts where id = p_post for update;
  if not found or p.customer_id is distinct from auth.uid() then raise exception 'NOT_FOUND'; end if;
  if p.status <> 'open' then raise exception 'POST_CLOSED'; end if;
  update posts set status = 'closed' where id = p.id;
  insert into notifications (user_id, title, body, data)
  select o.provider_id, 'منشور اتقفل', 'العميل قفل المنشور #' || p.post_number,
         jsonb_build_object('post_id', p.id, 'url', '/posts')
    from post_offers o where o.post_id = p.id and o.status = 'pending' and p.expires_at > now();
  update post_offers set status = 'rejected', updated_at = now() where post_id = p.id and status = 'pending';
end $$;

-- 6) المغسلة تبعت عرض (أو تعدّله)
create or replace function public.send_post_offer(p_post uuid, p_price numeric, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  p posts%rowtype;
  old_status text;
  oid uuid;
  nm text;
begin
  if uid is null or not is_approved_provider(uid) then raise exception 'NOT_ALLOWED'; end if;
  if p_price is null or p_price <= 0 or p_price > 100000 then raise exception 'BAD_PRICE'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception 'NOTE_TOO_LONG'; end if;
  select * into p from posts where id = p_post for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p.status <> 'open' or p.expires_at <= now() then raise exception 'POST_CLOSED'; end if;
  select status into old_status from post_offers where post_id = p_post and provider_id = uid;
  if old_status in ('accepted', 'rejected') then raise exception 'OFFER_CLOSED'; end if;
  insert into post_offers (post_id, provider_id, price, note)
  values (p_post, uid, round(p_price, 2), nullif(trim(p_note), ''))
  on conflict (post_id, provider_id) do update
    set price = excluded.price, note = excluded.note, status = 'pending', updated_at = now()
  returning id into oid;
  select business_name into nm from provider_profiles where id = uid;
  insert into notifications (user_id, title, body, data)
  values (p.customer_id,
          case when old_status = 'pending' then 'عرض اتعدّل على منشورك' else 'عرض سعر جديد على منشورك' end,
          nm || ': ' || round(p_price, 2)::text || ' ج.م',
          jsonb_build_object('post_id', p.id, 'url', '/posts'));
  return oid;
end $$;

-- 7) المغسلة تسحب عرضها
create or replace function public.withdraw_post_offer(p_post uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update post_offers o set status = 'withdrawn', updated_at = now()
    from posts p
   where o.post_id = p_post and o.provider_id = auth.uid() and o.status = 'pending'
     and p.id = o.post_id and p.status = 'open';
  if not found then raise exception 'OFFER_CLOSED'; end if;
end $$;

-- 8) العميل يقبل عرض → طلب عادي مؤكد بسعر العرض
create or replace function public.accept_post_offer(p_offer uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  o post_offers%rowtype;
  p posts%rowtype;
  ps uuid;
  bid uuid;
  bn bigint;
begin
  select * into o from post_offers where id = p_offer;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into p from posts where id = o.post_id for update;
  if p.customer_id is distinct from uid then raise exception 'NOT_FOUND'; end if;
  if p.status <> 'open' or p.expires_at <= now() then raise exception 'POST_CLOSED'; end if;
  select * into o from post_offers where id = p_offer for update;
  if o.status <> 'pending' then raise exception 'OFFER_NOT_AVAILABLE'; end if;

  -- خدمة السجاد بتاعة المغسلة (نفس فلاتر prepare_booking)
  select x.id into ps from provider_services x
    join services s on s.id = x.service_id
    join service_subcategories sc on sc.id = s.subcategory_id
    join service_categories cat on cat.id = sc.category_id
   where x.provider_id = o.provider_id and x.is_active and x.review_status = 'approved'
     and s.is_active and sc.is_active and cat.is_active
   order by x.created_at limit 1;
  if ps is null then raise exception 'LAUNDRY_UNAVAILABLE'; end if;

  perform set_config('taskaya.post', '1', true);
  insert into bookings (customer_id, provider_service_id, address_id, details, scheduled_at, idempotency_key)
  values (uid, ps, p.address_id, p.body, now(), 'post:' || p.id)
  returning id, booking_number into bid, bn;

  perform set_config('taskaya.trusted', '1', true);
  insert into quotations (booking_id, provider_id, price, notes, status)
  values (bid, o.provider_id, o.price, o.note, 'accepted');
  update bookings set quoted_price = o.price, quote_note = o.note, status = 'awaiting_customer_approval' where id = bid;
  update bookings set status = 'confirmed', quote_prev_status = null, quote_prev_price = null where id = bid;
  perform set_config('taskaya.trusted', '0', true);
  perform set_config('taskaya.post', '', true);

  update posts set status = 'accepted', booking_id = bid where id = p.id;
  update post_offers set status = case when id = o.id then 'accepted' else 'rejected' end, updated_at = now()
   where post_id = p.id and status = 'pending';

  insert into notifications (user_id, title, body, data)
  values (o.provider_id, 'عرضك اتقبل 🎉',
          'المنشور #' || p.post_number || ' بقى طلب #' || bn || '، بيانات العميل ظهرتلك',
          jsonb_build_object('booking_id', bid, 'status', 'confirmed', 'url', '/pro/requests'));
  insert into notifications (user_id, title, body, data)
  select r.provider_id, 'العميل اختار عرض تاني', 'شكرًا على عرضك على المنشور #' || p.post_number,
         jsonb_build_object('post_id', p.id, 'url', '/posts')
    from post_offers r where r.post_id = p.id and r.status = 'rejected' and r.updated_at = now();
  return bid;
end $$;

-- 9) شاشة العميل: منشوراتي + العروض
create or replace function public.my_posts()
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
    select p.id, p.post_number, p.body, p.images, p.created_at, p.expires_at, p.booking_id,
           case when p.status = 'open' and p.expires_at <= now() then 'expired' else p.status end as status,
           sa.name_ar as area_ar, sa.name_en as area_en, a.label as address_label,
           (select coalesce(json_agg(json_build_object(
                     'id', o.id, 'price', o.price, 'note', o.note, 'status', o.status, 'at', o.updated_at,
                     'provider_id', pp.id, 'name', pp.business_name, 'logo', pp.logo_url,
                     'rating', pp.rating_avg, 'rating_count', pp.rating_count,
                     'km', km_between(a.latitude, a.longitude, pp.latitude, pp.longitude))
                   order by (o.status = 'accepted') desc, o.price), '[]'::json)
              from post_offers o join provider_profiles pp on pp.id = o.provider_id
             where o.post_id = p.id and o.status <> 'withdrawn') as offers
      from posts p
      left join addresses a on a.id = p.address_id
      left join service_areas sa on sa.id = a.area_id
     where p.customer_id = auth.uid() and p.created_at > now() - interval '60 days'
     order by p.created_at desc
     limit 30
  ) x;
$$;

-- 10) شاشة المغسلة: المنشورات المفتوحة + اللي بعتت عليها عرض (من غير أي بيانات تعرّف العميل)
create or replace function public.laundry_posts()
returns json language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not is_approved_provider(uid) then raise exception 'NOT_ALLOWED'; end if;
  return (select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
    select p.id, p.post_number, p.body, p.images, p.created_at, p.expires_at,
           case when p.status = 'open' and p.expires_at <= now() then 'expired' else p.status end as status,
           sa.name_ar as area,
           km_between(a.latitude, a.longitude, me.latitude, me.longitude) as km,
           (select count(*) from post_offers c where c.post_id = p.id and c.status = 'pending') as offers_count,
           (select json_build_object('id', o.id, 'price', o.price, 'note', o.note, 'status', o.status)
              from post_offers o where o.post_id = p.id and o.provider_id = uid) as my_offer
      from posts p
      join provider_profiles me on me.id = uid
      left join addresses a on a.id = p.address_id
      left join service_areas sa on sa.id = a.area_id
     where (p.status = 'open' and p.expires_at > now())
        or (p.created_at > now() - interval '14 days'
            and exists (select 1 from post_offers o where o.post_id = p.id and o.provider_id = uid))
     order by p.created_at desc
     limit 100
  ) x);
end $$;

revoke execute on function public.create_post(text, uuid, text[]), public.close_post(uuid),
  public.send_post_offer(uuid, numeric, text), public.withdraw_post_offer(uuid),
  public.accept_post_offer(uuid), public.my_posts(), public.laundry_posts() from public, anon;
grant execute on function public.create_post(text, uuid, text[]), public.close_post(uuid),
  public.send_post_offer(uuid, numeric, text), public.withdraw_post_offer(uuid),
  public.accept_post_offer(uuid), public.my_posts(), public.laundry_posts() to authenticated;

commit;
