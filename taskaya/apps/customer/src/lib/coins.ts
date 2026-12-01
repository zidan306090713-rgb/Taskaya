import AsyncStorage from '@react-native-async-storage/async-storage';
import { tr } from '@/i18n';
import { supabase } from '@/lib/supabase';

export type CouponType = 'amount' | 'percent';
export type WheelSlice = { id: number; kind: 'coins' | 'coupon'; coins: number; coupon_type: CouponType | null; coupon_value: number | null; color: string | null };
export type StoreItem = { id: number; cost: number; coupon_type: CouponType; coupon_value: number; max_discount: number | null };
export type Coupon = { id: string; code: string; coupon_type: CouponType; coupon_value: number; max_discount: number | null; source: string; expires_at: string };
export type CoinsState = {
  today: string;
  balance: number;
  points: number;
  streak: number;
  claimed_today: boolean;
  daily_rewards: number[];
  spin_cost: number;
  wheel: WheelSlice[];
  store: StoreItem[];
  coupons: Coupon[];
};

// الحمل الخفيف: الحالة متخزنة على الجهاز، ولو العميل استلم النهارده خلاص مش بنكلم السيرفر لحد بكرة
const KEY = 'taskaya:coins:v3';
let mem: { uid: string; s: CoinsState } | null = null;

export function cairoToday(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  }
}

async function myId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? '';
}

function save(uid: string, s: CoinsState) {
  mem = { uid, s };
  AsyncStorage.setItem(KEY, JSON.stringify(mem)).catch(() => {});
  return s;
}

export async function cachedCoins(): Promise<CoinsState | null> {
  const uid = await myId();
  if (!mem) {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) mem = JSON.parse(raw);
    } catch {}
  }
  return mem && mem.uid === uid ? mem.s : null;
}

export async function getCoins(force = false): Promise<CoinsState> {
  const cached = await cachedCoins();
  if (!force && cached && typeof cached.points === 'number' && cached.claimed_today && cached.today === cairoToday()) return cached;
  const { data, error } = await supabase.rpc('coins_state');
  if (error) throw error;
  return save(await myId(), data as CoinsState);
}

async function patch(fn: (s: CoinsState) => CoinsState): Promise<CoinsState | null> {
  const cached = await cachedCoins();
  return cached ? save(await myId(), fn(cached)) : null;
}

export async function claimDaily() {
  const { data, error } = await supabase.rpc('claim_daily');
  if (error) throw error;
  const r = data as { reward: number; streak: number; points: number; today: string };
  const state = await patch((s) => ({ ...s, points: r.points, streak: r.streak, claimed_today: true, today: r.today }));
  return { reward: r.reward, state };
}

export async function spinWheel() {
  const { data, error } = await supabase.rpc('spin_wheel');
  if (error) throw error;
  const r = data as { slice_id: number; kind: 'coins' | 'coupon'; coins: number; balance: number; points: number; coupon: Coupon | null };
  const state = await patch((s) => ({ ...s, balance: r.balance, points: r.points, coupons: r.coupon ? [...s.coupons, r.coupon] : s.coupons }));
  return { ...r, state };
}

export async function buyCoupon(item: number) {
  const { data, error } = await supabase.rpc('buy_coupon', { p_item: item });
  if (error) throw error;
  const r = data as { balance: number; coupon: Coupon };
  const state = await patch((s) => ({ ...s, balance: r.balance, coupons: [...s.coupons, r.coupon] }));
  return { ...r, state };
}

export function couponText(t: CouponType | null, v: number | null) {
  const n = Number(v ?? 0);
  return t === 'percent' ? `${n}%` : tr(`${n}ج`, `EGP ${n}`);
}

export function coinsError(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? '');
  if (m.includes('ALREADY_CLAIMED')) return tr('استلمت عملات النهارده، ارجع بكرة', 'Already claimed today, come back tomorrow');
  if (m.includes('NOT_ENOUGH_POINTS')) return tr('نقاطك مش مكفّية', 'Not enough points');
  if (m.includes('NOT_ENOUGH_COINS')) return tr('عملاتك مش مكفّية', 'Not enough coins');
  return tr('حصلت مشكلة، جرّب تاني', 'Something went wrong, try again');
}
