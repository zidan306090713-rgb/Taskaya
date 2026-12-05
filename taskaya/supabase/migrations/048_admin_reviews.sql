-- 048: admin moderation of laundry reviews (Phase C, admin "المغاسل" drawer → التقييمات)
--   1) admin_provider_reviews(p_provider, p_limit): last N reviews of a laundry INCLUDING hidden ones
--      (reviews_read hides them from everyone but the author) — stars, comment, customer first name, date, is_hidden.
--      Allowed: is_admin() or staff_can('providers') (view).
--   2) admin_set_review_hidden(p_review, p_hidden): hide/show one review, then recompute
--      provider_profiles.rating_avg/rating_count from NOT hidden reviews (same formula as refresh_provider_rating).
--      Allowed: is_admin() or staff_can('providers', true).

begin;

-- 1) read
create or replace function public.admin_provider_reviews(p_provider uuid, p_limit int default 20)
returns json language plpgsql stable security definer set search_path = public as $fn$
begin
  if not (public.is_admin() or public.staff_can('providers', false)) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(r order by r.created_at desc) from (
      select rv.id, rv.rating, nullif(trim(rv.comment), '') as comment, rv.created_at, rv.is_hidden,
             nullif(coalesce(nullif(trim(p.first_name), ''), split_part(trim(p.full_name), ' ', 1)), '') as first_name
      from reviews rv
      left join profiles p on p.id = rv.customer_id
      where rv.provider_id = p_provider
      order by rv.created_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) r
  ), '[]'::json);
end; $fn$;
revoke all on function public.admin_provider_reviews(uuid, int) from public, anon;
grant execute on function public.admin_provider_reviews(uuid, int) to authenticated;

-- 2) hide / show + recompute rating
create or replace function public.admin_set_review_hidden(p_review uuid, p_hidden boolean)
returns json language plpgsql security definer set search_path = public as $fn$
declare
  pid uuid;
  res json;
begin
  if not (public.is_admin() or public.staff_can('providers', true)) then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;

  update reviews set is_hidden = coalesce(p_hidden, false)
  where id = p_review
  returning provider_id into pid;
  if pid is null then
    raise exception 'REVIEW_NOT_FOUND';
  end if;

  -- trg_reviews_rating already does this; done again here so the result is explicit and returned
  perform set_config('app.bypass_guard', 'on', true);
  update provider_profiles set
    rating_avg = coalesce((select round(avg(rating)::numeric, 2) from reviews
                           where provider_id = pid and not is_hidden), 0),
    rating_count = (select count(*) from reviews where provider_id = pid and not is_hidden)
  where id = pid
  returning json_build_object('provider_id', id, 'rating_avg', rating_avg, 'rating_count', rating_count) into res;
  perform set_config('app.bypass_guard', 'off', true);

  return res;
end; $fn$;
revoke all on function public.admin_set_review_hidden(uuid, boolean) from public, anon;
grant execute on function public.admin_set_review_hidden(uuid, boolean) to authenticated;

commit;
