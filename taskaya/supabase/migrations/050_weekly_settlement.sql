-- 050: weekly settlement per laundry (Phase E)
--   Week = Saturday 00:00 -> next Saturday 00:00, Africa/Cairo. Any date is snapped back to its Saturday.
--   Ledger signs (018/041/042): positive = laundry owes Taskaya, negative = Taskaya owes the laundry.
--     commission +   coupon_credit -   online_earning -   settlement - (laundry paid us)
--     payout + (we paid the laundry)   adjustment +/-
--   One row per laundry with ledger rows in the week OR a non-zero balance. Read-only.

create or replace function public.admin_weekly_settlement(p_week_start date)
returns table (
  provider_id uuid, name text, logo_url text, phone text,
  orders_done bigint, sales numeric, commission numeric, coupon_credit numeric,
  paid numeric, adjustments numeric, opening numeric, week_net numeric, closing numeric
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
           coalesce(sum(l.amount) filter (where l.created_at >= start_ts and l.created_at < end_ts), 0) as week_net,
           coalesce(sum(l.amount) filter (where l.kind = 'commission' and l.created_at >= start_ts and l.created_at < end_ts), 0) as commission,
           coalesce(sum(l.amount) filter (where l.kind = 'coupon_credit' and l.created_at >= start_ts and l.created_at < end_ts), 0) as coupon_credit,
           coalesce(sum(l.amount) filter (where l.kind in ('settlement', 'payout') and l.created_at >= start_ts and l.created_at < end_ts), 0) as paid,
           coalesce(sum(l.amount) filter (where l.kind = 'adjustment' and l.created_at >= start_ts and l.created_at < end_ts), 0) as adjustments,
           count(*) filter (where l.created_at >= start_ts and l.created_at < end_ts) as week_rows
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
         led.commission, led.coupon_credit, led.paid, led.adjustments,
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
