import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { AuthCard } from '@/components/ui/AuthCard';
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton';
import { layoutRTL, tr } from '@/i18n';
import { CoinsState } from '@/lib/coins';
import { useTheme } from '@/providers/ThemeProvider';
import { fonts } from '@/theme';

const GREEN: [string, string] = ['#4ADE80', '#16A34A'];
const GOLD: [string, string] = ['#FFD45C', '#E5A800'];
// الصفوف بنقلبها بإيدينا (row-reverse في العربي)، فبنثبّت الاتجاه LTR عشان الويب ميقلبهاش تاني
const LTR = (Platform.OS === 'web' ? { writingDirection: 'ltr' } : { direction: 'ltr' }) as ViewStyle;

// الثواني الباقية لحد نص الليل بتوقيت القاهرة
function secsToMidnight() {
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
    return 86400 - (g('hour') * 3600 + g('minute') * 60 + g('second'));
  } catch {
    const d = new Date(Date.now() + 2 * 3600e3);
    return 86400 - (d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds());
  }
}
const two = (n: number) => String(n).padStart(2, '0');
const hms = (sec: number) => `${two(Math.floor(sec / 3600))}:${two(Math.floor((sec % 3600) / 60))}:${two(sec % 60)}`;

type Props = { s: CoinsState; busy: boolean; onClaim: () => void; onNewDay: () => void };

export function DailyCard({ s, busy, onClaim, onNewDay }: Props) {
  const { c } = useTheme();
  const rtl = layoutRTL();
  const row = { flexDirection: rtl ? 'row-reverse' : 'row' } as ViewStyle;
  const ta = (rtl ? 'right' : 'left') as 'right' | 'left';
  const L = s.daily_rewards.length || 7;
  const done = s.claimed_today ? s.streak : s.streak % L;
  const nextIdx = s.claimed_today ? -1 : s.streak % L;
  const todayReward = nextIdx >= 0 ? s.daily_rewards[nextIdx] : 0;
  const [left, setLeft] = useState(() => secsToMidnight());
  const [pulse] = useState(() => new Animated.Value(1));

  // عدّاد لحد نص الليل (على الجهاز بس) — ولما اليوم يتغير والصفحة مفتوحة نجيب الحالة الجديدة
  useEffect(() => {
    if (!s.claimed_today) return;
    let prev = secsToMidnight();
    const t = setInterval(() => {
      const v = secsToMidnight();
      setLeft(v);
      if (v > prev + 60) onNewDay();
      prev = v;
    }, 1000);
    return () => clearInterval(t);
  }, [s.claimed_today, onNewDay]);

  // كارت النهارده بينبض بهدوء
  useEffect(() => {
    if (nextIdx < 0) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.06, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [nextIdx, pulse]);

  const rows = [Array.from({ length: Math.min(4, L) }, (_, i) => i), Array.from({ length: Math.max(0, L - 4) }, (_, i) => i + 4)].filter((r) => r.length);

  return (
    <AuthCard style={styles.card}>
      <View style={[styles.head, row, LTR]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: c.ink, textAlign: ta }]}>{tr('النقاط اليومية', 'Daily points')}</Text>
          <Text style={[styles.sub, { color: c.textSecondary, textAlign: ta }]}>{tr('ادخل كل يوم واجمع نقاط تلف بيها العجلة', 'Come back daily, collect points for the wheel')}</Text>
        </View>
        {s.streak > 0 ? (
          <LinearGradient colors={['#FDBA74', '#F97316']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.streak, row]}>
            <Ionicons name="flame" size={14} color="#FFFFFF" />
            <Text style={styles.streakTxt}>{s.streak}</Text>
          </LinearGradient>
        ) : null}
      </View>

      <View style={[styles.progRow, row, LTR]}>
        <View style={[styles.track, { backgroundColor: c.accentSoft }]}>
          <LinearGradient colors={GREEN} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.fill, { width: `${(done / L) * 100}%` }, rtl ? { right: 0 } : { left: 0 }]} />
        </View>
        <Text style={[styles.progTxt, { color: c.textSecondary }]}>{`${done}/${L}`}</Text>
      </View>

      {rows.map((r, ri) => (
        <View key={ri} style={[styles.tiles, row, LTR]}>
          {r.map((i) => {
            const got = i < done;
            const now = i === nextIdx;
            const last = i === L - 1;
            const cols = (now ? (last ? GOLD : GREEN) : got ? ['rgba(34,197,94,0.16)', 'rgba(34,197,94,0.08)'] : last ? ['#FFF6D6', '#FFE08A'] : c.isDark ? ['rgba(255,255,255,0.07)', 'rgba(255,255,255,0.03)'] : ['#FFFFFF', '#F2F5FA']) as [string, string];
            const border = now ? 'rgba(255,255,255,0.75)' : got ? 'rgba(34,197,94,0.4)' : last ? 'rgba(229,168,0,0.5)' : c.accentBorder;
            const ink = now ? (last ? '#4A3200' : '#FFFFFF') : got ? '#15803D' : last ? '#7A4E00' : c.ink;
            return (
              <Animated.View
                key={i}
                style={[
                  styles.tileWrap,
                  { flex: last && L > 4 ? 2 : 1, transform: [{ scale: now ? pulse : 1 }] },
                  now ? { shadowColor: last ? '#E5A800' : '#16A34A', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } } : null,
                ]}
              >
                <LinearGradient colors={cols} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.tile, { borderColor: border }]}>
                  <Text style={[styles.tDay, { color: now ? ink : c.textSecondary }]}>{tr(`يوم ${i + 1}`, `Day ${i + 1}`)}</Text>
                  {last ? <Ionicons name="gift" size={24} color={now ? ink : got ? '#15803D' : '#C98A00'} /> : <View style={[styles.dot, now ? styles.dotOn : null]} />}
                  <Text style={[styles.tVal, { color: ink }]}>{`+${s.daily_rewards[i]}`}</Text>
                  {got ? (
                    <View style={styles.check}>
                      <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                    </View>
                  ) : null}
                </LinearGradient>
              </Animated.View>
            );
          })}
        </View>
      ))}

      {s.claimed_today ? (
        <View style={[styles.wait, row, LTR, { backgroundColor: c.accentSoft, borderColor: c.accentBorder }]}>
          <Ionicons name="time-outline" size={18} color={c.accentText} />
          <Text style={[styles.waitTxt, { color: c.textSecondary }]}>{tr('نقاطك الجاية بعد', 'Next points in')}</Text>
          <Text style={[styles.timer, { color: c.ink }]}>{hms(left)}</Text>
        </View>
      ) : (
        <Pressable onPress={onClaim} disabled={busy} style={[styles.btnWrap, { outlineStyle: 'none' } as object]}>
          <LinearGradient colors={GREEN} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.btn, row, LTR]}>
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <View style={styles.btnDot} />
                <Text style={styles.btnTxt}>{tr(`استلم +${todayReward} نقطة`, `Claim +${todayReward} points`)}</Text>
              </>
            )}
          </LinearGradient>
        </Pressable>
      )}
    </AuthCard>
  );
}

