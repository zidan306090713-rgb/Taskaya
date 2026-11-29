// تنسيق الأرقام والتواريخ بالعربي
export const money = (n: number | null | undefined) => (n == null ? '—' : `${Number(n).toLocaleString('ar-EG')} ج.م`);

export const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';

export const dateOnly = (iso: string) => new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' });

// من قد إيه (للطلبات الجديدة)
export function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'دلوقتي';
  if (m < 60) return `من ${m.toLocaleString('ar-EG')} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `من ${h.toLocaleString('ar-EG')} ساعة`;
  const d = Math.round(h / 24);
  return `من ${d.toLocaleString('ar-EG')} يوم`;
}

// أرقام عربي → رقم
export const toNum = (s: string) =>
  Number(s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,]/g, '.').trim());

// +201012345678 → 01012345678
export const localPhone = (e164: string) => '0' + e164.replace(/^\+?20/, '');

// مسافة: ٣٫٢ كم / ٨٥٠ متر
export const km = (n: number) =>
  n < 1 ? `${Math.max(50, Math.round((n * 1000) / 50) * 50).toLocaleString('ar-EG')} متر` : `${(Math.round(n * 10) / 10).toLocaleString('ar-EG')} كم`;
