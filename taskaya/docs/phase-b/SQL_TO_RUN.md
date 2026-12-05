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
  coalesce((select prosrc like '%review_status%' from pg_proc where proname = 'app_provider' limit 1), false) as m043_applied;
```

المتوقع بعد ما كله يتطبق: `suspended | true | true | true | true`.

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

`supabase/migrations/043_laundry_visibility.sql` — كله جوه `begin; … commit;`، فلو فيه غلط مش هيطبق نص.

بعده شغّل الـ VERIFY تاني (لازم `m043_applied = true`)، وجرّب:

```sql
-- مفيش خدمات مستنية مراجعة أو تبع أقسام مقفولة بتظهر في صفحة أي مغسلة
select pp.business_name, x->>'id' as ps_id
from provider_profiles pp, json_array_elements(public.app_provider(pp.id)->'services') x
join provider_services ps on ps.id = (x->>'id')::uuid
where ps.review_status <> 'approved';
-- المتوقع: صفر صفوف
```
