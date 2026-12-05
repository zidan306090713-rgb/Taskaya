import { supabase } from './supabase';

export type Status =
  | 'pending'
  | 'accepted'
  | 'quotation_submitted'
  | 'awaiting_customer_approval'
  | 'confirmed'
  | 'picked_up'
  | 'in_progress'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled'
  | 'rejected';

export type Booking = {
  id: string;
  booking_number: number;
  status: Status;
  method: 'direct' | 'recommended';
  details: string | null;
  scheduled_at: string | null;
  created_at: string;
  updated_at: string | null;
  provider_id: string | null;
  discount_amount: number | null;
  pricing_model: 'fixed' | 'starting_from' | 'custom_quote' | null;
  quoted_price: number | null;
  final_price: number | null;
  commission_amount: number | null;
  provider_earning: number | null;
  cancel_reason: string | null;
  quote_prev_status: Status | null;
  quote_prev_price: number | null;
  quote_note: string | null;
  customer: { full_name: string | null; phone: string | null } | null;
  provider: { business_name: string } | null;
  service: { name_ar: string } | null;
  address: {
    label: string | null;
    street: string | null;
    building: string | null;
    floor: string | null;
    apartment: string | null;
    notes: string | null;
    area: { name_ar: string } | null;
  } | null;
};

export type HistoryRow = {
  id: string;
  from_status: Status | null;
  to_status: Status;
  created_at: string;
  changer: { full_name: string | null; role: string } | null;
};

export const STATUS: Record<Status, { label: string; tone: string }> = {
  pending: { label: 'بانتظار عرض السعر', tone: 'amber' },
  accepted: { label: 'مقبول', tone: 'blue' },
  quotation_submitted: { label: 'عرض سعر', tone: 'violet' },
  awaiting_customer_approval: { label: 'عرض السعر عند العميل', tone: 'violet' },
  confirmed: { label: 'مؤكد', tone: 'teal' },
  picked_up: { label: 'تم الاستلام', tone: 'blue' },
  in_progress: { label: 'جاري التنظيف', tone: 'sky' },
  ready: { label: 'جاهز للتسليم', tone: 'indigo' },
  out_for_delivery: { label: 'في الطريق للعميل', tone: 'cyan' },
  completed: { label: 'تم التسليم', tone: 'green' },
  cancelled: { label: 'ملغي', tone: 'gray' },
  rejected: { label: 'مرفوض', tone: 'red' },
};

export const STATUS_ORDER: Status[] = [
  'pending',
  'awaiting_customer_approval',
  'confirmed',
  'picked_up',
  'in_progress',
  'ready',
  'out_for_delivery',
  'completed',
  'cancelled',
  'rejected',
  'accepted',
  'quotation_submitted',
];

// مراحل المغسلة: كل تاب = كذا حالة
export type StageKey = 'all' | 'quote' | 'customer' | 'confirmed' | 'laundry' | 'way' | 'done' | 'closed';
export const STAGES: { key: StageKey; label: string; statuses: Status[] }[] = [
  { key: 'all', label: 'الكل', statuses: [] },
  { key: 'quote', label: 'بانتظار عرض السعر', statuses: ['pending', 'accepted', 'quotation_submitted'] },
  { key: 'customer', label: 'عرض السعر عند العميل', statuses: ['awaiting_customer_approval'] },
  { key: 'confirmed', label: 'مؤكد (لسه ما اتستلمش)', statuses: ['confirmed'] },
  { key: 'laundry', label: 'عند المغسلة', statuses: ['picked_up', 'in_progress', 'ready'] },
  { key: 'way', label: 'في الطريق', statuses: ['out_for_delivery'] },
  { key: 'done', label: 'اتسلّم', statuses: ['completed'] },
  { key: 'closed', label: 'ملغي ومرفوض', statuses: ['cancelled', 'rejected'] },
];

export function stageOf(s: Status): StageKey {
  return STAGES.find((g) => g.statuses.includes(s))?.key ?? 'all';
}

// ?tab= يقبل اسم مرحلة أو حالة قديمة (لينكات الرئيسية)
export function stageFromParam(p: string | null): StageKey {
  if (!p) return 'quote';
  const st = STAGES.find((g) => g.key === p);
  if (st) return st.key;
  return p in STATUS ? stageOf(p as Status) : 'quote';
}

