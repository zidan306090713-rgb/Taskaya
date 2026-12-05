// بيانات "الموقع والتشغيل" للمغسلة (provider_profiles) — مشتركة بين درج المغسلة وإضافة مغسلة جديدة

export type PriceUnit = 'piece' | 'sqm';

export type Ops = {
  lat: number | null;
  lng: number | null;
  radius: string;
  priceFrom: string;
  priceUnit: PriceUnit | null;
  hours: string;
  how: string;
};

export const RADIUS_MIN = 1;
export const RADIUS_MAX = 30;

export const UNIT_LABEL: Record<PriceUnit, string> = { piece: 'القطعة', sqm: 'م²' };

type Src = {
  latitude: number | string | null;
  longitude: number | string | null;
  service_radius_km: number | string | null;
  price_from: number | string | null;
  price_unit: PriceUnit | null;
  hours: string | null;
  how_it_works: string | null;
};

const num = (v: number | string | null | undefined) => (v == null || v === '' ? null : Number(v));

export const emptyOps = (): Ops => ({ lat: null, lng: null, radius: '5', priceFrom: '', priceUnit: 'piece', hours: '', how: '' });

export function opsFrom(p: Src): Ops {
  return {
    lat: num(p.latitude),
    lng: num(p.longitude),
    radius: String(num(p.service_radius_km) ?? 5),
    priceFrom: p.price_from == null ? '' : String(Number(p.price_from)),
    priceUnit: p.price_unit,
    hours: p.hours ?? '',
    how: p.how_it_works ?? '',
  };
}

// بيرجّع الـ patch اللي يتحفظ، أو رسالة خطأ
export function opsPatch(o: Ops): { patch: Record<string, unknown> } | { error: string } {
  const r = Number(o.radius);
  if (!o.radius.trim() || isNaN(r) || r <= 0 || r > 100) return { error: 'نطاق الخدمة لازم رقم أكبر من صفر (بالكيلو)' };
  let price: number | null = null;
  if (o.priceFrom.trim()) {
    price = Number(o.priceFrom);
    if (isNaN(price) || price < 0) return { error: 'السعر "يبدأ من" لازم رقم' };
  }
  return {
    patch: {
      latitude: o.lat,
      longitude: o.lng,
      service_radius_km: r,
      price_from: price,
      price_unit: o.priceUnit,
      hours: o.hours.trim() || null,
      how_it_works: o.how.trim() || null,
    },
  };
}

const inRange = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

// "30.30, 31.75" أو لينك جوجل ماب (@lat,lng / q=lat,lng / !3d…!4d…) → إحداثيات
export function parseCoords(raw: string): { lat: number; lng: number } | null {
  let s = raw.trim();
  if (!s) return null;
  try {
    s = decodeURIComponent(s);
  } catch {
    /* نسيبه زي ما هو */
  }
  s = s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/،/g, ',');
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const patterns = [
    new RegExp(`!3d${N}!4d${N}`), // مكان محدد في اللينك (أدق من @)
    new RegExp(`[?&](?:q|query|ll|center|destination|daddr)=(?:loc:)?${N}\\s*,\\s*${N}`),
    new RegExp(`@${N},${N}`),
    new RegExp(`^${N}\\s*[,\\s]\\s*${N}$`),
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (!isNaN(lat) && !isNaN(lng) && inRange(lat, lng)) return { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
  }
  return null;
}

export const isShortMapsLink = (s: string) => /goo\.gl|maps\.app/i.test(s);
