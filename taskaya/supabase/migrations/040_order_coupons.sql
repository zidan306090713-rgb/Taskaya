-- 039: coupons on orders. Discount comes off the order total; commission is on the price after discount.
alter table public.bookings add column if not exists coupon_id uuid references public.user_coupons(id) on delete set null;
alter table public.bookings add column if not exists discount_amount numeric(10,2) not null default 0;
alter table public.user_coupons add column if not exists booking_id uuid references public.bookings(id) on delete set null;
create index if not exists user_coupons_booking_idx on public.user_coupons (booking_id);

-- how much a coupon takes off a price
create or replace function public.coupon_discount(p_type text, p_value numeric, p_max numeric, p_price numeric)
returns numeric language sql immutable as $$
  select case when p_price is null or p_price <= 0 or p_value is null then 0
    else least(p_price, greatest(0,
      case when p_type = 'percent' then
        case when p_max is null then round(p_price * p_value / 100, 2)
             else least(round(p_price * p_value / 100, 2), p_max) end
      else p_value end)) end
$$;

-- BEFORE trigger (name sorts before guard + zcommission): recompute the discount on every change
create or replace function public.booking_apply_discount() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cp public.user_coupons;
  trusted boolean := auth.uid() is null
    or coalesce(current_setting('taskaya.trusted', true), '') = '1'
    or public.staff_can('bookings', true);
begin
  if tg_op = 'INSERT' then
    if not trusted then new.coupon_id := null; end if;
  elsif new.coupon_id is distinct from old.coupon_id and not trusted then
    raise exception 'USE_SET_COUPON';
  end if;
  new.discount_amount := 0;
  if new.coupon_id is not null then
    select * into cp from public.user_coupons where id = new.coupon_id;
    if found then
      new.discount_amount := public.coupon_discount(cp.coupon_type, cp.coupon_value, cp.max_discount,
                                                    coalesce(new.final_price, new.quoted_price));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_booking_discount on public.bookings;
create trigger trg_booking_discount before insert or update on public.bookings
  for each row execute function public.booking_apply_discount();

-- commission on the price AFTER discount
create or replace function public.apply_commission() returns trigger
language plpgsql security definer set search_path = public as $$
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
      price := greatest(price - coalesce(new.discount_amount, 0), 0);
      rate := coalesce(commission_rate_for(new.provider_id, new.service_id, price), 0);
      new.commission_rate := rate;
      new.commission_amount := round(price * rate / 100, 2);
      new.provider_earning := price - new.commission_amount;
    end if;
  elsif old.commission_amount is not null
     and old.status::text = 'awaiting_customer_approval'
     and new.status::text in ('confirmed','picked_up','in_progress')
     and new.quoted_price is not null
     and greatest(new.quoted_price - coalesce(new.discount_amount, 0), 0)
         is distinct from (old.commission_amount + coalesce(old.provider_earning, 0)) then
    price := greatest(new.quoted_price - coalesce(new.discount_amount, 0), 0);
    rate := coalesce(commission_rate_for(new.provider_id, new.service_id, price), 0);
    new.commission_rate := rate;
    new.commission_amount := round(price * rate / 100, 2);
    new.provider_earning := price - new.commission_amount;
  end if;
  if new.status::text = 'completed' and old.status::text is distinct from 'completed'
     and new.commission_amount is not null then
    new.final_price := coalesce(new.final_price, new.quoted_price);
    new.provider_earning := greatest(new.final_price - coalesce(new.discount_amount, 0), 0) - new.commission_amount;
  end if;
  return new;
end $$;

