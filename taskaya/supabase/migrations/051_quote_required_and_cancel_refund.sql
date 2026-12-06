-- 051 (audit 2026-12-06)
-- 1) No order reaches confirmed (= customer contact unlocked) without the customer accepting a quote.
--    From pending/accepted/quotation_submitted a non-admin user can only: send quote, cancel, reject.
-- 2) Cancel/reject after acceptance: commission is reversed automatically (one 'adjustment' row,
--    dated now, so past weekly settlements stay unchanged).

create or replace function public.booking_needs_quote()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.status is distinct from old.status
     and old.status::text in ('pending', 'accepted', 'quotation_submitted')
     and new.status::text not in ('quotation_submitted', 'awaiting_customer_approval', 'cancelled', 'rejected')
     and auth.uid() is not null
     and not public.staff_can('bookings', true) then
    raise exception 'QUOTE_REQUIRED';
  end if;
  return new;
end; $function$;

drop trigger if exists trg_booking_needquote on public.bookings;
create trigger trg_booking_needquote before update of status on public.bookings
  for each row execute function public.booking_needs_quote();

create or replace function public.ledger_on_cancel()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare total numeric;
begin
  if new.provider_id is null then return null; end if;
  select coalesce(sum(amount), 0) into total from provider_ledger
   where booking_id = new.id and kind in ('commission', 'online_earning');
  if total <> 0 then
    insert into provider_ledger (provider_id, booking_id, kind, amount, note)
    values (new.provider_id, new.id, 'adjustment', -total,
            format('الطلب #%s اتلغى: العمولة اتشالت', new.booking_number))
    on conflict (booking_id, kind) where booking_id is not null do nothing;
  end if;
  return null;
end; $function$;

drop trigger if exists trg_booking_zrefund on public.bookings;
create trigger trg_booking_zrefund after update of status on public.bookings
  for each row when (new.status::text in ('cancelled', 'rejected') and old.status is distinct from new.status)
  execute function public.ledger_on_cancel();

-- backfill: orders already cancelled/rejected that still carry commission
insert into public.provider_ledger (provider_id, booking_id, kind, amount, note)
select b.provider_id, b.id, 'adjustment', -s.total,
       format('الطلب #%s اتلغى: العمولة اتشالت', b.booking_number)
  from public.bookings b
  join (select booking_id, sum(amount) as total from public.provider_ledger
         where kind in ('commission', 'online_earning') group by booking_id) s on s.booking_id = b.id
 where b.status::text in ('cancelled', 'rejected') and b.provider_id is not null and s.total <> 0
on conflict (booking_id, kind) where booking_id is not null do nothing;
