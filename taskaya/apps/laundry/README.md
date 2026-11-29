# TASKAYA — بوابة المغاسل (apps/laundry)

بوابة ويب لمغاسل السجاد: الطلبات (عروض الأسعار + حالة الطلب) · المحفظة · بيانات المغسلة.

- Vite + React 19 + react-query + supabase-js (نفس إعداد `apps/admin`)، عربي RTL.
- نفس متغيرات `apps/admin` في `.env.local`: `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY` (anon بس — ممنوع service_role).
- الدخول: موبايل + كلمة سر (الحسابات بيعملها الأدمن من `create-provider`). الحسابات اللي مش `role = provider` بتتعمل خروج.

## قواعد
- **كل** كلام Supabase في `src/lib/data.ts` بس — الصفحات مابتكلمش supabase.
- **كل** الحالات (الاسم + العربي + اللون + التبويب + الخطوة الجاية) في `src/lib/status.ts`.
- لما الـ migration الجديدة تنزل: عدّل الملفين دول بس.

## تشغيل
```bash
npm install
npm run dev      # http://localhost:5174
npm run build
```
