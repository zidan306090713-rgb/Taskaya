// ===== كل كلام البوابة مع Supabase في الملف ده بس =====
// الصفحات مابتكلمش supabase خالص — بتنادي الدوال اللي هنا وبتاخد أشكال بيانات ثابتة (Order / LedgerRow / Laundry).
// لما الحالات والـ RPCs تتغير في الـ migration الجديدة: عدّل هنا (+ status.ts) بس.
//
// الجداول والدوال المستخدمة (نفس اللي تطبيق الموبايل بيستخدمها):
//   auth: signInWithPassword({ phone, password }) — نفس create-provider (موبايل + كلمة سر)
//   rpc laundry_orders() — طلباتي (تليفون/عنوان العميل null لحد ما الطلب يتقبل)
//   rpc send_quote(p_booking, p_price, p_note)
//   rpc provider_set_status(p_booking, p_status, p_reason)
//   provider_ledger — RLS: provider_id = auth.uid()
//   provider_profiles — RLS: provider_update_own (الموقع ونطاق الخدمة للأدمن بس: ADMIN_ONLY_FIELDS)
//   storage: bucket providers — المغسلة ترفع تحت <uid>/ بس (جوه الـ bucket)
import { createClient, type Session } from '@supabase/supabase-js';

export type { Session };
import { cancelStatusFor, canConfirm } from './status';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string; // anon بس — ممنوع service_role هنا
if (!url || !key) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env.local');

const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'taskaya-laundry-auth' },
});

// ================= الدخول =================

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
// زي lib/phone.ts في التطبيق: 01012345678 / +201012345678 / أرقام عربي → +20XXXXXXXXXX
export function normalizeEgyptPhone(input: string): string | null {
  let d = input.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c))).replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20')) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^1[0125]\d{8}$/.test(d) ? `+20${d}` : null;
}

export const isLaundryAccount = (s: Session | null) => s?.user?.user_metadata?.role === 'provider';

export async function signIn(phone: string, password: string): Promise<string | null> {
  const e164 = normalizeEgyptPhone(phone);
  if (!e164) return 'رقم الموبايل مش صحيح';
  const { error } = await supabase.auth.signInWithPassword({ phone: e164, password });
  if (!error) return null;
  if (/invalid login credentials/i.test(error.message)) return 'رقم الموبايل أو كلمة السر غلط';
  if (/fetch|network/i.test(error.message)) return 'مفيش اتصال بالنت، حاول تاني';
  return 'حصلت مشكلة في الدخول، حاول تاني';
}

export async function signOut() {
  await supabase.auth.signOut();
}

// بيرجّع دالة لإلغاء الاشتراك
export function onSessionChange(cb: (s: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      // setTimeout: مانناديش supabase تاني جوه الـ callback نفسه
      setTimeout(() => cb(session), 0);
    }
  });
  return () => data.subscription.unsubscribe();
}

// ================= الطلبات =================

export type Order = {
  id: string;
  number: number;
  status: string;
  createdAt: string;
  updatedAt: string; // آخر تغيير (بنستخدمه لحساب إيراد الشهر من الطلبات اللي اتسلمت)
  scheduledAt: string | null;
  serviceName: string | null;
  requestText: string | null; // كلام العميل
  price: number | null; // السعر الحالي (النهائي أو آخر عرض)
  quoteNote: string | null;
  quoteRejectReason: string | null; // العميل رفض العرض — ده سببه
  needsQuote: boolean; // الطلب لازم عرض سعر قبل التأكيد
  canConfirmDirect: boolean; // ينفع يتأكد بالسعر المكتوب من غير عرض
  cancelReason: string | null;
  discount: number; // خصم كوبون العميل، بيتخصم من السعر
  commission: number | null; // بتتثبت من السيرفر أول ما الطلب يتقبل — مابنحسبهاش
  commissionRate: number | null; // نسبة العمولة % (من السيرفر)
  coupon: Coupon | null; // كوبون العميل — تاسكاية بتدفع تمنه
  accepted: boolean;
  distanceKm: number | null;
  customerName: string | null;
  customerPhone: string | null; // +20… — null لحد ما الطلب يتقبل
  address: string | null; // null لحد ما الطلب يتقبل
  landmark: string | null;
  mapUrl: string | null;
  // التقييم في الاتجاهين (migration 044)
  reviewRating: number | null; // العميل قيّمك كام على الطلب ده
  reviewComment: string | null;
  myRating: number | null; // انت قيّمت العميل كام
  myComment: string | null;
  customerRating: number | null; // متوسط تقييم المغاسل للعميل ده (null = محدش قيّمه)
  customerRatingCount: number;
};

