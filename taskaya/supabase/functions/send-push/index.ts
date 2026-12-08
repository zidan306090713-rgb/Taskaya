// send-push: بتتنادى من قاعدة البيانات في حالتين:
//  1) {id}: إشعار حجز/مراجعة لمستخدم واحد (صف في notifications)
//  2) {broadcast_id}: رسالة جماعية = صف واحد في broadcasts → بنبعتها لكل موبايلات المستلمين على دفعات
// آمنة من غير مفتاح: بتاخد رقم بس وبتقرأ الباقي بنفسها، وكل حاجة بتتبعت مرة واحدة (pushed_at)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Web Push (بوابة المغاسل على المتصفح): مفاتيح VAPID في secrets؛ لو مش موجودة بنكمّل بـ Expo بس
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
let webOn = false;
try {
  if (VAPID_PUBLIC && VAPID_PRIVATE) {
    webpush.setVapidDetails('https://taskaya-admin.zidan306090713.workers.dev', VAPID_PUBLIC, VAPID_PRIVATE);
    webOn = true;
  }
} catch (e) {
  console.error('vapid setup failed', e);
}
type WebSub = { endpoint: string; p256dh: string; auth: string };

// بيبعت لكل متصفح مشترك، وبيشيل الاشتراكات اللي اتلغت (404/410)
async function deliverWeb(subs: WebSub[], payload: Record<string, unknown>) {
  if (!webOn || !subs.length) return;
  const body = JSON.stringify(payload);
  const dead: string[] = [];
  await Promise.all(
    subs.map(async (w) => {
      try {
        await webpush.sendNotification({ endpoint: w.endpoint, keys: { p256dh: w.p256dh, auth: w.auth } }, body, {
          TTL: 86400,
          urgency: 'high',
        });
      } catch (e) {
        const code = (e as { statusCode?: number })?.statusCode;
        if (code === 404 || code === 410) dead.push(w.endpoint);
        else console.error('web push failed', code ?? e);
      }
    }),
  );
  if (dead.length) await db.from('web_push_subs').delete().in('endpoint', dead);
}

type Lang = 'ar' | 'en';
type Msg = { to: string; title: string; body: string; sound: 'default'; channelId: string; priority: 'high'; data: Record<string, unknown> };
const TZ = 'Africa/Cairo';
const SEP = ' · ';

