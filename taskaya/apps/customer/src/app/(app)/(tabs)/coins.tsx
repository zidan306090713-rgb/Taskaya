import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { usePullRefresh } from '@/components/ui/Refresh';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DailyCard, DailyCardSkeleton } from '@/components/coins/DailyCard';
import { SpinButton } from '@/components/coins/SpinButton';
import { Ticket } from '@/components/coins/Ticket';
import { Wheel } from '@/components/coins/Wheel';
import { GlowBg } from '@/components/home/GlowBg';
import { CoinIcon } from '@/components/TabIcon';
import { AuthCard } from '@/components/ui/AuthCard';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import { layoutRTL, tr } from '@/i18n';
import { buyCoupon, cachedCoins, claimDaily, CoinsState, coinsError, CouponType, couponText, getCoins, spinWheel, StoreItem } from '@/lib/coins';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

type Prize = { title: string; sub: string; gift: boolean; ticket?: { t: CouponType; v: number } };
const GOLD = '#F2B705';
const WEB_FROST = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(170%)', WebkitBackdropFilter: 'blur(18px) saturate(170%)' } as object) : null;

// صفحة العملات: استلام يومي + عجلة الحظ + متجر كوبونات
export default function CoinsScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const rtl = layoutRTL();
  const row = (rtl ? 'row-reverse' : 'row') as 'row' | 'row-reverse';
  const ta = (rtl ? 'right' : 'left') as 'right' | 'left';
  const [s, setS] = useState<CoinsState | null>(null);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [target, setTarget] = useState<{ index: number; key: number } | null>(null);
  const [prize, setPrize] = useState<Prize | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [pop] = useState(() => new Animated.Value(1));
  const [popP] = useState(() => new Animated.Value(1));
  const [headH, setHeadH] = useState(150);
  const pending = useRef<{ state: CoinsState | null; prize: Prize } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (force = false) => {
    try {
      setErr(false);
      const cached = await cachedCoins();
      if (cached) setS(cached);
      setS(await getCoins(force));
    } catch {
      setErr(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const refreshControl = usePullRefresh(() => load(true), headH); // السحب لتحت = من السيرفر على طول

  const flash = (t: string) => {
    setMsg(t);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 2600);
  };
  const bump = (v: Animated.Value) => {
    Animated.sequence([
      Animated.timing(v, { toValue: 1.18, duration: 140, useNativeDriver: true }),
      Animated.spring(v, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
  };

  const claim = async () => {
    if (!s || s.claimed_today || busy) return;
    setBusy('claim');
    try {
      const r = await claimDaily();
      if (r.state) setS(r.state);
      bump(popP);
      flash(tr(`+${r.reward} نقطة 🟢`, `+${r.reward} points 🟢`));
    } catch (e) {
      flash(coinsError(e));
      load(true);
    } finally {
      setBusy(null);
    }
  };

  const spin = async () => {
    if (!s || busy) return;
    setBusy('spin');
    try {
      const r = await spinWheel();
      const idx = Math.max(0, s.wheel.findIndex((w) => w.id === r.slice_id));
      const cp = r.coupon;
      pending.current = {
        state: r.state,
        prize: cp
          ? { gift: true, ticket: { t: cp.coupon_type, v: cp.coupon_value }, title: tr('مبروك! كسبت الجايزة الكبرى 🎁', 'Jackpot! 🎁'), sub: tr(`كوبون خصم ${couponText(cp.coupon_type, cp.coupon_value)} · الكود ${cp.code}`, `${couponText(cp.coupon_type, cp.coupon_value)} coupon · code ${cp.code}`) }
          : { gift: false, title: tr(`+${r.coins} عملة`, `+${r.coins} coins`), sub: tr('اتضافت لرصيدك', 'Added to your balance') },
      };
      // تمن اللفّة يتخصم قدامه على طول، والجايزة تظهر لما العجلة تقف
      setS({ ...s, points: s.points - s.spin_cost });
      setTarget((t) => ({ index: idx, key: (t?.key ?? 0) + 1 }));
    } catch (e) {
      flash(coinsError(e));
      setBusy(null);
      load(true);
    }
  };
  const onSpinDone = () => {
    const p = pending.current;
    pending.current = null;
    if (p) {
      if (p.state) setS(p.state);
      bump(pop);
      setPrize(p.prize);
    }
    setBusy(null);
  };

  const buy = async (it: StoreItem) => {
    if (!s || busy) return;
    if (confirm !== it.id) {
      setConfirm(it.id);
      return;
    }
    setConfirm(null);
    setBusy(String(it.id));
    try {
      const r = await buyCoupon(it.id);
      if (r.state) setS(r.state);
      bump(pop);
      setPrize({ gift: true, ticket: { t: it.coupon_type, v: it.coupon_value }, title: tr('الكوبون بقى بتاعك 🎉', 'Coupon is yours 🎉'), sub: tr(`خصم ${couponText(it.coupon_type, it.coupon_value)} · الكود ${r.coupon.code}`, `${couponText(it.coupon_type, it.coupon_value)} off · code ${r.coupon.code}`) });
    } catch (e) {
      flash(coinsError(e));
      load(true);
    } finally {
      setBusy(null);
    }
  };

  const wheelSize = Math.min(width - 72, 300);
  const dateText = (iso: string) => {
    const d = new Date(iso);
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  };

  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <GlowBg />
      <ScrollView refreshControl={refreshControl} contentContainerStyle={{ paddingTop: headH + 14, paddingBottom: Math.max(insets.bottom, 12) + 110 }} showsVerticalScrollIndicator={false}>

        {!s && err ? (
          <View style={styles.center}>
            <Text style={[styles.muted, { color: c.textSecondary }]}>{tr('مقدرناش نجيب عملاتك', "Couldn't load your coins")}</Text>
            <Pressable onPress={() => load(true)} style={[styles.pill, { borderColor: c.accentBorder }]}>
              <Text style={[styles.pillText, { color: c.accentText }]}>{tr('جرّب تاني', 'Retry')}</Text>
            </Pressable>
          </View>
        ) : !s ? (
          <CoinsSkeleton wheelSize={wheelSize} />
        ) : (
          <>
            <DailyCard s={s} busy={busy === 'claim'} onClaim={claim} onNewDay={load} />

            <AuthCard style={styles.card}>
              <Text style={[styles.cardTitle, { color: c.ink }]}>{tr('عجلة الحظ', 'Lucky wheel')}</Text>
              <View style={styles.wheelBox}>
                <Wheel slices={s.wheel} size={wheelSize} target={target} onDone={onSpinDone} />
              </View>
              <SpinButton cost={s.spin_cost} points={s.points} busy={busy === 'spin'} onPress={spin} />
            </AuthCard>

            <AuthCard style={styles.card}>
              <Text style={[styles.cardTitle, { color: c.ink }]}>{tr('متجر الكوبونات', 'Coupon store')}</Text>
              <Text style={[styles.muted, { color: c.textSecondary }]}>{tr('العملات اللي كسبتها من العجلة تشتري بيها كوبونات خصم', 'Spend the coins you win on discount coupons')}</Text>
              <View style={[styles.grid, { flexDirection: row }]}>
                {s.store.map((it) => {
                  const can = s.balance >= it.cost;
                  const sure = confirm === it.id;
                  return (
                    <Pressable
                      key={it.id}
                      onPress={() => buy(it)}
                      disabled={!can || busy !== null}
                      style={[styles.tile, { borderColor: sure ? GOLD : c.accentBorder, backgroundColor: c.accentSoft, opacity: 1 }, { outlineStyle: 'none' } as object]}
                    >
                      <Ticket type={it.coupon_type} value={it.coupon_value} width={128} height={62} />
                      <Text style={[styles.tileSub, { color: c.textSecondary }]}>{it.max_discount ? tr(`خصم لحد ${Number(it.max_discount)}ج`, `up to EGP ${Number(it.max_discount)}`) : tr('خصم', 'off')}</Text>
                      <View style={[styles.cost, { flexDirection: row }]}>
                        {busy === String(it.id) ? (
                          <ActivityIndicator size="small" color={c.accent} />
                        ) : (
                          <>
                            {sure ? null : can ? <CoinIcon size={16} /> : <Ionicons name="lock-closed" size={13} color={c.textSecondary} />}
                            <Text style={[styles.costText, { color: sure ? '#946B00' : c.ink }]}>{sure ? tr('اضغط تاني للتأكيد', 'Tap to confirm') : it.cost}</Text>
                          </>
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </AuthCard>

            {s.coupons.length ? (
              <AuthCard style={styles.card}>
                <Text style={[styles.cardTitle, { color: c.ink }]}>{tr('كوبوناتي', 'My coupons')}</Text>
                {s.coupons.map((cp) => (
                  <View key={cp.id} style={[styles.coupon, { flexDirection: row, borderColor: c.accentBorder }]}>
                    <Ticket type={cp.coupon_type} value={cp.coupon_value} width={112} height={56} tone={cp.source === 'wheel' ? 'gold' : 'blue'} />
                    <View style={{ flex: 1 }}>
                      <Text selectable style={[styles.code, { color: c.ink, textAlign: ta }]}>{cp.code}</Text>
                      <Text style={[styles.muted, { color: c.textSecondary, textAlign: ta, marginTop: 0 }]}>{tr(`صالح لحد ${dateText(cp.expires_at)}`, `Valid until ${dateText(cp.expires_at)}`)}</Text>
                    </View>
                  </View>
                ))}
              </AuthCard>
            ) : null}
          </>
        )}
      </ScrollView>

      <View onLayout={(e) => setHeadH(Math.round(e.nativeEvent.layout.height))} style={[styles.head, { paddingTop: insets.top + 12 }]}>
        <View style={[styles.headClip, WEB_FROST]}>
          {Platform.OS === 'ios' ? <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} /> : null}
          <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: Platform.OS === 'android' ? 0.95 : 0.78 }]} />
          <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} style={styles.headSheen} />
        </View>
        <Text style={[styles.heroTitle, { alignSelf: 'stretch', textAlign: ta }]}>{tr('العملات', 'Coins')}</Text>
        <View style={[styles.wallets, { flexDirection: row }]}>
          <View style={[styles.wbox, { flexDirection: row }]}>
            <View style={styles.greenDot} />
            <View style={{ flex: 1 }}>
              {s ? <Animated.Text style={[styles.wnum, { textAlign: ta, transform: [{ scale: popP }] }]}>{s.points ?? 0}</Animated.Text> : <SkeletonText tone="light" style={styles.wnum} width={56} />}
              <Text style={[styles.wlbl, { textAlign: ta }]}>{tr('نقاط · للعجلة', 'Points · for spins')}</Text>
            </View>
          </View>
          <View style={[styles.wbox, { flexDirection: row }]}>
            <CoinIcon size={32} />
            <View style={{ flex: 1 }}>
              {s ? <Animated.Text style={[styles.wnum, { textAlign: ta, transform: [{ scale: pop }] }]}>{s.balance}</Animated.Text> : <SkeletonText tone="light" style={styles.wnum} width={56} />}
              <Text style={[styles.wlbl, { textAlign: ta }]}>{tr('عملات · للكوبونات', 'Coins · for coupons')}</Text>
            </View>
          </View>
        </View>
      </View>

      {msg ? (
        <View style={[styles.toast, { bottom: Math.max(insets.bottom, 12) + 84 }]}>
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{msg}</Text>
          </View>
        </View>
      ) : null}

      <Modal visible={!!prize} transparent animationType="none" onRequestClose={() => setPrize(null)}>
        <Pressable style={styles.dim} onPress={() => setPrize(null)}>
          <View style={[styles.prize, { backgroundColor: c.card }]}>
            {prize?.ticket ? (
              <Ticket type={prize.ticket.t} value={prize.ticket.v} width={200} height={96} tone="gold" />
            ) : prize?.gift ? (
              <View style={styles.giftRing}>
                <Ionicons name="gift" size={40} color={GOLD} />
              </View>
            ) : (
              <CoinIcon size={76} />
            )}
            <Text style={[styles.prizeTitle, { color: c.ink }]}>{prize?.title}</Text>
            <Text selectable style={[styles.muted, { color: c.textSecondary, fontSize: 14 }]}>{prize?.sub}</Text>
            <Btn label={tr('تمام', 'OK')} onPress={() => setPrize(null)} />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// هيكل الصفحة لحد ما العملات توصل: نفس الكروت والعناوين بنفس المقاسات
function CoinsSkeleton({ wheelSize }: { wheelSize: number }) {
  const { c } = useTheme();
  const row = (layoutRTL() ? 'row-reverse' : 'row') as 'row' | 'row-reverse';
  return (
    <>
      <DailyCardSkeleton />
      <AuthCard style={styles.card}>
        <Text style={[styles.cardTitle, { color: c.ink }]}>{tr('عجلة الحظ', 'Lucky wheel')}</Text>
        <View style={styles.wheelBox}>
          <View style={{ width: wheelSize, height: wheelSize + 22, justifyContent: 'flex-end' }}>
            <Skeleton width={wheelSize} height={wheelSize} radius={wheelSize / 2} />
          </View>
        </View>
        <Skeleton height={58} radius={29} style={{ marginTop: 4 }} />
      </AuthCard>
      <AuthCard style={styles.card}>
        <Text style={[styles.cardTitle, { color: c.ink }]}>{tr('متجر الكوبونات', 'Coupon store')}</Text>
        <Text style={[styles.muted, { color: c.textSecondary }]}>{tr('العملات اللي كسبتها من العجلة تشتري بيها كوبونات خصم', 'Spend the coins you win on discount coupons')}</Text>
        <View style={[styles.grid, { flexDirection: row }]}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.tile, { borderColor: c.accentBorder, backgroundColor: c.accentSoft }]}>
              <Skeleton width={128} height={62} radius={12} />
              <SkeletonText style={styles.tileSub} width={70} />
              <View style={[styles.cost, { flexDirection: row }]}>
                <SkeletonText style={styles.costText} width={44} />
              </View>
            </View>
          ))}
        </View>
      </AuthCard>
    </>
  );
}

function Btn({ label, onPress, disabled, loading, gold }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean; gold?: boolean }) {
  const { c } = useTheme();
  const off = c.isDark ? '#2A2F3A' : '#DDE3EC';
  const colors = (disabled ? [off, off] : gold ? ['#FFD45C', '#E5A800'] : c.gradient) as [string, string];
  return (
    <Pressable onPress={onPress} disabled={disabled || loading} style={[styles.btnWrap, { outlineStyle: 'none' } as object]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.btn}>
        {loading ? <ActivityIndicator color={gold ? '#4A3200' : '#FFFFFF'} /> : <Text style={[styles.btnText, { color: disabled ? c.textSecondary : gold ? '#4A3200' : '#FFFFFF' }]}>{label}</Text>}
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingBottom: 44, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, alignItems: 'center' },
  head: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, paddingBottom: 16, alignItems: 'center' },
  headClip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' },
  headSheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '60%' },
  wallets: { alignSelf: 'stretch', gap: 10, marginTop: 12 },
  wbox: { flex: 1, alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  wnum: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 24, lineHeight: 32 },
  wlbl: { color: 'rgba(255,255,255,0.85)', fontFamily: fonts.semibold, fontSize: 11 },
  greenDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#22C55E', borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
  streakRow: { alignSelf: 'center', alignItems: 'center', gap: 5, marginTop: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(249,115,22,0.1)' },
  streakTxt: { fontFamily: fonts.semibold, fontSize: 12 },
  heroTitle: { color: 'rgba(255,255,255,0.92)', fontFamily: fonts.bold, fontSize: 18 },
  balRow: { alignItems: 'center', gap: 10, marginTop: 8 },
  bal: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 44, lineHeight: 60 },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontFamily: fonts.semibold, fontSize: 13 },
  streak: { marginTop: 10, alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  streakText: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 12 },
  center: { padding: 40, alignItems: 'center', gap: 12 },
  card: { marginHorizontal: 16, marginTop: 14, padding: 16 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17, textAlign: 'center' },
  muted: { fontFamily: fonts.regular, fontSize: 12.5, textAlign: 'center', marginTop: 2 },
  days: { justifyContent: 'space-between', alignItems: 'flex-end', marginVertical: 14 },
  day: { alignItems: 'center', gap: 4, flex: 1 },
  dayDot: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dayBig: { width: 42, height: 42, borderRadius: 21 },
  dayNum: { fontFamily: fonts.bold, fontSize: 13 },
  dayLbl: { fontFamily: fonts.semibold, fontSize: 10 },
  wheelBox: { alignItems: 'center', marginTop: 6, marginBottom: 14 },
  btnWrap: { alignSelf: 'stretch', borderRadius: 999, overflow: 'hidden', marginTop: 4 },
  btn: { height: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnText: { fontFamily: fonts.bold, fontSize: 15 },
  pill: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  pillText: { fontFamily: fonts.semibold, fontSize: 13 },
  grid: { flexWrap: 'wrap', gap: 10, marginTop: 12 },
  tile: { flexBasis: '46%', flexGrow: 1, borderRadius: 18, borderWidth: 1.5, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center', gap: 2 },
  tileVal: { fontFamily: fonts.bold, fontSize: 26 },
  tileSub: { fontFamily: fonts.regular, fontSize: 11.5 },
  cost: { alignItems: 'center', gap: 5, marginTop: 8, minHeight: 20 },
  costText: { fontFamily: fonts.bold, fontSize: 13 },
  coupon: { alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 10, marginTop: 10 },
  couponVal: { minWidth: 64, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  couponValText: { fontFamily: fonts.bold, fontSize: 16 },
  code: { fontFamily: fonts.bold, fontSize: 15, letterSpacing: 1 },
  toast: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  toastPill: { backgroundColor: 'rgba(11,27,63,0.92)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  toastText: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 13 },
  dim: { flex: 1, backgroundColor: 'rgba(5,15,35,0.5)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  prize: { width: '100%', maxWidth: 340, borderRadius: 28, padding: 22, alignItems: 'center', gap: 8 },
  prizeTitle: { fontFamily: fonts.bold, fontSize: 20, textAlign: 'center', marginTop: 6 },
  giftRing: { width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(242,183,5,0.15)', alignItems: 'center', justifyContent: 'center' },
});