// كوبون العميل: نفس coupon_discount() في الداتابيز (migration 040)
export type Coupon = { type: 'percent' | 'fixed'; value: number; max: number | null };
export function couponOff(c: Coupon | null, price: number): number {
  if (!c || !(price > 0)) return 0;
  const raw = c.type === 'percent' ? Math.round(price * c.value) / 100 : c.value;
  const capped = c.type === 'percent' && c.max != null ? Math.min(raw, c.max) : raw;
  return Math.min(price, Math.max(0, capped));
}

// شكل laundry_orders() (migration 033 + 041)
type RawOrder = {
  id: string;
  booking_number: number;
  status: string;
  details: string | null;
  scheduled_at: string | null;
  pricing_model: string | null;
  quoted_price: number | null;
  final_price: number | null;
  quote_note: string | null;
  quote_reject_reason: string | null;
  cancel_reason: string | null;
  commission_amount: number | null;
  discount_amount?: number | null;
  commission_rate?: number | null;
  coupon_type?: string | null;
  coupon_value?: number | null;
  max_discount?: number | null;
  accepted_at: string | null;
  created_at: string;
  updated_at: string | null;
  service_name_ar: string | null;
  service_name_en: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  address: {
    label: string | null;
    street: string | null;
    building: string | null;
    floor: string | null;
    apartment: string | null;
    notes: string | null;
    latitude: number | null;
    longitude: number | null;
  } | null;
  distance_km: number | null;
  review_rating?: number | null;
  review_comment?: string | null;
  my_rating?: number | null;
  my_comment?: string | null;
  customer_rating_avg?: number | string | null;
  customer_rating_count?: number | null;
};

const num = (v: unknown) => (v == null || v === '' ? null : Number(v));

function toOrder(b: RawOrder): Order {
  const a = b.address;
  const address = a
    ? [a.label, a.street, a.building && `عمارة ${a.building}`, a.floor && `دور ${a.floor}`, a.apartment && `شقة ${a.apartment}`]
        .filter(Boolean)
        .join('، ') || null
    : null;
  const lat = num(a?.latitude);
  const lng = num(a?.longitude);
  const phone = b.customer_phone ? (b.customer_phone.startsWith('+') ? b.customer_phone : `+${b.customer_phone}`) : null;
  const custom = b.pricing_model === 'custom_quote';
  return {
    id: b.id,
    number: b.booking_number,
    status: b.status,
    createdAt: b.created_at,
    updatedAt: b.updated_at ?? b.created_at,
    scheduledAt: b.scheduled_at,
    serviceName: b.service_name_ar,
    requestText: b.details,
    price: num(b.final_price ?? b.quoted_price),
    quoteNote: b.quote_note,
    quoteRejectReason: b.quote_reject_reason?.trim() || null,
    needsQuote: custom,
    canConfirmDirect: !custom && canConfirm(b.status),
    cancelReason: b.cancel_reason,
    commission: num(b.commission_amount),
    discount: num(b.discount_amount) ?? 0,
    commissionRate: num(b.commission_rate),
    coupon: b.coupon_type && b.coupon_value != null
      ? { type: b.coupon_type === 'percent' ? 'percent' : 'fixed', value: Number(b.coupon_value), max: num(b.max_discount) }
      : null,
    accepted: !!b.accepted_at,
    distanceKm: num(b.distance_km),
    customerName: b.customer_name,
    customerPhone: phone,
    address,
    landmark: a?.notes ?? null,
    mapUrl: lat != null && lng != null ? `https://www.google.com/maps?q=${lat},${lng}` : null,
    reviewRating: num(b.review_rating),
    reviewComment: b.review_comment?.trim() || null,
    myRating: num(b.my_rating),
    myComment: b.my_comment?.trim() || null,
    customerRating: b.customer_rating_count ? num(b.customer_rating_avg) : null,
    customerRatingCount: Number(b.customer_rating_count ?? 0),
  };
}

