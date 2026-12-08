import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { tr } from '@/i18n';
import { invalidateBookings } from '@/lib/api';
import { supabase } from '@/lib/supabase';

/**
 * المنشورات (056): العميل ينشر طلب → كل المغاسل المعتمدة تبعت عروض → يقبل عرض = طلب مؤكد.
 * كل الكتابة من الـ RPCs بس، والصور في bucket خاص اسمه posts تحت <uid>/ وبنعرضها بروابط موقّعة.
 */
export type PostStatus = 'open' | 'expired' | 'accepted' | 'closed';
export type PostOffer = {
  id: string;
  price: number;
  note: string | null;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  at: string;
  provider_id: string;
  name: string;
  logo: string | null;
  rating: number | null;
  rating_count: number | null;
  km: number | null;
};
export type MyPost = {
  id: string;
  post_number: number;
  body: string;
  images: string[];
  created_at: string;
  expires_at: string;
  booking_id: string | null;
  status: PostStatus;
  area_ar: string | null;
  area_en: string | null;
  address_label: string | null;
  offers: PostOffer[];
};

// ===== منشوراتي: كاش دقيقة (أي نشر/قبول/قفل/إشعار بيمسحه) =====
let store: { uid: string; at: number; data: MyPost[] } | null = null;
let inflight: Promise<MyPost[]> | null = null;

export function invalidatePosts() {
  store = null;
}

export function peekMyPosts(uid: string): MyPost[] | null {
  return store?.uid === uid ? store.data : null;
}

export async function getMyPosts(uid: string, force = false): Promise<MyPost[]> {
  if (!force && store?.uid === uid && Date.now() - store.at < 60_000) return store.data;
  if (inflight) return inflight;
  inflight = (async () => {
    const { data, error } = await supabase.rpc('my_posts');
    if (error) throw error;
    const list = ((data ?? []) as MyPost[]).map((p) => ({
      ...p,
      images: p.images ?? [],
      offers: (p.offers ?? []).map((o) => ({
        ...o,
        price: Number(o.price),
        rating: o.rating == null ? null : Number(o.rating),
        km: o.km == null ? null : Number(o.km),
      })),
    }));
    store = { uid, at: Date.now(), data: list };
    return list;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

// ===== الكتابة =====
export async function createPost(body: string, addressId: string, images: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('create_post', { p_body: body.trim(), p_address: addressId, p_images: images });
  if (error) throw error;
  invalidatePosts();
  return data as string;
}

export async function closePost(postId: string): Promise<void> {
  const { error } = await supabase.rpc('close_post', { p_post: postId });
  invalidatePosts();
  if (error) throw error;
}

// بيرجّع رقم الحجز الجديد (طلب مؤكد بسعر العرض)
export async function acceptOffer(offerId: string, couponId: string | null = null): Promise<string> {
  const { data, error } = await supabase.rpc('accept_post_offer', { p_offer: offerId, p_coupon: couponId });
  invalidatePosts();
  if (error) throw error;
  invalidateBookings();
  return data as string;
}

// ===== الصور =====
const MAX_SIDE = 1600;

// بنصغّر الصورة (أطول ضلع 1600) ونحوّلها JPEG قبل الرفع — بيوفّر نت ومساحة
export async function uploadPostImage(uid: string, asset: { uri: string; width?: number; height?: number }, n: number): Promise<string> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const w = asset.width ?? 0;
  const h = asset.height ?? 0;
  if (w > MAX_SIDE || h > MAX_SIDE) ctx.resize(w >= h ? { width: MAX_SIDE } : { height: MAX_SIDE });
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  const buf = await (await fetch(out.uri)).arrayBuffer();
  const path = `${uid}/${Date.now()}-${n}.jpg`;
  const { error } = await supabase.storage.from('posts').upload(path, buf, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

// لو النشر فشل بعد الرفع: نمسح الصور اللي اترفعت (مش مهم لو فشل)
export async function removePostImages(paths: string[]) {
  if (paths.length) await supabase.storage.from('posts').remove(paths).catch(() => {});
}

// روابط موقّعة (ساعة) — بنخزنها 50 دقيقة عشان مانطلبش نفس الصورة تاني
const signed = new Map<string, { url: string; at: number }>();
const SIGN_TTL = 50 * 60_000;

export async function signPostImages(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const need: string[] = [];
  for (const p of paths) {
    const hit = signed.get(p);
    if (hit && Date.now() - hit.at < SIGN_TTL) out[p] = hit.url;
    else need.push(p);
  }
  if (need.length) {
    const { data } = await supabase.storage.from('posts').createSignedUrls(need, 3600);
    for (const r of data ?? []) {
      if (r.path && r.signedUrl) {
        signed.set(r.path, { url: r.signedUrl, at: Date.now() });
        out[r.path] = r.signedUrl;
      }
    }
  }
  return out;
}

// ===== الأخطاء → نص مفهوم =====
const ERRORS: Record<string, [string, string]> = {
  BODY_TOO_SHORT: ['اكتب تفاصيل أكتر عن طلبك (5 حروف على الأقل)', 'Describe your request a bit more (at least 5 characters)'],
  BODY_TOO_LONG: ['الوصف طويل أوي (1000 حرف بالكتير)', 'Description is too long (max 1000 characters)'],
  ADDRESS_REQUIRED: ['اختار عنوان', 'Pick an address'],
  TOO_MANY_IMAGES: ['4 صور بالكتير', 'Up to 4 photos'],
  BAD_IMAGE: ['في صورة فيها مشكلة، شيلها وارفعها تاني', 'A photo has a problem, remove it and add it again'],
  TOO_MANY_OPEN_POSTS: ['عندك 3 منشورات مفتوحة، اقفل واحد الأول', 'You already have 3 open posts, close one first'],
  CUSTOMERS_ONLY: ['المنشورات للعملاء بس', 'Posts are for customers only'],
  POST_CLOSED: ['المنشور ده اتقفل أو خلص وقته', 'This post is closed or expired'],
  OFFER_CLOSED: ['العرض ده مبقاش متاح', 'This offer is no longer available'],
  OFFER_NOT_AVAILABLE: ['المغسلة سحبت العرض أو عدّلته، حدّث الصفحة', 'The laundry withdrew or changed this offer, refresh'],
  LAUNDRY_UNAVAILABLE: ['المغسلة دي مش متاحة دلوقتي، اختار عرض تاني', 'This laundry is unavailable now, pick another offer'],
  PROVIDER_UNAVAILABLE: ['المغسلة دي قافلة دلوقتي، اختار عرض تاني', 'This laundry is closed right now, pick another offer'],
  BAD_PRICE: ['السعر مش مظبوط', 'Invalid price'],
  NOTE_TOO_LONG: ['الملاحظة طويلة أوي', 'Note is too long'],
  NOT_FOUND: ['المنشور مش موجود', 'Post not found'],
  NOT_ALLOWED: ['مش مسموح', 'Not allowed'],
};

export function postError(e: unknown): string {
  const err = e as { message?: string; hint?: string; details?: string } | null;
  const text = `${err?.message ?? ''} ${err?.hint ?? ''} ${err?.details ?? ''}`;
  const code = Object.keys(ERRORS).find((k) => text.includes(k));
  if (code) return tr(...ERRORS[code]);
  if (/network|fetch/i.test(text)) return tr('مفيش نت، جرّب تاني', 'No connection, try again');
  return tr('حصلت مشكلة، حاول تاني', 'Something went wrong, please try again');
}
