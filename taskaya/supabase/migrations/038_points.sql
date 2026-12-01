-- 038_points.sql : عملتين منفصلين
-- النقاط: مصدرها الاستلام اليومي بس، وبتتصرف في لفّ العجلة بس
-- العملات (balance): مصدرها العجلة بس، وبتتصرف في الكوبونات بس
alter table public.coin_wallets add column if not exists points int not null default 0 check (points >= 0);
alter table public.coin_ledger add column if not exists currency text not null default 'coins' check (currency in ('coins','points'));
update public.coin_ledger set currency = 'points' where reason in ('daily','spin');
comment on column public.coin_settings.daily_rewards is 'points per day';
comment on column public.coin_settings.spin_cost is 'points per spin';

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
             from public.user_coupons where user_id = uid and status = 'active' and expires_at > now())
  );
end $$;

-- الاستلام اليومي بيدي نقاط (مش عملات)
create or replace function public.claim_daily() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d date := public.coin_today();
  s public.coin_settings;
  w public.coin_wallets;
  n int;
  r int;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into s from public.coin_settings where id = 1;
  insert into public.coin_wallets (user_id) values (uid) on conflict do nothing;
  select * into w from public.coin_wallets where user_id = uid for update;
  if w.last_claim = d then raise exception 'ALREADY_CLAIMED'; end if;
  n := case when w.last_claim = d - 1 then w.streak % array_length(s.daily_rewards, 1) + 1 else 1 end;
  r := s.daily_rewards[n];
  update public.coin_wallets set points = points + r, streak = n, last_claim = d, updated_at = now()
   where user_id = uid returning * into w;
  insert into public.coin_ledger (user_id, amount, reason, currency) values (uid, r, 'daily', 'points');
  return jsonb_build_object('reward', r, 'streak', n, 'points', w.points, 'today', d);
end $$;

-- اللفّة بتتخصم من النقاط، والعجلة بتدي عملات أو كوبون
create or replace function public.spin_wheel() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.coin_settings;
  w public.coin_wallets;
  sl public.coin_wheel_slices;
  cp public.user_coupons;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into s from public.coin_settings where id = 1;
  insert into public.coin_wallets (user_id) values (uid) on conflict do nothing;
  select * into w from public.coin_wallets where user_id = uid for update;
  if w.points < s.spin_cost then raise exception 'NOT_ENOUGH_POINTS'; end if;
  select * into sl from public.coin_wheel_slices where is_active
   order by -ln(1 - random()) / weight limit 1;
  if sl.id is null then raise exception 'WHEEL_EMPTY'; end if;
  update public.coin_wallets
     set points = points - s.spin_cost,
         balance = balance + case when sl.kind = 'coins' then sl.coins else 0 end,
         spins = spins + 1, updated_at = now()
   where user_id = uid returning * into w;
  insert into public.coin_ledger (user_id, amount, reason, currency) values (uid, -s.spin_cost, 'spin', 'points');
  if sl.kind = 'coins' and sl.coins > 0 then
    insert into public.coin_ledger (user_id, amount, reason, currency) values (uid, sl.coins, 'wheel', 'coins');
  end if;
  if sl.kind = 'coupon' then
    cp := public.coin_issue_coupon(uid, sl.coupon_type, sl.coupon_value, null, 'wheel', s.coupon_days);
  end if;
  return jsonb_build_object('slice_id', sl.id, 'kind', sl.kind, 'coins', sl.coins, 'balance', w.balance, 'points', w.points,
    'coupon', case when cp.id is null then null else to_jsonb(cp) end);
end $$;
