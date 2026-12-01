-- 037_coins.sql : العملات (استلام يومي + عجلة الحظ + متجر كوبونات)
-- كل العمليات جوه الداتابيز (مفيش غش من الموبايل) + صف واحد لكل عميل في coin_wallets

create table if not exists public.coin_settings (
  id int primary key default 1 check (id = 1),
  daily_rewards int[] not null default '{5,10,15,20,25,30,70}',
  spin_cost int not null default 50 check (spin_cost > 0),
  coupon_days int not null default 30 check (coupon_days > 0),
  updated_at timestamptz not null default now()
);
insert into public.coin_settings (id) values (1) on conflict do nothing;

create table if not exists public.coin_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance int not null default 0 check (balance >= 0),
  streak int not null default 0,
  last_claim date,
  spins int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.coin_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount int not null,
  reason text not null check (reason in ('daily','wheel','spin','store','admin')),
  created_at timestamptz not null default now()
);
create index if not exists coin_ledger_user_idx on public.coin_ledger (user_id, created_at desc);

create table if not exists public.coin_wheel_slices (
  id int generated always as identity primary key,
  sort int not null default 0,
  kind text not null check (kind in ('coins','coupon')),
  coins int not null default 0,
  coupon_type text check (coupon_type in ('amount','percent')),
  coupon_value numeric(10,2),
  weight int not null check (weight > 0),
  color text,
  is_active boolean not null default true
);

create table if not exists public.coin_store_items (
  id int generated always as identity primary key,
  sort int not null default 0,
  cost int not null check (cost > 0),
  coupon_type text not null check (coupon_type in ('amount','percent')),
  coupon_value numeric(10,2) not null check (coupon_value > 0),
  max_discount numeric(10,2),
  is_active boolean not null default true
);

create table if not exists public.user_coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null unique,
  coupon_type text not null check (coupon_type in ('amount','percent')),
  coupon_value numeric(10,2) not null,
  max_discount numeric(10,2),
  source text not null check (source in ('wheel','store','admin')),
  status text not null default 'active' check (status in ('active','used','expired')),
  expires_at timestamptz not null,
  booking_id uuid,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_coupons_user_idx on public.user_coupons (user_id, status);

-- خانات العجلة (الوزن = فرصة الخانة؛ المجموع 100 → الكوبون 1%)
insert into public.coin_wheel_slices (sort, kind, coins, coupon_type, coupon_value, weight)
select * from (values
  (1, 'coins', 5, null::text, null::numeric, 30),
  (2, 'coins', 20, null, null, 12),
  (3, 'coins', 10, null, null, 25),
  (4, 'coins', 50, null, null, 6),
  (5, 'coins', 15, null, null, 15),
  (6, 'coupon', 0, 'amount', 100, 1),
  (7, 'coins', 30, null, null, 8),
  (8, 'coins', 100, null, null, 3)
) v where not exists (select 1 from public.coin_wheel_slices);

-- كوبونات المتجر
insert into public.coin_store_items (sort, cost, coupon_type, coupon_value, max_discount)
select * from (values
  (1, 150, 'percent', 5::numeric, 30::numeric),
  (2, 300, 'percent', 10, 60),
  (3, 500, 'percent', 15, 100),
  (4, 900, 'percent', 25, 150)
) v where not exists (select 1 from public.coin_store_items);

-- الحماية: القراءة بس، والكتابة عن طريق الدوال تحت
alter table public.coin_settings enable row level security;
alter table public.coin_wallets enable row level security;
alter table public.coin_ledger enable row level security;
alter table public.coin_wheel_slices enable row level security;
alter table public.coin_store_items enable row level security;
alter table public.user_coupons enable row level security;

drop policy if exists coin_settings_read on public.coin_settings;
create policy coin_settings_read on public.coin_settings for select to authenticated using (true);
drop policy if exists coin_slices_read on public.coin_wheel_slices;
create policy coin_slices_read on public.coin_wheel_slices for select to authenticated using (true);
drop policy if exists coin_store_read on public.coin_store_items;
create policy coin_store_read on public.coin_store_items for select to authenticated using (true);
drop policy if exists coin_wallet_own on public.coin_wallets;
create policy coin_wallet_own on public.coin_wallets for select to authenticated using (user_id = auth.uid());
drop policy if exists coin_ledger_own on public.coin_ledger;
create policy coin_ledger_own on public.coin_ledger for select to authenticated using (user_id = auth.uid());
drop policy if exists user_coupons_own on public.user_coupons;
create policy user_coupons_own on public.user_coupons for select to authenticated using (user_id = auth.uid());

