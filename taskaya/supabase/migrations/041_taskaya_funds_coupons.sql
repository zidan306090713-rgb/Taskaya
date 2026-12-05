-- 041: Taskaya pays for customer coupons (decided 2026-12-05).
-- Customer pays (price - discount) in cash. Commission is on the FULL price.
-- The laundry gets the discount back from Taskaya: one ledger row kind 'coupon_credit' (negative = Taskaya owes the laundry).
-- Laundry net = price - commission, whatever the coupon.

-- 1) new ledger kind
alter table public.provider_ledger drop constraint if exists provider_ledger_kind_check;
alter table public.provider_ledger add constraint provider_ledger_kind_check
  check (kind in ('commission', 'online_earning', 'settlement', 'payout', 'adjustment', 'coupon_credit'));

-- 2) commission on the full price again (039 body)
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
  elsif old.commission_amount is not null
     and old.status::text = 'awaiting_customer_approval'
     and new.status::text in ('confirmed','picked_up','in_progress')
     and new.quoted_price is not null
     and new.quoted_price is distinct from (old.commission_amount + coalesce(old.provider_earning, 0)) then
    price := new.quoted_price;
    rate := coalesce(commission_rate_for(new.provider_id, new.service_id, price), 0);
    new.commission_rate := rate;
    new.commission_amount := round(price * rate / 100, 2);
    new.provider_earning := price - new.commission_amount;
  end if;
  if new.status::text = 'completed' and old.status::text is distinct from 'completed'
     and new.commission_amount is not null then
    new.final_price := coalesce(new.final_price, new.quoted_price);
    new.provider_earning := new.final_price - new.commission_amount;
  end if;
  return new;
end; $function$;

-- 3) ledger: commission row (as before) + coupon credit row kept in sync with the discount
create or replace function public.ledger_on_complete()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare online boolean;
begin
  if new.provider_id is null then return null; end if;
  online := exists (select 1 from payment_records p
                    where p.booking_id = new.id and p.status = 'paid' and p.method in ('card', 'wallet'));
  if old.commission_amount is null and new.commission_amount is not null then
    if online then
      insert into provider_ledger (provider_id, booking_id, kind, amount)
      values (new.provider_id, new.id, 'online_earning', -new.provider_earning)
      on conflict do nothing;
    else
      insert into provider_ledger (provider_id, booking_id, kind, amount)
      values (new.provider_id, new.id, 'commission', new.commission_amount)
      on conflict do nothing;
    end if;
  elsif old.commission_amount is not null
        and new.commission_amount is distinct from old.commission_amount then
    update provider_ledger
       set amount = new.commission_amount,
           note = format('العمولة اتعدّلت مع السعر الجديد %s ج: من %s لـ %s', new.quoted_price, old.commission_amount, new.commission_amount)
     where booking_id = new.id and kind = 'commission';
    update provider_ledger
       set amount = -new.provider_earning,
           note = format('المستحقات اتعدّلت مع السعر الجديد %s ج', new.quoted_price)
     where booking_id = new.id and kind = 'online_earning';
  end if;

  -- coupon credit (cash orders only; online_earning already pays the laundry its full earning)
  if not online and (new.discount_amount is distinct from old.discount_amount
                     or new.status is distinct from old.status
                     or new.accepted_at is distinct from old.accepted_at) then
    if new.accepted_at is not null and coalesce(new.discount_amount, 0) > 0
       and new.status::text not in ('cancelled', 'rejected') then
      insert into provider_ledger (provider_id, booking_id, kind, amount, note)
      values (new.provider_id, new.id, 'coupon_credit', -new.discount_amount,
              format('تاسكاية بتعوّضك كوبون العميل على طلب #%s', new.booking_number))
      on conflict (booking_id, kind) where booking_id is not null
      do update set amount = excluded.amount, note = excluded.note
      where provider_ledger.amount is distinct from excluded.amount;
    else
      delete from provider_ledger where booking_id = new.id and kind = 'coupon_credit';
    end if;
  end if;
  return null;
end; $function$;

-- 4) existing open orders with a coupon: commission back on the full price + coupon credit row
update public.bookings b
   set commission_amount = round(coalesce(b.final_price, b.quoted_price) * b.commission_rate / 100, 2),
       provider_earning = coalesce(b.final_price, b.quoted_price) - round(coalesce(b.final_price, b.quoted_price) * b.commission_rate / 100, 2)
 where b.accepted_at is not null and b.discount_amount > 0 and b.commission_rate is not null
   and b.status::text not in ('cancelled', 'rejected')
   and coalesce(b.final_price, b.quoted_price) is not null;

insert into public.provider_ledger (provider_id, booking_id, kind, amount, note)
select b.provider_id, b.id, 'coupon_credit', -b.discount_amount,
       format('تاسكاية بتعوّضك كوبون العميل على طلب #%s', b.booking_number)
  from public.bookings b
 where b.accepted_at is not null and b.discount_amount > 0 and b.provider_id is not null
   and b.status::text not in ('cancelled', 'rejected')
on conflict do nothing;

-- 5) laundry portal: + commission_rate + the coupon itself (so the quote form can preview the discount)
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
           km_between(pp.latitude, pp.longitude, a.latitude, a.longitude) as distance_km
    from bookings b
    join provider_profiles pp on pp.id = b.provider_id
    left join profiles c on c.id = b.customer_id
    left join addresses a on a.id = b.address_id
    left join services s on s.id = b.service_id
    left join user_coupons uc on uc.id = b.coupon_id
    where b.provider_id = (select auth.uid())
    order by b.created_at desc
    limit 500
  ) r;
$$;