// طلبات المغسلة كلها — الـ RPC بيخبي تليفون وعنوان العميل لحد ما الطلب يتقبل
export async function getOrders(): Promise<Order[]> {
  const { data, error } = await supabase.rpc('laundry_orders');
  if (error) throw new Error(error.message);
  return ((data ?? []) as RawOrder[]).map(toOrder);
}

// ===== البحث في كل الطلبات (047) — حتى القديمة اللي مش متحمّلة. null = السيرفر لسه من غير 047
export async function searchOrders(q: string): Promise<Order[] | null> {
  const { data, error } = await supabase.rpc('laundry_orders_search', { p_q: q });
  if (error) {
    if (error.code === 'PGRST202' || /laundry_orders_search/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return ((data ?? []) as RawOrder[]).map(toOrder);
}

// ===== صفحات الطلبات (046): الطلبات المفتوحة كلها + المنتهية 20 20 =====
export const ORDERS_PAGE = 20;
export type OrderStats = { monthRevenue: number; week: number[]; closedCount: number | null }; // week: 7 أرقام، النهارده آخرهم · closedCount (047)
export type OrdersPage = { orders: Order[]; hasMore: boolean; nextBefore: string | null; stats: OrderStats | null };

export async function getOrdersPage(before: string | null): Promise<OrdersPage> {
  const { data, error } = await supabase.rpc('laundry_orders_page', { p_limit: ORDERS_PAGE, p_before: before });
  if (error) {
    // السيرفر لسه من غير 046: نرجع للطريقة القديمة (كل الطلبات مرة واحدة)
    if (!before && (error.code === 'PGRST202' || /laundry_orders_page/.test(error.message))) {
      return { orders: await getOrders(), hasMore: false, nextBefore: null, stats: null };
    }
    throw new Error(error.message);
  }
  const d = data as { orders: RawOrder[] | null; has_more: boolean; next_before: string | null; stats: { month_revenue: number | string; week: number[]; closed_count?: number | string | null } | null };
  return {
    orders: (d.orders ?? []).map(toOrder),
    hasMore: !!d.has_more,
    nextBefore: d.next_before,
    stats: d.stats
      ? { monthRevenue: Number(d.stats.month_revenue ?? 0), week: (d.stats.week ?? []).map(Number), closedCount: d.stats.closed_count == null ? null : Number(d.stats.closed_count) }
      : null,
  };
}

function orderError(m: string): string {
  if (m.includes('NOT_YOURS') || m.includes('NOT_ALLOWED')) return 'الطلب ده مش بتاعك';
  if (m.includes('REASON_REQUIRED')) return 'اكتب السبب';
  if (m.includes('NEEDS_QUOTE')) return 'الطلب ده محتاج عرض سعر الأول';
  if (m.includes('WAITING_CUSTOMER')) return 'مستنيين رد العميل على العرض';
  if (m.includes('BAD_STATUS')) return 'مينفعش تنقل الطلب للحالة دي';
  if (m.includes('Invalid status transition')) return 'حالة الطلب اتغيرت، حدّث الصفحة';
  if (m.includes('Price is required')) return 'لازم يكون فيه سعر متفق عليه قبل التسليم — ابعت عرض سعر الأول';
  if (m.includes('NOT_FOUND')) return 'الطلب ده مش موجود، حدّث الصفحة';
  if (m.includes('BAD_PRICE')) return 'اكتب سعر صحيح';
  if (m.includes('QUOTE_NOT_ALLOWED')) return 'مينفعش تبعت عرض سعر للطلب ده دلوقتي';
  if (/fetch|network/i.test(m)) return 'مفيش اتصال بالنت، حاول تاني';
  return 'حصلت مشكلة، حاول تاني';
}

// المغسلة بتقيّم العميل بعد التسليم (مرة واحدة). العميل مش بيشوف التقييم — المغاسل التانية بتشوف المتوسط بس
export async function rateCustomer(orderId: string, rating: number, comment: string): Promise<string | null> {
  if (!(rating >= 1 && rating <= 5)) return 'اختار من 1 لـ 5 نجوم';
  const { error } = await supabase.rpc('rate_customer', { p_booking: orderId, p_rating: rating, p_comment: comment.trim() || null });
  if (!error) return null;
  if (error.message.includes('ALREADY_RATED')) return 'انت قيّمت العميل ده على الطلب ده قبل كده';
  if (error.message.includes('NOT_COMPLETED')) return 'تقدر تقيّم العميل بعد ما الطلب يتسلّم';
  return orderError(error.message);
}

// بيرجّع null لو تمام، أو رسالة الخطأ بالعربي
export async function sendQuote(orderId: string, price: number, note: string): Promise<string | null> {
  if (!(price > 0)) return 'اكتب سعر صحيح';
  const { error } = await supabase.rpc('send_quote', { p_booking: orderId, p_price: price, p_note: note.trim() || null });
  return error ? orderError(error.message) : null;
}

export async function setOrderStatus(orderId: string, status: string): Promise<string | null> {
  const { error } = await supabase.rpc('provider_set_status', { p_booking: orderId, p_status: status, p_reason: null });
  return error ? orderError(error.message) : null;
}

export async function confirmOrder(orderId: string): Promise<string | null> {
  return setOrderStatus(orderId, 'confirmed');
}

// الإلغاء بسبب: الطلب الجديد (pending) بيتسجل "مرفوض" (rejected)، والباقي "ملغي" (cancelled)
export async function cancelOrder(order: Pick<Order, 'id' | 'status'>, reason: string): Promise<string | null> {
  if (!reason.trim()) return 'اكتب السبب';
  const st = cancelStatusFor(order.status);
  const { error } = await supabase.rpc('provider_set_status', { p_booking: order.id, p_status: st, p_reason: reason.trim() });
  return error ? orderError(error.message) : null;
}

// ================= المحفظة =================

export type LedgerRow = {
  id: string;
  createdAt: string;
  kind: string; // commission | online_earning | settlement | payout | adjustment
  amount: number; // موجب = على المغسلة لتاسكاية
  note: string | null;
  orderNumber: number | null;
};

export async function getLedger(uid: string): Promise<LedgerRow[]> {
  const { data, error } = await supabase
    .from('provider_ledger')
    .select('id, created_at, kind, amount, note, booking:bookings(booking_number)')
    .eq('provider_id', uid)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  type Raw = { id: string; created_at: string; kind: string; amount: number; note: string | null; booking: { booking_number: number } | null };
  return ((data ?? []) as unknown as Raw[]).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    kind: r.kind,
    amount: Number(r.amount),
    note: r.note,
    orderNumber: r.booking?.booking_number ?? null,
  }));
}

