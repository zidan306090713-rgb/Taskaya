import * as Location from 'expo-location';

/**
 * موقع العميل (عشان نحسب بُعد كل مغسلة عنه).
 * - بيستخدم آخر موقع معروف الأول (سريع)، ولو مفيش بيطلب موقع جديد بدقة متوسطة.
 * - مابيسألش عن الإذن تاني لو العميل رفض، إلا لو ضغط بنفسه (ask = true).
 * - النتيجة بتتحفظ 5 دقايق في الذاكرة.
 */
export type Coords = { lat: number; lng: number };

const TTL = 5 * 60_000;
let cache: { at: number; c: Coords } | null = null;
let inflight: Promise<Coords | null> | null = null;

export type LocState = 'granted' | 'denied' | 'undetermined';

export async function locationState(): Promise<LocState> {
  try {
    const p = await Location.getForegroundPermissionsAsync();
    return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'denied';
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export function getMyCoords(ask = false): Promise<Coords | null> {
  if (cache && Date.now() - cache.at < TTL) return Promise.resolve(cache.c);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      let perm = await Location.getForegroundPermissionsAsync();
      // أول مرة (لسه ماتسألش): نسأل تلقائي. لو رفض قبل كده: نسأل بس لما يضغط هو
      const first = perm.status === Location.PermissionStatus.UNDETERMINED;
      if (!perm.granted && perm.canAskAgain && (first || ask)) perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return null;
      const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null);
      const pos = last ?? (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 12_000));
      if (!pos) return null;
      const c = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      cache = { at: Date.now(), c };
      return c;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