function dayKey(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function when(lang: Lang, iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const ar = lang === 'ar';
  const loc = ar ? 'ar-EG' : 'en-US';
  const time = new Intl.DateTimeFormat(loc, { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(d);
  const diff = Math.round((Date.parse(dayKey(d)) - Date.parse(dayKey(new Date()))) / 86400000);
  let day: string;
  if (diff === 0) day = ar ? 'اليوم' : 'Today';
  else if (diff === 1) day = ar ? 'غدًا' : 'Tomorrow';
  else if (diff > 1 && diff < 7) day = new Intl.DateTimeFormat(loc, { timeZone: TZ, weekday: 'long' }).format(d);
  else day = new Intl.DateTimeFormat(loc, { timeZone: TZ, day: 'numeric', month: 'long' }).format(d);
  return `${day}${ar ? '، ' : ', '}${time}`;
}

type Ctx = { svc: string; when: string | null; who: string | null; price: string | null; reason: string | null; rejectWhy?: string | null };
const join = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(SEP);

// Fixed cancel reasons written by the DB in Arabic -> English. Free-text reasons stay as typed.
const FIXED_REASONS: Record<string, string> = {
  'رفض العميل عرض السعر': 'Price quote declined',
};
function reasonText(lang: Lang, raw: string | null | undefined): string | null {
  const r = raw?.trim();
  if (!r) return null;
  return lang === 'ar' ? r : FIXED_REASONS[r] ?? r;
}

function text(lang: Lang, status: string, c: Ctx): [string, string] | null {
  const ar = lang === 'ar';
  const t = (a: string, e: string) => (ar ? a : e);
  // نفس عناوين صفحة الإشعارات في التطبيق (lib/inbox.ts → BOOKING)
  switch (status) {
    case 'accepted':
      return [t('تم قبول طلبك 👍', 'Request accepted 👍'), join(c.svc, c.who)];
    case 'confirmed':
      return [t('طلبك مؤكد ✅', 'Order confirmed ✅'), join(c.svc, c.who, t('المغسلة هتتواصل معاك للاستلام', 'The laundry will contact you for pickup'))];
    case 'awaiting_customer_approval':
      return [
        t('عرض سعر وصلك 💬', 'Price quote received 💬'),
        ar ? join(`${c.price} ج.م لخدمة ${c.svc}`, 'اضغط للرد') : join(`${c.price} EGP for ${c.svc}`, 'Tap to reply'),
      ];
    case 'picked_up':
      return [t('المغسلة استلمت السجاد 🧺', 'Carpets picked up 🧺'), join(c.svc, c.who)];
    case 'in_progress':
      return [t('جاري تنظيف السجاد 🫧', 'Cleaning in progress 🫧'), join(c.svc, c.who)];
    case 'ready':
      return [t('السجاد جاهز للتسليم ✨', 'Carpets are ready ✨'), join(c.svc, t('هنبلغك أول ما يخرج للتوصيل', "We'll tell you when it's on the way"))];
    case 'out_for_delivery':
      return [t('السجاد في الطريق إليك 🚚', 'On the way to you 🚚'), join(c.svc, t('خليك قريب من الموبايل', 'Keep your phone nearby'))];
    case 'completed':
      return [t('تم تسليم السجاد 🎉', 'Carpets delivered 🎉'), join(c.svc, t('شكرًا لاختيارك TASKAYA', 'Thanks for choosing TASKAYA'), t('قيّم المغسلة ⭐', 'Rate the laundry ⭐'))];
    case 'cancelled':
      return [t('تم إلغاء الطلب', 'Order cancelled'), join(c.svc, c.reason)];
    case 'rejected':
      return [t('المغسلة اعتذرت عن طلبك', 'The laundry declined your order'), join(c.svc, t('تقدر تختار مغسلة تانية', 'You can choose another laundry'))];
    default:
      return null;
  }
}

// نصوص مقدم الخدمة (بيوصله: طلب جديد، رد العميل على عرض السعر، إلغاء)
function proText(lang: Lang, status: string, quote: string | null, c: Ctx): [string, string] {
  const ar = lang === 'ar';
  if (status === 'pending' && !quote) return [ar ? 'طلب جديد 🔔' : 'New order 🔔', join(c.svc, ar ? 'ابعت عرض السعر' : 'Send your quote')];
  if (status === 'cancelled') return [ar ? 'تم إلغاء الطلب ❌' : 'Order cancelled ❌', join(c.svc, c.reason)];
  if (quote === 'accepted')
    return [ar ? 'العميل وافق على السعر ✅' : 'Customer accepted your price ✅', join(c.svc, c.price && (ar ? `${c.price} ج.م` : `${c.price} EGP`))];
  if (quote === 'rejected')
    return [ar ? 'العميل رفض عرض السعر' : 'Customer declined your quote', join(c.svc, c.rejectWhy, ar ? 'تقدر تبعت عرض جديد' : 'You can send a new quote')];
  const label: Record<string, [string, string]> = {
    confirmed: ['الطلب مؤكد', 'Order confirmed'],
    picked_up: ['تم الاستلام', 'Picked up'],
    in_progress: ['جاري التنظيف', 'Cleaning'],
    ready: ['جاهز للتسليم', 'Ready for delivery'],
    out_for_delivery: ['في الطريق للعميل', 'Out for delivery'],
    completed: ['تم التسليم', 'Delivered'],
    rejected: ['مرفوض', 'Rejected'],
  };
  const l = label[status];
  return [ar ? 'تحديث على الطلب' : 'Order update', join(c.svc, l ? l[ar ? 0 : 1] : null)];
}

// بيبعت على دفعات (Expo بيقبل 100 في الطلب) وبيشيل الموبايلات اللي التطبيق اتمسح منها
async function deliver(messages: Msg[]) {
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(chunk),
    });
    // deno-lint-ignore no-explicit-any
    const out: any = await res.json().catch(() => null);
    const dead = ((out?.data ?? []) as Array<{ status?: string; details?: { error?: string } }>)
      .map((r, j) => (r?.status === 'error' && r?.details?.error === 'DeviceNotRegistered' ? chunk[j].to : null))
      .filter((x): x is string => !!x);
    if (dead.length) await db.from('push_tokens').delete().in('token', dead);
  }
}

async function pushBroadcast(id: string) {
  const { data: b } = await db
    .from('broadcasts')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', id)
    .is('pushed_at', null)
    .select('title, body')
    .maybeSingle();
  if (!b) return new Response('skip');
  const { data: tokens } = await db.rpc('broadcast_tokens', { p_broadcast: id });
  const list = (tokens ?? []) as Array<{ token: string; lang: string }>;
  if (!list.length) return new Response('no devices');
  await deliver(
    list.map((t) => ({
      to: t.token,
      title: b.title,
      body: b.body,
      sound: 'default',
      channelId: 'default',
      priority: 'high',
      data: { url: '/inbox', broadcast_id: id },
    })),
  );
  return new Response('ok');
}

