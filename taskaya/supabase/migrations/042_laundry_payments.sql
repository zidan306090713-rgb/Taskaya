-- 042: laundries pay their debt by Vodafone Cash / InstaPay + upload a proof image.
-- Admin reviews: approve (full or partial amount -> one 'settlement' ledger row) or reject with a reason.

-- 1) where to transfer (one row, edited from admin settings)
create table if not exists public.payment_settings (
  id int primary key default 1 check (id = 1),
  vodafone_cash text,
  instapay text,
  account_name text,
  note text,
  updated_at timestamptz not null default now()
);
insert into public.payment_settings (id) values (1) on conflict do nothing;
alter table public.payment_settings enable row level security;
drop policy if exists pay_settings_read on public.payment_settings;
create policy pay_settings_read on public.payment_settings for select to authenticated using (true);
drop policy if exists pay_settings_write on public.payment_settings;
create policy pay_settings_write on public.payment_settings for update to authenticated
  using ((select staff_can('money', true))) with check ((select staff_can('money', true)));

-- 2) payment requests
create table if not exists public.payment_submissions (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('vodafone_cash', 'instapay')),
  proof_path text not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_amount numeric(12,2),
  reject_reason text,
  ledger_id uuid references public.provider_ledger(id) on delete set null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_pay_sub_provider on public.payment_submissions (provider_id, created_at desc);
create index if not exists idx_pay_sub_pending on public.payment_submissions (created_at) where status = 'pending';
alter table public.payment_submissions enable row level security;
drop policy if exists pay_sub_own_read on public.payment_submissions;
create policy pay_sub_own_read on public.payment_submissions for select to authenticated
  using (provider_id = (select auth.uid()));
drop policy if exists pay_sub_staff_read on public.payment_submissions;
create policy pay_sub_staff_read on public.payment_submissions for select to authenticated
  using ((select staff_can('money', false)));

-- 3) private bucket for proof images (5 MB, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payments', 'payments', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists payments_upload_own on storage.objects;
create policy payments_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'payments'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and exists (select 1 from public.provider_profiles where id = (select auth.uid())));
drop policy if exists payments_read on storage.objects;
create policy payments_read on storage.objects for select to authenticated
  using (bucket_id = 'payments'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select staff_can('money', false))));

-- 4) laundry sends a request
create or replace function public.laundry_submit_payment(p_amount numeric, p_method text, p_path text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); new_id uuid;
begin
  if uid is null or not exists (select 1 from provider_profiles where id = uid) then raise exception 'NOT_LAUNDRY'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'BAD_AMOUNT'; end if;
  if p_method not in ('vodafone_cash', 'instapay') then raise exception 'BAD_METHOD'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> uid::text then raise exception 'BAD_PROOF'; end if;
  insert into payment_submissions (provider_id, amount, method, proof_path, note)
  values (uid, round(p_amount, 2), p_method, p_path, nullif(trim(p_note), ''))
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.laundry_submit_payment(numeric, text, text, text) from public, anon;
grant execute on function public.laundry_submit_payment(numeric, text, text, text) to authenticated;

-- 5) admin: pending requests + each laundry's current balance
create or replace function public.admin_payment_requests()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not staff_can('money', false) then raise exception 'FORBIDDEN'; end if;
  return (select coalesce(json_agg(r order by r.created_at), '[]'::json) from (
    select s.id, s.provider_id, s.amount, s.method, s.proof_path, s.note, s.created_at,
           p.business_name, p.logo_url,
           coalesce((select sum(l.amount) from provider_ledger l where l.provider_id = s.provider_id), 0) as balance
    from payment_submissions s join provider_profiles p on p.id = s.provider_id
    where s.status = 'pending'
  ) r);
end $$;
revoke all on function public.admin_payment_requests() from public, anon;
grant execute on function public.admin_payment_requests() to authenticated;

-- 6) admin: approve (any amount > 0 -> settlement row) or reject (reason required)
create or replace function public.admin_review_payment(p_id uuid, p_approve boolean, p_amount numeric default null, p_reason text default null)
returns json language plpgsql security definer set search_path = public as $$
declare s payment_submissions; lid uuid;
begin
  if not staff_can('money', true) then raise exception 'FORBIDDEN'; end if;
  select * into s from payment_submissions where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if s.status <> 'pending' then raise exception 'ALREADY_REVIEWED'; end if;
  if p_approve then
    if p_amount is null or p_amount <= 0 then raise exception 'BAD_AMOUNT'; end if;
    insert into provider_ledger (provider_id, kind, amount, note)
    values (s.provider_id, 'settlement', -round(p_amount, 2),
            format('سداد %s (طلب سداد اتراجع)', case s.method when 'vodafone_cash' then 'فودافون كاش' else 'انستاباي' end))
    returning id into lid;
    update payment_submissions
       set status = 'approved', approved_amount = round(p_amount, 2), ledger_id = lid,
           reviewed_by = auth.uid(), reviewed_at = now()
     where id = p_id;
  else
    if nullif(trim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
    update payment_submissions
       set status = 'rejected', reject_reason = trim(p_reason), reviewed_by = auth.uid(), reviewed_at = now()
     where id = p_id;
  end if;
  return json_build_object('id', p_id, 'approved', p_approve, 'ledger_id', lid);
end $$;
revoke all on function public.admin_review_payment(uuid, boolean, numeric, text) from public, anon;
grant execute on function public.admin_review_payment(uuid, boolean, numeric, text) to authenticated;
