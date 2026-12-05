# Phase B — آخر الفيز: SQL + deploy + تجربة

شغّل بالترتيب ده في **Supabase → SQL Editor**. كل migration جوه `begin; … commit;`، فلو فيها غلط مش هتتطبق نص.
"شغّل الملف" = افتح الملف من `supabase/migrations/`، انسخه كله، الصقه، Run.

---

## 1) VERIFY FIRST — إيه اللي اتطبق قبل كده

```sql
select
  coalesce((select string_agg(status::text, ',') from public.provider_profiles where trim(business_name) = 'برمجة'), 'not found') as m036_barmaga_status,
  to_regprocedure('public.set_booking_coupon(uuid,uuid)') is not null                                                   as m040_applied,
  coalesce((select pg_get_constraintdef(oid) like '%coupon_credit%' from pg_constraint where conname = 'provider_ledger_kind_check'), false) as m041_applied,
  to_regclass('public.payment_submissions') is not null                                                                 as m042_applied,
  coalesce((select prosrc like '%review_status%' from pg_proc where proname = 'app_provider' limit 1), false)            as m043_applied,
  to_regclass('public.customer_reviews') is not null                                                                    as m044_applied,
  to_regprocedure('public.provider_reviews(uuid,integer)') is not null                                                  as m045_applied,
  to_regprocedure('public.laundry_orders_page(integer,timestamp with time zone)') is not null                           as m046_applied,
  to_regprocedure('public.laundry_orders_search(text)') is not null                                                    as m047_applied;
```

المتوقع في الآخر: `suspended | true | true | true | true | true | true | true | true`.
أي حاجة `false` (أو `approved` في أول عمود) → شغّلها في الخطوة بتاعتها تحت. اللي `true` اتخطاها.

---

## 2) القديم لو ناقص (036 → 040 → 041 → 042)

| لو | شغّل | اختبار بعدها |
|---|---|---|
| `m036_barmaga_status = approved` | `036_hide_test_provider.sql` | العمود الأول في VERIFY بقى `suspended` |
| `m040_applied = false` | `040_order_coupons.sql` (لازم قبل 041) | `m040_applied = true` |
| `m041_applied = false` | `041_taskaya_funds_coupons.sql` | `m041_applied = true` |
| `m042_applied = false` | `042_laundry_payments.sql` | `m042_applied = true` |

---

## 3) 043 — قاعدة واحدة لظهور المغاسل (الجزء 1)

**قبلها شغّل ده** (043 بتكتب `prepare_booking` من جديد على أساس نسخة 002):

```sql
select (prosrc not like '%coupon%' and prosrc not like '%accepted_at%') as prepare_booking_is_002
from pg_proc where proname = 'prepare_booking';
```

- `true` → شغّل `043_laundry_visibility.sql`.
- `false` (أو أكتر من صف) → **وقّف هنا وماتكمّلش**، وابعت نتيجة:
  `select prosrc from pg_proc where proname = 'prepare_booking';`

اختبار بعدها:

```sql
-- مفيش خدمات مستنية مراجعة بتظهر في صفحة أي مغسلة — المتوقع: صفر صفوف
select pp.business_name, x->>'id' as ps_id
from provider_profiles pp
cross join lateral json_array_elements(public.app_provider(pp.id)->'services') x
join provider_services ps on ps.id = (x->>'id')::uuid
where ps.review_status <> 'approved';
```

---

## 4) 044 — التقييم في الاتجاهين (الجزء 3)

شغّل `044_two_way_rating.sql`. اختبار:

```sql
select
  to_regprocedure('public.rate_laundry(uuid,integer,text)') is not null  as has_rate_laundry,
  to_regprocedure('public.rate_customer(uuid,integer,text)') is not null as has_rate_customer,
  (select prosrc like '%customer_rating_avg%' from pg_proc where proname = 'laundry_orders' limit 1)        as laundry_orders_new,
  (select prosrc like '%المغسلة مش متاحة%' from pg_proc where proname = 'guard_booking_provider_open' limit 1) as guard_msg_new;
-- المتوقع: true | true | true | true
```

---

## 5) 045 — تقييمات صفحة المغسلة + "قيّم المغسلة ⭐" (متابعة الجزء 3)

شغّل `045_provider_reviews_rate_nudge.sql`. اختبار:

```sql
select
  (select json_typeof(public.app_provider(id)->'reviews') from provider_profiles where status = 'approved' limit 1) as reviews_is_array,
  (select (public.app_provider(id)->'profile')::jsonb ? 'hours' from provider_profiles where status = 'approved' limit 1) as profile_has_hours,
  (select prosrc like '%قيّم المغسلة%' from pg_proc where proname = 'after_booking_change' limit 1)            as completed_text_new;
-- المتوقع: array | true | true
```

