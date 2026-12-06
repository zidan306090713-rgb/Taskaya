// ===== إشعارات المتصفح (Web Push) =====
// المغسلة بتدوس "فعّل التنبيهات" مرة واحدة → المتصفح بيدّينا اشتراك → بنحفظه (save_web_push)
// → send-push بيبعتله كل إشعار للمغسلة (طلب جديد، رد العميل…) حتى لو البوابة مقفولة.
import { dropWebPush, saveWebPush } from './data';

// المفتاح العام (مش سر) — الخاص في secrets بتاعة send-push بس
const VAPID_PUBLIC = 'BJLu8TBovR65jErAbrzCbR2ciz7ggBzd4F2Pha0mOSSwahwGGC_QqQ6_-9QpcKsdEFU_nEEWNxn5SkMuS38fAmI';

export type PushState = 'unsupported' | 'denied' | 'off' | 'on';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSub(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  return (await currentSub()) ? 'on' : 'off';
}

// بتطلب الإذن (لازم من ضغطة زرار) وبتحفظ الاشتراك
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm === 'denied') return 'denied';
  if (perm !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) }));
  const err = await saveWebPush(sub);
  if (err) throw new Error(err);
  return 'on';
}

// بعد الدخول: لو الإذن موجود من قبل، نتأكد إن المتصفح ده مربوط بالمغسلة اللي داخلة دلوقتي
export async function syncPush(): Promise<PushState> {
  if (pushSupported() && Notification.permission === 'granted') {
    await navigator.serviceWorker.register('/sw.js');
    const sub = await currentSub();
    if (sub) await saveWebPush(sub);
  }
  return pushState();
}

// قبل الخروج: المتصفح ده يبطّل يستقبل إشعارات المغسلة دي
export async function disablePush(): Promise<void> {
  const sub = await currentSub();
  if (!sub) return;
  await dropWebPush(sub.endpoint);
  await sub.unsubscribe();
}