// ================= بيانات المغسلة =================

export type PriceUnit = 'piece' | 'sqm';

export type Laundry = {
  id: string;
  name: string;
  description: string | null;
  address: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  isAvailable: boolean;
  hours: string | null;
  howItWorks: string | null;
  priceUnit: PriceUnit | null;
  priceFrom: number | null;
  // للعرض بس (الأدمن بس اللي يغيرها)
  latitude: number | null;
  longitude: number | null;
  serviceRadiusKm: number | null;
  status: string;
  isVerified: boolean;
  rating: number;
  ratingCount: number;
};

export type LaundryEdit = Pick<
  Laundry,
  'name' | 'description' | 'address' | 'logoUrl' | 'coverUrl' | 'isAvailable' | 'hours' | 'howItWorks' | 'priceUnit' | 'priceFrom'
>;

const LAUNDRY_SELECT =
  'id, business_name, description, business_address, logo_url, cover_url, is_available, hours, how_it_works, price_unit, price_from, latitude, longitude, service_radius_km, status, is_verified, rating_avg, rating_count';
type RawLaundry = {
  id: string;
  business_name: string;
  description: string | null;
  business_address: string | null;
  logo_url: string | null;
  cover_url: string | null;
  is_available: boolean;
  hours: string | null;
  how_it_works: string | null;
  price_unit: string | null;
  price_from: number | null;
  latitude: number | null;
  longitude: number | null;
  service_radius_km: number | null;
  status: string;
  is_verified: boolean;
  rating_avg: number;
  rating_count: number;
};
const toLaundry = (r: RawLaundry): Laundry => ({
  id: r.id,
  name: r.business_name,
  description: r.description,
  address: r.business_address,
  logoUrl: r.logo_url,
  coverUrl: r.cover_url,
  isAvailable: r.is_available,
  hours: r.hours,
  howItWorks: r.how_it_works,
  priceUnit: r.price_unit === 'piece' || r.price_unit === 'sqm' ? r.price_unit : null,
  priceFrom: num(r.price_from),
  latitude: num(r.latitude),
  longitude: num(r.longitude),
  serviceRadiusKm: num(r.service_radius_km),
  status: r.status,
  isVerified: r.is_verified,
  rating: Number(r.rating_avg),
  ratingCount: r.rating_count,
});

