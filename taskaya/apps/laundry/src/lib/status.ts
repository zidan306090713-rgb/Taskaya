// ===== كل حالات الطلب في مكان واحد: الاسم + الكلام العربي + اللون + التبويب + الخطوة الجاية =====
// نفس booking_status في الداتابيز (migration 032):
// pending → awaiting_customer_approval → confirmed → picked_up → in_progress → ready → out_for_delivery → completed
// + cancelled / rejected. القديم accepted / quotation_submitted = زي pending.

export type TabKey = 'new' | 'waiting' | 'active' | 'done';

export type StatusInfo = { ar: string; color: string; tab: TabKey };

export const STATUSES: Record<string, StatusInfo> = {
  pending: { ar: 'بانتظار عرض السعر', color: '#D97706', tab: 'new' },
  awaiting_customer_approval: { ar: 'مستني رد العميل', color: '#7C3AED', tab: 'waiting' },
  confirmed: { ar: 'مؤكد', color: '#16A34A', tab: 'active' },
  picked_up: { ar: 'تم الاستلام', color: '#0891B2', tab: 'active' },
  in_progress: { ar: 'جاري التنظيف', color: '#1F5BFF', tab: 'active' },
  ready: { ar: 'جاهز للتسليم', color: '#0D9488', tab: 'active' },
  out_for_delivery: { ar: 'في الطريق للعميل', color: '#4F46E5', tab: 'active' },
  completed: { ar: 'تم التسليم', color: '#16A34A', tab: 'done' },
  cancelled: { ar: 'ملغي', color: '#64748B', tab: 'done' },
  rejected: { ar: 'مرفوض', color: '#DC2626', tab: 'done' },
  // قديم — بيتعامل زي pending
  accepted: { ar: 'بانتظار عرض السعر', color: '#D97706', tab: 'new' },
  quotation_submitted: { ar: 'بانتظار عرض السعر', color: '#D97706', tab: 'new' },
};

export function statusOf(s: string): StatusInfo {
  return STATUSES[s] ?? { ar: s, color: '#64748B', tab: 'done' };
}

export const TABS: { key: TabKey; ar: string; empty: string }[] = [
  { key: 'new', ar: 'طلبات جديدة', empty: 'مفيش طلبات جديدة دلوقتي' },
  { key: 'waiting', ar: 'مستنية رد العميل', empty: 'مفيش عروض أسعار مستنية رد' },
  { key: 'active', ar: 'شغالة', empty: 'مفيش طلبات شغالة' },
  { key: 'done', ar: 'منتهية وملغية', empty: 'لسه مفيش طلبات منتهية' },
];

// الخطوة الجاية لكل حالة (زرار "نقل للمرحلة الجاية" — provider_set_status)
export const NEXT: Record<string, { to: string; label: string }> = {
  confirmed: { to: 'picked_up', label: 'استلمنا السجاد من العميل' },
  picked_up: { to: 'in_progress', label: 'بدأنا التنظيف' },
  in_progress: { to: 'ready', label: 'السجاد جاهز للتسليم' },
  ready: { to: 'out_for_delivery', label: 'خرج للتوصيل' },
  out_for_delivery: { to: 'completed', label: 'اتسلّم للعميل' },
};

// عرض السعر (send_quote): الجديد + إعادة التسعير بعد المعاينة/القياس + عرض بديل وهو لسه مستني رد العميل
const QUOTE = new Set(['pending', 'accepted', 'quotation_submitted', 'awaiting_customer_approval', 'confirmed', 'picked_up', 'in_progress']);
export const canQuote = (s: string) => QUOTE.has(s);

// الإلغاء بسبب: من أي حالة لسه شغالة
const CANCEL = new Set(['pending', 'accepted', 'quotation_submitted', 'awaiting_customer_approval', 'confirmed', 'picked_up', 'in_progress', 'ready', 'out_for_delivery']);
export const canCancel = (s: string) => CANCEL.has(s);

export const isNew = (s: string) => statusOf(s).tab === 'new';

// التأكيد المباشر بالسعر المكتوب (مش custom_quote) — guard_booking_update بيسمح من pending / accepted بس
const CONFIRM = new Set(['pending', 'accepted']);
export const canConfirm = (s: string) => CONFIRM.has(s);

// الرفض (rejected) مسموح من pending بس — أي حالة تانية بتتلغي (cancelled)
export const cancelStatusFor = (s: string) => (s === 'pending' ? 'rejected' : 'cancelled');
export const isWaiting = (s: string) => statusOf(s).tab === 'waiting';
export const isFinished = (s: string) => s === 'completed';
export const isCancelled = (s: string) => s === 'cancelled' || s === 'rejected';

// ===== مراحل الطلب (شريط التقدم في التفاصيل + أعمدة لوحة الشغل) =====
export const STEPS: { key: string; ar: string }[] = [
  { key: 'pending', ar: 'عرض السعر' },
  { key: 'confirmed', ar: 'مؤكد' },
  { key: 'picked_up', ar: 'الاستلام' },
  { key: 'in_progress', ar: 'التنظيف' },
  { key: 'ready', ar: 'جاهز' },
  { key: 'out_for_delivery', ar: 'التوصيل' },
  { key: 'completed', ar: 'اتسلّم' },
];

const STEP_OF: Record<string, number> = {
  pending: 0, accepted: 0, quotation_submitted: 0, awaiting_customer_approval: 0,
  confirmed: 1, picked_up: 2, in_progress: 3, ready: 4, out_for_delivery: 5, completed: 6,
};
export const stepIndex = (s: string) => STEP_OF[s] ?? -1;

// أعمدة لوحة الشغل (كل حالة شغالة ليها عمود)
export const BOARD: { key: string; ar: string; statuses: string[] }[] = [
  { key: 'new', ar: 'جديدة', statuses: ['pending', 'accepted', 'quotation_submitted'] },
  { key: 'waiting', ar: 'مستنية العميل', statuses: ['awaiting_customer_approval'] },
  { key: 'confirmed', ar: 'مؤكدة', statuses: ['confirmed'] },
  { key: 'picked_up', ar: 'اتستلمت', statuses: ['picked_up'] },
  { key: 'in_progress', ar: 'بتتنضف', statuses: ['in_progress'] },
  { key: 'ready', ar: 'جاهزة', statuses: ['ready'] },
  { key: 'out_for_delivery', ar: 'في الطريق', statuses: ['out_for_delivery'] },
  { key: 'done', ar: 'منتهية وملغية', statuses: ['completed', 'cancelled', 'rejected'] },
];
