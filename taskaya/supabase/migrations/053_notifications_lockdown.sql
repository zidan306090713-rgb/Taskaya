-- 053: notifications = written by the server only + my_inbox shows booking details only for MY bookings
-- Why: policy notifications_owner (FOR ALL) let any user insert rows into their own inbox with any data.
-- my_inbox() is SECURITY DEFINER and joins bookings by data->>'booking_id' without checking ownership,
-- so a fake row with someone else's booking_id leaked that order's number/status/service/price.
-- Every real insert comes from SECURITY DEFINER code (after_booking_change, admin_review_service,
-- push trigger) and no app reads/writes the table directly (apps only call rpc('my_inbox')).

-- 0) safety: stop if the live my_inbox is not the 027 version we are replacing
do $$
declare h text;
begin
  select md5(regexp_replace(p.prosrc, '\s', '', 'g')) into h
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'my_inbox' and p.pronargs = 0;
  if h is distinct from 'a44e56d1b2687c206a2877f03d47ff32' then
    raise exception 'MY_INBOX_CHANGED: live my_inbox differs from 027 (md5 %), send its definition first', h;
  end if;
end $$;

-- 1) users can only READ their own notifications
drop policy if exists notifications_owner on public.notifications;
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select
  using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.notifications from anon, authenticated;

-- 2) remove rows the server never made: booking_id that is not a uuid, or a booking I'm not part of
delete from public.notifications n
where n.data ? 'booking_id'
  and case
        when coalesce(n.data->>'booking_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then not exists (
          select 1 from public.bookings b
          where b.id = (n.data->>'booking_id')::uuid
            and n.user_id in (b.customer_id, b.provider_id))
        else true
      end;

-- 3) my_inbox (027 copied) + booking joined only if I am its customer or laundry, bad uuid never crashes
create or replace function public.my_inbox()
returns jsonb language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.role::text as role, pp.kind::text as kind
    from profiles p left join provider_profiles pp on pp.id = p.id
    where p.id = (select auth.uid())
  ),
  bc as (
    select 'b:' || b.id::text as id, 'broadcast'::text as kind, b.title, b.body, b.created_at, '/inbox'::text as url,
           null::bigint as booking_number, null::text as status, null::text as svc_ar, null::text as svc_en,
           null::numeric as price, false as is_customer, null::uuid as booking_id, null::text as quote
    from broadcasts b cross join me
    where b.created_at > now() - interval '90 days'
      and case b.audience
        when 'all' then me.role in ('customer', 'provider')
        when 'customers' then me.role = 'customer'
        when 'providers' then me.role = 'provider'
        when 'companies' then me.kind = 'company'
        when 'people' then me.id = any(coalesce(b.target_ids, '{}'::uuid[]))
        else false
      end
  ),
  nt as (
    select n.id::text,
           case when n.data ? 'booking_id' then 'booking'
                when n.data->>'kind' = 'service_review' then 'service_review'
                else 'other' end,
           n.title, n.body, n.created_at, n.data->>'url',
           bk.booking_number::bigint, coalesce(n.data->>'status', bk.status::text), s.name_ar, s.name_en,
           bk.quoted_price, coalesce(bk.customer_id = (select auth.uid()), false), bk.id, n.data->>'quote'
    from notifications n
    left join bookings bk
      on bk.id = case when coalesce(n.data->>'booking_id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      then (n.data->>'booking_id')::uuid end
     and (select auth.uid()) in (bk.customer_id, bk.provider_id)
    left join services s on s.id = bk.service_id
    where n.user_id = (select auth.uid())
      and n.created_at > now() - interval '30 days'
      and coalesce(n.data->>'kind', '') <> 'broadcast'
  )
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  from (select * from bc union all select * from nt order by created_at desc limit 100) x;
$$;
revoke execute on function public.my_inbox() from public, anon;
grant execute on function public.my_inbox() to authenticated;