export async function getLaundry(uid: string): Promise<Laundry | null> {
  const { data, error } = await supabase.from('provider_profiles').select(LAUNDRY_SELECT).eq('id', uid).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toLaundry(data as RawLaundry) : null;
}

// الموقع ونطاق الخدمة (latitude / longitude / service_radius_km) مابيتبعتوش هنا — الأدمن بس
export async function updateLaundry(uid: string, e: LaundryEdit): Promise<string | null> {
  if (!e.name.trim()) return 'اكتب اسم المغسلة';
  if (e.priceFrom != null && !(e.priceFrom >= 0)) return 'اكتب سعر صحيح';
  const clean = (s: string | null) => (s ?? '').trim() || null;
  // select بعد التعديل: لو الـ RLS رفضت بيرجع صفر صفوف من غير error — نعتبره فشل
  const { data, error } = await supabase
    .from('provider_profiles')
    .update({
      business_name: e.name.trim(),
      description: clean(e.description),
      business_address: clean(e.address),
      logo_url: clean(e.logoUrl),
      cover_url: clean(e.coverUrl),
      is_available: e.isAvailable,
      hours: clean(e.hours),
      how_it_works: clean(e.howItWorks),
      price_unit: e.priceUnit,
      price_from: e.priceFrom,
    })
    .eq('id', uid)
    .select('id')
    .maybeSingle();
  if (error) {
    if (error.message.includes('ADMIN_ONLY_FIELDS')) return 'الموقع ونطاق الخدمة بيحددهم الأدمن';
    return /fetch|network/i.test(error.message) ? 'مفيش اتصال بالنت، حاول تاني' : 'ماتحفظش، حاول تاني';
  }
  if (!data) return 'ماتحفظش، حاول تاني';
  return null;
}