// 6 نقط: مؤكد ← اتستلم ← بيتنضف ← جاهز ← في الطريق ← اتسلّم
export const FLOW: Status[] = ['confirmed', 'picked_up', 'in_progress', 'ready', 'out_for_delivery', 'completed'];
export function flowStep(s: Status): number | null {
  if (s === 'cancelled' || s === 'rejected') return null;
  return FLOW.indexOf(s) + 1; // 0 = لسه قبل التأكيد
}

// متأخر: نفس حدود admin_home (049)
export function isLate(b: Pick<Booking, 'status' | 'updated_at' | 'created_at'>, now = Date.now()) {
  const since = new Date(b.updated_at ?? b.created_at).getTime();
  const h = (now - since) / 3600000;
  const st = stageOf(b.status);
  return (st === 'quote' && h > 3) || (st === 'laundry' && h > 48);
}

export function sinceText(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (m < 60) return `من ${m} د`;
  const h = Math.floor(m / 60);
  if (h < 24) return `من ${h} س`;
  return `من ${Math.floor(h / 24)} يوم`;
}

export const PERIODS: { days: number; label: string }[] = [
  { days: 1, label: 'النهارده' },
  { days: 7, label: 'آخر 7 أيام' },
  { days: 30, label: 'آخر 30 يوم' },
  { days: 0, label: 'الكل' },
];

// to = تغيير حالة عادي ، special = عرض سعر / رد على عرض
export type Action = {
  to?: Status;
  special?: 'quote' | 'approve' | 'decline';
  label: string;
  kind: 'primary' | 'neutral' | 'danger';
  needsReason?: boolean;
};

const CANCEL: Action = { to: 'cancelled', label: 'إلغاء الطلب', kind: 'danger', needsReason: true };
const REJECT: Action = { to: 'rejected', label: 'رفض', kind: 'danger', needsReason: true };
const QUOTE: Action = { special: 'quote', label: 'إرسال عرض سعر', kind: 'neutral' };

export function actionsFor(b: Booking): Action[] {
  switch (b.status) {
    case 'pending':
      return b.pricing_model === 'custom_quote'
        ? [{ ...QUOTE, kind: 'primary' }, REJECT, CANCEL]
        : [{ to: 'confirmed', label: 'قبول وتأكيد', kind: 'primary' }, QUOTE, REJECT, CANCEL];
    case 'accepted':
      return [{ to: 'confirmed', label: 'تأكيد الطلب', kind: 'primary' }, QUOTE, CANCEL];
    case 'quotation_submitted':
      return [{ ...QUOTE, kind: 'primary' }, CANCEL];
    case 'awaiting_customer_approval':
      return [
        { special: 'approve', label: 'موافقة نيابةً عن العميل', kind: 'primary' },
        { special: 'decline', label: 'رفض نيابةً عن العميل', kind: 'neutral' },
        { ...QUOTE, label: 'تعديل العرض' },
        CANCEL,
      ];
    case 'confirmed':
      return [{ to: 'picked_up', label: 'تم استلام السجاد', kind: 'primary' }, QUOTE, CANCEL];
    case 'picked_up':
      return [{ to: 'in_progress', label: 'بدء التنظيف', kind: 'primary' }, { ...QUOTE, label: 'تعديل السعر بعد المعاينة' }, CANCEL];
    case 'in_progress':
      return [{ to: 'ready', label: 'جاهز للتسليم', kind: 'primary' }, QUOTE, CANCEL];
    case 'ready':
      return [{ to: 'out_for_delivery', label: 'خرج للتوصيل', kind: 'primary' }, { to: 'completed', label: 'تم التسليم', kind: 'neutral' }, CANCEL];
    case 'out_for_delivery':
      return [{ to: 'completed', label: 'تم التسليم', kind: 'primary' }, CANCEL];
    default:
      return [];
  }
}

export const PRICING: Record<string, string> = {
  fixed: 'سعر ثابت',
  starting_from: 'يبدأ من',
  custom_quote: 'بعرض سعر',
};

