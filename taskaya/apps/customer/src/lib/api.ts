import { tr } from '@/i18n';
import { bootstrap } from '@/lib/bootstrap';
import { supabase } from '@/lib/supabase';

export type Category = { id: string; name_ar: string; name_en: string; description_ar: string | null; description_en: string | null; icon?: string | null };
export type Subcategory = { id: string; category_id: string; name_ar: string; name_en: string };
export type ProviderCard = {
  id: string;
  business_name: string;
  is_verified: boolean;
  is_featured: boolean;
  is_available: boolean;
  away_until?: string | null;
  rating_avg: number;
  rating_count: number;
  min_price: number | null;
  logo_url: string | null;
  cover_url: string | null;
  description: string | null;
  // جاية من app_laundries بس
  price_unit?: PriceUnit | null;
  distance_km?: number | null;
  is_near?: boolean;
  provider_service_id?: string | null;
};
export type PriceUnit = 'piece' | 'sqm';

// "/ القطعة" أو "/ م²"
export function unitText(u: PriceUnit | null | undefined): string {
  if (u === 'sqm') return tr('/ م²', '/ m²');
  if (u === 'piece') return tr('/ القطعة', '/ piece');
  return '';
}

// ---------- المغاسل (الرئيسية): القريبة منك الأول بالتقييم، وبعدها الباقي بالتقييم ----------
type LaundryRow = Omit<ProviderCard, 'min_price' | 'is_available'> & {
  available: boolean;
  price_from: number | null;
  hours: string | null;
  pricing_model: string | null;
};

const laundriesStore = new Map<string, Entry<ProviderCard[]>>();

export function getLaundries(opts: { lat?: number | null; lng?: number | null; force?: boolean } = {}): Promise<ProviderCard[]> {
  const key = opts.lat != null && opts.lng != null ? `${opts.lat.toFixed(3)},${opts.lng.toFixed(3)}` : 'me';
  if (opts.force) laundriesStore.delete(key);
  return cached(laundriesStore, key, 2 * 60_000, async () => {
    const { data, error } = await supabase.rpc('app_laundries', { p_lat: opts.lat ?? null, p_lng: opts.lng ?? null });
    if (error) throw error;
    return ((data ?? []) as LaundryRow[]).map((r) => ({
      ...r,
      is_available: r.available,
      min_price: r.pricing_model === 'custom_quote' && r.price_from == null ? null : r.price_from,
      distance_km: r.distance_km == null ? null : Number(r.distance_km),
      rating_avg: Number(r.rating_avg ?? 0),
    }));
  });
}

export function peekLaundries(): ProviderCard[] | null {
  return laundriesStore.get('me')?.data ?? null;
}

// ---------- متاح ولا لأ ----------
// متاح = is_available وأجازته (away_until) فاضية أو عدّت — بيتحسب هنا عشان الكاش مايبقاش قديم لما الأجازة تخلص
export function isOpen(p: { is_available?: boolean | null; away_until?: string | null } | null | undefined): boolean {
  if (!p) return true;
  if (p.is_available === false) return false;
  return !(p.away_until && Date.parse(p.away_until) > Date.now());
}
// المتاحين الأول، والترتيب جوه كل مجموعة يفضل زي ما هو (sort ثابت)
export function openFirst<T extends { is_available?: boolean | null; away_until?: string | null }>(list: T[]): T[] {
  return [...list].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
}

// ---------- كاش بسيط في الذاكرة: بيمنع تكرار نفس الطلب، وبيرجّع النتيجة فورًا لو لسه جديدة ----------
type Entry<T> = { at: number; data?: T; p?: Promise<T> };

function cached<T>(store: Map<string, Entry<T>>, key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const e = store.get(key);
  if (e?.data !== undefined && Date.now() - e.at < ttl) return Promise.resolve(e.data);
  if (e?.p) return e.p;
  const p = load()
    .then((data) => {
      store.set(key, { at: Date.now(), data });
      return data;
    })
    .catch((err) => {
      if (e?.data !== undefined) store.set(key, { at: e.at, data: e.data });
      else store.delete(key);
      throw err;
    });
  store.set(key, { at: e?.at ?? 0, data: e?.data, p });
  return p;
}

