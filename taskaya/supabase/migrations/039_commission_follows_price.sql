-- 037: العمولة بتمشي مع السعر — أي عرض سعر جديد العميل يوافق عليه بيعيد حساب العمولة
-- (قبل كده كانت بتتثبت على أول سعر بس)

create or replace function public.apply_commission()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare price numeric; rate numeric;
begin
  if new.provider_id is null then return new; end if;
  if new.accepted_at is null
     and new.status::text in ('confirmed','picked_up','in_progress','ready','out_for_delivery','completed') then
    new.accepted_at := now();
  end if;
  -- أول موافقة: العمولة بتتحسب لأول مرة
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
  -- عرض سعر جديد والعميل وافق → العمولة تتحسب من جديد على السعر الجديد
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

create or replace function public.ledger_on_complete()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.provider_id is null then return null; end if;
  -- أول موافقة: سطر واحد في دفتر المغسلة
  if old.commission_amount is null and new.commission_amount is not null then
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
  -- العمولة اتغيّرت مع سعر جديد: نفس السطر بيتعدّل بالمبلغ الجديد (الرصيد = مجموع السطور)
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
  return null;
end; $function$;