-- ===== الدوال =====
create or replace function public.coin_today() returns date
language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- داخلية: تعمل كوبون بكود عشوائي
create or replace function public.coin_issue_coupon(p_user uuid, p_type text, p_value numeric, p_max numeric, p_source text, p_days int)
returns public.user_coupons language plpgsql security definer set search_path = public as $$
declare cp public.user_coupons;
begin
  insert into public.user_coupons (user_id, code, coupon_type, coupon_value, max_discount, source, expires_at)
  values (p_user, 'TSK-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)), p_type, p_value, p_max, p_source,
          now() + make_interval(days => p_days))
  returning * into cp;
  return cp;
end $$;
revoke all on function public.coin_issue_coupon(uuid, text, numeric, numeric, text, int) from public, anon, authenticated;

-- كل اللي الصفحة محتاجاه في طلب واحد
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

-- استلام اليوم (مرة واحدة في اليوم بتوقيت القاهرة)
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
  update public.coin_wallets set balance = balance + r, streak = n, last_claim = d, updated_at = now()
   where user_id = uid returning * into w;
  insert into public.coin_ledger (user_id, amount, reason) values (uid, r, 'daily');
  return jsonb_build_object('reward', r, 'streak', n, 'balance', w.balance, 'today', d);
end $$;

-- لفّة العجلة (الاختيار العشوائي بالوزن بيحصل هنا مش في الموبايل)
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
  if w.balance < s.spin_cost then raise exception 'NOT_ENOUGH_COINS'; end if;
  select * into sl from public.coin_wheel_slices where is_active
   order by -ln(1 - random()) / weight limit 1;
  if sl.id is null then raise exception 'WHEEL_EMPTY'; end if;
  update public.coin_wallets
     set balance = balance - s.spin_cost + case when sl.kind = 'coins' then sl.coins else 0 end,
         spins = spins + 1, updated_at = now()
   where user_id = uid returning * into w;
  insert into public.coin_ledger (user_id, amount, reason) values (uid, -s.spin_cost, 'spin');
  if sl.kind = 'coins' and sl.coins > 0 then
    insert into public.coin_ledger (user_id, amount, reason) values (uid, sl.coins, 'wheel');
  end if;
  if sl.kind = 'coupon' then
    cp := public.coin_issue_coupon(uid, sl.coupon_type, sl.coupon_value, null, 'wheel', s.coupon_days);
  end if;
  return jsonb_build_object('slice_id', sl.id, 'kind', sl.kind, 'coins', sl.coins, 'balance', w.balance,
    'coupon', case when cp.id is null then null else to_jsonb(cp) end);
end $$;

-- شراء كوبون من المتجر
create or replace function public.buy_coupon(p_item int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  s public.coin_settings;
  w public.coin_wallets;
  it public.coin_store_items;
  cp public.user_coupons;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into it from public.coin_store_items where id = p_item and is_active;
  if not found then raise exception 'ITEM_NOT_FOUND'; end if;
  select * into s from public.coin_settings where id = 1;
  insert into public.coin_wallets (user_id) values (uid) on conflict do nothing;
  select * into w from public.coin_wallets where user_id = uid for update;
  if w.balance < it.cost then raise exception 'NOT_ENOUGH_COINS'; end if;
  update public.coin_wallets set balance = balance - it.cost, updated_at = now()
   where user_id = uid returning * into w;
  insert into public.coin_ledger (user_id, amount, reason) values (uid, -it.cost, 'store');
  cp := public.coin_issue_coupon(uid, it.coupon_type, it.coupon_value, it.max_discount, 'store', s.coupon_days);
  return jsonb_build_object('balance', w.balance, 'coupon', to_jsonb(cp));
end $$;

revoke execute on function public.coins_state(), public.claim_daily(), public.spin_wheel(), public.buy_coupon(int) from public, anon;
grant execute on function public.coins_state(), public.claim_daily(), public.spin_wheel(), public.buy_coupon(int) to authenticated;