// ---------- الأقسام (جاية مع طلب الرئيسية الواحد) ----------
export async function getCategories(): Promise<Category[]> {
  const boot = await bootstrap();
  if (boot) return boot.categories as Category[];
  const { data } = await supabase
    .from('service_categories')
    .select('id, name_ar, name_en, description_ar, description_en')
    .eq('is_active', true)
    .eq('is_active', true)
    .order('sort_order');
  return data ?? [];
}

type Row = {
  provider_id: string;
  base_price: number | null;
  provider_profiles: Omit<ProviderCard, 'min_price'>;
};

// بيجمع صفوف (خدمة لكل صف) لمقدم خدمة واحد بأقل سعر
function aggregateProviders(rows: Row[]): ProviderCard[] {
  const map = new Map<string, ProviderCard>();
  rows.forEach((r) => {
    const p = r.provider_profiles;
    if (!p) return;
    const existing = map.get(p.id);
    const price = r.base_price;
    if (!existing) map.set(p.id, { ...p, min_price: price });
    else if (price != null && (existing.min_price == null || price < existing.min_price)) existing.min_price = price;
  });
  return openFirst([...map.values()].sort((a, b) => b.rating_avg - a.rating_avg));
}

// ---------- احتياطي لصفحة القسم (بيشتغل بس لو app_category فشل) ----------
export async function getCategory(id: string): Promise<Category | null> {
  const { data } = await supabase
    .from('service_categories')
    .select('id, name_ar, name_en, description_ar, description_en')
    .eq('id', id)
    .single();
  return data;
}

export async function getSubcategories(categoryId: string): Promise<Subcategory[]> {
  const { data } = await supabase
    .from('service_subcategories')
    .select('id, category_id, name_ar, name_en')
    .eq('category_id', categoryId)
    .order('sort_order');
  return data ?? [];
}

export async function getProviders(opts: { categoryId?: string; subcategoryId?: string; search?: string }): Promise<ProviderCard[]> {
  let q = supabase
    .from('provider_services')
    .select(
      'provider_id, base_price, provider_profiles!inner(id, business_name, is_verified, is_featured, is_available, away_until, rating_avg, rating_count, logo_url, cover_url, description), services!inner(subcategory_id, service_subcategories!inner(category_id))'
    )
    .eq('is_active', true);
  if (opts.subcategoryId) q = q.eq('services.subcategory_id', opts.subcategoryId);
  if (opts.categoryId) q = q.eq('services.service_subcategories.category_id', opts.categoryId);
  if (opts.search) q = q.ilike('provider_profiles.business_name', `%${opts.search}%`);
  const { data } = await q;
  return aggregateProviders((data ?? []) as unknown as Row[]);
}

// ---------- صفحة القسم: طلب واحد ----------
export type CategoryPage = { category: Category | null; subcategories: Subcategory[]; providers: ProviderCard[] };

export async function getCategoryPage(id: string, sub?: string): Promise<CategoryPage> {
  const { data, error } = await supabase.rpc('app_category', { p_id: id, p_sub: sub ?? null });
  if (!error && data) {
    const d = data as { category: Category | null; subcategories: Subcategory[]; providers: Row[] };
    return { category: d.category, subcategories: d.subcategories ?? [], providers: aggregateProviders(d.providers ?? []) };
  }
  // احتياطي: الطريقة القديمة
  const [category, subcategories, providers] = await Promise.all([
    getCategory(id),
    getSubcategories(id),
    getProviders({ categoryId: id, subcategoryId: sub }),
  ]);
  return { category, subcategories, providers };
}