// هيكل الكارت لحد ما الحالة توصل: نفس العنوان والشريط والـ 7 خانات والزرار بنفس المقاسات
export function DailyCardSkeleton() {
  const { c } = useTheme();
  const rtl = layoutRTL();
  const row = { flexDirection: rtl ? 'row-reverse' : 'row' } as ViewStyle;
  const ta = (rtl ? 'right' : 'left') as 'right' | 'left';
  return (
    <AuthCard style={styles.card}>
      <View style={[styles.head, row, LTR]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: c.ink, textAlign: ta }]}>{tr('النقاط اليومية', 'Daily points')}</Text>
          <Text style={[styles.sub, { color: c.textSecondary, textAlign: ta }]}>{tr('ادخل كل يوم واجمع نقاط تلف بيها العجلة', 'Come back daily, collect points for the wheel')}</Text>
        </View>
      </View>
      <View style={[styles.progRow, row, LTR]}>
        <Skeleton width="auto" height={8} radius={4} style={{ flex: 1 }} />
        <SkeletonText style={styles.progTxt} width={26} />
      </View>
      {[[0, 1, 2, 3], [4, 5, 6]].map((r, ri) => (
        <View key={ri} style={[styles.tiles, row, LTR]}>
          {r.map((i) => (
            <Skeleton key={i} width="auto" height={86} radius={16} style={{ flex: i === 6 ? 2 : 1 }} />
          ))}
        </View>
      ))}
      <Skeleton height={50} radius={25} style={{ marginTop: 14 }} />
    </AuthCard>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, padding: 16 },
  head: { alignItems: 'center', gap: 10 },
  title: { fontFamily: fonts.bold, fontSize: 17 },
  sub: { fontFamily: fonts.regular, fontSize: 12 },
  streak: { alignItems: 'center', gap: 4, paddingHorizontal: 11, height: 30, borderRadius: 15 },
  streakTxt: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 14 },
  progRow: { alignItems: 'center', gap: 10, marginTop: 12 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, borderRadius: 4 },
  progTxt: { fontFamily: fonts.bold, fontSize: 12 },
  tiles: { gap: 8, marginTop: 10 },
  tileWrap: { borderRadius: 16, elevation: 0 },
  tile: { height: 86, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 3, overflow: 'hidden' },
  tDay: { fontFamily: fonts.semibold, fontSize: 10.5 },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#22C55E', borderWidth: 3, borderColor: 'rgba(34,197,94,0.25)' },
  dotOn: { backgroundColor: '#FFFFFF', borderColor: 'rgba(255,255,255,0.45)' },
  tVal: { fontFamily: fonts.bold, fontSize: 15 },
  check: { position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: 9, backgroundColor: '#22C55E', alignItems: 'center', justifyContent: 'center' },
  wait: { marginTop: 14, height: 50, borderRadius: 25, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  waitTxt: { fontFamily: fonts.semibold, fontSize: 13 },
  timer: { fontFamily: fonts.bold, fontSize: 16, fontVariant: ['tabular-nums'], letterSpacing: 1 },
  btnWrap: { marginTop: 14, borderRadius: 25, overflow: 'hidden' },
  btn: { height: 50, alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: 'rgba(255,255,255,0.45)' },
  btnTxt: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 16 },
});
