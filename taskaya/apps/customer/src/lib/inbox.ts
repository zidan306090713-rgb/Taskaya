import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { lang, tr } from '@/i18n';
import { supabase } from '@/lib/supabase';

/**
 * صندوق الإشعارات: طلب واحد للسيرفر (my_inbox) وكاش دقيقة.
 * "اتقرا ولا لأ" بيتحفظ على الموبايل بس (AsyncStorage) — صفر كتابة على السيرفر.
 */
export type InboxItem = {
  id: string;
  kind: 'booking' | 'broadcast' | 'service_review' | 'other';
  title: string;
  body: string | null;
  created_at: string;
  url: string | null;
  booking_number: number | null;
  booking_id: string | null;
  status: string | null;
  svc_ar: string | null;
  svc_en: string | null;
  price: number | null;
  is_customer: boolean;
  quote: 'accepted' | 'rejected' | null;
};
type State = { uid: string | null; items: InboxItem[] | null; at: number; readAll: number; read: string[] };

let st: State = { uid: null, items: null, at: 0, readAll: 0, read: [] };
const subs = new Set<() => void>();
const set = (patch: Partial<State>) => {
  st = { ...st, ...patch };
  subs.forEach((f) => f());
};
const key = (uid: string) => `taskaya.inbox.v1.${uid}`;
const save = () => {
  if (st.uid) AsyncStorage.setItem(key(st.uid), JSON.stringify({ readAll: st.readAll, read: st.read })).catch(() => {});
};

async function loadRead(uid: string) {
  const raw = await AsyncStorage.getItem(key(uid)).catch(() => null);
  try {
    const j = raw ? JSON.parse(raw) : null;
    return { readAll: Number(j?.readAll) || 0, read: Array.isArray(j?.read) ? (j.read as string[]) : [] };
  } catch {
    return { readAll: 0, read: [] as string[] };
  }
}

