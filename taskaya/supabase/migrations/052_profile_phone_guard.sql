-- ============================================================
-- 052: profiles.phone / profiles.email can't be edited by the user
-- (audit 2026-12-06, medium). The real phone lives in auth.users
-- (verified by OTP). Before this, a customer could PATCH profiles.phone
-- to any number, and the laundry would see that fake number after accept.
--   1) guard_profile_update: non-admin can't change phone/email unless the
--      new value equals what auth.users already has (so the sync below works).
--   2) sync_profile_contact: when auth.users.phone/email changes (OTP change
--      via supabase.auth.updateUser), copy it into profiles.
--   3) backfill customers whose profiles.phone drifted from auth.users.
-- ============================================================

-- 1) guard (same role/is_active rule as 002 + phone/email)
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a_phone text;
  a_email text;
begin
  if auth.uid() is not null and not is_admin() then
    if new.role <> old.role or new.is_active <> old.is_active or new.id <> old.id then
      raise exception 'Not allowed to change role or active flag';
    end if;
    if new.phone is distinct from old.phone or new.email is distinct from old.email then
      select nullif(u.phone, ''), nullif(u.email, '') into a_phone, a_email
        from auth.users u where u.id = new.id;
      if new.phone is distinct from old.phone and new.phone is distinct from a_phone then
        raise exception 'PHONE_LOCKED' using hint = 'PHONE_LOCKED';
      end if;
      if new.email is distinct from old.email and new.email is distinct from a_email then
        raise exception 'EMAIL_LOCKED' using hint = 'EMAIL_LOCKED';
      end if;
    end if;
  end if;
  return new;
end; $$;

-- 2) auth.users → profiles (phone/email confirmed by Supabase Auth)
create or replace function public.sync_profile_contact()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.profiles p
     set phone = coalesce(nullif(new.phone, ''), p.phone),
         email = coalesce(nullif(new.email, ''), p.email)
   where p.id = new.id
     and (p.phone is distinct from coalesce(nullif(new.phone, ''), p.phone)
       or p.email is distinct from coalesce(nullif(new.email, ''), p.email));
  return new;
end; $$;

drop trigger if exists on_auth_user_contact_changed on auth.users;
create trigger on_auth_user_contact_changed
  after update of phone, email on auth.users
  for each row
  when (old.phone is distinct from new.phone or old.email is distinct from new.email)
  execute function public.sync_profile_contact();

-- 3) backfill: customers only (laundry/staff phones were set by admin on purpose)
update public.profiles p
   set phone = nullif(u.phone, '')
  from auth.users u
 where u.id = p.id
   and p.role = 'customer'
   and nullif(u.phone, '') is not null
   and p.phone is distinct from nullif(u.phone, '');