// ---------- مقدم الخدمة ----------
export type PricingModel = 'fixed' | 'starting_from' | 'custom_quote';
export type ProviderProfile = {
  owner_name?: string | null;
  logo_url?: string | null;
  cover_url?: string | null;
  id: string;
  business_name: string;
  description: string | null;
  is_verified: boolean;
  is_available: boolean;
  away_until?: string | null;
  rating_avg: number;
  rating_count: number;
  business_address?: string | null;
  // بيانات المغسلة (033)
  hours?: string | null;
  how_it_works?: string | null;
  price_unit?: PriceUnit | null;
  price_from?: number | null;
  latitude?: number | null;
  longitude?: number | null;
};
const LAUNDRY_COLS = 'business_address, hours, how_it_works, price_unit, price_from, latitude, longitude';
export type ProviderSvc = {
  id: string;
  pricing_model: PricingModel;
  base_price: number | null;
  estimated_duration_minutes: number | null;
  services: { name_ar: string; name_en: string };
};
export type ProviderReview = { rating: number; comment: string | null; created_at: string; first_name: string | null };
export type ProviderData = { profile: ProviderProfile | null; services: ProviderSvc[]; reviews?: ProviderReview[] };

const PROVIDER_TTL = 2 * 60_000;
const providerStore = new Map<string, Entry<ProviderData>>();
const providerSeed = new Map<string, ProviderProfile>();

export function getProvider(id: string): Promise<ProviderData> {
  return cached(providerStore, id, PROVIDER_TTL, async () => {
    // طلب واحد: بيانات المغسلة كلها + خدماتها + آخر 5 تقييمات + (تجهيز الحجز) المناطق وعناويني (045)
    const { data, error } = await supabase.rpc('app_provider', { p_id: id });
    if (!error && data) {
      const d = data as {
        me: string | null;
        profile: ProviderProfile | null;
        services: ProviderSvc[];
        reviews?: ProviderReview[];
        areas: Area[];
        addresses: Address[];
      };
      areasStore.set('all', { at: Date.now(), data: d.areas ?? [] });
      if (d.me) addrStore.set(d.me, { at: Date.now(), data: d.addresses ?? [] });
      let profile = d.profile;
      // السيرفر لسه على نسخة قبل 045 (مفيش hours في الرد): نجيب بيانات المغسلة بطلب زيادة لحد ما تتطبق
      if (profile && !('hours' in profile)) {
        const { data: extra } = await supabase.from('provider_profiles').select(LAUNDRY_COLS).eq('id', id).maybeSingle();
        profile = { ...profile, ...(extra ?? {}) };
      }
      return { profile, services: d.services ?? [], reviews: d.reviews ?? [] };
    }
    // احتياطي: الطريقة القديمة
    const [{ data: profile }, { data: services }] = await Promise.all([
      supabase
        .from('provider_profiles')
        .select(`id, business_name, description, is_verified, is_available, away_until, rating_avg, rating_count, logo_url, cover_url, ${LAUNDRY_COLS}`)
        .eq('id', id)
        .single(),
      supabase
        .from('provider_services')
        .select('id, pricing_model, base_price, estimated_duration_minutes, services(name_ar, name_en)')
        .eq('provider_id', id)
        .eq('is_active', true),
    ]);
    return { profile: profile as ProviderProfile | null, services: (services ?? []) as unknown as ProviderSvc[] };
  });
}

// بيتنادى أول ما الصباع يلمس الكارت: بيحفظ بيانات الكارت ويبدأ يحمّل الباقي
export function prefetchProvider(card: ProviderCard) {
  providerSeed.set(card.id, {
    id: card.id,
    business_name: card.business_name,
    description: card.description,
    is_verified: card.is_verified,
    is_available: card.is_available,
    away_until: card.away_until ?? null,
    rating_avg: card.rating_avg,
    rating_count: card.rating_count,
  });
  getProvider(card.id).catch(() => {});
}

// اللي موجود عندنا دلوقتي فورًا (كامل، أو بيانات الكارت بس من غير الخدمات)
export function peekProvider(id: string): { profile: ProviderProfile | null; services: ProviderSvc[] | null; reviews?: ProviderReview[] } | null {
  const full = providerStore.get(id)?.data;
  if (full) return full;
  const seed = providerSeed.get(id);
  return seed ? { profile: seed, services: null } : null;
}

