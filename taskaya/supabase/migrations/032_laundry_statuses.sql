alter type public.booking_status add value if not exists 'picked_up' before 'in_progress';
alter type public.booking_status add value if not exists 'ready' after 'in_progress';
alter type public.booking_status add value if not exists 'out_for_delivery' after 'ready';
