-- 036: إخفاء مقدم الخدمة التجريبي "برمجة" من التطبيق (مش مسح)
-- app_laundries + provider_public_read بيعرضوا بس status = 'approved'،
-- فـ 'suspended' بيخفيه من العملاء وبياناته وطلباته القديمة بتفضل زي ما هي.
-- للرجوع: update public.provider_profiles set status = 'approved' where business_name = 'برمجة';
update public.provider_profiles
   set status = 'suspended'
 where trim(business_name) = 'برمجة'
   and status = 'approved';

-- مفيش اختبار تلقائي: شغّل ده بعدها وتأكد إن الاسم مش موجود
-- select business_name from json_to_recordset(public.app_laundries()) as x(business_name text);
