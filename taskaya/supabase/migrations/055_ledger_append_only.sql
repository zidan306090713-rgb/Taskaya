-- 055 (audit #6 + #7, 2026-12-06)
-- #6 provider_ledger is APPEND-ONLY: no UPDATE / DELETE / TRUNCATE. A price change, coupon change or
--    cancel adds a correcting (delta) row dated now, so a past week's numbers never change again.
--    Balance = sum(amount) as before. The unique (booking_id, kind) index is dropped (many rows per order now).
-- #7 admin_weekly_settlement: separate columns: settled (laundry paid us), paid_out (we paid the laundry),
--    online_earning. week_net = commission + coupon_credit + online_earning + adjustments - settled + paid_out.
--    `paid` kept (= settlement + payout, signed) so the deployed admin keeps working.

-- 0) safety: stop here if any OTHER function still edits/deletes ledger rows or upserts on (booking_id, kind)
do $$
declare bad text;
begin
  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname not in ('ledger_on_complete', 'ledger_on_cancel')
    and (p.prosrc ~* 'update\s+(public\.)?provider_ledger'
         or p.prosrc ~* 'delete\s+from\s+(public\.)?provider_ledger'
         or p.prosrc ~* 'on\s+conflict\s*\(\s*booking_id\s*,\s*kind');
  if bad is not null then
    raise exception 'STOP_055: these functions still edit the ledger: %', bad;
  end if;
end $$;

-- 1) many rows per (order, kind) from now on
drop index if exists public.uq_ledger_booking_kind;
create index if not exists idx_ledger_booking_kind on public.provider_ledger(booking_id, kind) where booking_id is not null;

-- 2) helper: add ONE delta row so sum(amount) for (order, kind) = target. Idempotent (nothing if already equal).
create or replace function public.ledger_sync(p_provider uuid, p_booking uuid, p_kind text, p_target numeric, p_note text)
returns void language plpgsql security definer set search_path to 'public' as $function$
declare cur numeric; d numeric;
begin
  select coalesce(sum(amount), 0) into cur from provider_ledger where booking_id = p_booking and kind = p_kind;
  d := round(coalesce(p_target, 0) - cur, 2);
  if d <> 0 then
    insert into provider_ledger (provider_id, booking_id, kind, amount, note)
    values (p_provider, p_booking, p_kind, d, p_note);
  end if;
end; $function$;
revoke execute on function public.ledger_sync(uuid, uuid, text, numeric, text) from public, anon, authenticated;

-- 3) bookings → ledger (same rules as 041, but corrections are new rows, never edits)
create or replace function public.ledger_on_complete()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare online boolean; tgt numeric; price numeric;
begin
  if new.provider_id is null then return null; end if;
  price := coalesce(new.final_price, new.quoted_price);

  -- cancelled / rejected: commission is reversed by ledger_on_cancel (051); coupon credit goes back to 0
  if new.status::text in ('cancelled', 'rejected') then
    if new.status is distinct from old.status then
      perform ledger_sync(new.provider_id, new.id, 'coupon_credit', 0,
                          format('الطلب #%s اتلغى: تعويض الكوبون اتشال', new.booking_number));
    end if;
    return null;
  end if;

  online := exists (select 1 from payment_records p
                    where p.booking_id = new.id and p.status = 'paid' and p.method in ('card', 'wallet'));

  if new.commission_amount is not null
     and (old.commission_amount is distinct from new.commission_amount
          or old.provider_earning is distinct from new.provider_earning) then
    if online then
      perform ledger_sync(new.provider_id, new.id, 'online_earning', -new.provider_earning,
        case when old.commission_amount is not null
             then format('المستحقات اتعدّلت مع السعر الجديد %s ج', price) end);
    else
      perform ledger_sync(new.provider_id, new.id, 'commission', new.commission_amount,
        case when old.commission_amount is not null
             then format('فرق العمولة مع السعر الجديد %s ج: من %s لـ %s', price, old.commission_amount, new.commission_amount) end);
    end if;
  end if;

  -- coupon credit (cash orders only)
  if not online and (new.discount_amount is distinct from old.discount_amount
                     or new.status is distinct from old.status
                     or new.accepted_at is distinct from old.accepted_at) then
    tgt := case when new.accepted_at is not null and coalesce(new.discount_amount, 0) > 0
                then -new.discount_amount else 0 end;
    perform ledger_sync(new.provider_id, new.id, 'coupon_credit', tgt,
      case when tgt = 0 then format('الكوبون اتشال من طلب #%s', new.booking_number)
           else format('تاسكاية بتعوّضك كوبون العميل على طلب #%s', new.booking_number) end);
  end if;
  return null;
