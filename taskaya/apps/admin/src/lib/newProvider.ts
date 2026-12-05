import { supabase } from './supabase';

export type Pricing = 'fixed' | 'starting_from' | 'custom_quote';

export type NewProviderBody = {
  full_name: string;
  phone: string;
  password: string;
  business_name: string;
  description: string | null;
  business_address: string | null;
  logo_url: string | null;
  cover_url: string | null;
  is_verified: boolean;
  is_featured: boolean;
  services: { service_id: string; pricing_model: Pricing; base_price: number | null; duration: number | null }[];
  areas: string[];
};

// 01012345678 / +201012345678 / ٠١٠١٢٣٤٥٦٧٨ → +201012345678 (أو null لو مش صح)
export function toE164(raw: string): string | null {
  let n = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d]/g, '');
  if (n.startsWith('0020')) n = n.slice(4);
  else if (n.startsWith('20')) n = n.slice(2);
  if (n.startsWith('0')) n = n.slice(1);
  return /^1[0125]\d{8}$/.test(n) ? `+20${n}` : null;
}

// غسيل السجاد = الخدمة الوحيدة الشغالة (031_carpet_only)
const CARPET_SUB = 'af41ca7f-3655-4890-8b01-7302e2079c86';

// id خدمة غسيل السجاد (أول خدمة شغالة في قسم فرعي شغال — ويفضّل قسم السجاد)
export async function fetchCarpetServiceId(): Promise<string> {
  const { data, error } = await supabase
    .from('services')
    .select('id, subcategory_id, sub:service_subcategories!inner(is_active)')
    .eq('is_active', true)
    .eq('sub.is_active', true)
    .order('name_ar');
  if (error) throw error;
  const rows = (data ?? []) as { id: string; subcategory_id: string }[];
  const hit = rows.find((r) => r.subcategory_id === CARPET_SUB) ?? rows[0];
  if (!hit) throw new Error('مفيش خدمة غسيل سجاد شغالة في الكتالوج');
  return hit.id;
}

export async function uploadImage(file: File, kind: 'logo' | 'cover'): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${crypto.randomUUID()}/${kind}.${ext}`;
  const { error } = await supabase.storage.from('providers').upload(path, file, { contentType: file.type || 'image/jpeg' });
  if (error) throw new Error('تعذّر رفع الصورة: ' + error.message);
  return supabase.storage.from('providers').getPublicUrl(path).data.publicUrl;
}

const ERRORS: Record<string, string> = {
  PHONE_EXISTS: 'الرقم ده مسجّل قبل كده بحساب تاني (عميل أو مغسلة)',
  NOT_ADMIN: 'حسابك مش أدمن',
  NAME_3_PARTS: 'الاسم لازم يكون ثلاثي',
  BAD_PHONE: 'رقم الموبايل مش صح',
  BUSINESS_NAME: 'اسم النشاط مطلوب',
  PRICE_REQUIRED: 'كل خدمة لازم يبقى ليها سعر (إلا اللي بعرض سعر)',
  WEAK_PASSWORD: 'كلمة السر لازم 8 حروف على الأقل',
  NOT_PROVIDER: 'الحساب ده مش مغسلة',
};

// كلمة سر قوية عشوائية (من غير حروف بتتلخبط زي 0/O و 1/l)
export function genPassword(len = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => chars[n % chars.length]).join('');
}

// بيطلّع رسالة الخطأ الحقيقية من رد الـ Edge Function
async function fnError(error: { message: string }): Promise<Error> {
  let code = error.message;
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const j = await ctx.json();
      if (j?.error) code = j.error;
    } catch {
      /* نسيب الرسالة الأصلية */
    }
  }
  return new Error(ERRORS[code] ?? code);
}

// كلمة سر جديدة لمغسلة موجود
export async function setProviderPassword(id: string, password: string): Promise<void> {
  const { error } = await supabase.functions.invoke('create-provider', { body: { action: 'set_password', provider_id: id, password } });
  if (error) throw await fnError(error);
}

// بينادي الـ Edge Function (create-provider) — توكن الأدمن بيتبعت لوحده
export async function createProvider(body: NewProviderBody): Promise<string> {
  const { data, error } = await supabase.functions.invoke('create-provider', { body });
  if (error) {
    let code = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const j = await ctx.json();
        if (j?.error) code = j.error;
      } catch {
        /* نسيب الرسالة الأصلية */
      }
    }
    throw new Error(ERRORS[code] ?? code);
  }
  return (data as { id: string }).id;
}
