-- 049: admin home for laundries (Phase D)
--   NEW admin_home(p_days) (the old admin_dashboard stays until the new page is live, so the deployed admin never breaks):
--   1) quotes: orders waiting for a price quote (pending), oldest first, "late" = waiting > 3 hours
--   2) needs: things the admin should act on
--        quote_wait  = quote sent, customer silent > 24h
--        stuck       = order did not move for > 48h (confirmed .. out_for_delivery)
--        bad_review  = rating <= 2 in the last 14 days (not hidden)
--        debt        = laundry owes >= 500 EGP (only for staff with 'money')
--        no_location = approved laundry without lat/lng (customers can't find it nearby)
--   3) top_laundries: approved laundries in the period: orders, delivered, cancelled,
--        revenue (money only), rating, average time to send the first quote
--   counts use the laundry statuses (032). Read-only: no table changes.

create or replace function public.admin_home(p_days int default 7)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'Africa/Cairo';
  debt_min constant numeric := 500;
  d int := greatest(1, least(coalesce(p_days, 7), 90));
  today date := (now() at time zone 'Africa/Cairo')::date;
  start_ts timestamptz;
  prev_ts timestamptz;
  today_ts timestamptz;
  can_money boolean;
begin
  if not public.staff_can('home') then raise exception 'NOT_ADMIN'; end if;
  can_money := public.staff_can('money');
  start_ts := (today - (d - 1))::timestamp at time zone tz;
  prev_ts  := (today - (2 * d - 1))::timestamp at time zone tz;
  today_ts := today::timestamp at time zone tz;

  return (
    with done as (
      select b.id, b.provider_id, b.final_price, b.commission_amount, max(h.created_at) as done_at
      from booking_status_history h
      join bookings b on b.id = h.booking_id
      where h.to_status = 'completed' and b.status = 'completed' and h.created_at >= prev_ts
      group by b.id, b.provider_id, b.final_price, b.commission_amount
    ),
    -- open orders + when their status last changed
    open_b as (
      select b.id, b.booking_number, b.status, b.provider_id, b.customer_id, b.details,
             coalesce((select max(h.created_at) from booking_status_history h where h.booking_id = b.id), b.created_at) as since
      from bookings b
      where b.status in ('pending', 'quotation_submitted', 'awaiting_customer_approval', 'accepted', 'confirmed',
                         'picked_up', 'in_progress', 'ready', 'out_for_delivery')
    ),
    quotes as (
      select o.id, o.booking_number, o.status, o.since, o.provider_id as laundry_id,
             left(nullif(trim(o.details), ''), 80) as details,
             p.full_name as customer, pp.business_name as laundry
      from open_b o
      left join profiles p on p.id = o.customer_id
      left join provider_profiles pp on pp.id = o.provider_id
      where o.status = 'pending'
    ),
    balances as (
      select provider_id, sum(amount) as balance from provider_ledger group by provider_id
    ),
    needs as (
      select 'quote_wait'::text as kind, 1 as prio, o.id, o.booking_number, o.status::text as status,
             pp.business_name as laundry, p.full_name as sub, o.since, null::numeric as amount
      from open_b o
      left join profiles p on p.id = o.customer_id
      left join provider_profiles pp on pp.id = o.provider_id
      where o.status in ('awaiting_customer_approval', 'quotation_submitted') and o.since < now() - interval '24 hours'
      union all
      select 'stuck', 2, o.id, o.booking_number, o.status::text,
             pp.business_name, p.full_name, o.since, null
      from open_b o
      left join profiles p on p.id = o.customer_id
      left join provider_profiles pp on pp.id = o.provider_id
      where o.status in ('accepted', 'confirmed', 'picked_up', 'in_progress', 'ready', 'out_for_delivery')
        and o.since < now() - interval '48 hours'
      union all
      select 'bad_review', 3, r.booking_id, b.booking_number, r.rating::text,
             pp.business_name, left(nullif(trim(r.comment), ''), 80), r.created_at, null
      from reviews r
      join bookings b on b.id = r.booking_id
      join provider_profiles pp on pp.id = r.provider_id
      where r.rating <= 2 and not coalesce(r.is_hidden, false) and r.created_at >= now() - interval '14 days'
      union all
      select 'debt', 4, pp.id, null, null,
             pp.business_name, null, null, bl.balance
      from balances bl
      join provider_profiles pp on pp.id = bl.provider_id
      where can_money and bl.balance >= debt_min
      union all
      select 'no_location', 5, pp.id, null, null,
             pp.business_name, null, pp.created_at, null
      from provider_profiles pp
      where pp.status = 'approved' and (pp.latitude is null or pp.longitude is null)
    ),
    -- first quote time per order created in the period
    first_quote as (
      select b.provider_id, extract(epoch from (min(h.created_at) - b.created_at)) / 60 as mins
      from bookings b
      join booking_status_history h on h.booking_id = b.id and h.to_status = 'awaiting_customer_approval'
      where b.created_at >= start_ts
      group by b.id, b.provider_id, b.created_at
    ),
    tops as (
      select pp.id, pp.business_name as name, pp.logo_url, pp.rating_avg, pp.rating_count,
             (select count(*) from bookings b where b.provider_id = pp.id and b.created_at >= start_ts) as orders,
             (select count(*) from done x where x.provider_id = pp.id and x.done_at >= start_ts) as delivered,
             (select count(*) from bookings b where b.provider_id = pp.id and b.created_at >= start_ts
                and b.status in ('cancelled', 'rejected')) as cancelled,
             case when can_money then (select coalesce(sum(x.final_price), 0) from done x
                where x.provider_id = pp.id and x.done_at >= start_ts) end as revenue,
             (select round(avg(f.mins)) from first_quote f where f.provider_id = pp.id) as reply_min
      from provider_profiles pp
      where pp.status = 'approved'
    )
    select json_build_object(
      'days', d,
      'can_money', can_money,
      'debt_min', debt_min,
      'counts', json_build_object(
        'awaiting_quote', (select count(*) from open_b where status = 'pending'),
        'quote_sent', (select count(*) from open_b where status in ('awaiting_customer_approval', 'quotation_submitted')),
        'at_laundry', (select count(*) from open_b where status in ('accepted', 'confirmed', 'picked_up', 'in_progress', 'ready')),
        'on_way', (select count(*) from open_b where status = 'out_for_delivery'),
        'created', (select count(*) from bookings where created_at >= start_ts),
        'created_prev', (select count(*) from bookings where created_at >= prev_ts and created_at < start_ts),
        'completed', (select count(*) from done where done_at >= start_ts),
        'completed_prev', (select count(*) from done where done_at < start_ts)
      ),
      'money', case when can_money then json_build_object(
        'revenue', (select coalesce(sum(final_price), 0) from done where done_at >= start_ts),
        'revenue_prev', (select coalesce(sum(final_price), 0) from done where done_at < start_ts),
        'commission', (select coalesce(sum(commission_amount), 0) from done where done_at >= start_ts),
        'commission_prev', (select coalesce(sum(commission_amount), 0) from done where done_at < start_ts),
        'today_revenue', (select coalesce(sum(final_price), 0) from done where done_at >= today_ts),
        'today_commission', (select coalesce(sum(commission_amount), 0) from done where done_at >= today_ts),
        'debt', (select coalesce(sum(balance), 0) from balances where balance > 0)
      ) else null end,
      'series', (
        select json_agg(json_build_object(
          'day', g.day,
          'created', (select count(*) from bookings b where (b.created_at at time zone tz)::date = g.day),
          'completed', (select count(*) from done x where (x.done_at at time zone tz)::date = g.day),
          'revenue', case when can_money then (select coalesce(sum(x.final_price), 0) from done x where (x.done_at at time zone tz)::date = g.day) else 0 end
        ) order by g.day)
        from (select gs::date as day from generate_series((today - (d - 1))::timestamp, today::timestamp, interval '1 day') gs) g
      ),
      'quotes_total', (select count(*) from quotes),
      'quotes_late', (select count(*) from quotes where since < now() - interval '3 hours'),
      'quotes', coalesce((select json_agg(x order by x.since) from (
          select * from quotes order by since limit 10) x), '[]'::json),
      'needs_total', (select count(*) from needs),
      'needs', coalesce((select json_agg(x order by x.prio, x.since nulls last) from (
          select * from needs order by prio, since nulls last limit 12) x), '[]'::json),
      'top_laundries', coalesce((select json_agg(x) from (
          select * from tops
          order by delivered desc, orders desc, rating_avg desc, rating_count desc
          limit 5) x), '[]'::json)
    )
  );
end; $$;
revoke execute on function public.admin_home(int) from anon;
grant execute on function public.admin_home(int) to authenticated;
