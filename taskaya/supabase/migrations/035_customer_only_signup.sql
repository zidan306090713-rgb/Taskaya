-- 035: app signups are always customers; laundries are created only by admin via create-provider
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  insert into profiles (id, role, full_name, phone, email)
  values (new.id, 'customer', new.raw_user_meta_data->>'full_name', nullif(new.phone, ''), new.email);
  return new;
end; $function$;