async function pushNotification(id: string) {
  // deno-lint-ignore no-explicit-any
  const { data: n }: { data: any } = await db
    .from('notifications')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', id)
    .is('pushed_at', null)
    .select('user_id, title, body, data')
    .maybeSingle();
  if (!n) return new Response('skip');

  const bookingId: string | null = n.data?.booking_id ?? null;
  // المنشورات (056): إشعار عن منشور من غير حجز → يفتح صفحة المنشورات (مش /orders?open=undefined)
  const postId: string | null = !bookingId ? n.data?.post_id ?? null : null;
  // الموبايلات + متصفحات البوابة + الحجز (ومعاه اسم مقدم الخدمة) في نفس الوقت
  // deno-lint-ignore no-explicit-any
  const [tokRes, bkRes, webRes]: any[] = await Promise.all([
    db.from('push_tokens').select('token, lang').eq('user_id', n.user_id),
    bookingId
      ? db
          .from('bookings')
          .select('status, quoted_price, customer_id, provider_id, scheduled_at, cancel_reason, quote_reject_reason, services(name_ar, name_en), provider_profiles(business_name)')
          .eq('id', bookingId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    webOn ? db.from('web_push_subs').select('endpoint, p256dh, auth').eq('user_id', n.user_id) : Promise.resolve({ data: [] }),
  ]);
  const tokens = (tokRes.data ?? []) as Array<{ token: string; lang: string }>;
  const subs = (webRes.data ?? []) as WebSub[];
  if (!tokens.length && !subs.length) return new Response('no devices');

  const booking = bkRes.data;
  const who: string | null = booking?.provider_profiles?.business_name?.trim() || null;
  const forCustomer = booking && booking.customer_id === n.user_id;
  const forProvider = booking && !forCustomer && booking.provider_id === n.user_id;
  const url: string = forProvider ? '/pro/requests' : n.data?.url ?? '/orders';

  const pairFor = (lang: Lang): [string, string] => {
    let pair: [string, string] | null = null;
    // "عرضك اتقبل" (accept_post_offer) بيتبعت بنصه زي ما هو — مش نص حالة الطلب العادي
    const fromPost = n.title?.startsWith('عرضك اتقبل');
    if ((forCustomer || forProvider) && !fromPost) {
      const status: string = n.data?.status ?? booking.status;
      const ctx: Ctx = {
        svc: (lang === 'ar' ? booking.services?.name_ar : booking.services?.name_en) ?? '',
        when: when(lang, booking.scheduled_at),
        who,
        price: booking.quoted_price != null ? new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US').format(Number(booking.quoted_price)) : null,
        reason: reasonText(lang, booking.cancel_reason),
        rejectWhy: booking.quote_reject_reason?.trim() || null,
      };
      pair = forCustomer ? text(lang, status, ctx) : proText(lang, status, n.data?.quote ?? null, ctx);
    }
    return pair ?? [n.title, n.body ?? ''];
  };

  const messages: Msg[] = tokens.map((t) => {
    const [title, body] = pairFor(t.lang === 'en' ? 'en' : 'ar');
    return {
      to: t.token,
      title,
      body,
      sound: 'default',
      channelId: 'default',
      priority: 'high',
      data: postId ? { url: '/posts', post_id: postId } : { url, booking_id: bookingId },
    };
  });
  if (messages.length) await deliver(messages);

  if (subs.length) {
    const [title, body] = pairFor('ar');
    await deliverWeb(subs, {
      title,
      body,
      url: forProvider && bookingId ? '/orders?open=' + bookingId : postId ? '/posts?open=' + postId : '/',
      tag: bookingId ?? postId ?? id,
    });
  }
  return new Response('ok');
}

const PUSH_SECRET = Deno.env.get('PUSH_SECRET') ?? '';

// constant-time compare; fails closed when the secret is not set
function authorized(req: Request): boolean {
  const got = req.headers.get('x-push-secret') ?? '';
  if (!PUSH_SECRET || got.length !== PUSH_SECRET.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ PUSH_SECRET.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !authorized(req)) return new Response('unauthorized', { status: 401 });
  try {
    const payload = await req.json().catch(() => null);
    if (typeof payload?.broadcast_id === 'string') return await pushBroadcast(payload.broadcast_id);
    if (typeof payload?.id === 'string') return await pushNotification(payload.id);
    return new Response('bad request', { status: 400 });
  } catch (e) {
    console.error('send-push failed', e);
    return new Response('error', { status: 500 });
  }
});
