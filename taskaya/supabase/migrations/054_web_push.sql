-- 054: Web Push for the laundry portal (audit medium #10: laundries got no new-order alert)
-- A browser that allowed notifications saves its subscription here; send-push also delivers to it.
-- The table is closed to the apps: only the 2 RPCs below (own rows) and service_role (send-push).

create table if not exists public.web_push_subs (
  endpoint   text primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_web_push_subs_user on public.web_push_subs (user_id);
alter table public.web_push_subs enable row level security;
revoke all on public.web_push_subs from anon, authenticated;

-- save / move this browser to the signed-in laundry (only real push services, laundries only)
create or replace function public.save_web_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from provider_profiles where id = auth.uid()) then
    raise exception 'NOT_ALLOWED';
  end if;
  if coalesce(p_endpoint, '') !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/'
     or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{40,200}=*$'
     or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{10,100}=*$' then
    raise exception 'BAD_SUBSCRIPTION';
  end if;
  insert into web_push_subs (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- max 10 browsers per laundry (oldest dropped)
  delete from web_push_subs w
  where w.user_id = auth.uid()
    and w.endpoint not in (select endpoint from web_push_subs where user_id = auth.uid() order by created_at desc limit 10);
end $$;

-- on sign-out: this browser stops getting this laundry's alerts
create or replace function public.drop_web_push(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from web_push_subs where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke execute on function public.save_web_push(text, text, text) from public, anon;
revoke execute on function public.drop_web_push(text) from public, anon;
grant execute on function public.save_web_push(text, text, text) to authenticated;
grant execute on function public.drop_web_push(text) to authenticated;
