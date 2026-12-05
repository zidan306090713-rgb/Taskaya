-- 044: two-way rating (+ laundry wording in the "closed" booking guard)
--   Customer -> laundry: existing table public.reviews (refresh_provider_rating keeps rating_avg/count).
--   Laundry -> customer: new table public.customer_reviews. Only the laundry that rated and admins
--   can read it; the customer never sees it. Other laundries see only the average + count
--   (via laundry_orders) so they know who they're dealing with before accepting.
--   Both ways: one rating per order, only after the order is 'completed', 1..5 stars, comment <= 500.
--   Writes go through RPCs only (rate_laundry / rate_customer) so the app gets clear error codes.

begin;

-- 1) booking guard message (from 028): laundry wording
create or replace function public.guard_booking_provider_open()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.provider_id is not null and auth.uid() is not null and not public.provider_is_open(new.provider_id) then
    raise exception using errcode = 'P0001',
      message = 'المغسلة مش متاحة دلوقتي، جرّب مغسلة تانية أو ارجع بعدين',
      hint = 'PROVIDER_UNAVAILABLE';
  end if;
  return new;
end; $$;

-- 2) laundry -> customer ratings
create table if not exists public.customer_reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  provider_id uuid not null references public.provider_profiles(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 500),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_customer_reviews_customer on public.customer_reviews(customer_id) where not is_hidden;
create index if not exists idx_customer_reviews_provider on public.customer_reviews(provider_id);
alter table public.customer_reviews enable row level security;

drop policy if exists customer_reviews_read on public.customer_reviews;
create policy customer_reviews_read on public.customer_reviews for select to authenticated
  using (provider_id = (select auth.uid()) or (select is_admin()));
drop policy if exists customer_reviews_admin_update on public.customer_reviews;
create policy customer_reviews_admin_update on public.customer_reviews for update to authenticated
  using ((select is_admin())) with check ((select is_admin()));
-- no insert/delete policies: inserts only through rate_customer()

-- comment length on the old table too (the app caps it at 500)
alter table public.reviews drop constraint if exists reviews_comment_len;
alter table public.reviews add constraint reviews_comment_len
  check (comment is null or char_length(comment) <= 500) not valid;

-- 3) customer rates the laundry
create or replace function public.rate_laundry(p_booking uuid, p_rating int, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'BAD_RATING'; end if;
  select * into b from bookings where id = p_booking;
  if not found or b.customer_id <> auth.uid() then raise exception 'NOT_YOURS'; end if;
  if b.status::text <> 'completed' or b.provider_id is null then raise exception 'NOT_COMPLETED'; end if;
  if exists (select 1 from reviews where booking_id = p_booking) then raise exception 'ALREADY_RATED'; end if;
  -- prepare_review() fills customer_id / provider_id and re-checks completed + owner
  insert into reviews (booking_id, customer_id, provider_id, rating, comment)
  values (p_booking, b.customer_id, b.provider_id, p_rating, nullif(left(trim(coalesce(p_comment, '')), 500), ''));
end; $$;
revoke all on function public.rate_laundry(uuid, int, text) from public, anon;
grant execute on function public.rate_laundry(uuid, int, text) to authenticated;

-- 4) laundry rates the customer
create or replace function public.rate_customer(p_booking uuid, p_rating int, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'BAD_RATING'; end if;
  select * into b from bookings where id = p_booking;
  if not found or b.provider_id is distinct from auth.uid() then raise exception 'NOT_YOURS'; end if;
  if b.status::text <> 'completed' then raise exception 'NOT_COMPLETED'; end if;
  if exists (select 1 from customer_reviews where booking_id = p_booking) then raise exception 'ALREADY_RATED'; end if;
  insert into customer_reviews (booking_id, provider_id, customer_id, rating, comment)
  values (p_booking, b.provider_id, b.customer_id, p_rating, nullif(left(trim(coalesce(p_comment, '')), 500), ''));
end; $$;
revoke all on function public.rate_customer(uuid, int, text) from public, anon;
grant execute on function public.rate_customer(uuid, int, text) to authenticated;

-- 5) laundry_orders (from 041) + both ratings of the order + the customer's average from all laundries
create or replace function public.laundry_orders() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(r order by r.created_at desc), '[]'::json) from (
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
    where b.provider_id = (select auth.uid())
    order by b.created_at desc
    limit 500
  ) r;
$$;

commit;