-- customer picks / changes / removes the coupon of an order (before the work starts)
create or replace function public.set_booking_coupon(p_booking uuid, p_coupon uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b public.bookings%rowtype; cp public.user_coupons; d numeric;
begin
  select * into b from public.bookings where id = p_booking for update;
  if not found or b.customer_id is distinct from auth.uid() then raise exception 'NOT_YOURS'; end if;
  if b.status::text not in ('pending','accepted','quotation_submitted','awaiting_customer_approval') then
    raise exception 'COUPON_LOCKED';
  end if;
  if p_coupon is not null then
    select * into cp from public.user_coupons where id = p_coupon for update;
    if not found or cp.user_id <> b.customer_id then raise exception 'COUPON_NOT_FOUND'; end if;
    if cp.status <> 'active' or cp.expires_at <= now() then raise exception 'COUPON_EXPIRED'; end if;
    if cp.booking_id is not null and cp.booking_id <> b.id then raise exception 'COUPON_IN_USE'; end if;
  end if;
  update public.user_coupons set booking_id = null where booking_id = b.id and id is distinct from p_coupon;
  if p_coupon is not null then update public.user_coupons set booking_id = b.id where id = p_coupon; end if;
  perform set_config('taskaya.trusted', '1', true);
  update public.bookings set coupon_id = p_coupon where id = b.id returning discount_amount into d;
  perform set_config('taskaya.trusted', '0', true);
  return jsonb_build_object('coupon_id', p_coupon, 'discount_amount', coalesce(d, 0));
end $$;
revoke all on function public.set_booking_coupon(uuid, uuid) from public, anon;
grant execute on function public.set_booking_coupon(uuid, uuid) to authenticated;

-- AFTER trigger: cancelled/rejected → coupon goes back; completed → coupon used
create or replace function public.booking_coupon_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.coupon_id is null or new.status is not distinct from old.status then return null; end if;
  if new.status::text in ('cancelled','rejected') then
    update public.user_coupons set booking_id = null
     where id = new.coupon_id and booking_id = new.id and status = 'active';
  elsif new.status::text = 'completed' then
    update public.user_coupons set status = 'used', used_at = now() where id = new.coupon_id;
  end if;
  return null;
end $$;
drop trigger if exists trg_booking_zcoupon on public.bookings;
create trigger trg_booking_zcoupon after update on public.bookings
  for each row execute function public.booking_coupon_status();

-- coins page: coupons held by an order are no longer listed as free
create or replace function public.coins_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d date := public.coin_today();
  s public.coin_settings;
  w public.coin_wallets;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into s from public.coin_settings where id = 1;
  select * into w from public.coin_wallets where user_id = uid;
  return jsonb_build_object(
    'today', d,
    'balance', coalesce(w.balance, 0),
    'points', coalesce(w.points, 0),
    'streak', case when w.last_claim >= d - 1 then w.streak else 0 end,
    'claimed_today', coalesce(w.last_claim = d, false),
    'daily_rewards', to_jsonb(s.daily_rewards),
    'spin_cost', s.spin_cost,
    'wheel', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'coins', coins,
               'coupon_type', coupon_type, 'coupon_value', coupon_value, 'color', color) order by sort, id), '[]'::jsonb)
             from public.coin_wheel_slices where is_active),
    'store', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'cost', cost, 'coupon_type', coupon_type,
               'coupon_value', coupon_value, 'max_discount', max_discount) order by sort, id), '[]'::jsonb)
             from public.coin_store_items where is_active),
    'coupons', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'coupon_type', coupon_type,
               'coupon_value', coupon_value, 'max_discount', max_discount, 'source', source, 'expires_at', expires_at)
               order by expires_at), '[]'::jsonb)
             from public.user_coupons
             where user_id = uid and status = 'active' and expires_at > now() and booking_id is null)
  );
end $$;

-- laundry portal: + discount_amount
create or replace function public.laundry_orders() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(r order by r.created_at desc), '[]'::json) from (
    select b.id, b.booking_number, b.status, b.details, b.scheduled_at, b.pricing_model,
           b.quoted_price, b.final_price, b.discount_amount, b.quote_note, b.quote_reject_reason, b.cancel_reason,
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
$$;
