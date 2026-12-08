-- 057: كوبون على طلب جاي من منشور (2026-12-08)
begin;

drop function if exists public.accept_post_offer(uuid);

create or replace function public.accept_post_offer(p_offer uuid, p_coupon uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  o post_offers%rowtype;
  p posts%rowtype;
  ps uuid;
  bid uuid;
  bn bigint;
begin
  select * into o from post_offers where id = p_offer;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into p from posts where id = o.post_id for update;
  if p.customer_id is distinct from uid then raise exception 'NOT_FOUND'; end if;
  if p.status <> 'open' or p.expires_at <= now() then raise exception 'POST_CLOSED'; end if;
  select * into o from post_offers where id = p_offer for update;
  if o.status <> 'pending' then raise exception 'OFFER_NOT_AVAILABLE'; end if;

  select x.id into ps from provider_services x
    join services s on s.id = x.service_id
    join service_subcategories sc on sc.id = s.subcategory_id
    join service_categories cat on cat.id = sc.category_id
   where x.provider_id = o.provider_id and x.is_active and x.review_status = 'approved'
     and s.is_active and sc.is_active and cat.is_active
   order by x.created_at limit 1;
  if ps is null then raise exception 'LAUNDRY_UNAVAILABLE'; end if;

  perform set_config('taskaya.post', '1', true);
  insert into bookings (customer_id, provider_service_id, address_id, details, scheduled_at, idempotency_key)
  values (uid, ps, p.address_id, p.body, now(), 'post:' || p.id)
  returning id, booking_number into bid, bn;

  -- 057: الكوبون بيتحط والطلب لسه pending
  if p_coupon is not null then
    perform public.set_booking_coupon(bid, p_coupon);
  end if;

  perform set_config('taskaya.trusted', '1', true);
  insert into quotations (booking_id, provider_id, price, notes, status)
  values (bid, o.provider_id, o.price, o.note, 'accepted');
  update bookings set quoted_price = o.price, quote_note = o.note, status = 'awaiting_customer_approval' where id = bid;
  update bookings set status = 'confirmed', quote_prev_status = null, quote_prev_price = null where id = bid;
  perform set_config('taskaya.trusted', '0', true);
  perform set_config('taskaya.post', '', true);

  update posts set status = 'accepted', booking_id = bid where id = p.id;
  update post_offers set status = case when id = o.id then 'accepted' else 'rejected' end, updated_at = now()
   where post_id = p.id and status = 'pending';

  insert into notifications (user_id, title, body, data)
  values (o.provider_id, 'عرضك اتقبل 🎉',
          'المنشور #' || p.post_number || ' بقى طلب #' || bn || '، بيانات العميل ظهرتلك',
          jsonb_build_object('booking_id', bid, 'status', 'confirmed', 'url', '/pro/requests'));
  insert into notifications (user_id, title, body, data)
  select r.provider_id, 'العميل اختار عرض تاني', 'شكرًا على عرضك على المنشور #' || p.post_number,
         jsonb_build_object('post_id', p.id, 'url', '/posts')
    from post_offers r where r.post_id = p.id and r.status = 'rejected' and r.updated_at = now();
  return bid;
end $$;

revoke execute on function public.accept_post_offer(uuid, uuid) from public, anon;
grant execute on function public.accept_post_offer(uuid, uuid) to authenticated;

commit;
