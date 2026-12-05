# SQL to run (Supabase → SQL Editor)

## 1) VERIFY FIRST — شغّل ده الأول وشوف إيه اللي اتطبق

```sql
select
  -- 036: "برمجة" لازم تبقى suspended (أو مش موجودة خالص)
  coalesce((select string_agg(status::text, ',') from public.provider_profiles where trim(business_name) = 'برمجة'), 'not found') as m036_barmaga_status,
  -- 040: دالة الكوبون على الطلب
  to_regprocedure('public.set_booking_coupon(uuid,uuid)') is not null as m040_applied,
  -- 041: نوع coupon_credit في دفتر المغسلة
  coalesce((select pg_get_constraintdef(oid) like '%coupon_credit%' from pg_constraint where conname = 'provider_ledger_kind_check'), false) as m041_applied,
  -- 042: جدول طلبات سداد المديونية
  to_regclass('public.payment_submissions') is not null as m042_applied,
  -- 043: app_provider بقى بيفلتر review_status
  coalesce((select prosrc like '%review_status%' from pg_proc where proname = 'app_provider' limit 1), false) as m043_applied,
  -- 044: جدول تقييم المغاسل للعملاء
  to_regclass('public.customer_reviews') is not null as m044_applied;
```

المتوقع بعد ما كله يتطبق: `suspended | true | true | true | true | true`.

## 2) لو حاجة طلعت false / approved — شغّلها بالترتيب ده

| لو | شغّل الملف |
|---|---|
| `m036_barmaga_status = approved` | `supabase/migrations/036_hide_test_provider.sql` |
| `m040_applied = false` | `supabase/migrations/040_order_coupons.sql` (لازم قبل 041) |
| `m041_applied = false` | `supabase/migrations/041_taskaya_funds_coupons.sql` |
| `m042_applied = false` | `supabase/migrations/042_laundry_payments.sql` |

كل ملف: افتحه، انسخ كله، الصقه في SQL Editor، Run. 036 قصير:

```sql
update public.provider_profiles set status = 'suspended'
 where trim(business_name) = 'برمجة' and status = 'approved';
```

## 3) الجديد في الجزء 1 — 043 (لازم)

**قبل 043 شغّل ده** (043 بيكتب `prepare_booking` من جديد على أساس نسخة 002؛ لازم نتأكد إن محدش عدّلها على السيرفر):

```sql
select (prosrc not like '%coupon%' and prosrc not like '%accepted_at%') as prepare_booking_is_002
from pg_proc where proname = 'prepare_booking';
```

- `true` → كمّل وشغّل 043.
- `false` (أو أكتر من صف) → **وقّف وماتشغّلش 043**، وابعت نتيجة ده:
  `select prosrc from pg_proc where proname = 'prepare_booking';`

`supabase/migrations/043_laundry_visibility.sql` — كله جوه `begin; … commit;`، فلو فيه غلط مش هيطبق نص.

بعده شغّل الـ VERIFY تاني (لازم `m043_applied = true`)، وجرّب:

```sql
-- مفيش خدمات مستنية مراجعة بتظهر في صفحة أي مغسلة
select pp.business_name, x->>'id' as ps_id
from provider_profiles pp
cross join lateral json_array_elements(public.app_provider(pp.id)->'services') x
join provider_services ps on ps.id = (x->>'id')::uuid
where ps.review_status <> 'approved';
-- المتوقع: صفر صفوف
```

## 4) الجزء 3 — 044 (التقييم في الاتجاهين، لازم بعد 043)

`supabase/migrations/044_two_way_rating.sql` — جوه `begin; … commit;`. بيعمل:
جدول `customer_reviews` + `rate_laundry()` + `rate_customer()` + `laundry_orders()` جديدة + رسالة "المغسلة مش متاحة دلوقتي".

بعده:

```sql
select
  to_regprocedure('public.rate_laundry(uuid,integer,text)') is not null as has_rate_laundry,
  to_regprocedure('public.rate_customer(uuid,integer,text)') is not null as has_rate_customer,
  (select prosrc like '%customer_rating_avg%' from pg_proc where proname = 'laundry_orders' limit 1) as laundry_orders_new,
  (select prosrc like '%المغسلة مش متاحة%' from pg_proc where proname = 'guard_booking_provider_open' limit 1) as guard_msg_new;
-- المتوقع: true | true | true | true
```