const SELECT = `id, booking_number, status, method, details, scheduled_at, created_at, updated_at, provider_id, pricing_model,
  quoted_price, discount_amount, final_price, commission_amount, provider_earning, cancel_reason,
  quote_prev_status, quote_prev_price, quote_note,
  customer:profiles!bookings_customer_id_fkey(full_name, phone),
  provider:provider_profiles(business_name),
  service:services(name_ar),
  address:addresses(label, street, building, floor, apartment, notes, area:service_areas(name_ar))`;

// days = 0 → الكل ، 1 → من أول النهارده
export async function fetchBookings(days = 0): Promise<Booking[]> {
  let q = supabase.from('bookings').select(SELECT);
  if (days > 0) {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - (days - 1));
    q = q.gte('created_at', from.toISOString());
  }
  const { data, error } = await q.order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data ?? []) as unknown as Booking[];
}

export async function fetchHistory(bookingId: string): Promise<HistoryRow[]> {
  const { data, error } = await supabase
    .from('booking_status_history')
    .select('id, from_status, to_status, created_at, changer:profiles(full_name, role)')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as HistoryRow[];
}

export async function updateStatus(id: string, to: Status, reason?: string) {
  const patch: Record<string, unknown> = { status: to };
  if (reason) patch.cancel_reason = reason;
  const { error } = await supabase.from('bookings').update(patch).eq('id', id);
  if (error) throw error;
}

export async function sendQuote(id: string, price: number, note: string) {
  const { error } = await supabase.rpc('send_quote', { p_booking: id, p_price: price, p_note: note.trim() || null });
  if (error) throw error;
}

export async function answerQuote(id: string, accept: boolean) {
  const { error } = await supabase.rpc('answer_quote', { p_booking: id, p_accept: accept });
  if (error) throw error;
}

// ---------- تنسيق ----------
const dtf = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' });
export const fmtDate = (s: string | null) => (s ? dtf.format(new Date(s)) : '—');
export const money = (n: number | null | undefined) => (n == null ? '—' : `${Number(n).toLocaleString('en-US')} ج.م`);

export function addressText(a: Booking['address']) {
  if (!a) return '—';
  const parts = [
    a.area?.name_ar,
    a.street,
    a.building && `عمارة ${a.building}`,
    a.floor && `دور ${a.floor}`,
    a.apartment && `شقة ${a.apartment}`,
  ].filter(Boolean);
  return parts.join('، ') || '—';
}

const MESSAGES: Record<string, string> = {
  PRICE_NEEDS_QUOTE: 'السعر مايتغيرش غير بعرض سعر يوافق عليه العميل',
  USE_SEND_QUOTE: 'استخدم زرار "إرسال عرض سعر"',
  USE_ANSWER_QUOTE: 'الطلب مستني رد العميل على عرض السعر',
  NO_PENDING_QUOTE: 'مفيش عرض سعر مستني رد',
  QUOTE_NOT_ALLOWED: 'مينفعش تبعت عرض سعر في الحالة دي',
  BAD_PRICE: 'اكتب سعر صحيح',
  NOT_ALLOWED: 'مش مسموح',
  CANCEL_NOT_ALLOWED_NOW: 'مينفعش يتلغي بعد ما السجاد اتستلم',
  REASON_REQUIRED: 'اكتب السبب',
};

export function friendlyError(e: unknown) {
  const m = (e as { message?: string })?.message ?? String(e);
  for (const k of Object.keys(MESSAGES)) if (m.includes(k)) return MESSAGES[k];
  if (m.includes('Invalid status transition')) return 'الحالة اتغيرت من مكان تاني — حدّث الصفحة وجرّب تاني';
  if (m.includes('Price is required')) return 'لازم يكون فيه سعر الأول';
  return m;
}

// طلب واحد بالتفاصيل (للرئيسية: بدل تحميل كل الطلبات عشان نفتح واحد)
type OneBooking = Awaited<ReturnType<typeof fetchBookings>>[number];
export async function fetchBooking(id: string): Promise<OneBooking | null> {
  const { data, error } = await supabase.from('bookings').select(SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return (data ?? null) as unknown as OneBooking | null;
}