---

## 6) 046 — السرعة (الجزء 4)

شغّل `046_speed.sql`. اختبار:

```sql
select
  (public.app_home()::jsonb ? 'directory') = false                                       as directory_gone,
  (public.app_home()::jsonb ? 'catalog_version')                                          as has_catalog_version,
  to_regprocedure('public.laundry_orders_page(integer,timestamp with time zone)') is not null as has_orders_page,
  (select count(*) from pg_indexes where indexname in (
     'idx_bookings_status_created','idx_bookings_coupon','idx_pay_sub_status_created',
     'idx_reviews_provider_visible','idx_user_coupons_active'))                           as new_indexes;
-- المتوقع: true | true | true | 5
```

---

## 7) 047 — بحث البوابة في كل الطلبات + العدد الحقيقي للمنتهي

شغّل `047_portal_search_closed_count.sql` (لازم بعد 046). اختبار:

```sql
select
  to_regprocedure('public.laundry_orders_search(text)') is not null                                   as has_search,
  (select prosrc like '%closed_count%' from pg_proc where proname = 'laundry_orders_page' limit 1)     as page_has_closed_count;
-- المتوقع: true | true
```

---

## 8) Deploy (مرة واحدة)

```bash
npx supabase functions deploy send-push --no-verify-jwt   # نص push "قيّم المغسلة ⭐"
```

تطبيق العميل: APK جديد (`npx eas-cli build -p android --profile preview`). البوابة: بتتنشر لوحدها مع الـ push.

---

## 9) جرّب على الموبايل / البوابة

**الجزء 1 — عرض المغاسل**
- [ ] افتح لينك مغسلة موقوفة (مثلًا "برمجة") → "المغسلة دي مش متاحة" + رجوع (مش تحميل على طول).
- [ ] مغسلة مقفولة بـ `away_until` → كارت رمادي في الرئيسية + بانر "راجعة …" في صفحتها + زرار الطلب مقفول.
- [ ] مغسلة من غير تقييمات → "جديدة" بدل 0.0.
- [ ] مغسلة فيها خدمة واحدة → مفيش كروت خدمات، والزرار "اطلب دلوقتي".
- [ ] إحصائية "يبدأ من <السعر> <الوحدة>" لو فيه سعر.
- [ ] اقفل النت وافتح الرئيسية → رسالة + "حاول تاني".
- [ ] الحجز: التفاصيل إجبارية (أقل من 5 حروف → الزرار مقفول)، "مواعيد المغسلة: …" تحت الساعات.
- [ ] حجز بعنوان جديد → اسأل عن إذن الموقع، والعنوان يتحفظ (ولو رفضت برضه يتحفظ).
- [ ] حجز بكوبون منتهي → علامة النجاح + "الطلب اتبعت من غير الكوبون: …".
- [ ] الـ intro: 3 سلايدز سجاد (استلام → غسيل → توصيل).

**الجزء 3 — التقييم**
- [ ] البوابة: وصّل طلب لـ "اتسلّم" → شارة "قيّم العميل" على الكارت + فورم التقييم في الطلب.
- [ ] الموبايل: push "… · قيّم المغسلة ⭐"؛ افتح طلباتي → الطلب يتفتح لوحده على التقييم **مرة واحدة**.
- [ ] ابعت تقييم → "تقييمك للمغسلة"؛ تاني مرة مايتفتحش لوحده.
- [ ] صفحة المغسلة: المتوسط + آخر 5 تقييمات (الاسم الأول + التاريخ). مغسلة من غير تقييمات → القسم مش ظاهر.
- [ ] البوابة: "العميل قيّمك" بيظهر، وكارت العميل في طلب جديد عليه "⭐ x (n)" أو "عميل جديد".

**الجزء 4 — السرعة**
- [ ] الرئيسية تفتح بسرعة بالموقع (القايمة مترتبة والمسافات ظاهرة من أول مرة).
- [ ] اسحب لتحت في الرئيسية / طلباتي / الكوينز → بيحدّث.
- [ ] البوابة: عمود "اتسلّم" فيه 20 + "تحميل المزيد" (لو عندك أكتر)؛ أرقام الرئيسية (إيراد الشهر + الأسبوع) صح.
- [ ] البوابة: سيب التاب دقيقتين وارجع → الطلبات بس اللي بتتحدث.
- [ ] البوابة: ابحث برقم طلب قديم (مش متحمّل) أو اسم عميل قديم → يظهر، ويتفتح.
- [ ] البوابة: رقم عمود/تاب "منتهية وملغية" = العدد الحقيقي، حتى لو المتحمّل 20 بس.
- [ ] البوابة: ارفع لوجو PNG شفاف وغلاف كبير → يترفعوا ويظهروا كويس (اللوجو من غير خلفية سودا).
