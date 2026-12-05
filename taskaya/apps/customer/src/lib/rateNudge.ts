import AsyncStorage from '@react-native-async-storage/async-storage';
import { Booking, myReviewOf } from '@/lib/api';

/**
 * "قيّم المغسلة" بيتفتح لوحده مرة واحدة بس لكل طلب:
 * طلب اتسلّم في آخر 7 أيام ولسه ماتقيّمش، ومافتحناهوش قبل كده على الجهاز ده.
 */
const KEY = 'taskaya.rateNudgeShown';
const WINDOW = 7 * 24 * 60 * 60_000;
let shown: Set<string> | null = null;

async function loadShown(): Promise<Set<string>> {
  if (shown) return shown;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    shown = new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    shown = new Set();
  }
  return shown;
}

// بيرجّع رقم الطلب اللي يتفتح (وبيسجّل إنه اتعرض)، أو null
export async function takeRateNudge(list: Booking[]): Promise<string | null> {
  const now = Date.now();
  const s = await loadShown();
  const b = list.find(
    (x) =>
      x.status === 'completed' &&
      !myReviewOf(x) &&
      !s.has(x.id) &&
      now - Date.parse(x.updated_at ?? x.scheduled_at ?? '') < WINDOW,
  );
  if (!b) return null;
  s.add(b.id);
  // نحتفظ بآخر 200 بس عشان التخزين مايكبرش
  await AsyncStorage.setItem(KEY, JSON.stringify([...s].slice(-200))).catch(() => {});
  return b.id;
}