// ---------- خدمة معينة (صفحة الحجز) ----------
export type ServiceOption = {
  id: string;
  provider_id: string;
  pricing_model: PricingModel;
  base_price: number | null;
  estimated_duration_minutes: number | null;
  provider_profiles: { business_name: string; is_available?: boolean; away_until?: string | null; hours?: string | null };
  services: { name_ar: string; name_en: string };
};

const psStore = new Map<string, Entry<ServiceOption | null>>();

export function getProviderService(id: string): Promise<ServiceOption | null> {
  return cached(psStore, id, PROVIDER_TTL, async () => {
    const { data, error } = await supabase
      .from('provider_services')
      .select('id, provider_id, pricing_model, base_price, estimated_duration_minutes, provider_profiles(business_name, logo_url, cover_url, is_available, away_until, hours), services(name_ar, name_en)')
      .eq('id', id)
      .single();
    // بنرمي الخطأ بدل ما نخزّن null في الكاش، عشان "حاول تاني" تعيد الطلب فعلًا
    if (error || !data) throw error ?? new Error('NOT_FOUND');
    return data as unknown as ServiceOption;
  });
}

export function seedProviderService(s: ServiceOption) {
  psStore.set(s.id, { at: Date.now(), data: s });
}

// السيرفر رفض الحجز (المقدم مش متاح): ننسى بياناته المتخزنة عشان الصفحات تتحدث
export function forgetProvider(providerId: string, psid?: string) {
  providerStore.delete(providerId);
  providerSeed.delete(providerId);
  if (psid) psStore.delete(psid);
}

export function peekProviderService(id: string): ServiceOption | null {
  return psStore.get(id)?.data ?? null;
}

// ---------- المناطق والعناوين ----------
export type Area = { id: string; name_ar: string; name_en: string };

const areasStore = new Map<string, Entry<Area[]>>();

export function getAreas(): Promise<Area[]> {
  return cached(areasStore, 'all', 30 * 60_000, async () => {
    const { data } = await supabase.from('service_areas').select('id, name_ar, name_en').order('name_en');
    return data ?? [];
  });
}

export function peekAreas(): Area[] | null {
  return areasStore.get('all')?.data ?? null;
}

export type Address = {
  id: string;
  label: string | null;
  street: string | null;
  building: string | null;
  area_id: string | null;
  floor?: string | null;
  apartment?: string | null;
  notes?: string | null;
};

const addrStore = new Map<string, Entry<Address[]>>();

export function getMyAddresses(uid: string): Promise<Address[]> {
  return cached(addrStore, uid, 60_000, async () => {
    const { data } = await supabase
      .from('addresses')
      .select('id, label, street, building, floor, apartment, notes, area_id')
      .eq('customer_id', uid)
      .order('created_at', { ascending: false });
    return data ?? [];
  });
}

export function peekAddresses(uid: string): Address[] | null {
  return addrStore.get(uid)?.data ?? null;
}

export function invalidateAddresses(uid: string) {
  addrStore.delete(uid);
}

// ---------- الحجوزات ----------
export type Booking = {
  id: string;
  booking_number: number;
  status: string;
  scheduled_at: string | null;
  quoted_price: number | null;
  final_price: number | null;
  pricing_model: string | null;
  quote_prev_status: string | null;
  quote_prev_price: number | null;
  quote_note: string | null;
  cancel_reason: string | null;
  quote_reject_reason?: string | null;
  updated_at?: string | null;
  coupon_id?: string | null;
  discount_amount?: number | null;
  provider_profiles: { business_name: string; logo_url?: string | null; cover_url?: string | null } | null;
  services: { name_ar: string; name_en: string } | null;
  // تقييمي للمغسلة على الطلب ده (044) — PostgREST ممكن يرجّعه object أو array
  reviews?: MyReview | MyReview[] | null;
};
export type MyReview = { rating: number; comment: string | null };
export const myReviewOf = (b: Pick<Booking, 'reviews'>): MyReview | null =>
  Array.isArray(b.reviews) ? b.reviews[0] ?? null : b.reviews ?? null;