end; $function$;

-- 051 refund without the unique index: booking-linked adjustment rows are only these reversals → idempotent
create or replace function public.ledger_on_cancel()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare total numeric;
begin
  if new.provider_id is null then return null; end if;
  select coalesce(sum(amount), 0) into total from provider_ledger
   where booking_id = new.id and kind in ('commission', 'online_earning', 'adjustment');
  if total <> 0 then
    insert into provider_ledger (provider_id, booking_id, kind, amount, note)
    values (new.provider_id, new.id, 'adjustment', -total,
            format('الطلب #%s اتلغى: العمولة اتشالت', new.booking_number));
  end if;
  return null;
end; $function$;

-- 4) lock the table
create or replace function public.ledger_append_only()
returns trigger language plpgsql set search_path to 'public' as $function$
begin
  -- emergency door for the DB owner only, inside one transaction: set local taskaya.ledger_unlock = 'on';
  if coalesce(current_setting('taskaya.ledger_unlock', true), '') = 'on'
     and current_user in ('postgres', 'supabase_admin') then
    return coalesce(new, old);
  end if;
  -- deleting an order: the FK sets booking_id to null, nothing else may change
  if tg_op = 'UPDATE' and old.booking_id is not null and new.booking_id is null
     and (to_jsonb(new) - 'booking_id') = (to_jsonb(old) - 'booking_id') then
    return new;
  end if;
  raise exception 'LEDGER_APPEND_ONLY' using hint = 'Add a correcting row (adjustment) instead of editing or deleting';
end; $function$;

drop trigger if exists trg_ledger_append_only on public.provider_ledger;
create trigger trg_ledger_append_only before update or delete on public.provider_ledger
  for each row execute function public.ledger_append_only();
drop trigger if exists trg_ledger_no_truncate on public.provider_ledger;
create trigger trg_ledger_no_truncate before truncate on public.provider_ledger
  for each statement execute function public.ledger_append_only();

revoke update, delete, truncate on public.provider_ledger from anon, authenticated;

-- 5) overview: count each order once (an order can have several commission rows now)
create or replace function public.admin_commission_overview(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not staff_can('money', false) then raise exception 'FORBIDDEN'; end if;
  with bal as (
    select provider_id, sum(amount) as balance, max(created_at) as last_at
    from provider_ledger group by provider_id
  ), firsts as (
    select l.booking_id, min(l.created_at) as first_at
    from provider_ledger l
    where l.kind in ('commission', 'online_earning') and l.booking_id is not null
    group by l.booking_id
  ), period as (
    select count(*) as bookings, coalesce(sum(coalesce(b.final_price, b.quoted_price)), 0) as volume
    from firsts f join bookings b on b.id = f.booking_id
    where f.first_at >= p_from and f.first_at < p_to
  )
  select jsonb_build_object(
    'commission', (select coalesce(sum(amount), 0) from provider_ledger
                   where kind = 'commission' and created_at >= p_from and created_at < p_to),
    'bookings', (select bookings from period),
    'volume', (select volume from period),
    'debt_total', (select coalesce(sum(balance), 0) from bal where balance > 0),
    'owed_total', (select coalesce(-sum(balance), 0) from bal where balance < 0),
    'settled', (select coalesce(-sum(amount), 0) from provider_ledger
                where kind = 'settlement' and created_at >= p_from and created_at < p_to),
    'providers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.business_name, 'kind', p.kind, 'logo_url', p.logo_url,
               'balance', coalesce(bal.balance, 0), 'last_at', bal.last_at)
             order by coalesce(bal.balance, 0) desc, p.business_name)
      from provider_profiles p left join bal on bal.provider_id = p.id
      where p.status in ('approved', 'suspended') or bal.balance is not null), '[]'::jsonb)
  ) into res;
  return res;