let inflight: Promise<void> | null = null;
export async function loadInbox(uid: string, force = false): Promise<void> {
  if (st.uid !== uid) {
    const r = await loadRead(uid);
    st = { uid, items: null, at: 0, ...r };
    subs.forEach((f) => f());
  }
  // 3 دقايق: الإشعار الجديد (push) والسحب لتحت بيجيبوا من السيرفر على طول
  if (!force && st.items && Date.now() - st.at < 3 * 60_000) return;
  if (inflight) return inflight;
  inflight = (async () => {
    const { data, error } = await supabase.rpc('my_inbox');
    if (error) {
      console.warn('my_inbox', error.message);
      if (!st.items) set({ items: [] });
      return;
    }
    const items = ((data ?? []) as InboxItem[]).map((i) => ({ ...i, price: i.price == null ? null : Number(i.price) }));
    const ids = new Set(items.map((i) => i.id));
    set({ items, at: Date.now(), read: st.read.filter((id) => ids.has(id)) });
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

const unreadIn = (s: State, i: InboxItem) => Date.parse(i.created_at) > s.readAll && !s.read.includes(i.id);

export function markRead(id: string) {
  if (st.read.includes(id)) return;
  set({ read: [...st.read, id] });
  save();
}
export function markAllRead() {
  set({ readAll: Date.now(), read: [] });
  save();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
export function useInbox() {
  const s = useSyncExternalStore(subscribe, () => st, () => st);
  const unread = s.items ? s.items.filter((i) => unreadIn(s, i)).length : 0;
  return { items: s.items, unread, isUnread: (i: InboxItem) => unreadIn(s, i) };
}

// نص الإشعار بلغة التطبيق (إشعارات حجز العميل بتتكتب من الحالة نفسها)
const BOOKING: Record<string, [string, string]> = {
  accepted: ['تم قبول طلبك', 'Request accepted'],
  confirmed: ['طلبك مؤكد', 'Order confirmed'],
  awaiting_customer_approval: ['عرض سعر وصلك', 'Price quote received'],
  picked_up: ['المغسلة استلمت السجاد', 'Carpets picked up'],
  in_progress: ['جاري تنظيف السجاد', 'Cleaning in progress'],
  ready: ['السجاد جاهز للتسليم', 'Carpets are ready'],
  out_for_delivery: ['السجاد في الطريق إليك', 'On the way to you'],
  completed: ['تم تسليم السجاد', 'Carpets delivered'],
  cancelled: ['تم إلغاء الطلب', 'Order cancelled'],
  rejected: ['المغسلة اعتذرت عن طلبك', 'The laundry declined your order'],
};
export function textOf(i: InboxItem): { title: string; body: string } {
  const t = i.status ? BOOKING[i.status] : undefined;
  if (i.kind === 'booking' && i.is_customer && t) {
    const svc = (lang === 'ar' ? i.svc_ar : i.svc_en) ?? '';
    if (i.status === 'awaiting_customer_approval' && i.price != null) {
      const p = i.price.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');
      return { title: tr(...t), body: tr(`${p} ج.م لخدمة ${svc} · اضغط للرد`, `${p} EGP for ${svc} · Tap to reply`) };
    }
    return { title: tr(...t), body: svc };
  }
  if (i.kind === 'booking' && !i.is_customer && i.status) return proTextOf(i);
  // عناوين إشعارات المنشورات (056) بلغة التطبيق — الكلام اللي جوه (اسم المغسلة/السعر/الرقم) زي ما هو
  const pt = i.url === '/posts' ? POST_TITLES[i.title] : undefined;
  if (pt) return { title: tr(...pt), body: i.body ?? '' };
  return { title: i.title, body: i.body ?? '' };
}

const POST_TITLES: Record<string, [string, string]> = {
  'منشور جديد': ['منشور جديد', 'New post'],
  'عرض سعر جديد على منشورك': ['عرض سعر جديد على منشورك', 'New offer on your post'],
  'عرض اتعدّل على منشورك': ['عرض اتعدّل على منشورك', 'An offer on your post was updated'],
  'منشور اتقفل': ['منشور اتقفل', 'Post closed'],
  'العميل اختار عرض تاني': ['العميل اختار عرض تاني', 'The customer chose another offer'],
};

// نفس نصوص push بتاعة مقدم الخدمة (send-push → proText)
function proTextOf(i: InboxItem): { title: string; body: string } {
  const svc = (lang === 'ar' ? i.svc_ar : i.svc_en) ?? '';
  const dot = (...p: (string | null | false)[]) => p.filter(Boolean).join(' · ');
  if (i.status === 'pending' && !i.quote) return { title: tr('طلب جديد', 'New order'), body: dot(svc, tr('ابعت عرض السعر', 'Send your quote')) };
  if (i.status === 'cancelled') return { title: tr('تم إلغاء الطلب', 'Order cancelled'), body: svc };
  if (i.quote === 'accepted') {
    const p = i.price != null ? i.price.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US') : null;
    return { title: tr('العميل وافق على السعر', 'Customer accepted your price'), body: dot(svc, p && tr(`${p} ج.م`, `${p} EGP`)) };
  }
  if (i.quote === 'rejected')
    return { title: tr('العميل رفض عرض السعر', 'Customer declined your quote'), body: dot(svc, tr('تقدر تبعت عرض جديد', 'You can send a new quote')) };
  const l = PRO_STATUS[i.status ?? ''];
  return { title: tr('تحديث على الطلب', 'Order update'), body: dot(svc, l ? tr(...l) : null) };
}
const PRO_STATUS: Record<string, [string, string]> = {
  confirmed: ['الطلب مؤكد', 'Order confirmed'],
  picked_up: ['تم الاستلام', 'Picked up'],
  in_progress: ['جاري التنظيف', 'Cleaning'],
  ready: ['جاهز للتسليم', 'Ready for delivery'],
  out_for_delivery: ['في الطريق للعميل', 'Out for delivery'],
  completed: ['تم التسليم', 'Delivered'],
  rejected: ['مرفوض', 'Rejected'],
};

// "ملاحظة" للتنقّل: صفحة الإشعارات بتسيبها وترجع (back)، والتابات الموجودة تنفّذها أول ما تظهر
// (لو اتنقلنا من صفحة الإشعارات نفسها، Expo Router بيبني تابات جديدة فوق القديمة)
let pendingNav: unknown = null;
export function setPendingNav(href: unknown) {
  pendingNav = href;
}
export function takePendingNav(): unknown {
  const h = pendingNav;
  pendingNav = null;
  return h;
}