const bookingsStore = new Map<string, { at: number; data: Booking[] }>();
// "طلباتي" بتتحفظ دقيقتين — وأي حجز جديد أو رد على عرض أو إشعار بيمسحها فتتجاب على طول
export function invalidateBookings() {
  bookingsStore.clear();
}

export async function getMyBookings(uid: string, force = false): Promise<Booking[]> {
  const hit = bookingsStore.get(uid);
  // 2 دقايق: أي حجز/رد على عرض/إشعار بيمسح الكاش، والسحب لتحت بيجيب من السيرفر على طول
  if (!force && hit && Date.now() - hit.at < 2 * 60_000) return hit.data;
  const { data } = await supabase
    .from('bookings')
    .select('id, booking_number, status, scheduled_at, quoted_price, final_price, pricing_model, quote_prev_status, quote_prev_price, quote_note, cancel_reason, quote_reject_reason, updated_at, coupon_id, discount_amount, provider_profiles(business_name, logo_url, cover_url), services(name_ar, name_en), reviews(rating, comment)')
    .eq('customer_id', uid)
    .order('created_at', { ascending: false });
  const list = (data ?? []) as unknown as Booking[];
  bookingsStore.set(uid, { at: Date.now(), data: list });
  return list;
}

// ---------- إدارة العناوين ----------
export type AddressInput = {
  label: string | null;
  area_id: string | null;
  street: string;
  building: string | null;
  floor: string | null;
  apartment: string | null;
  notes: string | null;
};

export async function saveAddress(uid: string, input: AddressInput, id?: string) {
  const { error } = id
    ? await supabase.from('addresses').update(input).eq('id', id)
    : await supabase.from('addresses').insert({ ...input, customer_id: uid });
  invalidateAddresses(uid);
  return { error };
}

export async function deleteAddress(uid: string, id: string) {
  const { error } = await supabase.from('addresses').delete().eq('id', id);
  invalidateAddresses(uid);
  return { error };
}

// ---------- بيتنادى لما رقم نسخة الأقسام يتغير ----------
export function clearCatalogCaches() {
  laundriesStore.clear();
  providerStore.clear();
  providerSeed.clear();
  psStore.clear();
}

// ---------- رد العميل على عرض السعر ----------
// الرفض لازم معاه سبب: المغسلة بتشوفه وتقدر تبعت عرض جديد
// العميل بيقيّم المغسلة بعد التسليم (مرة واحدة لكل طلب). بيرجّع null لو تمام أو رسالة بالعربي/الإنجليزي
export async function rateLaundry(bookingId: string, rating: number, comment: string): Promise<string | null> {
  const { error } = await supabase.rpc('rate_laundry', { p_booking: bookingId, p_rating: rating, p_comment: comment.trim() || null });
  invalidateBookings();
  if (!error) return null;
  const m = error.message;
  if (m.includes('ALREADY_RATED')) return tr('انت قيّمت الطلب ده قبل كده', 'You already rated this order');
  if (m.includes('NOT_COMPLETED')) return tr('تقدر تقيّم بعد ما الطلب يتسلم', 'You can rate after delivery');
  if (m.includes('BAD_RATING')) return tr('اختار من 1 لـ 5 نجوم', 'Pick 1 to 5 stars');
  return tr('حصلت مشكلة، حاول تاني', 'Something went wrong, try again');
}

export async function answerQuote(bookingId: string, accept: boolean, reason?: string) {
  invalidateBookings();
  const { data, error } = await supabase.rpc('answer_quote', {
    p_booking: bookingId,
    p_accept: accept,
    p_reason: accept ? null : reason?.trim() || null,
  });
  return { status: (data as string | null) ?? null, error };
}

// العميل يلغي طلبه (الداتابيز بتسمح بس قبل استلام السجاد: CANCEL_NOT_ALLOWED_NOW)
export async function cancelBooking(bookingId: string, reason: string) {
  invalidateBookings();
  const { data, error } = await supabase
    .from('bookings')
    .update({ status: 'cancelled', cancel_reason: reason.trim() })
    .eq('id', bookingId)
    .select('id')
    .maybeSingle();
  if (!error && !data) return { error: { message: 'NOT_FOUND' } };
  return { error };
}