end; $$;

-- 6) weekly settlement with clear columns (return type changes → drop first)
drop function if exists public.admin_weekly_settlement(date);
create function public.admin_weekly_settlement(p_week_start date)
returns table (
  provider_id uuid, name text, logo_url text, phone text,
  orders_done bigint, sales numeric, commission numeric, coupon_credit numeric, online_earning numeric,
  settled numeric, paid_out numeric, paid numeric, adjustments numeric,
  opening numeric, week_net numeric, closing numeric
)
language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'Africa/Cairo';
  ws date;
  start_ts timestamptz;
  end_ts timestamptz;
begin
  if not public.staff_can('money', false) then raise exception 'FORBIDDEN'; end if;
  ws := coalesce(p_week_start, (now() at time zone tz)::date);
  ws := ws - ((extract(dow from ws)::int + 1) % 7);   -- back to Saturday
  start_ts := ws::timestamp at time zone tz;
  end_ts := (ws + 7)::timestamp at time zone tz;

  return query
  with led as (
    select l.provider_id as pid,
           coalesce(sum(l.amount) filter (where l.created_at < start_ts), 0) as opening,
           coalesce(sum(l.amount) filter (where l.created_at >= start_ts), 0) as week_net,
           coalesce(sum(l.amount) filter (where l.kind = 'commission' and l.created_at >= start_ts), 0) as commission,
           coalesce(sum(l.amount) filter (where l.kind = 'coupon_credit' and l.created_at >= start_ts), 0) as coupon_credit,
           coalesce(sum(l.amount) filter (where l.kind = 'online_earning' and l.created_at >= start_ts), 0) as online_earning,
           coalesce(-sum(l.amount) filter (where l.kind = 'settlement' and l.created_at >= start_ts), 0) as settled,
           coalesce(sum(l.amount) filter (where l.kind = 'payout' and l.created_at >= start_ts), 0) as paid_out,
           coalesce(sum(l.amount) filter (where l.kind = 'adjustment' and l.created_at >= start_ts), 0) as adjustments,
           count(*) filter (where l.created_at >= start_ts) as week_rows
    from provider_ledger l
    where l.created_at < end_ts
    group by l.provider_id
  ),
  done as (
    select b.provider_id as pid, count(*) as orders_done, coalesce(sum(b.final_price), 0) as sales
    from (
      select h.booking_id, max(h.created_at) as done_at
      from booking_status_history h
      where h.to_status = 'completed'
      group by h.booking_id
    ) d
    join bookings b on b.id = d.booking_id
    where b.status = 'completed' and b.provider_id is not null
      and d.done_at >= start_ts and d.done_at < end_ts
    group by b.provider_id
  )
  select pp.id, pp.business_name::text, pp.logo_url::text, pr.phone::text,
         coalesce(dn.orders_done, 0), coalesce(dn.sales, 0),
         led.commission, led.coupon_credit, led.online_earning,
         led.settled, led.paid_out, led.paid_out - led.settled, led.adjustments,
         led.opening, led.week_net, led.opening + led.week_net
  from led
  join provider_profiles pp on pp.id = led.pid
  left join profiles pr on pr.id = pp.id
  left join done dn on dn.pid = led.pid
  where led.week_rows > 0 or led.opening + led.week_net <> 0
  order by led.opening + led.week_net desc, pp.business_name;
end; $$;

revoke execute on function public.admin_weekly_settlement(date) from anon;
grant execute on function public.admin_weekly_settlement(date) to authenticated;