// رفع اللوجو/الغلاف في bucket "providers" — المسار جوه الـ bucket لازم يبدأ بالـ uid:
//   <auth.uid()>/logo-<وقت>-<عشوائي>.<امتداد>   (الـ policy: (storage.foldername(name))[1] = auth.uid())
// اسم جديد كل مرة + upsert: false (مابنكتبش فوق ملف موجود)
// بيرجّع { url } أو { error } بالعربي
export async function uploadLaundryImage(uid: string, file: File, kind: 'logo' | 'cover'): Promise<{ url?: string; error?: string }> {
  if (!file.type.startsWith('image/')) return { error: 'اختار صورة' };
  if (file.size > 15 * 1024 * 1024) return { error: 'الصورة أكبر من ١٥ ميجا' };
  // بنصغّرها قبل الرفع: اللوجو 512px PNG (بيحافظ على الخلفية الشفافة)، الغلاف 1600px JPEG
  const img = kind === 'logo' ? await shrinkImage(file, 512, 'image/png') : await shrinkImage(file, 1600, 'image/jpeg', 0.82);
  if (img.size > 5 * 1024 * 1024) return { error: 'الصورة أكبر من ٥ ميجا' };
  const ext = EXT[img.type] ?? ((file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg');
  const path = `${uid}/${kind}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const bucket = supabase.storage.from('providers');
  const { error } = await bucket.upload(path, img, { contentType: img.type || file.type, upsert: false });
  if (error) {
    if (/row-level|policy|unauthorized|403/i.test(error.message)) return { error: 'رفع الصور لسه مش متاح — حط رابط الصورة لحد ما يتفتح' };
    return { error: 'الصورة ماترفعتش، حاول تاني' };
  }
  return { url: bucket.getPublicUrl(path).data.publicUrl };
}

// ================= سداد المديونية (migration 042) =================

export type PayInfo = { vodafoneCash: string | null; instapay: string | null; accountName: string | null; note: string | null };
export type PayMethod = 'vodafone_cash' | 'instapay';
export type PaySubmission = {
  id: string;
  createdAt: string;
  amount: number;
  method: PayMethod;
  status: 'pending' | 'approved' | 'rejected';
  approvedAmount: number | null;
  rejectReason: string | null;
};

export async function getPayInfo(): Promise<PayInfo> {
  const { data, error } = await supabase.from('payment_settings').select('vodafone_cash, instapay, account_name, note').eq('id', 1).maybeSingle();
  if (error) throw new Error(error.message);
  return { vodafoneCash: data?.vodafone_cash ?? null, instapay: data?.instapay ?? null, accountName: data?.account_name ?? null, note: data?.note ?? null };
}

export async function getMyPayments(uid: string): Promise<PaySubmission[]> {
  const { data, error } = await supabase
    .from('payment_submissions')
    .select('id, created_at, amount, method, status, approved_amount, reject_reason')
    .eq('provider_id', uid)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  type Raw = { id: string; created_at: string; amount: number; method: PayMethod; status: PaySubmission['status']; approved_amount: number | null; reject_reason: string | null };
  return ((data ?? []) as Raw[]).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    amount: Number(r.amount),
    method: r.method,
    status: r.status,
    approvedAmount: num(r.approved_amount),
    rejectReason: r.reject_reason,
  }));
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };

// تصغير صورة قبل الرفع (أقصى ضلع max، JPEG افتراضيًا) — أسرع وأخف على التخزين.
// لو النتيجة مش أصغر من الأصل (أو المتصفح مابيدعمش)، بنرفع الأصل زي ما هو
async function shrinkImage(file: File, max = 1600, type = 'image/jpeg', quality = 0.82): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, type, quality));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

export async function submitPayment(uid: string, p: { amount: number; method: PayMethod; file: File; note: string }): Promise<string | null> {
  if (!(p.amount > 0)) return 'اكتب المبلغ اللي حوّلته';
  if (!p.file.type.startsWith('image/')) return 'ارفع صورة (JPG أو PNG)';
  const blob = await shrinkImage(p.file);
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${uid}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const up = await supabase.storage.from('payments').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
  if (up.error) return /size|large/i.test(up.error.message) ? 'الصورة كبيرة — أقصى حجم 5 ميجا' : 'الصورة مااترفعتش، حاول تاني';
  const { error } = await supabase.rpc('laundry_submit_payment', { p_amount: p.amount, p_method: p.method, p_path: path, p_note: p.note.trim() || null });
  if (error) {
    void supabase.storage.from('payments').remove([path]);
    if (error.message.includes('BAD_AMOUNT')) return 'اكتب مبلغ صحيح';
    return /fetch|network/i.test(error.message) ? 'مفيش اتصال بالنت، حاول تاني' : 'الطلب مااتبعتش، حاول تاني';
  }
  return null;
}

// ================= إشعارات المتصفح (054) =================
// rpc save_web_push / drop_web_push — الجدول web_push_subs مقفول، الدالتين بيشتغلوا على اشتراكات المغسلة بس

export async function saveWebPush(sub: PushSubscription): Promise<string | null> {
  const k = sub.toJSON().keys ?? {};
  const { error } = await supabase.rpc('save_web_push', { p_endpoint: sub.endpoint, p_p256dh: k.p256dh ?? '', p_auth: k.auth ?? '' });
  return error ? error.message : null;
}

export async function dropWebPush(endpoint: string): Promise<void> {
  await supabase.rpc('drop_web_push', { p_endpoint: endpoint });
}

// ================= المنشورات (056) =================
// العميل بينشر طلب → كل المغاسل المعتمدة تشوفه وتبعت عرض. مفيش أي بيانات للعميل قبل ما يقبل عرضك.

export type PostStatus = 'open' | 'expired' | 'accepted' | 'closed';
export type MyPostOffer = { id: string; price: number; note: string | null; status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' };
export type Post = {
  id: string;
  number: number;
  body: string;
  images: string[]; // مسارات في bucket posts (خاص) — بنعرضها بروابط موقّعة
  createdAt: string;
  expiresAt: string;
  status: PostStatus;
  area: string | null;
  distanceKm: number | null;
  offersCount: number;
  myOffer: MyPostOffer | null;
  bookingId: string | null; // لما عرضي يتقبل: رقم الطلب (من الطلبات بتاعتي)
};

type PostRow = {
  id: string;
  post_number: number;
  body: string;
  images: string[] | null;
  created_at: string;
  expires_at: string;
  status: PostStatus;
  area: string | null;
  km: number | string | null;
  offers_count: number | string | null;
  my_offer: { id: string; price: number | string; note: string | null; status: MyPostOffer['status'] } | null;
};

function postError(m: string): string {
  if (m.includes('POST_CLOSED')) return 'المنشور ده اتقفل أو خلص وقته';
  if (m.includes('OFFER_CLOSED')) return 'العرض ده اتقفل — مينفعش تعدّله';
  if (m.includes('BAD_PRICE')) return 'اكتب سعر صحيح (لحد 100,000 ج.م)';
  if (m.includes('NOTE_TOO_LONG')) return 'الملاحظة طويلة (300 حرف بالكتير)';
  if (m.includes('NOT_ALLOWED')) return 'لازم تكون مغسلة معتمدة عشان تبعت عروض';
  if (m.includes('NOT_FOUND')) return 'المنشور ده مش موجود، حدّث الصفحة';
  if (/fetch|network/i.test(m)) return 'مفيش اتصال بالنت، حاول تاني';
  return 'حصلت مشكلة، حاول تاني';
}

export async function getPosts(): Promise<Post[]> {
  const { data, error } = await supabase.rpc('laundry_posts');
  if (error) throw new Error(postError(error.message));
  return ((data ?? []) as PostRow[]).map((p) => ({
    id: p.id,
    number: p.post_number,
    body: p.body,
    images: p.images ?? [],
    createdAt: p.created_at,
    expiresAt: p.expires_at,
    status: p.status,
    area: p.area,
    distanceKm: num(p.km),
    offersCount: Number(p.offers_count ?? 0),
    myOffer: p.my_offer ? { ...p.my_offer, price: Number(p.my_offer.price) } : null,
    bookingId: null,
  }));
}

export async function sendPostOffer(postId: string, price: number, note: string): Promise<string | null> {
  if (!(price > 0) || price > 100000) return 'اكتب سعر صحيح';
  if (note.trim().length > 300) return 'الملاحظة طويلة (300 حرف بالكتير)';
  const { error } = await supabase.rpc('send_post_offer', { p_post: postId, p_price: price, p_note: note.trim() || null });
  return error ? postError(error.message) : null;
}

export async function withdrawPostOffer(postId: string): Promise<string | null> {
  const { error } = await supabase.rpc('withdraw_post_offer', { p_post: postId });
  return error ? postError(error.message) : null;
}

// الطلب اللي اتعمل من منشور: idempotency_key = 'post:<id>' (بنجيبه بس لما عرضي يتقبل)
export async function bookingForPost(postId: string): Promise<string | null> {
  const { data } = await supabase.from('bookings').select('id').eq('idempotency_key', 'post:' + postId).maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

// روابط موقّعة للصور (ساعة) — متخزنة 50 دقيقة
const signed = new Map<string, { url: string; at: number }>();
export async function signPostImages(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const need: string[] = [];
  for (const p of paths) {
    const hit = signed.get(p);
    if (hit && Date.now() - hit.at < 50 * 60_000) out[p] = hit.url;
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
